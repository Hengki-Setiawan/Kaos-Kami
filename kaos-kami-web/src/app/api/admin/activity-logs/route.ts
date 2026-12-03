import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { headers } from "next/headers";
import { isDevOrTest } from "@/lib/envMode";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { resolveFreshRole } from "@/lib/security/authGuard";
import { maskPhone } from "@/lib/mask";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const rl = await checkRateLimitAsync(`admin-logs:ip:${getClientIp(req)}`, 30, 60);
    if (rl.isLimited) {
      return NextResponse.json({ error: "Rate limited" }, { status: 429, headers: rateLimitHeaders(rl, 30) });
    }
    let role = "GUEST";
    try {
      const { auth } = await import("@/lib/auth");
      const hdrs = await headers();
      const session = await auth.api.getSession({ headers: hdrs as any });
      role = session?.user?.id
        ? await resolveFreshRole(session.user.id, (session.user as any)?.role)
        : "GUEST";
    } catch {}

    if (role === "GUEST" && isDevOrTest()) {
      const devRole = req.cookies.get("kaos_dev_role")?.value;
      if (devRole && ["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF", "COURIER"].includes(devRole)) {
        role = devRole;
      }
    }

    if (!["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF", "COURIER"].includes(role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const sp = req.nextUrl.searchParams;
    const orderId = sp.get("orderId");
    const parsedLimit = parseInt(sp.get("limit") || "100", 10);
    const limit = Math.min(200, Math.max(10, Number.isFinite(parsedLimit) ? parsedLimit : 100));

    const events = await db.query.OrderStatusEvent.findMany({
      where: orderId ? (t, { eq }) => eq(t.orderId, orderId) : undefined,
      orderBy: (t, { desc }) => [desc(t.createdAt)],
      limit,
      with: {
        order: {
          columns: {
            id: true,
            orderNumber: true,
            totalIdr: true,
            status: true,
            deliveryMethod: true,
          },
          with: {
            user: {
              columns: {
                name: true,
                phoneNumber: true,
              },
            },
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      events: events.map((e) => ({
        id: e.id,
        orderId: e.orderId,
        status: e.status,
        note: e.note,
        actorUserId: e.actorUserId,
        createdAt: e.createdAt,
        order: e.order
          ? {
              id: e.order.id,
              orderNumber: e.order.orderNumber,
              totalIdr: e.order.totalIdr,
              status: e.order.status,
              deliveryMethod: e.order.deliveryMethod,
              userName: e.order.user?.name || "Pelanggan",
              phoneNumber:
                ["ADMIN", "SUPER_ADMIN"].includes(role)
                  ? e.order.user?.phoneNumber || null
                  : maskPhone(e.order.user?.phoneNumber || ""),
            }
          : null,
      })),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Gagal memuat log aktivitas" }, { status: 500 });
  }
}
