import { NextRequest, NextResponse } from "next/server";
import { count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { ApparelCategory, Design, Order, User } from "@/lib/drizzle-schema";
import { getAuthenticatedUser } from "@/lib/security/authGuard";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["ADMIN", "SUPER_ADMIN"].includes(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const [
      [{ totalDesigns = 0 } = { totalDesigns: 0 }],
      byCategoryRows,
      topDesignCreators,
      recentDesigns,
      [{ totalCustomers = 0 } = { totalCustomers: 0 }],
      customerRows,
    ] = await Promise.all([
      db.select({ totalDesigns: count() }).from(Design),
      db
        .select({
          categoryId: Design.categoryId,
          categoryName: ApparelCategory.name,
          n: count(),
        })
        .from(Design)
        .leftJoin(ApparelCategory, eq(Design.categoryId, ApparelCategory.id))
        .groupBy(Design.categoryId, ApparelCategory.name)
        .orderBy(desc(count())),
      db
        .select({
          userId: Design.userId,
          n: count(),
          userName: User.name,
          userPhone: User.phoneNumber,
        })
        .from(Design)
        .leftJoin(User, eq(Design.userId, User.id))
        .groupBy(Design.userId, User.name, User.phoneNumber)
        .orderBy(desc(count()))
        .limit(20),
      db
        .select({
          id: Design.id,
          title: Design.title,
          categoryName: ApparelCategory.name,
          categoryId: Design.categoryId,
          colorName: Design.colorName,
          size: Design.size,
          priceIdr: Design.calculatedPriceIdr,
          status: Design.status,
          userId: Design.userId,
          userName: User.name,
          createdAt: Design.createdAt,
        })
        .from(Design)
        .leftJoin(ApparelCategory, eq(Design.categoryId, ApparelCategory.id))
        .leftJoin(User, eq(Design.userId, User.id))
        .orderBy(desc(Design.createdAt))
        .limit(100),
      db.select({ totalCustomers: count() }).from(User).where(eq(User.role, "CUSTOMER")),
      db
        .select({
          id: User.id,
          name: User.name,
          email: User.email,
          phoneNumber: User.phoneNumber,
          createdAt: User.createdAt,
          orderCount: sql<number>`COALESCE(SUM(CASE WHEN ${Order.status} NOT IN ('PENDING_PAYMENT','CANCELLED','REFUNDED') THEN 1 ELSE 0 END), 0)`,
          totalSpentIdr: sql<number>`COALESCE(SUM(CASE WHEN ${Order.status} NOT IN ('PENDING_PAYMENT','CANCELLED','REFUNDED') THEN ${Order.totalIdr} ELSE 0 END), 0)`,
        })
        .from(User)
        .leftJoin(Order, eq(User.id, Order.userId))
        .where(eq(User.role, "CUSTOMER"))
        .groupBy(User.id, User.name, User.email, User.phoneNumber, User.createdAt)
        .orderBy(desc(sql`COALESCE(SUM(CASE WHEN ${Order.status} NOT IN ('PENDING_PAYMENT','CANCELLED','REFUNDED') THEN ${Order.totalIdr} ELSE 0 END), 0)`), desc(User.createdAt))
        .limit(100),
    ]);

    return NextResponse.json({
      success: true,
      designs: {
        total: Number(totalDesigns || 0),
        byCategory: byCategoryRows.map((c) => ({
          category: c.categoryName || c.categoryId,
          count: Number(c.n || 0),
        })),
        topCreators: topDesignCreators.map((u) => ({
          userId: u.userId || "guest",
          name: u.userName || (u.userId ? `User ${u.userId.slice(0, 8)}` : "Tamu (Tanpa Login)"),
          phone: u.userPhone || "-",
          count: Number(u.n || 0),
        })),
        recent: recentDesigns.map((d) => ({
          id: d.id,
          title: d.title,
          category: d.categoryName || d.categoryId,
          colorName: d.colorName,
          size: d.size,
          priceIdr: d.priceIdr,
          status: d.status,
          creator: d.userName || (d.userId ? `User ${d.userId.slice(0, 8)}` : "Tamu"),
          createdAt: d.createdAt instanceof Date ? d.createdAt.toISOString() : String(d.createdAt),
        })),
      },
      customers: {
        total: Number(totalCustomers || 0),
        list: customerRows.map((c) => ({
          id: c.id,
          name: c.name || "Pelanggan",
          email: c.email || "-",
          phoneNumber: c.phoneNumber || "-",
          orderCount: Number(c.orderCount || 0),
          totalSpentIdr: Number(c.totalSpentIdr || 0),
          createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : String(c.createdAt),
        })),
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Gagal memuat bundel laporan" }, { status: 500 });
  }
}
