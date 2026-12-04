import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ShopConfig } from "@/lib/drizzle-schema";
import { inArray, sql } from "drizzle-orm";
import { validateStaticQris } from "@/lib/payments/qrisDynamic";
import { isDevOrTest } from "@/lib/envMode";
import { resolveFreshRole } from "@/lib/security/authGuard";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

export const dynamic = "force-dynamic";

export interface ServiceHealth {
  id: string;
  name: string;
  category: "DATABASE" | "STORAGE" | "WHATSAPP" | "EMAIL" | "PAYMENT" | "SHIPPING";
  status: "CONNECTED" | "DEGRADED" | "ERROR" | "STANDBY";
  latencyMs?: number;
  detail: string;
}

export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimitAsync(`admin-health:ip:${ip}`, 15, 60);
    if (rl.isLimited) {
      return NextResponse.json({ error: "Rate limited" }, { status: 429, headers: rateLimitHeaders(rl, 15) });
    }
    const hdrs = await headers();
    const session = await auth.api.getSession({ headers: hdrs as any }).catch(() => null);
    const role = session?.user?.id
      ? await resolveFreshRole(session.user.id, (session.user as any)?.role)
      : undefined;
    const isAdminSession = Boolean(session?.user && role && ["ADMIN", "SUPER_ADMIN"].includes(role));
    const hasDevAdminRole =
      isDevOrTest() && ["ADMIN", "SUPER_ADMIN"].includes(req.cookies.get("kaos_dev_role")?.value || "");
    if (!isAdminSession && !hasDevAdminRole) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const services: ServiceHealth[] = [];

    // 1. Turso libSQL Edge Database
    const dbStart = performance.now();
    try {
      await db.run(sql`SELECT 1`);
      const dbLatency = Math.round(performance.now() - dbStart);
      services.push({
        id: "turso-db",
        name: "Turso libSQL Edge Database",
        category: "DATABASE",
        status: "CONNECTED",
        latencyMs: dbLatency,
        detail: `Koneksi libSQL HTTP aktif (${dbLatency}ms latency).`,
      });
    } catch (err: any) {
      services.push({
        id: "turso-db",
        name: "Turso libSQL Edge Database",
        category: "DATABASE",
        status: "ERROR",
        detail: `Gagal query: ${err?.message || "Koneksi terputus"}`,
      });
    }

    // 2. Cloudflare R2 Object Storage
    const r2Bucket = process.env.R2_BUCKET_NAME || "kaos-kami-assets";
    const r2HasApi = Boolean(process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID);
    const r2HasPublic = Boolean(process.env.R2_PUBLIC_URL);
    const r2Status: ServiceHealth["status"] =
      r2HasApi && r2HasPublic ? "CONNECTED" : r2HasApi || r2HasPublic ? "DEGRADED" : "STANDBY";
    services.push({
      id: "cloudflare-r2",
      name: "Cloudflare R2 Object Storage",
      category: "STORAGE",
      status: r2Status,
      detail:
        r2Status === "CONNECTED"
          ? `Bucket ${r2Bucket} siap (API token & R2_PUBLIC_URL terkonfigurasi).`
          : r2Status === "DEGRADED"
            ? "Konfigurasi R2 parsial: pastikan CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, dan R2_PUBLIC_URL lengkap."
            : "Kredensial R2 belum terkonfigurasi.",
    });

    // 3. Fonnte WhatsApp Gateway
    const fonnteToken = process.env.FONNTE_TOKEN || "";
    if (fonnteToken) {
      const waStart = performance.now();
      try {
        const res = await fetch("https://api.fonnte.com/device", {
          method: "POST",
          headers: { Authorization: fonnteToken },
          signal: AbortSignal.timeout(4000),
        });

        const waLatency = Math.round(performance.now() - waStart);
        if (res.ok) {
          const body = await res.json().catch(() => null);
          const isConnected = body?.device_status === "connect" || body?.status === true;
          services.push({
            id: "fonnte-wa",
            name: "Fonnte WhatsApp Gateway",
            category: "WHATSAPP",
            status: isConnected ? "CONNECTED" : "DEGRADED",
            latencyMs: waLatency,
            detail: isConnected
              ? `Perangkat WhatsApp terhubung (${waLatency}ms). Siap kirim OTP & notif.`
              : `Token terpasang namun status device: ${body?.device_status || "disconnected/standby"}.`,
          });
        } else {
          services.push({
            id: "fonnte-wa",
            name: "Fonnte WhatsApp Gateway",
            category: "WHATSAPP",
            status: res.status === 401 || res.status === 403 ? "ERROR" : "DEGRADED",
            latencyMs: waLatency,
            detail: `Fonnte API HTTP ${res.status} — cek token atau status perangkat.`,
          });
        }
      } catch (err: any) {
        services.push({
          id: "fonnte-wa",
          name: "Fonnte WhatsApp Gateway",
          category: "WHATSAPP",
          status: "DEGRADED",
          detail: `Koneksi Fonnte timeout/gagal (${err?.message || "network error"}), fail-safe wa.me manual aktif.`,
        });
      }
    } else {
      services.push({
        id: "fonnte-wa",
        name: "Fonnte WhatsApp Gateway",
        category: "WHATSAPP",
        status: "STANDBY",
        detail: "Token FONNTE_TOKEN belum diisi, fail-safe wa.me manual aktif.",
      });
    }

    // 4. Resend / SMTP Email Transaksional
    const resendKey = process.env.RESEND_API_KEY || "";
    services.push({
      id: "resend-email",
      name: "Resend Email Transaksional",
      category: "EMAIL",
      status: resendKey ? "CONNECTED" : "STANDBY",
      detail: resendKey
        ? "API Key aktif untuk pengiriman bukti invoice via email."
        : "Email opsional: notifikasi utama berjalan via WhatsApp.",
    });

    // 5. Sistem Pembayaran Aktif (QRIS Dinamis Mandiri / Legacy iPaymu)
    try {
      const payRows = await db
        .select()
        .from(ShopConfig)
        .where(inArray(ShopConfig.key, ["payment_provider_mode", "qris_static_payload", "qris_mutasi_secret"]));
      const payMap = new Map(payRows.map((r) => [r.key, r.value]));
      const activeMode = (payMap.get("payment_provider_mode") || "IPAYMU").toUpperCase();
      const staticPayload = (payMap.get("qris_static_payload") || "").trim();
      const mutasiSecret = (payMap.get("qris_mutasi_secret") || process.env.QRIS_MUTASI_SECRET || "").trim();

      if (activeMode === "QRIS_MANDIRI") {
        const qrisCheck = staticPayload ? validateStaticQris(staticPayload) : null;
        const payloadOk = Boolean(qrisCheck && qrisCheck.valid);
        const merchantName = qrisCheck && qrisCheck.valid ? qrisCheck.merchantName : undefined;
        const secretOk = Boolean(mutasiSecret);
        services.push({
          id: "payment-gateway",
          name: "QRIS Dinamis Mandiri (0% Fee)",
          category: "PAYMENT",
          status: payloadOk && secretOk ? "CONNECTED" : payloadOk ? "DEGRADED" : "ERROR",
          detail: payloadOk && secretOk
            ? `QRIS Dinamis Mandiri aktif (${merchantName || "Merchant"}) · Auto-mutasi webhook siap.`
            : payloadOk
              ? "QRIS statis valid, namun qris_mutasi_secret webhook belum terpasang."
              : "Payload QRIS statis Mandiri belum diisi atau tidak valid di Pengaturan Admin.",
        });
      } else {
        const ipaymuVa = process.env.IPAYMU_VA || "";
        const ipaymuKey = process.env.IPAYMU_API_KEY || "";
        const isIpaymuConfigured = Boolean(ipaymuVa && ipaymuKey);
        const ipaymuEnv = (process.env.IPAYMU_ENV || "development").trim();
        services.push({
          id: "payment-gateway",
          name: "Payment Gateway (iPaymu Legacy)",
          category: "PAYMENT",
          status: isIpaymuConfigured ? "CONNECTED" : "STANDBY",
          detail: isIpaymuConfigured
            ? `Mode iPaymu aktif (${ipaymuEnv === "production" ? "production" : "sandbox/development"}).`
            : "Kredensial iPaymu belum dikonfigurasi.",
        });
      }
    } catch {
      services.push({
        id: "payment-gateway",
        name: "Sistem Pembayaran (QRIS)",
        category: "PAYMENT",
        status: "DEGRADED",
        detail: "Gagal membaca konfigurasi ShopConfig pembayaran.",
      });
    }

    // 6. Master Logistik 514 Kota & Kabupaten (5 Ekspedisi: Lion, SiCepat, Pos, JNE, J&T)
    services.push({
      id: "shipping-api",
      name: "Master Logistik 514 Kota & Kurir",
      category: "SHIPPING",
      status: "CONNECTED",
      detail: "Database mandiri 5 ekspedisi nasional aktif (offline-first, zero-rate-limit).",
    });

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      services,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Gagal memeriksa kesehatan sistem" },
      { status: 500 }
    );
  }
}
