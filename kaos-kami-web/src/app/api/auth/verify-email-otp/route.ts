import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/lib/db";
import { Verification } from "@/lib/drizzle-schema";
import { hashOtp } from "@/lib/otp";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

const VerifyEmailOtpSchema = z.object({
  email: z.string().email("Format email tidak valid"),
  code: z.string().regex(/^\d{6}$/, "Kode verifikasi harus 6 digit angka"),
});

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const body = await req.json().catch(() => null);
    const parsed = VerifyEmailOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Data tidak valid" },
        { status: 400 }
      );
    }

    const { email, code } = parsed.data;
    const cleanEmail = email.normalize("NFKC").trim().toLowerCase();

    // Anti brute-force 6-digit: maks 5x percobaan per 5 menit per email & IP
    const emailLimit = await checkRateLimitAsync(`verify-email-otp:target:${cleanEmail}`, 5, 300);
    if (emailLimit.isLimited) {
      return NextResponse.json(
        { error: `Terlalu banyak percobaan salah. Tunggu ${emailLimit.resetSeconds} detik lalu minta kode baru.` },
        { status: 429, headers: rateLimitHeaders(emailLimit, 5) }
      );
    }

    const ipLimit = await checkRateLimitAsync(`verify-email-otp:ip:${ip}`, 10, 300);
    if (ipLimit.isLimited) {
      return NextResponse.json(
        { error: "Terlalu banyak percobaan dari jaringan ini." },
        { status: 429, headers: rateLimitHeaders(ipLimit, 10) }
      );
    }

    // Anti-Replay (#6): konsumsi OTP secara atomik (single-use DELETE ... RETURNING).
    const hashedCode = hashOtp(code);
    const consumed = await db
      .delete(Verification)
      .where(
        and(
          eq(Verification.identifier, `email-otp:${cleanEmail}`),
          eq(Verification.value, hashedCode),
          gt(Verification.expiresAt, new Date())
        )
      )
      .returning({ id: Verification.id });

    if (consumed.length === 0) {
      return NextResponse.json(
        { error: "Kode verifikasi salah atau sudah kadaluarsa. Silakan minta kode baru." },
        { status: 400 }
      );
    }

    // Bersihkan sisa kode kadaluarsa untuk email ini
    await db.delete(Verification).where(eq(Verification.identifier, `email-otp:${cleanEmail}`)).catch(() => {});

    // Buat token sementara CSPRNG (#13) kepemilikan terverifikasi untuk pendaftaran (berlaku 15 menit).
    // Upsert: identifier sudah UNIQUE; dua verifikasi paralel tidak boleh 500.
    const verificationTicket = hashOtp(`verified:${cleanEmail}:${crypto.randomUUID()}`);
    const ticketExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await db
      .insert(Verification)
      .values({
        id: crypto.randomUUID(),
        identifier: `email-verified:${cleanEmail}`,
        value: verificationTicket,
        expiresAt: ticketExpiresAt,
      })
      .onConflictDoUpdate({
        target: Verification.identifier,
        set: { value: verificationTicket, expiresAt: ticketExpiresAt },
      });

    return NextResponse.json({
      success: true,
      verified: true,
      email: cleanEmail,
      verificationTicket,
      message: "Email berhasil diverifikasi!",
    });
  } catch (err: any) {
    console.error("[Verify Email OTP] Error:", err);
    return NextResponse.json({ error: err?.message || "Internal server error" }, { status: 500 });
  }
}
