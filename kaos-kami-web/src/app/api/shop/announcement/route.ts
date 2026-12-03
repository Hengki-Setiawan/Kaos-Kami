import { NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { ShopConfig } from "@/lib/drizzle-schema";

export const dynamic = "force-dynamic";
export const revalidate = 60;

export async function GET() {
  try {
    const rows = await db
      .select({ key: ShopConfig.key, value: ShopConfig.value })
      .from(ShopConfig)
      .where(inArray(ShopConfig.key, ["announcement_text", "announcement_active"]))
      .catch(() => []);

    const map = new Map<string, string>();
    for (const r of rows) {
      if (r?.key !== undefined && r?.value !== undefined) {
        map.set(String(r.key), String(r.value));
      }
    }

    const text = (map.get("announcement_text") || "").trim();
    const active = map.get("announcement_active") !== "false";

    return NextResponse.json(
      { text, active: active && text.length > 0 },
      { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } }
    );
  } catch {
    return NextResponse.json({ text: "", active: false });
  }
}
