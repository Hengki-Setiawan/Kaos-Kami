import React from "react";
import { redirect } from "next/navigation";
import { headers, cookies } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ChatMessage, OrderStatusEvent, ShopConfig } from "@/lib/drizzle-schema";
import { desc, eq, inArray, and } from "drizzle-orm";
import { Navbar } from "@/components/ui/Navbar";
import { Footer } from "@/components/ui/Footer";
import { CustomerDashboardView } from "@/components/commerce/CustomerDashboardView";
import { isDevOrTest } from "@/lib/envMode";

export const revalidate = 0;
export const dynamic = "force-dynamic";

type PageCursor = { createdAt: Date; id: string } | null;

function firstParam(v: string | string[] | undefined): string | null {
  if (typeof v === "string") return v || null;
  if (Array.isArray(v) && v.length > 0) return v[0] || null;
  return null;
}

function parseCursor(raw: string | null): PageCursor {
  if (!raw) return null;
  const sep = raw.lastIndexOf("__");
  if (sep <= 0) return null;
  const datePart = raw.slice(0, sep);
  const idPart = raw.slice(sep + 2);
  if (!idPart) return null;
  try {
    const d = new Date(decodeURIComponent(datePart));
    if (Number.isNaN(d.getTime())) return null;
    return { createdAt: d, id: idPart };
  } catch {
    return null;
  }
}

function encodeCursor(createdAt: string | Date, id: string): string {
  const iso = createdAt instanceof Date ? createdAt.toISOString() : new Date(createdAt).toISOString();
  return `${encodeURIComponent(iso)}__${id}`;
}

const ORD_LIMIT = 25;
const DES_LIMIT = 5;
const ADDR_LIMIT = 20;

