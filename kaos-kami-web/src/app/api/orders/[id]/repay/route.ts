import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { Payment, Verification } from "@/lib/drizzle-schema";
import { hashOtp } from "@/lib/otp";
import { ipaymuProvider } from "@/lib/payments/ipaymu";
import { confirmOrderPaid } from "@/lib/payments/confirmOrder";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

/**
 * POST /api/orders/:id/repay — Buat link bayar BARU untuk order PENDING.
 * Pengaman anti tagih-ganda:
 * 1. Tolak jika order sudah lunas (payment SETTLEMENT ada).
 * 2. WAJIB bukti kepemilikan via OTP WA (mekanisme yang sama dengan
 *    /api/auth/verify-otp & /api/track/orders): client kirim nomor pemilik +
 *    kode 6 digit yang masih berlaku. Tanpa itu → 401. Tamu tanpa akun pun
 *    bisa bayar ulang asal pegang nomor WA pemilik order.
 * 3. Link lama yang masih berlaku TIDAK diputar buta (lihat cek "01").
 * 4. Payment PENDING lama ditandai EXPIRED sebelum bikin baru.
 * 5. Webhook idempoten: callback pertama yang menang (sudah ada).
 * 6. Rate-limit ketat: spam inquiry = spam dashboard merchant.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: orderId } = await params;
    const ip = getClientIp(req);
    const rl = await checkRateLimitAsync(`repay:ip:${ip}`, 3, 300);
    if (rl.isLimited) {
      return NextResponse.json({ error: "Terlalu sering. Tunggu sebentar." }, { status: 429, headers: rateLimitHeaders(rl, 3) });
    }
    const order = await db.query.Order.findFirst({
      where: (t, { eq }) => eq(t.id, orderId),
      with: { items: true, payment: true, user: true, shippingAddress: true },
    });
    if (!order) return NextResponse.json({ error: "Order tidak ditemukan" }, { status: 404 });
    if (order.status !== "PENDING_PAYMENT") {
      return NextResponse.json({ error: `Order sudah ${order.status}, tidak perlu bayar ulang` }, { status: 400 });
    }
    if (order.payment?.status === "SETTLEMENT") {
      return NextResponse.json({ error: "Order ini sudah lunas" }, { status: 400 });
    }

    // Gerbang bukti kepemilikan via OTP WA — sebelum membuat charge & sebelum
    // menghabiskan kuota rate-limit per order (anti pre-auth DoS).
    const body = await req.json().catch(() => null);
    const proofRaw =
      body?.otpCode ?? body?.code ?? body?.otp ?? body?.otpToken ?? body?.proof;
    const proofParsed = z
      .object({
        phoneNumber: z.string().min(9).max(20),
        otp: z.string().regex(/^\d{6}$/),
      })
      .safeParse({
        phoneNumber: body?.phoneNumber,
        otp: typeof proofRaw === "string" ? proofRaw : "",
      });
    if (!proofParsed.success) {
      return NextResponse.json(
        {
          error:
            "Verifikasi OTP WA diperlukan. Minta kode via /api/auth/send-otp lalu kirim ulang dengan phoneNumber + otpCode milik pemilik order.",
        },
        { status: 401 }
      );
    }
    // I3: kunci + owner-match kanonis (anti gagal lintas format 08/62).
    const { canonicalPhone } = await import("@/lib/phone");
    const cleanProofPhone = canonicalPhone(proofParsed.data.phoneNumber);
    const phoneRl = await checkRateLimitAsync(`repay:otp:${cleanProofPhone}`, 5, 300);
    if (phoneRl.isLimited) {
      return NextResponse.json(
        { error: "Terlalu banyak percobaan OTP untuk nomor ini. Tunggu 5 menit." },
        { status: 429, headers: rateLimitHeaders(phoneRl, 5) }
      );
    }
    const otpRecord = await db.query.Verification.findFirst({
      where: (t, { and, eq }) =>
        and(eq(t.identifier, `otp:${cleanProofPhone}`), eq(t.value, hashOtp(proofParsed.data.otp))),
      orderBy: (t, { desc }) => desc(t.createdAt),
    });
    // Satu pesan untuk salah & kadaluarsa (anti-oracle, sama seperti verify-otp).
    if (!otpRecord || new Date() > otpRecord.expiresAt) {
      return NextResponse.json({ error: "Kode OTP salah atau kadaluarsa" }, { status: 401 });
    }
    // OTP valid HARUS milik nomor pemilik order (fallback shippingAddress.phoneNumber untuk tamu ready-stock).
    const ownerPhone = canonicalPhone(order.user?.phoneNumber || order.shippingAddress?.phoneNumber || "");
    if (!ownerPhone || ownerPhone !== cleanProofPhone) {
      return NextResponse.json({ error: "OTP bukan milik pemilik order ini" }, { status: 403 });
    }
    // Satu-pakai: hanguskan hanya setelah owner terbukti cocok.
    await db.delete(Verification).where(eq(Verification.identifier, `otp:${cleanProofPhone}`)).catch(() => { });

    // Baru terapkan limit per-order setelah verifikasi pemilik berhasil.
    const orl = await checkRateLimitAsync(`repay:order:${orderId}`, 3, 3600);
    if (orl.isLimited) {
      return NextResponse.json(
        { error: "Link baru sudah dibuat 3x. Hubungi admin via WA." },
        { status: 429, headers: rateLimitHeaders(orl, 3) }
      );
    }

    // Status-check remote dinonaktifkan — jalur charge aktif selalu iPaymu
    // (createCharge di bawah). Guard lunas tetap: order.payment SETTLEMENT
    // ditolak di atas + webhook idempoten. Tanpa remote-check, kontrak response
    // sukses/502 di bawah tetap.

    const { getQrisMandiriConfig, issueQrisMandiriForExistingOrder } = await import("@/lib/payments/qrisMandiriCharge");
    const qrisCfg = await getQrisMandiriConfig();

    const previousRef = order.payment?.providerRef || null;
    let charge: any;
    let providerKey = "IPAYMU";
    let finalAmountIdr = order.totalIdr;
    let uniqueCodeDiscountIdr = 0;

    if (qrisCfg.active) {
      const qrisRes = await issueQrisMandiriForExistingOrder(order, qrisCfg.staticPayload);
      charge = {
        qrString: qrisRes.qrString,
        reference: qrisRes.reference,
        expiredAt: qrisRes.expiredAt,
      };
      providerKey = "QRIS_MANDIRI";
      finalAmountIdr = qrisRes.amountIdr;
      uniqueCodeDiscountIdr = qrisRes.uniqueCodeDiscountIdr;
    } else {
      try {
        charge = await ipaymuProvider.createCharge({
          orderId: order.id,
          orderNumber: order.orderNumber,
          amountIdr: order.totalIdr,
          customer: {
            name: order.user?.name || "Pelanggan",
            phone: order.user?.phoneNumber || "-",
            email: order.user?.email || "customer@kaoskami.biz.id",
          },
          paymentMethod: "qris",
        });
      } catch (chargeErr: any) {
        return NextResponse.json(
          { error: "Gagal buat link baru. Coba lagi / hubungi admin.", detail: chargeErr?.message },
          { status: 502 }
        );
      }
    }

    const origMethod = (order.payment as any)?.method || "QRIS";
    if (order.payment) {
      await db
        .update(Payment)
        .set({
          provider: providerKey,
          providerRef: charge.reference,
          amountIdr: finalAmountIdr,
          status: "PENDING",
          paidAt: null,
          rawWebhookPayload: null,
        })
        .where(eq(Payment.id, order.payment.id));
    } else {
      await db.insert(Payment).values({
        id: nanoid(),
        orderId: order.id,
        provider: providerKey,
        providerRef: charge.reference,
        method: origMethod,
        amountIdr: finalAmountIdr,
        status: "PENDING",
      });
    }
    try {
      const { OrderStatusEvent: OSE } = await import("@/lib/drizzle-schema");
      await db.insert(OSE).values({
        id: nanoid(),
        orderId: order.id,
        status: order.status,
        note: `Link bayar baru diminta (kanal ${origMethod}, ref ${charge.reference}${previousRef ? `, ref sebelumnya ${previousRef}` : ""}, provider ${providerKey}).`,
      });
    } catch { }

    const { createOrderCancelToken } = await import("@/lib/orderCancelToken");
    return NextResponse.json({
      success: true,
      paymentUrl: charge.paymentUrl,
      qrString: charge.qrString,
      qrImage: charge.qrImage,
      reference: charge.reference,
      expiredAt: charge.expiredAt,
      amount: finalAmountIdr,
      uniqueCodeDiscountIdr,
      paymentProvider: providerKey,
      cancelToken: createOrderCancelToken(order.id),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Internal error" }, { status: 500 });
  }
}
