import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, like } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/lib/db";
import { OrderStatusEvent } from "@/lib/drizzle-schema";
import { withBusyRetry } from "@/lib/dbRetry";
import { getAuthenticatedUser } from "@/lib/security/authGuard";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { verifyOrderCancelToken } from "@/lib/orderCancelToken";

/**
 * POST /api/orders/:id/claim-paid
 * Pembeli menekan "Saya Sudah Bayar" di modal QRIS sebagai sinyal ke Admin
 * jika mutasi otomatis sedang tertunda. TIDAK mengubah status menjadi lunas.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ip = getClientIp(req);
  const rl = await checkRateLimitAsync(`claim-paid:ip:${ip}:order:${id}`, 6, 300);
  if (rl.isLimited) {
    return NextResponse.json(
      { error: "Konfirmasi Anda sudah tercatat. Mohon tunggu pengecekan Admin." },
      { status: 429, headers: rateLimitHeaders(rl, 6) }
    );
  }

  const body = await req.json().catch(() => ({}));
  const cancelToken = typeof body?.cancelToken === "string" ? body.cancelToken : "";

  const order = await withBusyRetry(() =>
    db.query.Order.findFirst({
      where: (t, { eq: eqFn }) => eqFn(t.id, id),
      columns: { id: true, orderNumber: true, userId: true, status: true, totalIdr: true },
    })
  );

  if (!order) {
    return NextResponse.json({ error: "Pesanan tidak ditemukan" }, { status: 404 });
  }

  const tokenValid = verifyOrderCancelToken(order.id, cancelToken);
  if (!tokenValid) {
    const user = await getAuthenticatedUser();
    if (!user || (user.id !== order.userId && !["ADMIN", "SUPER_ADMIN"].includes(user.role))) {
      return NextResponse.json({ error: "Akses tidak diizinkan" }, { status: 403 });
    }
  }

  if (order.status !== "PENDING_PAYMENT") {
    return NextResponse.json({
      ok: true,
      alreadyPaid: order.status !== "CANCELLED",
      status: order.status,
      message: "Status pesanan sudah diperbarui.",
    });
  }

  // Idempotent dalam 5 menit terakhir agar tidak spam event
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
  const recent = await withBusyRetry(() =>
    db
      .select({ id: OrderStatusEvent.id })
      .from(OrderStatusEvent)
      .where(
        and(
          eq(OrderStatusEvent.orderId, order.id),
          like(OrderStatusEvent.note, "%[BUYER_CLAIMED_PAID]%"),
          gte(OrderStatusEvent.createdAt, fiveMinAgo)
        )
      )
      .orderBy(desc(OrderStatusEvent.createdAt))
      .limit(1)
  );

  if (recent.length === 0) {
    await withBusyRetry(() =>
      db.insert(OrderStatusEvent).values({
        id: nanoid(),
        orderId: order.id,
        status: "PENDING_PAYMENT",
        note: `[BUYER_CLAIMED_PAID] Pembeli menyatakan sudah membayar Rp ${order.totalIdr.toLocaleString("id-ID")} — menunggu verifikasi mutasi / acc Admin.`,
      })
    );
  }

  return NextResponse.json({
    ok: true,
    message:
      "Terima kasih! Klaim pembayaran Anda sudah dikirim ke Admin. Pesanan akan otomatis terkonfirmasi dalam hitungan detik atau diverifikasi manual oleh tim kami.",
  });
}
