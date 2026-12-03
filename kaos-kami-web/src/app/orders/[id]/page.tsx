import React from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { CleanInvoiceView } from "@/components/commerce/CleanInvoiceView";

interface OrderReceiptPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

// Invoice privat: jangan biarkan terindeks bila URL bocor (audit).
export const metadata = {
  robots: { index: false, follow: false },
};

export default async function OrderReceiptPage({ params, searchParams }: OrderReceiptPageProps) {
  const { id } = await params;
  const sp = await searchParams;

  // Anti-IDOR: invoice publik via link WA, tapi PII dimask untuk non-pemilik.
  let sessionUserId: string | null = null;
  let sessionRole: string | null = null;
  try {
    const { auth } = await import("@/lib/auth");
    const { headers } = await import("next/headers");
    const session = await auth.api.getSession({ headers: await headers() });
    sessionUserId = (session?.user as any)?.id || null;
    sessionRole = (session?.user as any)?.role || null;
  } catch {}

  const order = await db.query.Order.findFirst({
    where: (t, { eq }) => eq(t.id, id),
    with: {
      items: true,
      user: { columns: { id: true, name: true, phoneNumber: true, email: true } },
      shippingAddress: true,
      payment: { columns: { status: true, method: true } },
      statusHistory: {
        orderBy: (t, { asc }) => asc(t.createdAt),
      },
    },
  });

  if (!order) {
    notFound();
  }

  const isPrivileged =
    sessionRole === "ADMIN" || sessionRole === "SUPER_ADMIN" || sessionRole === "PRODUCTION_STAFF";
  const isOwner = !!sessionUserId && order.userId === sessionUserId;
  const canSeePII = isOwner || isPrivileged;
  const queryStatus = typeof sp.status === "string" ? sp.status : null;

  return <CleanInvoiceView order={order} canSeePII={canSeePII} queryStatus={queryStatus} />;
}
