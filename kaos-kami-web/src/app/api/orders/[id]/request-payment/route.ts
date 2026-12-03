import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { Payment } from "@/lib/drizzle-schema";
import { assertResourceOwnerOrAdmin } from "@/lib/security/authGuard";
import { PRODUCTION_TURNAROUND_OPTIONS } from "@/lib/shipping/deliveryOptions";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { siteUrl } from "@/lib/siteUrl";

// Cegah open redirect/phishing lewat returnUrlOverride: hanya origin situs
// sendiri (kanonis + www) atau deep-link APK. Prefix SELALU diakhiri "/"
// agar `https://kaoskami.biz.id.evil.com` tidak lolos.
const RETURN_URL_PREFIXES = (() => {
  const canonical = siteUrl().replace(/\/+$/, "");
  return [`${canonical}/`, "https://www.kaoskami.biz.id/", "kaoskami://"];
})();

/**
 * POST /api/orders/[id]/request-payment — User/owner buat charge gateway VIA
 * DASHBOARD setelah admin ACC (alur baru owner Sep 2026).
 *
 * Kontrak FINAL (dipakai agent lain — JANGAN ubah nama):
 * - (owner/admin order — assertResourceOwnerOrAdmin) + rate-limit ketat 5/mnt.
 * - HANYA dari PENDING_PAYMENT yang `reviewedBy IS NOT NULL` (pernah di-ACC)
 *   → selain itu 400. Order DESIGN_REVIEW (belum ACC) & REJECTED ditolak di sini.
 * - Buat charge gateway (pola createCharge warisan checkout route: rincian item
 *   dibangun ulang dari baris Order tersimpan agar paymentAmount == Σ item)
 *   → update Payment providerRef + kembalikan { paymentUrl, reference }.
 *
 * CATATAN KOMPATIBILITAS:
 * - Order PENDING_PAYMENT LEGACY (pra-alur-review, reviewedBy NULL) DITOLAK di
 *   sini — bayar ulangnya tetap via POST /api/orders/[id]/repay (milik alur lama).
 * - Klien mobile boleh kirim { returnUrlOverride } deep-link APK
 *   `kaoskami://payment/callback?orderId=` (M2, 13 Sep) — default = invoice web.
 * - Webhook gateway tetap lookup via merchantOrderId (= orderNumber); guard
 *   SETTLEMENT di bawah mencegah charge ganda pasca-lunas.
 */

const RequestPaymentSchema = z.object({
  // Opsional: override returnUrl charge (mobile deep-link APK). Default =
  // halaman invoice web. HANYA origin Kaos Kami / deep-link APK — bukan URL
  // bebas, agar gateway tidak bisa dipakai sebagai open redirect.
  returnUrlOverride: z
    .string()
    .max(512)
    .refine(
      (v) => RETURN_URL_PREFIXES.some((prefix) => v.startsWith(prefix)),
      "returnUrlOverride tidak valid"
    )
    .optional(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: orderId } = await params;

    // Rate-limit KETAT (kontrak: 5/mnt) — per order + per IP.
    const ip = getClientIp(req);
    const ipl = await checkRateLimitAsync(`request-payment:ip:${ip}`, 5, 60);
    if (ipl.isLimited) {
      return NextResponse.json(
        { error: `Terlalu sering. Tunggu ${ipl.resetSeconds} detik.` },
        { status: 429, headers: rateLimitHeaders(ipl, 5) }
      );
    }
    const order = await db.query.Order.findFirst({
      where: (t, { eq }) => eq(t.id, orderId),
      with: { items: true, payment: true, user: true },
    });
    if (!order) return NextResponse.json({ error: "Order tidak ditemukan" }, { status: 404 });

    // Owner order ATAU admin — cek SEBELUM consume rate-limit per order (anti pre-auth DoS).
    try {
      await assertResourceOwnerOrAdmin(order.userId);
    } catch (e: any) {
      const msg = e?.message || "Forbidden";
      return NextResponse.json({ error: msg }, { status: msg.startsWith("Unauthorized") ? 401 : 403 });
    }

    const orl = await checkRateLimitAsync(`request-payment:order:${orderId}`, 5, 60);
    if (orl.isLimited) {
      return NextResponse.json(
        { error: "Terlalu sering minta link bayar. Tunggu sebentar / hubungi admin via WA." },
        { status: 429, headers: rateLimitHeaders(orl, 5) }
      );
    }

    // KONTRAK: hanya dari PENDING_PAYMENT yang pernah di-ACC (reviewedBy terisi).
    if (order.status !== "PENDING_PAYMENT") {
      return NextResponse.json(
        {
          error:
            order.status === "DESIGN_REVIEW"
              ? "Desain masih menunggu review admin — link bayar tersedia setelah admin ACC."
              : order.status === "REJECTED"
                ? "Desain ditolak admin — perbaiki desain lalu checkout ulang."
                : `Order sudah ${order.status}, tidak bisa minta link bayar baru.`,
        },
        { status: 400 }
      );
    }
    // Baca defensif: kolom reviewedBy BUTUH `db push` (Turso) — sebelum push,
    // properti ini undefined di baris lama; cast any agar .ts tetap kompil.
    const reviewedBy = (order as any).reviewedBy as string | null | undefined;
    if (!reviewedBy) {
      return NextResponse.json(
        { error: "Order belum di-ACC admin — tunggu review desain (atau bayar via link lama / hubungi admin)." },
        { status: 400 }
      );
    }
    if (order.payment?.status === "SETTLEMENT") {
      return NextResponse.json({ error: "Order ini sudah lunas" }, { status: 400 });
    }

    const body = RequestPaymentSchema.safeParse(await req.json().catch(() => ({})));
    if (!body.success) {
      return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
    }

    const { getQrisMandiriConfig, issueQrisMandiriForExistingOrder } = await import("@/lib/payments/qrisMandiriCharge");
    const qrisCfg = await getQrisMandiriConfig();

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
      const { ipaymuProvider } = await import("@/lib/payments/ipaymu");
      try {
        ipaymuProvider.assertConfigured();
      } catch {
        return NextResponse.json(
          { error: "Pembayaran iPaymu belum dikonfigurasi. Coba lagi nanti / hubungi admin." },
          { status: 503 }
        );
      }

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
          returnUrlOverride: body.data.returnUrlOverride,
        });
      } catch (chargeErr: any) {
        console.error("request-payment iPaymu charge gagal:", order.id, chargeErr?.message);
        return NextResponse.json(
          { error: "Gagal buat tagihan QRIS iPaymu. Coba lagi / hubungi admin.", detail: chargeErr?.message },
          { status: 502 }
        );
      }
    }

    // Update-in-place (Payment.orderId UNIQUE — pola repay): timpa ref
    // `pending-*` dengan reference pembayaran asli. Baris belum ada (order lama)
    // → insert. Method TAK disentuh (mobile menyimpan "QRIS").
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
        amountIdr: finalAmountIdr,
        status: "PENDING",
      });
    }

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
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Internal error" }, { status: 500 });
  }
}
