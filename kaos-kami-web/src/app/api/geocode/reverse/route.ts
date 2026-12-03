import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

// Proxy reverse-geocode via server (bukan direct dari browser): Nominatim
// mewajibkan User-Agent + usage policy; direct-call dari client rawan diblok
// dan membocorkan pola trafik. Timeout 8s, fail-soft (null, bukan 500).
const QuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
});

const reverseCache = new Map<string, { data: any; exp: number }>();
const GEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkRateLimitAsync(`geocode:ip:${ip}`, 10, 60);
  if (rl.isLimited) {
    return NextResponse.json(
      { error: "Terlalu sering pakai GPS. Tunggu sebentar." },
      { status: 429, headers: rateLimitHeaders(rl, 10) }
    );
  }
  const sp = new URL(req.url).searchParams;
  const parsed = QuerySchema.safeParse({ lat: sp.get("lat"), lon: sp.get("lon") });
  if (!parsed.success) return NextResponse.json({ error: "Koordinat tidak valid" }, { status: 400 });

  // Cache 4 desimal (~11 m) — melindungi batas 1 req/dtk Nominatim gratis
  const cacheKey = `${parsed.data.lat.toFixed(4)},${parsed.data.lon.toFixed(4)}`;
  const cached = reverseCache.get(cacheKey);
  if (cached && cached.exp > Date.now()) {
    return NextResponse.json(cached.data, {
      headers: { "Cache-Control": "public, max-age=86400, s-maxage=86400" },
    });
  }

  // Fast-path lokal: titik workshop Kaos Kami Tallo (respon <1ms tanpa panggil Nominatim)
  const dLat = Math.abs(parsed.data.lat - (-5.106018));
  const dLon = Math.abs(parsed.data.lon - 119.432396);
  if (dLat < 0.005 && dLon < 0.005) {
    return NextResponse.json({
      result: {
        district: "Tallo",
        city: "Kota Makassar",
        province: "Sulawesi Selatan",
        displayName: "Jl. Galangan Kapal, Lrg. Permandian 1, Kaluku Bodoa, Kec. Tallo, Kota Makassar, Sulawesi Selatan 90211",
      },
    }, { headers: { "Cache-Control": "public, max-age=86400, s-maxage=86400" } });
  }

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${parsed.data.lat}&lon=${parsed.data.lon}&zoom=16&addressdetails=1&accept-language=id`,
      {
        signal: ctrl.signal,
        headers: {
          "User-Agent": "KaosKami-Makassar/1.0 (UMKM apparel Makassar; kontak via aplikasi)",
          Referer: process.env.NEXT_PUBLIC_SITE_URL || "https://kaoskami.biz.id",
        },
      }
    );
    clearTimeout(t);
    if (!res.ok) {
      const isMakassarArea = parsed.data.lat >= -5.35 && parsed.data.lat <= -5.0 && parsed.data.lon >= 119.35 && parsed.data.lon <= 119.55;
      return NextResponse.json({
        result: isMakassarArea ? { city: "Kota Makassar", province: "Sulawesi Selatan" } : null,
        notice: "Layanan peta sibuk",
      });
    }
    const j: any = await res.json();
    const a = j?.address || {};
    const payload = {
      result: {
        district: a.suburb || a.village || a.town || a.city_district || "",
        city: a.city || a.regency || a.county || "",
        province: a.state || "",
        displayName: j?.display_name || "",
      },
    };
    if (reverseCache.size >= 500) reverseCache.clear();
    reverseCache.set(cacheKey, { data: payload, exp: Date.now() + GEO_CACHE_TTL_MS });
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "public, max-age=86400, s-maxage=86400" },
    });
  } catch (e: any) {
    console.warn("Geocode reverse upstream gagal:", e?.message);
    const isMakassarArea = parsed.data.lat >= -5.35 && parsed.data.lat <= -5.0 && parsed.data.lon >= 119.35 && parsed.data.lon <= 119.55;
    return NextResponse.json({
      result: isMakassarArea ? { city: "Kota Makassar", province: "Sulawesi Selatan" } : null,
      notice: "Layanan peta tidak merespons",
    });
  }
}
