import { and, asc, eq, gte, inArray, like, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { withBusyRetry } from "@/lib/dbRetry";
import { Order, ShopConfig } from "@/lib/drizzle-schema";

export const DEFAULT_CATALOG_STOCK = 25;

export function catalogStockKey(catalogProductId: string, size: string): string {
  return `catstock:${catalogProductId}:${size.trim().toUpperCase()}`;
}

export function parseCatalogSizes(rawSizes?: string | null): string[] {
  if (!rawSizes) return [];
  try {
    const parsed = JSON.parse(rawSizes);
    if (Array.isArray(parsed)) {
      return parsed.map((s) => String(s).trim().toUpperCase()).filter(Boolean);
    }
  } catch {
    return rawSizes
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
  }
  return [];
}

export function extractCatalogSizeStocks(
  catalogProductId: string,
  rawSizes: string | null | undefined,
  stockMap: Map<string, number>
): Record<string, number> {
  const sizes = parseCatalogSizes(rawSizes);
  const out: Record<string, number> = {};
  for (const sz of sizes) {
    const k = catalogStockKey(catalogProductId, sz);
    out[sz] = stockMap.has(k) ? stockMap.get(k)! : DEFAULT_CATALOG_STOCK;
  }
  return out;
}

export function formatCatalogStockMarker(entries: Array<{ cpId: string; size: string; qty: number }>): string {
  return entries
    .filter((e) => e.cpId && e.size && e.qty > 0)
    .map((e) => `[CATSTOCK:${e.cpId}:${e.size.trim().toUpperCase()}:${e.qty}]`)
    .join(" ");
}

export function parseCatalogStockMarkers(courierNotes?: string | null): Array<{ cpId: string; size: string; qty: number }> {
  if (!courierNotes) return [];
  const results: Array<{ cpId: string; size: string; qty: number }> = [];
  const rx = /\[CATSTOCK:([^\]:]+):([^\]:]+):(\d+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(courierNotes)) !== null) {
    const qty = Number(m[3]);
    if (m[1] && m[2] && Number.isFinite(qty) && qty > 0) {
      results.push({ cpId: m[1], size: m[2], qty });
    }
  }
  return results;
}

export function formatCatalogStockOkMarker(entries: Array<{ cpId: string; size: string; qty: number }>): string {
  return entries
    .filter((e) => e.cpId && e.size && e.qty > 0)
    .map((e) => `[CATSTOCK_OK:${e.cpId}:${e.size.trim().toUpperCase()}:${e.qty}]`)
    .join(" ");
}

export function parseCatalogStockOkMarkers(courierNotes?: string | null): Array<{ cpId: string; size: string; qty: number }> {
  if (!courierNotes) return [];
  const results: Array<{ cpId: string; size: string; qty: number }> = [];
  const rx = /\[CATSTOCK_OK:([^\]:]+):([^\]:]+):(\d+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(courierNotes)) !== null) {
    const qty = Number(m[3]);
    if (m[1] && m[2] && Number.isFinite(qty) && qty > 0) {
      results.push({ cpId: m[1], size: m[2], qty });
    }
  }
  return results;
}

/** Muat seluruh stok CatalogProduct tersimpan di ShopConfig (`catstock:*`) dalam 1 query ringan. */
export async function loadAllCatalogStockMap(): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  try {
    if (typeof db?.select !== "function") return map;
    const rows = await db
      .select({ key: ShopConfig.key, value: ShopConfig.value })
      .from(ShopConfig)
      .where(like(ShopConfig.key, "catstock:%"));
    for (const r of rows) {
      const n = Number(r.value);
      if (Number.isFinite(n)) map.set(r.key, Math.max(0, Math.floor(n)));
    }
  } catch {
    // Fail-soft: kembalikan map kosong (fallback DEFAULT_CATALOG_STOCK) bila ShopConfig belum siap.
  }
  return map;
}

export async function getCatalogSizeStock(catalogProductId: string, size: string): Promise<number> {
  try {
    const key = catalogStockKey(catalogProductId, size);
    const row = await db.query.ShopConfig.findFirst({
      where: (t, { eq }) => eq(t.key, key),
      columns: { value: true },
    });
    if (!row) return DEFAULT_CATALOG_STOCK;
    const n = Number(row.value);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : DEFAULT_CATALOG_STOCK;
  } catch {
    return DEFAULT_CATALOG_STOCK;
  }
}

