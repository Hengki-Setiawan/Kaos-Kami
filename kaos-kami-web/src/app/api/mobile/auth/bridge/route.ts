import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/mobile/auth/bridge
 * Handoff Google OAuth dari In-App Browser (Chrome Custom Tabs / SFSafariViewController)
 * ke Capacitor App: tukar sesi HTTPS aktif menjadi Better Auth one-time token (3 menit),
 * lalu arahkan ke deep-link `kaoskami://auth/callback?ott=...`.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: req.headers });
    if (!session?.user?.id) {
      return NextResponse.redirect("kaoskami://auth/callback?error=no_session", 302);
    }
    const ottRes = await auth.api.generateOneTimeToken({ headers: req.headers });
    const token = (ottRes as any)?.token;
    if (!token || typeof token !== "string") {
      return NextResponse.redirect("kaoskami://auth/callback?error=token_failed", 302);
    }
    return NextResponse.redirect(
      `kaoskami://auth/callback?ott=${encodeURIComponent(token)}`,
      302
    );
  } catch {
    return NextResponse.redirect("kaoskami://auth/callback?error=bridge_error", 302);
  }
}
