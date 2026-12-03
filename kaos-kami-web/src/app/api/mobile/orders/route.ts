import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { Order } from "@/lib/drizzle-schema";
import { auth } from "@/lib/auth";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

export const dynamic = "force-dynamic";

/**
 * GET /api/mobile/orders
 * Riwayat pesanan nyata dari Turso untuk pengguna login di aplikasi Capacitor
 * (menggantikan ketergantungan localStorage semata saat ganti HP / hapus cache).
 */
export async function GET(req: NextRequest) {
  try {
    const rl = await checkRateLimitAsync(`m-orders:ip:${getClientIp(req)}`, 30, 60);
    if (rl.isLimited) {
      return NextResponse.json({ error: "Terlalu sering." }, { status: 429, headers: rateLimitHeaders(rl, 30) });
    }
    const session = await auth.api.getSession({ headers: req.headers }).catch(() => null);
    const uid = session?.user?.id;
    if (!uid) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rows = await db.query.Order.findMany({
      where: eq(Order.userId, uid),
      orderBy: [desc(Order.createdAt)],
      limit: 30,
      columns: {
        id: true,
        orderNumber: true,
        status: true,
        totalIdr: true,
        deliveryMethod: true,
        trackingNumber: true,
        reviewNote: true,
        createdAt: true,
      },
      with: {
        items: {
          columns: {
            quantity: true,
            snapshotName: true,
            snapshotSize: true,
            snapshotColorName: true,
          },
        },
        payment: {
          columns: {
            method: true,
            status: true,
          },
        },
      },
    });
    return NextResponse.json({ success: true, orders: rows });
  } catch (err: any) {
    console.error("[mobile/orders GET] error:", err?.message);
    return NextResponse.json({ error: "Gagal memuat riwayat pesanan" }, { status: 500 });
  }
}
