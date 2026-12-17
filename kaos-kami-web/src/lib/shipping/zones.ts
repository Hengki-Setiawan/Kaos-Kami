import { asc, eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { ExpeditionZone, ShopConfig } from "@/lib/drizzle-schema";

export interface ZoneQuote {
  id: string;
  city: string;
  province: string;
  courier: string;
  service: string;
  costIdr: number;
  etdLabel: string;
}

// Fallback aman bila tabel kosong / kota tidak ada di master 514 kota (SSOT flat Rp 25.000).
export const DEFAULT_EXPEDITION_COST_IDR = 25000;

function toQuote(z: typeof ExpeditionZone.$inferSelect): ZoneQuote {
  return {
    id: z.id,
    city: z.city,
    province: z.province,
    courier: z.courier,
    service: z.service,
    costIdr: z.costIdr,
    etdLabel: z.etdLabel,
  };
}

export async function listActiveZones(): Promise<ZoneQuote[]> {
  const rows = await db
    .select()
    .from(ExpeditionZone)
    .where(eq(ExpeditionZone.isActive, true))
    .orderBy(asc(ExpeditionZone.sortOrder), asc(ExpeditionZone.city));
  return rows.map(toQuote);
}

/** Quote per kota (cocok substring, case-insensitive ASCII). Fallback: zona default. */
export async function quoteZones(city?: string): Promise<ZoneQuote[]> {
  const q = (city || "").trim().replace(/[%_]/g, "");
  if (q.length >= 2) {
    const rows = await db
      .select()
      .from(ExpeditionZone)
      .where(like(ExpeditionZone.city, `%${q}%`))
      .orderBy(asc(ExpeditionZone.sortOrder), asc(ExpeditionZone.costIdr));
    const active = rows.filter((r) => r.isActive);
    if (active.length > 0) return active.map(toQuote);
  }
  return listActiveZones();
}

export interface ResolvedExpedition {
  costIdr: number;
  zone: ZoneQuote | null;
}

/**
 * Resolve ongkir ekspedisi 100% SERVER-SIDE (jangan percaya harga client).
 * Prioritas: zoneId valid+aktif → cocok kota PERSIS (case-insensitive) →
 * zona default → flat. Substring HANYA untuk tampilan daftar, BUKAN harga
 * (audit: "a" cocok puluhan zona lalu ambil termurah = undercharge Papua).
 */
export async function resolveExpeditionCost(opts: {
  zoneId?: string;
  city?: string;
}): Promise<ResolvedExpedition> {
  if (opts.zoneId) {
    const [z] = await db
      .select()
      .from(ExpeditionZone)
      .where(eq(ExpeditionZone.id, opts.zoneId));
    if (z && z.isActive) return { costIdr: z.costIdr, zone: toQuote(z) };
  }
  const q = (opts.city || "").trim().toLowerCase();
  if (q.length >= 3) {
    const rows = await db
      .select()
      .from(ExpeditionZone)
      .where(eq(ExpeditionZone.isActive, true))
      .orderBy(asc(ExpeditionZone.sortOrder), asc(ExpeditionZone.city));
    // Cocok persis dulu (nama kota sama), lalu awalan — bukan substring bebas.
    const exact =
      rows.find((r) => r.city.trim().toLowerCase() === q) ||
      rows.find((r) => r.city.trim().toLowerCase().startsWith(q) || q.startsWith(r.city.trim().toLowerCase()));
    if (exact && exact.id !== "zone_default_lainnya") {
      return { costIdr: exact.costIdr, zone: toQuote(exact) };
    }
  }
  const zones = await listActiveZones();
  const fallback = zones.find((z) => z.id === "zone_default_lainnya") || zones[0];
  if (fallback) return { costIdr: fallback.costIdr, zone: fallback };
  try {
    const [cfg] = await db
      .select({ value: ShopConfig.value })
      .from(ShopConfig)
      .where(eq(ShopConfig.key, "flat_outer_shipping_idr"))
      .limit(1);
    const customFallback = Number(cfg?.value);
    if (Number.isFinite(customFallback) && customFallback >= 5000) {
      return { costIdr: Math.round(customFallback), zone: null };
    }
  } catch {}
  return { costIdr: DEFAULT_EXPEDITION_COST_IDR, zone: null };
}

/**
 * Validasi MURNI (tanpa DB, tanpa efek samping) pilihan ekspedisi untuk
 * deliveryMethod EXPEDITION_MANUAL: minimal satu penanda tujuan wajib ada
 * (kode pos untuk tarif live, atau zoneId/city untuk fallback tabel zona).
 * Dipakai /api/shipping/quote + checkout agar pesan 400-nya konsisten.
 */
export function validateExpeditionSelection(opts: {
  postalCode?: string;
  zoneId?: string;
  city?: string;
}): { ok: boolean; error?: string } {
  const hasPostal = !!(opts.postalCode || "").trim();
  const hasZone = !!(opts.zoneId || "").trim();
  const hasCity = !!(opts.city || "").trim();
  if (!hasPostal && !hasZone && !hasCity) {
    return {
      ok: false,
      error: "Ekspedisi butuh tujuan: isi kode pos (live) atau pilih zona/kota (tabel).",
    };
  }
  return { ok: true };
}

// ------------------------------------------------------------------
// PROVIDER EKSPEDISI MASA DEPAN (v2): colok API ongkir real-time
// (mis. api.co.id Rp5/hit, Biteship, dsb) bila volume order justify.
// Kontrak: terima kota tujuan (+berat gram), kembalikan daftar tarif.
// v1 AKTIF (keputusan owner #20=A): master 514 kota → tabel ExpeditionZone.
// TIDAK ada provider pihak ketiga terdaftar (AgenWebsite dicabut total).
// Lihat RUNBOOK §10.
// ------------------------------------------------------------------
export interface ExpeditionRate {
  courier: string;
  service: string;
  costIdr: number;
  etdLabel: string;
}

export interface ExpeditionProvider {
  readonly name: string;
  quote(destinationCity: string, weightGrams: number): Promise<ExpeditionRate[]>;
}

export function getExpeditionProvider(): ExpeditionProvider | null {
  // Belum ada provider terdaftar (butuh API key owner). v1 = tabel milik sendiri.
  return null;
}
