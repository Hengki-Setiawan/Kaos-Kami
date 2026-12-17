import React from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, count, or, eq, inArray, gte, lt, like, sql, type SQLWrapper } from "drizzle-orm";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { Order, User, Address } from "@/lib/drizzle-schema";
import { Search, Download, ShoppingBag, X } from "lucide-react";
import { AdminOrdersManager, type OrderChannel } from "@/components/admin/AdminOrdersManager";

export const revalidate = 0;
export const dynamic = "force-dynamic";

const PER_PAGE = 25;

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function ciLike(column: SQLWrapper, raw: string) {
  return sql`lower(${column}) like lower(${"%" + escapeLike(raw) + "%"}) escape '\\'`;
}

const STATUSES = [
  "DESIGN_REVIEW",
  "PENDING_PAYMENT",
  "PAYMENT_CONFIRMED",
  "IN_PRODUCTION_QUEUE",
  "PRINTING",
  "QUALITY_CHECK",
  "READY_TO_SHIP",
  "SHIPPED",
  "DELIVERED",
  "COMPLETED",
  "CANCELLED",
  "REFUNDED",
  "REJECTED",
] as const;

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    q?: string;
    status?: string;
    channel?: string;
    filter?: string;
    overdue?: string;
  }>;
}) {
  try {
    const session = await auth.api.getSession({ headers: (await headers()) as any });
    const rawRole = (session?.user as any)?.role;
    const userRole = typeof rawRole === "string" ? rawRole.toUpperCase() : "";
    if (userRole === "PRODUCTION_STAFF") {
      redirect("/admin/production");
    }
    if (userRole === "COURIER") {
      redirect("/admin/deliveries");
    }
    if (!["ADMIN", "SUPER_ADMIN"].includes(userRole)) {
      redirect("/?denied=admin");
    }
  } catch (err: any) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT") || err?.message === "NEXT_REDIRECT") throw err;
  }

  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const q = (sp.q || "").trim().slice(0, 40);
  const status = (sp.status || "").trim();
  const rawChannel = (sp.channel || "all").toLowerCase();
  const channel: OrderChannel =
    rawChannel === "studio" || rawChannel === "ecommerce" ? rawChannel : "all";
  const filter = (sp.filter || "").trim();
  const overdue = (sp.overdue || "").trim();

  const conds: any[] = [];

  if (channel === "studio") {
    conds.push(
      sql`"Order"."id" IN (SELECT oi."orderId" FROM "OrderItem" oi WHERE oi."designId" IS NOT NULL)`
    );
  } else if (channel === "ecommerce") {
    conds.push(
      sql`"Order"."id" NOT IN (SELECT oi."orderId" FROM "OrderItem" oi WHERE oi."designId" IS NOT NULL)`
    );
  }

  if (q) {
    const [matchingUsers, matchingAddresses] = await Promise.all([
      db
        .select({ id: User.id })
        .from(User)
        .where(
          or(
            ciLike(User.name, q),
            ciLike(User.phoneNumber, q),
            ciLike(User.email, q)
          )
        )
        .limit(50),
      db
        .select({ id: Address.id })
        .from(Address)
        .where(
          or(
            ciLike(Address.recipientName, q),
            ciLike(Address.phoneNumber, q),
            ciLike(Address.fullAddress, q)
          )
        )
        .limit(50),
    ]);

    const userIds = matchingUsers.map((u) => u.id);
    const addressIds = matchingAddresses.map((a) => a.id);

    const orClauses: any[] = [
      ciLike(Order.orderNumber, q),
      ciLike(Order.trackingNumber, q),
    ];
    if (userIds.length > 0) orClauses.push(inArray(Order.userId, userIds));
    if (addressIds.length > 0) orClauses.push(inArray(Order.shippingAddressId, addressIds));

    conds.push(or(...orClauses));
  }

  if (status && (STATUSES as readonly string[]).includes(status)) {
    conds.push(eq(Order.status, status as any));
  }
  if (filter === "recent") {
    conds.push(gte(Order.createdAt, new Date(Date.now() - 3600 * 1000)));
  }
  if (filter === "express") {
    conds.push(like(Order.courierNotes, "%EXPRESS%"));
  }
  if (overdue === "true") {
    conds.push(lt(Order.createdAt, new Date(Date.now() - 24 * 3600 * 1000)));
  }

  const where = conds.length > 0 ? and(...conds) : undefined;

  const [
    [{ n = 0 } = { n: 0 }],
    studioCountRow,
    ecommerceCountRow,
  ] = await Promise.all([
    db.select({ n: count() }).from(Order).where(where as any),
    db
      .select({ n: count() })
      .from(Order)
      .where(
        sql`"Order"."id" IN (SELECT oi."orderId" FROM "OrderItem" oi WHERE oi."designId" IS NOT NULL)`
      ),
    db
      .select({ n: count() })
      .from(Order)
      .where(
        sql`"Order"."id" NOT IN (SELECT oi."orderId" FROM "OrderItem" oi WHERE oi."designId" IS NOT NULL)`
      ),
  ]);

  const totalCount = Number(n);
  const studioCount = Number(studioCountRow[0]?.n || 0);
  const ecommerceCount = Number(ecommerceCountRow[0]?.n || 0);

  const totalPages = Math.max(1, Math.ceil(totalCount / PER_PAGE));
  const safePage = Math.min(page, totalPages);

  const orders = await db.query.Order.findMany({
    where: where as any,
    orderBy: (t, { desc: d }) => d(t.createdAt),
    limit: PER_PAGE,
    offset: (safePage - 1) * PER_PAGE,
    with: {
      items: {
        with: {
          design: true,
        },
      },
      user: {
        columns: {
          id: true,
          name: true,
          phoneNumber: true,
          role: true,
          phoneVerified: true,
        },
      },
      shippingAddress: true,
      payment: true,
    },
  });

  const pageLink = (p: number) => {
    const s = new URLSearchParams();
    if (channel && channel !== "all") s.set("channel", channel);
    if (q) s.set("q", q);
    if (status) s.set("status", status);
    if (filter) s.set("filter", filter);
    if (overdue) s.set("overdue", overdue);
    s.set("page", String(p));
    return `/admin/orders?${s.toString()}`;
  };

  return (
    <div className="p-3 sm:p-5 lg:p-6 space-y-5 max-w-7xl mx-auto font-sans text-xs">
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 pb-4 border-b border-border-subtle">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text-primary flex items-center gap-2">
            <ShoppingBag size={20} className="text-brand-accent" />
            <span>Daftar Pesanan</span>
          </h1>
          <p className="text-text-muted text-xs mt-0.5">
            Pesanan custom sablon 3D dan katalog toko.
          </p>
        </div>

        <a
          href={`/api/admin/orders/export?${(() => {
            const s = new URLSearchParams();
            if (status) s.set("status", status);
            if (q) s.set("q", q);
            return s.toString();
          })()}`}
          download
          className="py-2 px-3.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 hover:bg-emerald-500 hover:text-white text-emerald-700 dark:text-emerald-400 font-semibold transition-colors flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Download size={14} />
          <span>Ekspor CSV</span>
        </a>
      </div>

      <form method="get" className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            name="q"
            defaultValue={q}
            placeholder="Cari no. order, nama pemesan, WhatsApp, atau resi..."
            maxLength={40}
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-surface border border-border-subtle text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-accent text-xs"
          />
        </div>
        {status && <input type="hidden" name="status" value={status} />}
        {channel !== "all" && <input type="hidden" name="channel" value={channel} />}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="submit"
            className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-brand-accent text-white font-semibold text-xs hover:opacity-90 transition-opacity cursor-pointer"
          >
            Cari
          </button>
          {q && (
            <Link
              href={(() => {
                const s = new URLSearchParams();
                if (channel && channel !== "all") s.set("channel", channel);
                if (status) s.set("status", status);
                return `/admin/orders?${s.toString()}`;
              })()}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-text-muted hover:text-text-primary font-semibold text-xs transition-colors flex items-center justify-center gap-1.5"
            >
              <X size={13} />
              <span>Reset</span>
            </Link>
          )}
        </div>
      </form>

      <AdminOrdersManager
        orders={orders as any}
        totalCount={totalCount}
        studioCount={studioCount}
        ecommerceCount={ecommerceCount}
        currentPage={safePage}
        totalPages={totalPages}
        currentChannel={channel}
        currentStatus={status}
        currentQuery={q}
        baseUrl="/admin/orders"
      />

      {totalPages > 1 && (
        <div className="flex items-center justify-between p-4 bg-surface rounded-2xl border border-border-subtle">
          {safePage > 1 ? (
            <Link
              href={pageLink(safePage - 1)}
              className="px-4 py-2 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-semibold text-xs transition-colors"
            >
              &larr; Sebelumnya
            </Link>
          ) : (
            <span />
          )}
          <span className="text-text-muted text-xs">
            Halaman {safePage} / {totalPages} ({totalCount} pesanan)
          </span>
          {safePage < totalPages ? (
            <Link
              href={pageLink(safePage + 1)}
              className="px-4 py-2 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-semibold text-xs transition-colors"
            >
              Selanjutnya &rarr;
            </Link>
          ) : (
            <span />
          )}
        </div>
      )}
    </div>
  );
}
