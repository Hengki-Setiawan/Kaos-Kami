import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { isDevOrTest } from "@/lib/envMode";

const Schema = z.object({
  token: z.string().min(1).max(2048),
});

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimitAsync(`verify-turnstile:ip:${ip}`, 30, 60);
    if (rl.isLimited) {
      return NextResponse.json(
        { success: false, error: "Terlalu banyak percobaan. Tunggu sebentar." },
        { status: 429, headers: rateLimitHeaders(rl, 30) }
      );
    }

    const secretKey = process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY;
    if (!secretKey) {
      if (isDevOrTest() && process.env.TURNSTILE_ENFORCE !== "true") {
        return NextResponse.json({
          success: true,
          bypassed: true,
          message: "Turnstile secret belum dikonfigurasi, bypass untuk pengujian lokal.",
        });
      }
      return NextResponse.json(
        { success: false, error: "Verifikasi keamanan Turnstile belum dikonfigurasi di server." },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = Schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: "Token Turnstile wajib disertakan" }, { status: 400 });
    }

    const result = await verifyTurnstileToken(parsed.data.token, ip);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Verifikasi captcha keamanan gagal. Silakan coba lagi.",
          details: result.errorCodes,
        },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Internal error" }, { status: 500 });
  }
}