/** Hitung unit CatalogProduct yang sedang menunggu pembayaran dalam 60 menit terakhir (anti-oversell). */
export async function getCatalogInFlightQty(catalogProductId: string, size: string): Promise<number> {
  try {
    if (typeof db?.select !== "function") return 0;
    const cutoff = new Date(Date.now() - 60 * 60 * 1000);
    const markerPrefix = `%[CATSTOCK:${catalogProductId}:${size.trim().toUpperCase()}:%`;
    const rows = await db
      .select({ courierNotes: Order.courierNotes })
      .from(Order)
      .where(
        and(
          inArray(Order.status, ["PENDING_PAYMENT", "DESIGN_REVIEW"]),
          gte(Order.createdAt, cutoff),
          like(Order.courierNotes, markerPrefix)
        )
      );
    let total = 0;
    const normSize = size.trim().toUpperCase();
    for (const r of rows) {
      for (const entry of parseCatalogStockMarkers(r.courierNotes)) {
        if (entry.cpId === catalogProductId && entry.size === normSize) {
          total += entry.qty;
        }
      }
    }
    return total;
  } catch {
    return 0;
  }
}

/** Potong stok CatalogProduct secara kondisional di ShopConfig saat order dikonfirmasi lunas. */
export async function decrementCatalogStock(
  cpId: string,
  size: string,
  qty: number
): Promise<boolean> {
  if (!Number.isFinite(qty) || qty <= 0) return true;
  const key = catalogStockKey(cpId, size);
  return withBusyRetry(async () => {
    // Pastikan baris awal ada (atomic ignore jika sudah ada) agar UPDATE kondisional bisa jalan.
    await db
      .insert(ShopConfig)
      .values({ key, value: String(DEFAULT_CATALOG_STOCK) })
      .onConflictDoNothing({ target: ShopConfig.key })
      .catch(() => {});

    const res = await db
      .update(ShopConfig)
      .set({
        value: sql`CAST(CAST(${ShopConfig.value} AS INTEGER) - ${qty} AS TEXT)`,
        updatedAt: new Date(),
      })
      .where(and(eq(ShopConfig.key, key), sql`CAST(${ShopConfig.value} AS INTEGER) >= ${qty}`));

    return (res.rowsAffected ?? 0) > 0;
  });
}

/** Kembalikan stok CatalogProduct saat order direfund. */
export async function incrementCatalogStock(
  cpId: string,
  size: string,
  qty: number
): Promise<boolean> {
  if (!Number.isFinite(qty) || qty <= 0) return true;
  const key = catalogStockKey(cpId, size);
  return withBusyRetry(async () => {
    await db
      .insert(ShopConfig)
      .values({ key, value: String(DEFAULT_CATALOG_STOCK) })
      .onConflictDoNothing({ target: ShopConfig.key })
      .catch(() => {});

    const res = await db
      .update(ShopConfig)
      .set({
        value: sql`CAST(CAST(${ShopConfig.value} AS INTEGER) + ${qty} AS TEXT)`,
        updatedAt: new Date(),
      })
      .where(eq(ShopConfig.key, key));

    return (res.rowsAffected ?? 0) > 0;
  });
}

/** Set stok eksplisit CatalogProduct per ukuran dari portal admin. */
export async function setCatalogSizeStock(cpId: string, size: string, qty: number): Promise<void> {
  const safeQty = Math.max(0, Math.floor(Number(qty) || 0));
  const key = catalogStockKey(cpId, size);
  await withBusyRetry(() =>
    db
      .insert(ShopConfig)
      .values({ key, value: String(safeQty), updatedAt: new Date() })
      .onConflictDoUpdate({
        target: ShopConfig.key,
        set: { value: String(safeQty), updatedAt: new Date() },
      })
  );
}

/**
 * Tie-breaker antrean in-flight CatalogProduct (kurang lebih 60 menit terakhir)
 * berdasarkan urutan (createdAt ASC, id ASC). Mengembalikan true bila orderId
 * masih masuk kuota availableStock, atau false bila kalah race.
 */
export async function hasWonCatalogInFlightRace(
  catalogProductId: string,
  size: string,
  availableStock: number,
  orderId: string
): Promise<boolean> {
  if (typeof db?.select !== "function") return true;
  const cutoff = new Date(Date.now() - 60 * 60 * 1000);
  const normSize = size.trim().toUpperCase();
  const markerPrefix = `%[CATSTOCK:${catalogProductId}:${normSize}:%`;
  const rows = await db
    .select({ id: Order.id, courierNotes: Order.courierNotes })
    .from(Order)
    .where(
      and(
        inArray(Order.status, ["PENDING_PAYMENT", "DESIGN_REVIEW"]),
        gte(Order.createdAt, cutoff),
        like(Order.courierNotes, markerPrefix)
      )
    )
    .orderBy(asc(Order.createdAt), asc(Order.id));

  let cumulative = 0;
  for (const r of rows) {
    for (const entry of parseCatalogStockMarkers(r.courierNotes)) {
      if (entry.cpId === catalogProductId && entry.size === normSize) {
        cumulative += entry.qty;
      }
    }
    if (r.id === orderId) {
      return cumulative <= availableStock;
    }
  }
  return true;
}
