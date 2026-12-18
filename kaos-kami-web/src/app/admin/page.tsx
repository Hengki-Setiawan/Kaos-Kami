import React from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { count, desc, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { Design, Order, ProductionTask, ProductVariant, User } from "@/lib/drizzle-schema";
import {
  AlertTriangle,
  ArrowRight,
  Layers,
  Palette,
  Printer,
  ShoppingBag,
  Sparkles,
  Tag,
  TrendingUp,
  Users,
} from "lucide-react";

export const revalidate = 0;
export const dynamic = "force-dynamic";

const ORDER_STATUS_LABEL: Record<string, string> = {
  PENDING_PAYMENT: "Menunggu Bayar",
  DESIGN_REVIEW: "Perlu Review",
  PAYMENT_CONFIRMED: "Lunas",
  IN_PRODUCTION: "Produksi",
  READY_TO_SHIP: "Siap Kirim",
  SHIPPED: "Di Jalan",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
  REFUNDED: "Refund",
};

export default async function AdminHomeOverviewPage() {
  try {
    const session = await auth.api.getSession({ headers: (await headers()) as any });
    const userRole = ((session?.user as any)?.role || "ADMIN").toUpperCase();
    if (userRole === "PRODUCTION_STAFF") redirect("/admin/production");
    if (userRole === "COURIER") redirect("/admin/deliveries");
  } catch (err: any) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT") || err?.message === "NEXT_REDIRECT") throw err;
  }

  const [
    orderAggRows,
    productionAggRows,
    designAggRows,
    userAggRows,
    recentOrders,
    lowStockVariants,
  ] = await Promise.all([
    db
      .select({
        totalOrders: count(),
        paidRevenue: sql<number>`COALESCE(SUM(CASE WHEN ${Order.status} NOT IN ('PENDING_PAYMENT','CANCELLED','REFUNDED','REJECTED') THEN ${Order.totalIdr} ELSE 0 END), 0)`,
        pendingPayment: sql<number>`COALESCE(SUM(CASE WHEN ${Order.status} = 'PENDING_PAYMENT' THEN 1 ELSE 0 END), 0)`,
        needsReview: sql<number>`COALESCE(SUM(CASE WHEN ${Order.status} = 'DESIGN_REVIEW' THEN 1 ELSE 0 END), 0)`,
      })
      .from(Order),
    db
      .select({ n: count() })
      .from(ProductionTask)
      .where(inArray(ProductionTask.stage, ["DESIGN_PREP", "SCREEN_PRINT_SETUP", "PRINTING", "PRESSING", "QUALITY_CHECK"])),
    db.select({ n: count() }).from(Design),
    db.select({ n: count() }).from(User),
    db.query.Order.findMany({
      orderBy: (t, { desc: d }) => d(t.createdAt),
      limit: 6,
      columns: {
        id: true,
        orderNumber: true,
        status: true,
        totalIdr: true,
        createdAt: true,
      },
      with: {
        user: { columns: { name: true } },
        shippingAddress: { columns: { recipientName: true } },
      },
    }),
    db.query.ProductVariant.findMany({
      where: (t, { lte, and, eq }) => and(lte(t.stockQty, 5), eq(t.isActive, true)),
      limit: 5,
      with: { category: { columns: { name: true } } },
    }),
  ]);

  const orderAgg = orderAggRows[0] ?? { totalOrders: 0, paidRevenue: 0, pendingPayment: 0, needsReview: 0 };
  const activePrintCount = Number(productionAggRows[0]?.n || 0);
  const totalDesigns = Number(designAggRows[0]?.n || 0);
  const totalUsers = Number(userAggRows[0]?.n || 0);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto font-sans text-xs">
      {/* Header Tenang */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border-subtle">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text-primary">
            Ringkasan Toko
          </h1>
          <p className="text-text-muted text-xs mt-0.5">
            Pantau penjualan, antrean sablon, stok kaos, dan desain pengguna dalam satu layar.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/orders"
            className="px-3.5 py-2 rounded-xl bg-brand-accent text-white font-semibold text-xs flex items-center gap-1.5 hover:opacity-95 transition-opacity"
          >
            <span>Lihat Pesanan</span>
            <ArrowRight size={13} />
          </Link>
        </div>
      </div>

      {/* 4 Kartu KPI Utama (Calm UI) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Link
          href="/admin/laporan"
          className="p-4 rounded-2xl bg-white dark:bg-surface border border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25 shadow-xs transition-colors space-y-2"
        >
          <div className="flex items-center justify-between text-text-muted">
            <span className="font-medium">Omzet Terkonfirmasi</span>
            <TrendingUp size={15} className="text-emerald-500" />
          </div>
          <p className="text-xl font-bold text-text-primary tabular-nums">
            Rp {Number(orderAgg.paidRevenue || 0).toLocaleString("id-ID")}
          </p>
          <p className="text-[11px] text-text-muted">Dari {Number(orderAgg.totalOrders || 0)} total pesanan</p>
        </Link>

        <Link
          href="/admin/orders"
          className="p-4 rounded-2xl bg-white dark:bg-surface border border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25 shadow-xs transition-colors space-y-2"
        >
          <div className="flex items-center justify-between text-text-muted">
            <span className="font-medium">Perlu Tindakan</span>
            <ShoppingBag size={15} className="text-amber-500" />
          </div>
          <p className="text-xl font-bold text-text-primary tabular-nums">
            {Number(orderAgg.needsReview || 0) + Number(orderAgg.pendingPayment || 0)} Pesanan
          </p>
          <p className="text-[11px] text-text-muted">
            {Number(orderAgg.needsReview || 0)} review desain · {Number(orderAgg.pendingPayment || 0)} belum bayar
          </p>
        </Link>

        <Link
          href="/admin/production"
          className="p-4 rounded-2xl bg-white dark:bg-surface border border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25 shadow-xs transition-colors space-y-2"
        >
          <div className="flex items-center justify-between text-text-muted">
            <span className="font-medium">Antrean Sablon DTF</span>
            <Layers size={15} className="text-brand-accent" />
          </div>
          <p className="text-xl font-bold text-text-primary tabular-nums">
            {activePrintCount} Tugas
          </p>
          <p className="text-[11px] text-text-muted">Siap masuk Gang Sheet & Press</p>
        </Link>

        <Link
          href="/admin/designs"
          className="p-4 rounded-2xl bg-white dark:bg-surface border border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25 shadow-xs transition-colors space-y-2"
        >
          <div className="flex items-center justify-between text-text-muted">
            <span className="font-medium">Desain & Pelanggan</span>
            <Palette size={15} className="text-sky-500" />
          </div>
          <p className="text-xl font-bold text-text-primary tabular-nums">
            {totalDesigns} Desain
          </p>
          <p className="text-[11px] text-text-muted">{totalUsers} akun terdaftar</p>
        </Link>
      </div>

      {/* Dua Kolom: Pesanan Terbaru & Peringatan Stok */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div className="lg:col-span-3 rounded-2xl bg-surface border border-border-subtle overflow-hidden">
          <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between">
            <h2 className="font-semibold text-sm text-text-primary">Pesanan Terbaru</h2>
            <Link href="/admin/orders" className="text-xs font-medium text-brand-accent hover:underline">
              Lihat Semua →
            </Link>
          </div>
          <div className="divide-y divide-border-subtle">
            {recentOrders.length === 0 ? (
              <p className="p-6 text-center text-text-muted">Belum ada pesanan masuk.</p>
            ) : (
              recentOrders.map((o) => (
                <Link
                  key={o.id}
                  href={`/admin/orders?q=${encodeURIComponent(o.orderNumber)}`}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-text-primary truncate">
                      #{o.orderNumber} · {o.user?.name || o.shippingAddress?.recipientName || "Tamu"}
                    </p>
                    <p className="text-[11px] text-text-muted">
                      {new Date(o.createdAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-text-primary tabular-nums">
                      Rp {o.totalIdr.toLocaleString("id-ID")}
                    </p>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface-elevated border border-border-subtle text-text-muted">
                      {ORDER_STATUS_LABEL[o.status] || o.status}
                    </span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-2 rounded-2xl bg-surface border border-border-subtle overflow-hidden">
          <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between">
            <h2 className="font-semibold text-sm text-text-primary flex items-center gap-1.5">
              <AlertTriangle size={14} className="text-amber-500" />
              <span>Stok Menipis (&le; 5)</span>
            </h2>
            <Link href="/admin/inventory" className="text-xs font-medium text-brand-accent hover:underline">
              Kelola →
            </Link>
          </div>
          <div className="divide-y divide-border-subtle">
            {lowStockVariants.length === 0 ? (
              <p className="p-6 text-center text-text-muted">Semua stok varian aman.</p>
            ) : (
              lowStockVariants.map((v) => (
                <div key={v.id} className="px-4 py-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-text-primary truncate">{v.name}</p>
                    <p className="text-[11px] text-text-muted">
                      {v.category?.name || "Apparel"} · {v.size} · {v.colorName}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold text-xs shrink-0 tabular-nums">
                    {v.stockQty} pcs
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
