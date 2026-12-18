import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/lib/db";
import { Verification } from "@/lib/drizzle-schema";
import { hashOtp } from "@/lib/otp";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

export async function POST(req: NextRequest) {
  try {
    // Zod ketat dulu (audit: non-string bikin .replace crash → 500).
    const parsed = z
      .object({ phoneNumber: z.string().min(9).max(20), code: z.string().regex(/^\d{6}$/) })
      .safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "WA & kode 6 digit wajib" }, { status: 400 });
    const { phoneNumber, code } = parsed.data;
    // I3: kunci kanonis — harus SAMA dengan send-otp agar kode ketemu.
    const { canonicalPhone } = await import("@/lib/phone");
    const clean = canonicalPhone(phoneNumber);
    if (!clean) return NextResponse.json({ error: "WA & kode 6 digit wajib" }, { status: 400 });
    const ip = getClientIp(req);

    // Anti brute-force 6-digit: maks 5x tebak / 5 menit per nomor & per IP.
    const phoneLimit = await checkRateLimitAsync(`otp-verify:phone:${clean}`, 5, 300);
    if (phoneLimit.isLimited) {
      return NextResponse.json(
        { error: `Terlalu banyak percobaan. Tunggu ${phoneLimit.resetSeconds} detik lalu minta kode baru.` },
        { status: 429, headers: rateLimitHeaders(phoneLimit, 5) }
      );
    }
    const ipLimit = await checkRateLimitAsync(`otp-verify:ip:${ip}`, 10, 300);
    if (ipLimit.isLimited) {
      return NextResponse.json(
        { error: "Terlalu banyak percobaan dari jaringan ini." },
        { status: 429, headers: rateLimitHeaders(ipLimit, 10) }
      );
    }

    // Anti-Replay (#6): konsumsi atomik single-use via DELETE ... RETURNING (cegah race condition paralel).
    const consumed = await db
      .delete(Verification)
      .where(
        and(
          eq(Verification.identifier, `otp:${clean}`),
          eq(Verification.value, hashOtp(code)),
          gt(Verification.expiresAt, new Date())
        )
      )
      .returning({ id: Verification.id });
    if (consumed.length === 0) {
      return NextResponse.json({ error: "Kode salah atau kadaluarsa" }, { status: 400 });
    }

    // Bersihkan sisa kode kadaluarsa untuk nomor ini jika ada.
    await db.delete(Verification).where(eq(Verification.identifier, `otp:${clean}`)).catch(() => {});

    // Tandai phone terverifikasi — bisa set User.phoneNumber verified jika ada session, tapi untuk checkout cukup return success
    return NextResponse.json({ success: true, verified: true, phone: clean });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
