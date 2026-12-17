import { NextRequest, NextResponse } from "next/server";

const ALLOWED_ORIGINS = new Set([
  "https://kaoskami.biz.id",
  "https://www.kaoskami.biz.id",
  "https://app.kaoskami.local",
  "https://localhost",
  "capacitor://localhost",
  "capacitor://app.kaoskami.local",
  "http://localhost",
  "http://localhost:3000",
  "http://localhost:3001",
]);

function resolveAllowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const clean = origin.trim().replace(/\/+$/, "");
  if (clean.includes("workers.dev")) return null;
  if (ALLOWED_ORIGINS.has(clean)) return clean;
  return null;
}

function applyCorsHeaders(res: NextResponse, allowedOrigin: string) {
  res.headers.set("Access-Control-Allow-Origin", allowedOrigin);
  res.headers.set("Access-Control-Allow-Credentials", "true");
  res.headers.set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Requested-With, Idempotency-Key, x-email-verification-ticket, Cache-Control, If-None-Match"
  );
  res.headers.set("Vary", "Origin");
  return res;
}

export function middleware(req: NextRequest) {
  const origin = req.headers.get("origin");
  const allowedOrigin = resolveAllowedOrigin(origin);

  if (req.method === "OPTIONS") {
    const preflight = new NextResponse(null, { status: 204 });
    return allowedOrigin ? applyCorsHeaders(preflight, allowedOrigin) : preflight;
  }

  const res = NextResponse.next();
  if (allowedOrigin) {
    applyCorsHeaders(res, allowedOrigin);
  }
  return res;
}

export const config = {
  matcher: ["/api/:path*"],
};
