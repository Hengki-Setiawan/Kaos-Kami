import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { inArray } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/lib/db";
import { ShopConfig } from "@/lib/drizzle-schema";
import { withBusyRetry } from "@/lib/dbRetry";
import { getAuthenticatedUser } from "@/lib/security/authGuard";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { validateStaticQris } from "@/lib/payments/qrisDynamic";
import { siteUrl } from "@/lib/siteUrl";

const QRIS_KEYS = ["payment_provider_mode", "qris_static_payload", "qris_mutasi_secret"] as const;

async function upsertConfig(key: string, value: string) {
  await withBusyRetry(() =>
    db
      .insert(ShopConfig)
      .values({ key, value })
      .onConflictDoUpdate({
        target: ShopConfig.key,
        set: { value },
      })
  );
}

async function requireAdmin(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkRateLimitAsync(`admin-qris-settings:ip:${ip}`, 30, 60);
  if (rl.isLimited) {
    return {
      error: NextResponse.json(
        { error: "Terlalu banyak permintaan." },
        { status: 429, headers: rateLimitHeaders(rl, 30) }
      ),
    };
  }
  const user = await getAuthenticatedUser();
  if (!user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (!["ADMIN", "SUPER_ADMIN"].includes(user.role)) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { user };
}

export async function GET(req: NextRequest) {
  const gate = await requireAdmin(req);
  if (gate.error) return gate.error;

  const rows = await withBusyRetry(() =>
    db.select().from(ShopConfig).where(inArray(ShopConfig.key, [...QRIS_KEYS]))
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));

  let secret = map.get("qris_mutasi_secret") || "";
  if (!secret) {
    secret = `kk_mutasi_${nanoid(24)}`;
    await upsertConfig("qris_mutasi_secret", secret);
  }

  const staticPayload = map.get("qris_static_payload") || "";
  const validation = staticPayload ? validateStaticQris(staticPayload) : null;
  const modeRaw = (map.get("payment_provider_mode") || "IPAYMU").toUpperCase();
  const paymentProviderMode = modeRaw === "QRIS_MANDIRI" ? "QRIS_MANDIRI" : "IPAYMU";

  return NextResponse.json({
    paymentProviderMode,
    qrisStaticPayload: staticPayload,
    qrisMerchantName: validation && validation.valid ? validation.merchantName || null : null,
    qrisValid: validation ? validation.valid : false,
    qrisMutasiSecret: secret,
    webhookUrl: `${siteUrl()}/api/webhooks/qris-mutasi`,
  });
}

const PostSchema = z.object({
  paymentProviderMode: z.enum(["IPAYMU", "QRIS_MANDIRI"]).optional(),
  qrisStaticPayload: z.string().max(2000).optional(),
  regenerateSecret: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const gate = await requireAdmin(req);
  if (gate.error) return gate.error;

  const parsed = PostSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input pengaturan QRIS tidak valid." }, { status: 400 });
  }

  const { paymentProviderMode, qrisStaticPayload, regenerateSecret } = parsed.data;

  const rows = await withBusyRetry(() =>
    db.select().from(ShopConfig).where(inArray(ShopConfig.key, [...QRIS_KEYS]))
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));

  let finalStatic = map.get("qris_static_payload") || "";
  let merchantName: string | null = null;

  if (qrisStaticPayload !== undefined) {
    const trimmed = qrisStaticPayload.replace(/[\r\n\t]+/g, "").trim();
    if (trimmed === "") {
      finalStatic = "";
      await upsertConfig("qris_static_payload", "");
    } else {
      const check = validateStaticQris(trimmed);
      if (!check.valid) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      finalStatic = check.normalized;
      merchantName = check.merchantName || null;
      await upsertConfig("qris_static_payload", finalStatic);
    }
  } else if (finalStatic) {
    const check = validateStaticQris(finalStatic);
    if (check.valid) merchantName = check.merchantName || null;
  }

  if (paymentProviderMode !== undefined) {
    if (paymentProviderMode === "QRIS_MANDIRI" && !finalStatic) {
      return NextResponse.json(
        {
          error:
            "Tempelkan string QRIS Statis DANA Bisnis / GoPay / BCA yang valid terlebih dahulu sebelum mengaktifkan mode QRIS Mandiri.",
        },
        { status: 400 }
      );
    }
    await upsertConfig("payment_provider_mode", paymentProviderMode);
  }

  let secret = map.get("qris_mutasi_secret") || "";
  if (regenerateSecret || !secret) {
    secret = `kk_mutasi_${nanoid(24)}`;
    await upsertConfig("qris_mutasi_secret", secret);
  }

  return NextResponse.json({
    success: true,
    paymentProviderMode:
      paymentProviderMode ??
      ((map.get("payment_provider_mode") || "IPAYMU").toUpperCase() === "QRIS_MANDIRI"
        ? "QRIS_MANDIRI"
        : "IPAYMU"),
    qrisStaticPayload: finalStatic,
    qrisMerchantName: merchantName,
    qrisValid: Boolean(finalStatic),
    qrisMutasiSecret: secret,
    webhookUrl: `${siteUrl()}/api/webhooks/qris-mutasi`,
  });
}