export default async function CustomerDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  // PII hardened: session-based scoping — ADMIN/SUPER_ADMIN lihat semua,
  // CUSTOMER dan PRODUCTION_STAFF hanya lihat miliknya (samakan authGuard
  // yang sengaja mengecualikan staff dari bypass owner).
  let sessionUserId: string | null = null;
  let sessionRole: string | null = null;
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    sessionUserId = (session?.user as any)?.id || null;
    sessionRole = (session?.user as any)?.role || null;
  } catch {}

  // DEV BYPASS: Khusus di localhost dev mode agar pengujian tidak redirect
  if (!sessionUserId && isDevOrTest()) {
    const cookieStore = await cookies();
    const devCookie = cookieStore.get("kaos_dev_role")?.value;
    const devUserId = cookieStore.get("kaos_dev_user_id")?.value;
    if (devCookie && devCookie !== "GUEST") {
      if (devUserId) {
        const found = await db.query.User.findFirst({
          where: (t, { eq }) => eq(t.id, devUserId),
          columns: { id: true, role: true },
        });
        if (found) {
          sessionUserId = found.id;
          sessionRole = devCookie === "CUSTOMER" ? "CUSTOMER" : (found.role || devCookie);
        }
      }
      if (!sessionUserId) {
        const sampleUser = await db.query.User.findFirst({
          where: devCookie === "CUSTOMER" ? (t, { eq }) => eq(t.role, "CUSTOMER") : undefined,
          columns: { id: true, role: true },
        });
        if (sampleUser) {
          sessionUserId = sampleUser.id;
          sessionRole = devCookie === "CUSTOMER" ? "CUSTOMER" : (sampleUser.role || "CUSTOMER");
        }
      }
    }
  }

  if (!sessionUserId) {
    redirect("/track?needLogin=1");
  }
  const canSeeAll = sessionRole === "ADMIN" || sessionRole === "SUPER_ADMIN";
  const sp = searchParams ? await searchParams : {};
  const rawScope = firstParam(sp?.scope); // "all" | "mine"
  // Default untuk mode pengujian admin adalah "mine" agar admin melihat pesanan miliknya sendiri layaknya customer
  const effectiveSeeAll = canSeeAll && rawScope === "all";
  const orderWhere = sessionUserId && !effectiveSeeAll ? { userId: sessionUserId } : undefined;
  const designWhere = sessionUserId && !effectiveSeeAll ? { userId: sessionUserId } : undefined;
  const rawOrdersCursor = firstParam(sp?.ordersCursor);
  const rawDesignsCursor = firstParam(sp?.designsCursor);
  const rawAddressesCursor = firstParam(sp?.addressesCursor);
  const oCursor = parseCursor(rawOrdersCursor);
  const dCursor = parseCursor(rawDesignsCursor);
  const aCursor = parseCursor(rawAddressesCursor);

  const [quotaRow] = await db
    .select({ value: ShopConfig.value })
    .from(ShopConfig)
    .where(eq(ShopConfig.key, "max_designs_per_user"))
    .limit(1)
    .catch(() => []);
  const maxDesignsQuota = Math.max(1, Math.min(200, Number(quotaRow?.value) || 30));
  const desPageLimit = Math.min(12, maxDesignsQuota);

  const [recentOrdersRaw, savedDesignsRaw, userProfile, agreementRowList] = await Promise.all([
    db.query.Order.findMany({
      where: (t, { eq, lt, and, or }: any) => {
        const conds: any[] = [];
        if (orderWhere) conds.push(eq(t.userId, orderWhere.userId));
        if (oCursor)
          conds.push(
            or(lt(t.createdAt, oCursor.createdAt), and(eq(t.createdAt, oCursor.createdAt), lt(t.id, oCursor.id)))
          );
        if (conds.length === 0) return undefined;
        if (conds.length === 1) return conds[0];
        return and(conds[0], conds[1]);
      },
      limit: ORD_LIMIT + 1,
      orderBy: (t, { desc }) => [desc(t.createdAt), desc(t.id)],
      with: {
        items: true,
        shippingAddress: true,
        payment: true,
      },
    }),
    db.query.Design.findMany({
      where: (t, { eq, lt, and, or, ne }: any) => {
        const conds: any[] = [ne(t.status, "DRAFT")];
        if (designWhere) conds.push(eq(t.userId, designWhere.userId));
        if (dCursor)
          conds.push(
            or(lt(t.createdAt, dCursor.createdAt), and(eq(t.createdAt, dCursor.createdAt), lt(t.id, dCursor.id)))
          );
        return conds.length === 1 ? conds[0] : and(...conds);
      },
      limit: desPageLimit + 1,
      orderBy: (t, { desc }) => [desc(t.createdAt), desc(t.id)],
      with: { category: true },
    }),
    db.query.User.findFirst({
      where: (t, { eq }) => eq(t.id, sessionUserId),
      columns: {
        id: true,
        name: true,
        email: true,
        phoneNumber: true,
        phoneVerified: true,
        image: true,
        role: true,
      },
    }),
    db
      .select({ value: ShopConfig.value })
      .from(ShopConfig)
      .where(eq(ShopConfig.key, `agreement:user:${sessionUserId}`))
      .limit(1)
      .catch(() => []),
  ]);

  let agreementAcceptedAt: string | null = null;
  try {
    const rawVal = agreementRowList?.[0]?.value;
    if (rawVal) {
      const parsed = JSON.parse(rawVal);
      agreementAcceptedAt = parsed?.acceptedAt || null;
    }
  } catch {
    agreementAcceptedAt = null;
  }

  const enrichedUserProfile = userProfile
    ? { ...userProfile, agreementAcceptedAt }
    : null;

  const recentOrderIds = recentOrdersRaw.slice(0, ORD_LIMIT).map((o: any) => o.id);
  const orderNumMap = new Map(recentOrdersRaw.slice(0, ORD_LIMIT).map((o: any) => [o.id, o.orderNumber]));

  const [addressesRaw, statusEventsRaw, chatNotifsRaw] = await Promise.all([
    sessionUserId && !canSeeAll
      ? db.query.Address.findMany({
          where: (t, { eq, lt, and, or }: any) => {
            const base = eq(t.userId, sessionUserId as string);
            if (!aCursor) return base;
            return and(
              base,
              or(lt(t.createdAt, aCursor.createdAt), and(eq(t.createdAt, aCursor.createdAt), lt(t.id, aCursor.id)))
            );
          },
          orderBy: (t, { desc }) => [desc(t.createdAt), desc(t.id)],
          limit: ADDR_LIMIT + 1,
        })
      : Promise.resolve([]),
    recentOrderIds.length > 0
      ? db
          .select()
          .from(OrderStatusEvent)
          .where(inArray(OrderStatusEvent.orderId, recentOrderIds))
          .orderBy(desc(OrderStatusEvent.createdAt))
          .limit(20)
          .catch(() => [])
      : Promise.resolve([]),
    sessionUserId
      ? db
          .select()
          .from(ChatMessage)
          .where(and(eq(ChatMessage.receiverId, sessionUserId), inArray(ChatMessage.senderRole, ["ADMIN", "BOT"])))
          .orderBy(desc(ChatMessage.createdAt))
          .limit(10)
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  const initialNotifications = [
    ...(statusEventsRaw || []).map((e: any) => ({
      id: e.id,
      orderId: e.orderId,
      orderNumber: orderNumMap.get(e.orderId) || String(e.orderId).slice(0, 8),
      status: e.status,
      note: e.note || null,
      createdAt: e.createdAt instanceof Date ? e.createdAt.toISOString() : String(e.createdAt),
    })),
    ...(chatNotifsRaw || []).map((m: any) => ({
      id: m.id,
      orderId: m.orderId || "",
      orderNumber: m.senderName || "Admin Workshop",
      status: "CHAT_MESSAGE",
      note: m.content || null,
      createdAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : String(m.createdAt),
    })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const hasMoreOrders = recentOrdersRaw.length > ORD_LIMIT;
  const hasMoreDesigns = savedDesignsRaw.length > desPageLimit;
  const hasMoreAddresses = addressesRaw.length > ADDR_LIMIT;
  const recentOrders = recentOrdersRaw.slice(0, ORD_LIMIT);
  const savedDesigns = savedDesignsRaw.slice(0, desPageLimit);
  const addresses = addressesRaw.slice(0, ADDR_LIMIT);
  const ordersNextCursor =
    hasMoreOrders && recentOrders.length > 0
      ? encodeCursor(
          (recentOrders[recentOrders.length - 1] as any).createdAt,
          (recentOrders[recentOrders.length - 1] as any).id
        )
      : null;
  const designsNextCursor =
    hasMoreDesigns && savedDesigns.length > 0
      ? encodeCursor(
          (savedDesigns[savedDesigns.length - 1] as any).createdAt,
          (savedDesigns[savedDesigns.length - 1] as any).id
        )
      : null;
  const addressesNextCursor =
    hasMoreAddresses && addresses.length > 0
      ? encodeCursor((addresses[addresses.length - 1] as any).createdAt, (addresses[addresses.length - 1] as any).id)
      : null;

  return (
    <div className="min-h-screen bg-canvas text-text-primary flex flex-col justify-between">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 pt-24 sm:pt-28 pb-12">
        <CustomerDashboardView
          orders={recentOrders as any}
          designs={savedDesigns as any}
          addresses={addresses}
          user={enrichedUserProfile as any}
          ordersNextCursor={ordersNextCursor}
          designsNextCursor={designsNextCursor}
          addressesNextCursor={addressesNextCursor}
          currentCursors={{
            ordersCursor: rawOrdersCursor,
            designsCursor: rawDesignsCursor,
            addressesCursor: rawAddressesCursor,
          }}
          canSeeAll={canSeeAll}
          scope={rawScope === "all" ? "all" : "mine"}
          maxDesignsQuota={maxDesignsQuota}
          initialNotifications={initialNotifications}
        />
      </main>

      <Footer />
    </div>
  );
}

