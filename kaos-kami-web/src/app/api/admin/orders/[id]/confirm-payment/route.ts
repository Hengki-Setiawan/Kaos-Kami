import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withBusyRetry } from "@/lib/dbRetry";
import { getAuthenticatedUser } from "@/lib/security/authGuard";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { confirmOrderPaid } from "@/lib/payments/confirmOrder";
import { settlePaymentAfterConfirm } from "@/lib/payments/settlement";

/**
 * POST /api/admin/orders/:id/confirm-payment
 * Konfirmasi lunas 1-klik oleh Admin/Owner (fallback manual bila HP MacroDroid offline).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ip = getClientIp(req);
  const rl = await checkRateLimitAsync(`admin-confirm-pay:ip:${ip}`, 30, 60);
  if (rl.isLimited) {
    return NextResponse.json(
      { error: "Rate limited" },
      { status: 429, headers: rateLimitHeaders(rl, 30) }
    );
  }

  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "SUPER_ADMIN"].includes(user.role)) {
    return NextResponse.json({ error: "Forbidden: khusus ADMIN" }, { status: 403 });
  }

  const { id } = await params;
  const order = await withBusyRetry(() =>
    db.query.Order.findFirst({
      where: (t, { eq }) => eq(t.id, id),
      columns: { id: true, orderNumber: true, status: true, totalIdr: true },
      with: { payment: { columns: { provider: true, providerRef: true } } },
    })
  );

  if (!order) {
    return NextResponse.json({ error: "Order tidak ditemukan" }, { status: 404 });
  }
  if (order.status !== "PENDING_PAYMENT") {
    return NextResponse.json(
      { error: `Order berstatus ${order.status}, bukan PENDING_PAYMENT.` },
      { status: 409 }
    );
  }

  const ref = `ADMIN-CONFIRM-${Date.now()}`;
  const confirmRes = await confirmOrderPaid(order.id, {
    paymentCode: "Konfirmasi Manual Admin",
    reference: ref,
    via: `Admin (${user.email || user.id})`,
  });

  if (confirmRes !== "confirmed" && confirmRes !== "already") {
    return NextResponse.json(
      { error: `Gagal konfirmasi lunas (status: ${confirmRes})` },
      { status: 409 }
    );
  }

  await settlePaymentAfterConfirm({
    orderId: order.id,
    orderNumber: order.orderNumber,
    amountIdr: order.totalIdr,
    provider: order.payment?.provider || "QRIS_MANDIRI",
    providerRef: order.payment?.providerRef || ref,
    method: "ADMIN_MANUAL_CONFIRM",
    rawWebhookPayload: JSON.stringify({ confirmedBy: user.id, via: "admin_1click" }),
  });

  return NextResponse.json({
    success: true,
    orderId: order.id,
    orderNumber: order.orderNumber,
    status: "PAYMENT_CONFIRMED",
    message: `Pesanan #${order.orderNumber} berhasil dikonfirmasi LUNAS & masuk antrean produksi.`,
  });
}
