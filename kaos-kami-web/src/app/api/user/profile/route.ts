import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, gt, inArray, ne, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  Account,
  Address,
  Cart,
  CartItem,
  ChatMessage,
  Design,
  Order,
  OrderComplaint,
  OrderRefund,
  Payment,
  ProductReview,
  Session,
  ShopConfig,
  User,
  UserDevice,
  UserPresence,
  Verification,
} from "@/lib/drizzle-schema";
import { getAuthenticatedUser } from "@/lib/security/authGuard";
import { normalizePhoneId } from "@/lib/phone";
import { hashOtp } from "@/lib/otp";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

const ProfileUpdateSchema = z.object({
  name: z.string().min(2, "Nama minimal 2 karakter").max(100, "Nama maksimal 100 karakter").optional(),
  phoneNumber: z.string().optional().nullable(),
  otpCode: z.string().regex(/^\d{6}$/).optional(),
  verifyCurrentPhoneOtp: z.string().regex(/^\d{6}$/).optional(),
  image: z.string().regex(/^preset:0[1-8]$/).optional(),
  acceptAgreement: z.boolean().optional(),
});

/**
 * GET /api/user/profile
 * Profil milik sendiri (aman: TANPA passwordHash!). KEPUTUSAN OWNER 2026-09-24 (P0-2 E2E):
 * melengkapi PATCH+DELETE agar konsisten (script E2E + klien butuh uid tanpa tebak-tebakan DB).
 */
export async function GET(req: NextRequest) {
  try {
    const rl = await checkRateLimitAsync(`profile:ip:${getClientIp(req)}`, 60, 60);
    if (rl.isLimited) {
      return NextResponse.json({ error: "Terlalu sering." }, { status: 429, headers: rateLimitHeaders(rl, 60) });
    }
    const viewer = await getAuthenticatedUser().catch(() => null);
    if (!viewer) {
      return NextResponse.json({ error: "Unauthorized: Silakan login terlebih dahulu" }, { status: 401 });
    }
    const row = await (db.query.User as any).findFirst({
      where: (t: any, { eq }: any) => eq(t.id, viewer.id),
      columns: { id: true, name: true, email: true, phoneNumber: true, image: true, role: true, phoneVerified: true, emailVerified: true, createdAt: true },
      with: { addresses: true },
    });
    if (!row) return NextResponse.json({ error: "Akun tidak ditemukan" }, { status: 404 });
    const [agreementRow] = await db
      .select({ value: ShopConfig.value })
      .from(ShopConfig)
      .where(eq(ShopConfig.key, `agreement:user:${viewer.id}`))
      .limit(1)
      .catch(() => []);
    let agreementAcceptedAt: string | null = null;
    if (agreementRow?.value) {
      try {
        agreementAcceptedAt = JSON.parse(agreementRow.value)?.acceptedAt || null;
      } catch {}
    }
    return NextResponse.json({ success: true, user: { ...row, agreementAcceptedAt } });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Gagal memuat profil" }, { status: 500 });
  }
}

/**
 * PATCH /api/user/profile
 * Memperbarui nama lengkap dan nomor WhatsApp pengguna saat ini
 */
