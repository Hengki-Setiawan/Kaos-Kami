import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { ShopConfig } from "@/lib/drizzle-schema";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  SHOP_WORKSHOP_ADDRESS,
  SHOP_CONTACT_WHATSAPP,
  SHOP_POSTAL_CODE,
  SHOP_HOURS,
  SHOP_SUPPORT_EMAIL,
} from "@/lib/shop";
import { isDevOrTest } from "@/lib/envMode";
import { resolveFreshRole } from "@/lib/security/authGuard";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

export const dynamic = "force-dynamic";

async function requireAdmin(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkRateLimitAsync(`shop-config:ip:${ip}`, 30, 60);
  if (rl.isLimited) {
    return { error: NextResponse.json({ error: "Rate limited" }, { status: 429, headers: rateLimitHeaders(rl, 30) }) };
  }
  try {
    const { auth } = await import("@/lib/auth");
    const session = await auth.api.getSession({ headers: (await headers()) as any }).catch(() => null);
    const role = session?.user?.id
      ? await resolveFreshRole(session.user.id, (session.user as any)?.role)
      : undefined;
    if (session?.user && role && ["ADMIN", "SUPER_ADMIN"].includes(role)) {
      return { role };
    }
    if (isDevOrTest() && ["ADMIN", "SUPER_ADMIN"].includes(req.cookies.get("kaos_dev_role")?.value || "")) {
      return { role: req.cookies.get("kaos_dev_role")?.value || "ADMIN" };
    }
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  } catch {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
}

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkRateLimitAsync(`shop-config-get:ip:${ip}`, 60, 60);
  if (rl.isLimited) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429, headers: rateLimitHeaders(rl, 60) });
  }
  try {
    const rows = await db.select({ key: ShopConfig.key, value: ShopConfig.value }).from(ShopConfig).catch(() => []);
    const map = new Map<string, string>();
    for (const r of rows) {
      if (r?.key !== undefined && r?.value !== undefined) {
        map.set(String(r.key), String(r.value));
      }
    }

    return NextResponse.json({
      success: true,
      config: {
        shopAddress: map.get("shop_address") || process.env.SHOP_WORKSHOP_ADDRESS || SHOP_WORKSHOP_ADDRESS,
        shopWhatsapp: map.get("shop_whatsapp") || process.env.SHOP_CONTACT_WHATSAPP || SHOP_CONTACT_WHATSAPP,
        shopPostalCode: map.get("shop_postal_code") || process.env.SHOP_POSTAL_CODE || SHOP_POSTAL_CODE,
        shopHours: map.get("shop_hours") || SHOP_HOURS,
        shopSupportEmail: map.get("shop_support_email") || process.env.SHOP_SUPPORT_EMAIL || SHOP_SUPPORT_EMAIL,
        announcementText: map.get("announcement_text") ?? "",
        announcementActive: map.get("announcement_active") || "true",
        maintenanceMode: map.get("maintenance_mode") || "false",
        studio3dEnabled: map.get("studio_3d_enabled") || "true",
        expressSlaEnabled: map.get("express_sla_enabled") || "true",
        flatOuterShippingIdr: map.get("flat_outer_shipping_idr") || "25000",
        maxDesignsPerUser: map.get("max_designs_per_user") || "30",
      },
      sources: {
        shopAddress: map.get("shop_address") ? "database" : "default",
        shopWhatsapp: map.get("shop_whatsapp") ? "database" : "default",
        shopPostalCode: map.get("shop_postal_code") ? "database" : "default",
        shopHours: map.get("shop_hours") ? "database" : "default",
        shopSupportEmail: map.get("shop_support_email") ? "database" : "default",
        announcementText: map.has("announcement_text") ? "database" : "default",
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Gagal memuat konfigurasi toko" }, { status: 500 });
  }
}

const UpdateSchema = z.object({
  shopAddress: z.string().min(5).max(300).optional(),
  shopWhatsapp: z.string().min(8).max(30).optional(),
  shopPostalCode: z.string().min(3).max(10).optional(),
  shopHours: z.string().min(3).max(100).optional(),
  shopSupportEmail: z.string().email().max(100).optional(),
  announcementText: z.string().max(250).optional(),
  announcementActive: z.enum(["true", "false"]).optional(),
  maintenanceMode: z.enum(["true", "false"]).optional(),
  studio3dEnabled: z.enum(["true", "false"]).optional(),
  expressSlaEnabled: z.enum(["true", "false"]).optional(),
  flatOuterShippingIdr: z.string().regex(/^\d{4,7}$/).optional(),
  maxDesignsPerUser: z.string().regex(/^\d{1,3}$/).optional(),
});

export async function POST(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate && gate.error) return gate.error;

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = UpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.errors[0]?.message || "Input tidak valid" }, { status: 400 });
    }

    const {
      shopAddress,
      shopWhatsapp,
      shopPostalCode,
      shopHours,
      shopSupportEmail,
      announcementText,
      announcementActive,
      maintenanceMode,
      studio3dEnabled,
      expressSlaEnabled,
      flatOuterShippingIdr,
      maxDesignsPerUser,
    } = parsed.data;
    const now = new Date();

    const pairs: [string, string | undefined, boolean][] = [
      ["shop_address", shopAddress, false],
      ["shop_whatsapp", shopWhatsapp, false],
      ["shop_postal_code", shopPostalCode, false],
      ["shop_hours", shopHours, false],
      ["shop_support_email", shopSupportEmail, false],
      ["announcement_text", announcementText, true],
      ["announcement_active", announcementActive, false],
      ["maintenance_mode", maintenanceMode, false],
      ["studio_3d_enabled", studio3dEnabled, false],
      ["express_sla_enabled", expressSlaEnabled, false],
      ["flat_outer_shipping_idr", flatOuterShippingIdr, false],
      ["max_designs_per_user", maxDesignsPerUser, false],
    ];

    const upserts = pairs
      .filter(([, val, allowEmpty]) => val !== undefined && (allowEmpty || val.trim().length > 0))
      .map(([key, val]) =>
        db
          .insert(ShopConfig)
          .values({ key, value: val!.trim(), updatedAt: now })
          .onConflictDoUpdate({
            target: ShopConfig.key,
            set: { value: sql`excluded.value`, updatedAt: sql`excluded.updatedAt` },
          })
      );

    if (upserts.length > 0) {
      await db.batch(upserts as [any, ...any[]]);
    }

    return NextResponse.json({ success: true, message: "Konfigurasi profil toko berhasil disimpan ke database Turso!" });
  } catch (err: any) {
    console.error("[ShopConfig POST error]:", err);
    return NextResponse.json({ error: err?.message || "Gagal menyimpan ke database" }, { status: 500 });
  }
}
