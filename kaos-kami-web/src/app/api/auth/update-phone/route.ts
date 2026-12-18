import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, gt } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { User, Verification } from "@/lib/drizzle-schema";
import { normalizePhoneId } from "@/lib/phone";
import { hashOtp } from "@/lib/otp";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

const Schema = z.object({
  phoneNumber: z.string().min(9).max(20),
  otpCode: z.string().regex(/^\d{6}$/, "Kode OTP 6 digit wajib").optional(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: req.headers });
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const parsed = Schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Nomor WhatsApp tidak valid" }, { status: 400 });
    }

    const clean = normalizePhoneId(parsed.data.phoneNumber);
    if (clean.length < 9 || clean.length > 16) {
      return NextResponse.json({ error: "Format nomor WhatsApp tidak valid" }, { status: 400 });
    }
    const ip = getClientIp(req);
    const rl = await checkRateLimitAsync(`update-phone:ip:${ip}`, 10, 300);
    if (rl.isLimited) {
      return NextResponse.json({ error: "Terlalu sering. Tunggu sebentar." }, { status: 429, headers: rateLimitHeaders(rl, 10) });
    }

    const { canonicalPhone } = await import("@/lib/phone");
    const canonNew = canonicalPhone(clean);
    const rlPhone = await checkRateLimitAsync(`otp-verify:phone:${canonNew}`, 5, 300);
    if (rlPhone.isLimited) {
      return NextResponse.json({ error: "Terlalu banyak percobaan OTP." }, { status: 429, headers: rateLimitHeaders(rlPhone, 5) });
    }

    const current = await db.query.User.findFirst({
      where: (t, { eq }) => eq(t.id, session.user.id),
      columns: { id: true, phoneNumber: true, phoneVerified: true },
    });

    const hasExistingPhone = Boolean(current?.phoneNumber && current.phoneNumber.trim().length > 0);
    const canonOld = current?.phoneNumber ? canonicalPhone(current.phoneNumber) : "";
    const isChangingNumber = hasExistingPhone && canonOld !== canonNew;

    // A3: Jika akun SUDAH memiliki nomor dan nomor diganti, WAJIB menyertakan kode OTP milik nomor BARU.
    // Jika akun BELUM memiliki nomor telepon, jangan pernah warisi phoneVerified=true tanpa OTP.
    if (isChangingNumber && !parsed.data.otpCode) {
      return NextResponse.json(
        { error: "Perubahan nomor WhatsApp terdaftar wajib diverifikasi dengan kode OTP ke nomor baru." },
        { status: 401 }
      );
    }

    let isVerified = Boolean(hasExistingPhone && !isChangingNumber && current?.phoneVerified);

    if (parsed.data.otpCode) {
      const consumed = await db
        .delete(Verification)
        .where(
          and(
            eq(Verification.identifier, `otp:${canonNew}`),
            eq(Verification.value, hashOtp(parsed.data.otpCode!)),
            gt(Verification.expiresAt, new Date())
          )
        )
        .returning({ id: Verification.id });
      if (consumed.length === 0) {
        return NextResponse.json({ error: "Kode OTP salah atau kadaluarsa. Minta kode ke nomor BARU dulu." }, { status: 401 });
      }
      await db.delete(Verification).where(eq(Verification.identifier, `otp:${canonNew}`)).catch(() => {});
      isVerified = true;
    }

    // Cek apakah nomor sudah dipakai user lain (kanonis 08/62/+62)
    const alt62 = clean.replace(/^0/, "62");
    const existing = await db.query.User.findFirst({
      where: (t, { and, or, eq, ne }) =>
        and(
          or(eq(t.phoneNumber, clean), eq(t.phoneNumber, alt62), eq(t.phoneNumber, canonNew)),
          ne(t.id, session.user.id)
        ),
    });

    if (existing) {
      return NextResponse.json(
        { error: "Nomor WhatsApp ini sudah digunakan oleh akun lain." },
        { status: 409 }
      );
    }

    await db
      .update(User)
      .set({
        phoneNumber: clean,
        phoneVerified: isVerified,
        updatedAt: new Date(),
      })
      .where(eq(User.id, session.user.id));

    return NextResponse.json({
      success: true,
      phoneNumber: clean,
      phoneVerified: isVerified,
      message: isVerified
        ? "Nomor WhatsApp berhasil diverifikasi dan disimpan."
        : "Nomor WhatsApp disimpan (menunggu verifikasi OTP saat checkout).",
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Internal error" }, { status: 500 });
  }
}
