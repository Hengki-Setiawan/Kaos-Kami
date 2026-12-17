import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte } from "drizzle-orm";
import { db } from "@/lib/db";
import { Order, Payment, ShopConfig } from "@/lib/drizzle-schema";
import { withBusyRetry } from "@/lib/dbRetry";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { secretsEqual } from "@/lib/timingSafe";
import { parseIndonesianCurrencyAmount } from "@/lib/payments/qrisDynamic";
import { confirmOrderPaid } from "@/lib/payments/confirmOrder";
import { settlePaymentAfterConfirm } from "@/lib/payments/settlement";

/**
 * POST /api/webhooks/qris-mutasi
 * Endpoint listener untuk MacroDroid Android (menangkap notifikasi DANA Bisnis / GoPay Merchant / BCA).
 *
 * Keamanan:
 * - Wajib header `x-mutasi-secret` (atau field JSON `secret`) yang cocok via `secretsEqual`
 *   dengan `ShopConfig.qris_mutasi_secret` atau `process.env.QRIS_MUTASI_SECRET`.
 * - Jika notifikasi bukan pembayaran masuk (tidak ada nominal Rp), balas 200 `{ matched: false }`
 *   agar MacroDroid tidak retry terus-menerus.
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkRateLimitAsync(`webhook-qris-mutasi:ip:${ip}`, 60, 60);
  if (rl.isLimited) {
    return NextResponse.json(
      { error: "Terlalu banyak permintaan." },
      { status: 429, headers: rateLimitHeaders(rl, 60) }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    const raw = await req.json();
    if (raw && typeof raw === "object") body = raw as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
  }

  const providedSecret =
    req.headers.get("x-mutasi-secret")?.trim() ||
    (typeof body.secret === "string" ? body.secret.trim() : "");

  const secretRow = await withBusyRetry(() =>
    db.query.ShopConfig.findFirst({
      where: (t, { eq: eqFn }) => eqFn(t.key, "qris_mutasi_secret"),
    })
  );
  const expectedSecret = (secretRow?.value || process.env.QRIS_MUTASI_SECRET || "").trim();

  if (!expectedSecret || !providedSecret || !secretsEqual(providedSecret, expectedSecret)) {
    return NextResponse.json({ error: "Unauthorized webhook secret." }, { status: 401 });
  }

  const hasNumericAmount =
    typeof body.amount === "number" ||
    (typeof body.amount === "string" && body.amount.trim().length > 0);
  const rawText: string | number = hasNumericAmount
    ? (body.amount as string | number)
    : typeof body.text === "string"
    ? body.text
    : typeof body.message === "string"
    ? body.message
    : typeof body.notification === "string"
    ? body.notification
    : "";

  const amountIdr = parseIndonesianCurrencyAmount(rawText);
  if (!amountIdr) {
    return NextResponse.json({
      ok: true,
      matched: false,
      reason: "NO_AMOUNT_FOUND",
    });
  }

  // Cari order PENDING_PAYMENT QRIS_MANDIRI dalam 48 jam terakhir (hitung dari updatedAt
  // agar pesanan custom yang baru di-ACC setelah >48 jam DESIGN_REVIEW tetap cocok)
  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const candidates = await withBusyRetry(() =>
    db
      .select({
        id: Order.id,
        orderNumber: Order.orderNumber,
        totalIdr: Order.totalIdr,
        status: Order.status,
      })
      .from(Order)
      .innerJoin(Payment, eq(Payment.orderId, Order.id))
      .where(
        and(
          eq(Order.status, "PENDING_PAYMENT"),
          eq(Payment.provider, "QRIS_MANDIRI"),
          eq(Order.totalIdr, amountIdr),
          gte(Order.updatedAt, cutoff)
        )
      )
      .orderBy(desc(Order.updatedAt))
      .limit(2)
  );

  if (candidates.length === 0) {
    return NextResponse.json({
      ok: true,
      matched: false,
      amountIdr,
      reason: "NO_PENDING_ORDER_FOR_AMOUNT",
    });
  }

  if (candidates.length > 1) {
    return NextResponse.json({
      ok: true,
      matched: false,
      amountIdr,
      candidateCount: candidates.length,
      reason: "AMBIGUOUS_MULTIPLE_ORDERS",
    });
  }

  const target = candidates[0];
  if (!target) {
    return NextResponse.json({
      ok: true,
      matched: false,
      amountIdr,
      reason: "NO_PENDING_ORDER_FOR_AMOUNT",
    });
  }
  const appSource = typeof body.app === "string" && body.app.trim() ? body.app.trim() : "QRIS Mandiri";
  const providerRef = `MUTASI-${Date.now()}-${amountIdr}`;

  const confirmRes = await confirmOrderPaid(target.id, {
    paymentCode: `${appSource} (Auto Mutasi)`,
    reference: providerRef,
    via: "MacroDroid Mutasi Listener",
  });

  if (confirmRes !== "confirmed" && confirmRes !== "already") {
    return NextResponse.json(
      { ok: false, error: `Gagal konfirmasi order (${confirmRes})` },
      { status: 409 }
    );
  }

  await settlePaymentAfterConfirm({
    orderId: target.id,
    orderNumber: target.orderNumber,
    amountIdr,
    provider: "QRIS_MANDIRI",
    providerRef,
    method: "QRIS_MUTASI_AUTO",
    rawWebhookPayload: JSON.stringify({
      app: appSource,
      amountIdr,
      text: typeof rawText === "string" ? rawText.slice(0, 300) : String(rawText),
    }),
  });

  return NextResponse.json({
    ok: true,
    matched: true,
    orderId: target.id,
    orderNumber: target.orderNumber,
    amountIdr,
  });
}