export async function PATCH(req: NextRequest) {
  try {
    const viewer = await getAuthenticatedUser().catch(() => null);
    if (!viewer) {
      return NextResponse.json({ error: "Unauthorized: Silakan login terlebih dahulu" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const parsed = ProfileUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Data profil tidak valid" },
        { status: 400 }
      );
    }

    const { name, phoneNumber, otpCode, verifyCurrentPhoneOtp, image, acceptAgreement } = parsed.data;
    const meNow = await db.query.User.findFirst({
      where: (t, { eq }) => eq(t.id, viewer.id),
      columns: { name: true, phoneNumber: true, phoneVerified: true, image: true },
    });
    const cleanName = name !== undefined ? name.trim() : (meNow?.name || "Pelanggan Kaos Kami");
    let cleanPhone: string | null = meNow?.phoneNumber || null;
    let phoneChanged = false;
    let verifiedNow = false;

    const { canonicalPhone } = await import("@/lib/phone");

    // Verifikasi WA nomor yang SUDAH ada di akun tanpa mengganti nomor
    if (verifyCurrentPhoneOtp && meNow?.phoneNumber) {
      const ip = getClientIp(req);
      const rl = await checkRateLimitAsync(`verify-phone:ip:${ip}`, 10, 300);
      if (rl.isLimited) {
        return NextResponse.json({ error: "Terlalu sering." }, { status: 429, headers: rateLimitHeaders(rl, 10) });
      }
      const canonCur = canonicalPhone(meNow.phoneNumber);
      const consumed = await db
        .delete(Verification)
        .where(
          and(
            eq(Verification.identifier, `otp:${canonCur}`),
            eq(Verification.value, hashOtp(verifyCurrentPhoneOtp)),
            gt(Verification.expiresAt, new Date())
          )
        )
        .returning({ id: Verification.id });
      if (consumed.length === 0) {
        return NextResponse.json({ error: "Kode OTP salah atau kadaluarsa." }, { status: 401 });
      }
      await db.delete(Verification).where(eq(Verification.identifier, `otp:${canonCur}`)).catch(() => {});
      verifiedNow = true;
    }

    if (phoneNumber !== undefined) {
      if (phoneNumber && phoneNumber.trim()) {
        cleanPhone = normalizePhoneId(phoneNumber);
        if (!cleanPhone || cleanPhone.length < 9) {
          return NextResponse.json(
            { error: "Format nomor WhatsApp tidak valid. Gunakan format seperti 08123456789 atau +628123456789." },
            { status: 400 }
          );
        }

        const canonCheck = canonicalPhone(cleanPhone!);
        const alt08 = normalizePhoneId(cleanPhone!);
        const alt62 = alt08.replace(/^0/, "62");
        const existingPhoneUser = await db.query.User.findFirst({
          where: (t, { and, or, eq, ne }) =>
            and(
              or(eq(t.phoneNumber, cleanPhone!), eq(t.phoneNumber, alt08), eq(t.phoneNumber, alt62), eq(t.phoneNumber, canonCheck)),
              ne(t.id, viewer.id)
            ),
        });

        if (existingPhoneUser) {
          return NextResponse.json(
            { error: "Nomor WhatsApp ini sudah digunakan oleh akun lain." },
            { status: 409 }
          );
        }

        phoneChanged = canonicalPhone(meNow?.phoneNumber || "") !== canonicalPhone(cleanPhone);
        if (phoneChanged) {
          if (!otpCode) {
            return NextResponse.json(
              { error: "Nomor berubah — minta kode OTP ke nomor BARU lalu ulangi simpan." },
              { status: 401 }
            );
          }
          const ip = getClientIp(req);
          const rl = await checkRateLimitAsync(`update-phone:ip:${ip}`, 10, 300);
          if (rl.isLimited) {
            return NextResponse.json({ error: "Terlalu sering." }, { status: 429, headers: rateLimitHeaders(rl, 10) });
          }
          const canonNew = canonicalPhone(cleanPhone);
          const rlPhone = await checkRateLimitAsync(`otp-verify:phone:${canonNew}`, 5, 300);
          if (rlPhone.isLimited) {
            return NextResponse.json({ error: "Terlalu banyak percobaan OTP." }, { status: 429, headers: rateLimitHeaders(rlPhone, 5) });
          }
          const consumed = await db
            .delete(Verification)
            .where(
              and(
                eq(Verification.identifier, `otp:${canonNew}`),
                eq(Verification.value, hashOtp(otpCode)),
                gt(Verification.expiresAt, new Date())
              )
            )
            .returning({ id: Verification.id });
          if (consumed.length === 0) {
            return NextResponse.json({ error: "Kode OTP salah atau kadaluarsa." }, { status: 401 });
          }
          await db.delete(Verification).where(eq(Verification.identifier, `otp:${canonNew}`)).catch(() => {});
          verifiedNow = true;
        }
      } else {
        cleanPhone = null;
        if (meNow?.phoneNumber) {
          phoneChanged = true;
          verifiedNow = false;
        }
      }
    }

    const nextPhoneVerified = phoneChanged ? verifiedNow : verifiedNow ? true : Boolean(meNow?.phoneVerified);
    const nextImage = image ?? meNow?.image ?? null;

    await db
      .update(User)
      .set({
        name: cleanName,
        phoneNumber: cleanPhone,
        phoneVerified: nextPhoneVerified,
        ...(image !== undefined ? { image: nextImage } : {}),
        updatedAt: new Date(),
      })
      .where(eq(User.id, viewer.id));

    let agreementAcceptedAt: string | null = null;
    if (acceptAgreement) {
      const acceptedAt = new Date().toISOString();
      agreementAcceptedAt = acceptedAt;
      await db
        .insert(ShopConfig)
        .values({
          key: `agreement:user:${viewer.id}`,
          value: JSON.stringify({ acceptedAt, version: "v1" }),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: ShopConfig.key,
          set: { value: sql`excluded.value`, updatedAt: sql`excluded.updatedAt` },
        });
    }

    return NextResponse.json({
      success: true,
      user: {
        id: viewer.id,
        name: cleanName,
        email: viewer.email,
        phoneNumber: cleanPhone,
        phoneVerified: nextPhoneVerified,
        image: nextImage,
        ...(agreementAcceptedAt ? { agreementAcceptedAt } : {}),
        role: viewer.role,
      },
      message: verifiedNow
        ? "Nomor WhatsApp berhasil diverifikasi untuk Checkout Kilat!"
        : acceptAgreement
        ? "Persetujuan Ketentuan Pesanan & Garansi tersimpan!"
        : "Profil akun berhasil diperbarui!",
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Gagal memperbarui profil akun" }, { status: 500 });
  }
}

/**
 * DELETE /api/user/profile — hapus akun (UU PDP): anonimisasi identitas,
 * cabut semua sesi, riwayat operasional (order) dipertahankan tanpa PII.
 * Body: { confirm: "HAPUS" } (konfirmasi ganda).
 */
export async function DELETE(req: NextRequest) {
  try {
    const viewer = await getAuthenticatedUser().catch(() => null);
    if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const rl = await checkRateLimitAsync(`profile-delete:user:${viewer.id}`, 3, 300);
    if (rl.isLimited) {
      return NextResponse.json({ error: "Terlalu sering mencoba menghapus akun." }, { status: 429, headers: rateLimitHeaders(rl, 3) });
    }
    const body = await req.json().catch(() => null);
    if (body?.confirm !== "HAPUS") {
      return NextResponse.json({ error: 'Ketik konfirmasi "HAPUS" untuk menghapus akun.' }, { status: 400 });
    }
    const tag = `deleted-${viewer.id.slice(0, 8)}`;
    const cart = await db.query.Cart.findFirst({
      where: (t, { eq }) => eq(t.userId, viewer.id),
      columns: { id: true },
    });
    const oldEmail = String((viewer as any).email || "").trim().toLowerCase();
    const oldPhone = String((viewer as any).phoneNumber || "").trim();
    const userOrders = await db.query.Order.findMany({
      where: (t, { eq }) => eq(t.userId, viewer.id),
      columns: { id: true },
    });
    const orderIds = userOrders.map((o) => o.id);
    const patterns = [
      eq(Verification.identifier, `del:${viewer.id}`),
      ...(oldEmail
        ? [
            eq(Verification.identifier, `email-otp:${oldEmail}`),
            eq(Verification.identifier, `pwd-reset-otp:${oldEmail}`),
            eq(Verification.identifier, oldEmail),
          ]
        : []),
      ...(oldPhone ? [eq(Verification.identifier, `otp:${oldPhone}`)] : []),
    ];
    const verifications = await db
      .select({ id: Verification.id })
      .from(Verification)
      .where(or(...patterns));
    const verifIds = verifications.map((v) => v.id);

    // Satu batch atomik: kalau salah satu gagal, JANGAN klaim akun sudah
    // dihapus. PII yang wajib hilang bukan cuma nama/telepon — alamat lengkap,
    // catatan order, chat, keluhan, dan ulasan juga bisa memuat identitas.
    const ops: any[] = [
      db
        .update(User)
        .set({
          name: "Pengguna Dihapus",
          email: `${tag}@deleted.local`,
          phoneNumber: null,
          phoneVerified: false,
          passwordHash: null,
          image: null,
          updatedAt: new Date(),
        })
        .where(eq(User.id, viewer.id)),
      db
        .update(Address)
        .set({
          label: "Alamat Dihapus",
          recipientName: "Dihapus",
          phoneNumber: "-",
          district: null,
          postalCode: null,
          fullAddress: "-",
          notes: null,
          isDefault: false,
        })
        .where(eq(Address.userId, viewer.id)),
      db
        .update(Order)
        .set({ notes: null, courierNotes: null })
        .where(eq(Order.userId, viewer.id)),
      db
        .update(OrderComplaint)
        .set({
          message: "[Dihapus atas permintaan pengguna]",
          photoUrls: null,
          resolutionNote: null,
        })
        .where(eq(OrderComplaint.userId, viewer.id)),
      db
        .update(ProductReview)
        .set({
          customerName: "Pengguna Dihapus",
          reviewText: "[Dihapus atas permintaan pengguna]",
          photoUrls: null,
          isPublished: false,
        })
        .where(eq(ProductReview.userId, viewer.id)),
      db
        .update(Design)
        .set({
          title: "Desain Dihapus",
          previewImageFrontUrl: null,
          previewImageBackUrl: null,
          previewImage360Url: null,
        })
        .where(eq(Design.userId, viewer.id)),
      db.delete(ChatMessage).where(eq(ChatMessage.senderId, viewer.id)),
      db.delete(UserPresence).where(eq(UserPresence.userId, viewer.id)),
      db.delete(UserDevice).where(eq(UserDevice.userId, viewer.id)),
    ];
    if (orderIds.length > 0) {
      // Payload webhook iPaymu bisa memuat nama/email/telepon pelanggan.
      ops.push(
        db
          .update(Payment)
          .set({ rawWebhookPayload: null })
          .where(inArray(Payment.orderId, orderIds))
      );
      // Rekening refund adalah data bank pribadi — wajib ikut dihapus.
      ops.push(
        db
          .update(OrderRefund)
          .set({
            bankName: null,
            accountNumber: null,
            accountHolder: null,
            proofPhotoUrl: null,
          })
          .where(inArray(OrderRefund.orderId, orderIds))
      );
    }
    if (verifIds.length > 0) {
      ops.push(db.delete(Verification).where(inArray(Verification.id, verifIds)));
    }
    // Anak dulu, induk belakangan (aman bila ada FK).
    if (cart?.id) {
      ops.push(db.delete(CartItem).where(eq(CartItem.cartId, cart.id)));
    }
    ops.push(db.delete(Cart).where(eq(Cart.userId, viewer.id)));

    try {
      await db.batch(ops as [any, ...any[]]);
    } catch (e: any) {
      console.error("[profile] Anonimisasi akun gagal:", e?.message);
      return NextResponse.json(
        { error: "Penghapusan akun gagal total; tidak ada data yang diubah. Coba lagi." },
        { status: 500 }
      );
    }

    await db.delete(Session).where(eq(Session.userId, viewer.id)).catch(() => {});
    await db.delete(Account).where(eq(Account.userId, viewer.id)).catch(() => {});
    return NextResponse.json({ success: true, message: "Akun dihapus dan identitas dianonimkan." });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Gagal" }, { status: 500 });
  }
}
