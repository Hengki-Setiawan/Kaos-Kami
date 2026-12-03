import { and, eq, gte, inArray, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { Order, ShopConfig } from "@/lib/drizzle-schema";
import { withBusyRetry } from "@/lib/dbRetry";
import { allocateSequentialUniqueCode, generateDynamicQris } from "./qrisDynamic";

export interface QrisMandiriConfig {
  active: boolean;
  staticPayload: string;
}

/**
 * Membaca konfigurasi mode pembayaran aktif dari Turso ShopConfig.
 */
export async function getQrisMandiriConfig(): Promise<QrisMandiriConfig> {
  const rows = await withBusyRetry(() =>
    db
      .select()
      .from(ShopConfig)
      .where(inArray(ShopConfig.key, ["payment_provider_mode", "qris_static_payload"]))
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const mode = (map.get("payment_provider_mode") || "IPAYMU").toUpperCase();
  const staticPayload = (map.get("qris_static_payload") || "").trim();
  return {
    active: mode === "QRIS_MANDIRI" && Boolean(staticPayload),
    staticPayload,
  };
}

/**
 * Mengambil himpunan totalIdr yang sedang dipakai order PENDING_PAYMENT
 * atau order PAYMENT_CONFIRMED 15 menit terakhir agar kode unik tidak bentrok.
 */
export async function getActiveUsedTotals(excludeOrderId?: string): Promise<Set<number>> {
  const fifteenMinAgo = new Date(Date.now() - 15 * 60 * 1000);
  const rows = await withBusyRetry(() =>
    db
      .select({ id: Order.id, totalIdr: Order.totalIdr })
      .from(Order)
      .where(
        or(
          eq(Order.status, "PENDING_PAYMENT"),
          and(eq(Order.status, "PAYMENT_CONFIRMED"), gte(Order.updatedAt, fifteenMinAgo))
        )
      )
  );
  const used = new Set<number>();
  for (const r of rows) {
    if (!excludeOrderId || r.id !== excludeOrderId) {
      used.add(r.totalIdr);
    }
  }
  return used;
}

/**
 * Menerbitkan Dynamic QRIS Mandiri untuk order yang sudah ada (request-payment / repay).
 * Idempoten terhadap diskon kode unik: jika order sudah punya `[UNIQUE_DISC:X]`,
 * nominal tidak dipotong ulang.
 */
export async function issueQrisMandiriForExistingOrder(
  order: {
    id: string;
    orderNumber: string;
    totalIdr: number;
    discountIdr?: number | null;
    notes?: string | null;
  },
  staticPayload: string
): Promise<{
  qrString: string;
  reference: string;
  expiredAt: string;
  amountIdr: number;
  uniqueCodeDiscountIdr: number;
}> {
  const existingMatch = order.notes?.match(/\[UNIQUE_DISC:(\d+)\]/);
  let uniqueCodeDiscountIdr = existingMatch ? Number(existingMatch[1]) : 0;
  let finalTotalIdr = order.totalIdr;

  if (!existingMatch) {
    const usedTotals = await getActiveUsedTotals(order.id);
    const allocated = allocateSequentialUniqueCode(order.totalIdr, usedTotals, 500, 1000);
    if (allocated && allocated > 0) {
      uniqueCodeDiscountIdr = allocated;
      finalTotalIdr = order.totalIdr - allocated;
      const nextNotes = [order.notes || null, `[UNIQUE_DISC:${allocated}]`]
        .filter(Boolean)
        .join(" | ");
      await withBusyRetry(() =>
        db
          .update(Order)
          .set({
            totalIdr: finalTotalIdr,
            discountIdr: (order.discountIdr ?? 0) + allocated,
            notes: nextNotes,
          })
          .where(eq(Order.id, order.id))
      );
    }
  }

  const qrString = generateDynamicQris(staticPayload, finalTotalIdr);
  const reference = `QRIS-MANDIRI-${order.orderNumber}-${Date.now().toString().slice(-4)}`;
  const expiredAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  return {
    qrString,
    reference,
    expiredAt,
    amountIdr: finalTotalIdr,
    uniqueCodeDiscountIdr,
  };
}
