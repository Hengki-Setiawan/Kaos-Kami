import React from "react";
import Link from "next/link";
import { maskPhone as maskPhoneLib, maskEmail as maskEmailLib, maskName as maskNameLib } from "@/lib/mask";
import { SHOP_WHATSAPP, SHOP_WORKSHOP_ADDRESS, APK_DOWNLOAD_URL } from "@/lib/shop";
import { RepayButton } from "@/components/commerce/RepayButton";
import { CancelOrderButton } from "@/components/commerce/CancelOrderButton";
import { PrintInvoiceButton } from "@/components/commerce/PrintInvoiceButton";
import {
  PaymentDeadline,
  InvoiceStatusPoller,
  CopyResiButton,
  ClearCartOnSuccess,
} from "@/components/commerce/InvoiceLiveBits";
import { InvoicePdfButton } from "@/components/commerce/InvoicePdfButton";
import { ComplaintForm } from "@/components/commerce/ComplaintForm";
import {
  CheckCircle2,
  Clock,
  MessageCircle,
  ArrowLeft,
  AlertCircle,
  MapPin,
  ExternalLink,
  Smartphone,
  XCircle,
} from "lucide-react";

export interface CleanInvoiceOrder {
  id: string;
  orderNumber: string;
  status: string;
  deliveryMethod: string;
  subtotalIdr: number;
  shippingCostIdr: number;
  discountIdr: number;
  totalIdr: number;
  trackingNumber?: string | null;
  courierNotes?: string | null;
  notes?: string | null;
  reviewNote?: string | null;
  createdAt: Date | string;
  user?: {
    id: string;
    name?: string | null;
    phoneNumber?: string | null;
    email?: string | null;
  } | null;
  shippingAddress?: {
    recipientName?: string | null;
    phoneNumber?: string | null;
    fullAddress?: string | null;
    city?: string | null;
    notes?: string | null;
  } | null;
  payment?: {
    status?: string | null;
    method?: string | null;
  } | null;
  items: Array<{
    id: string;
    snapshotName: string;
    snapshotSize: string;
    snapshotColorName: string;
    quantity: number;
    lineTotalIdr: number;
  }>;
  statusHistory?: Array<{
    id: string;
    status: string;
    note?: string | null;
    createdAt: Date | string;
  }>;
}

/** Bersihkan tag internal sistem ([CATSTOCK:...], [TIER:...], [STOCK_OK...], dll) agar tak bocor ke UI pelanggan. */
export function sanitizeCustomerNote(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .replace(/\[(CATSTOCK|CATSTOCK_OK|TIER|STOCK_OK|REVIEW|DITOLAK|E2E|TEST)[^\]]*\]/gi, "")
    .replace(/\[?GPS:\s*-?\d+\.\d+,\s*-?\d+\.\d+\]?/gi, "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" · ");
}

function getStatusMeta(status: string, isCancelledByUser: boolean) {
  if (status === "PENDING_PAYMENT") {
    return {
      label: "Menunggu Pembayaran",
      tone: "amber" as const,
      title: "Tagihan Pembayaran",
    };
  }
  if (status === "DESIGN_REVIEW") {
    return {
      label: "Review Desain",
      tone: "amber" as const,
      title: "Pengajuan Pesanan Kustom",
    };
  }
  if (status === "CANCELLED") {
    return {
      label: isCancelledByUser ? "Dibatalkan Pelanggan" : "Dibatalkan",
      tone: "rose" as const,
      title: "Invoice Pesanan Dibatalkan",
    };
  }
  if (status === "REJECTED") {
    return {
      label: "Desain Ditolak",
      tone: "rose" as const,
      title: "Invoice Pesanan Ditolak",
    };
  }
  if (status === "REFUNDED") {
    return {
      label: "Dana Dikembalikan",
      tone: "amber" as const,
      title: "Invoice Refund",
    };
  }
  if (status === "PAYMENT_CONFIRMED") {
    return {
      label: "Pembayaran Lunas",
      tone: "emerald" as const,
      title: "Invoice Pembayaran Lunas",
    };
  }
  if (status === "COMPLETED" || status === "DELIVERED") {
    return {
      label: "Pesanan Selesai",
      tone: "emerald" as const,
      title: "Invoice Resmi",
    };
  }
  return {
    label: status.replace(/_/g, " "),
    tone: "emerald" as const,
    title: "Invoice Resmi",
  };
}

function getDeliveryLabel(method: string): string {
  switch (method) {
    case "PICKUP":
      return "Ambil di Workshop";
    case "FREE_MAKASSAR":
      return "Gratis Antar Makassar";
    case "EXPEDITION_MANUAL":
      return "Ekspedisi Nasional";
    default:
      return method;
  }
}

export function CleanInvoiceView({
  order,
  canSeePII,
  queryStatus,
}: {
  order: CleanInvoiceOrder;
  canSeePII: boolean;
  queryStatus?: string | null;
}) {
  const maskPhone = (p?: string | null) =>
    !p ? "-" : canSeePII ? p : maskPhoneLib(p) || "-";
  const maskEmail = (e?: string | null) =>
    !e ? "-" : canSeePII ? e : maskEmailLib(e) || "-";

  const isPaid = !["PENDING_PAYMENT", "CANCELLED", "REFUNDED", "REJECTED"].includes(order.status);
  const showPayError = queryStatus === "error" && !isPaid;
  const showPayPending = queryStatus === "pending" && !isPaid;
  const isCancelledByUser = Boolean(
    order.statusHistory?.some((h) => h.status === "CANCELLED" && /pelanggan/i.test(h.note || ""))
  );
  const statusMeta = getStatusMeta(order.status, isCancelledByUser);

  const trackingUrl = (() => {
    const resi = order.trackingNumber?.trim();
    if (!resi) return null;
    const notes = `${order.courierNotes || ""}`.toUpperCase();
    const map: Array<[RegExp, (r: string) => string]> = [
      [/JNE/, (r) => `https://www.jne.co.id/id/tracking/trace/${encodeURIComponent(r)}`],
      [/J&T|JNT/, (r) => `https://jet.co.id/track?awb=${encodeURIComponent(r)}`],
      [/SICEPAT/, (r) => `https://www.sicepat.com/checkAwb/${encodeURIComponent(r)}`],
      [/NINJA/, (r) => `https://www.ninjavan.co/id-id/tracking?id=${encodeURIComponent(r)}`],
      [/GOSEND|GOJEK/, () => `https://gojek.com/id-id/gosend/`],
      [/GRAB/, () => `https://www.grab.com/id/express/`],
      [/ANTER/, (r) => `https://anteraja.id/tracking/search/${encodeURIComponent(r)}`],
      [/LION|JAGOPACK/, (r) => `https://lionparcel.com/track?stt_no=${encodeURIComponent(r)}`],
      [/\bPOS\b|POS INDONESIA/, (r) => `https://www.posindonesia.co.id/id/tracking?awb=${encodeURIComponent(r)}`],
      [/TIKI/, (r) => `https://tiki.id/id/tracking?cnno=${encodeURIComponent(r)}`],
    ];
    for (const [re, build] of map) {
      if (re.test(notes)) return build(resi);
    }
    return null;
  })();

  const waMessage = encodeURIComponent(
    `Halo Kaos Kami Makassar, saya ingin menanyakan pesanan #${order.orderNumber} (Total Rp ${order.totalIdr.toLocaleString("id-ID")}, Status: ${order.status}).`
  );
  const waLink = `https://wa.me/${SHOP_WHATSAPP}?text=${waMessage}`;

  const needsPay = order.status === "PENDING_PAYMENT";
  const createdAtStr = new Date(order.createdAt).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const cleanCourierNotes = (() => {
    const segs = (order.courierNotes || "").split(" | ").filter(Boolean);
    const relevant = canSeePII ? segs : segs.filter((s) => s.startsWith("Ekspedisi "));
    return sanitizeCustomerNote(relevant.join(" | "));
  })();

  const gpsCoords = (() => {
    if (!canSeePII) return null;
    const combined = `${order.courierNotes || ""} ${order.shippingAddress?.notes || ""} ${order.shippingAddress?.fullAddress || ""} ${order.notes || ""}`;
    const m =
      combined.match(/\[?GPS:\s*(-?\d+\.\d+),\s*(-?\d+\.\d+)\]?/i) ||
      combined.match(/google\.com\/maps\?q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) ||
      combined.match(/(-?\d+\.\d{4,}),\s*(-?\d+\.\d{4,})/);
    return m ? { lat: m[1], lon: m[2] } : null;
  })();

  const badgeToneClasses =
    statusMeta.tone === "emerald"
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25"
      : statusMeta.tone === "rose"
      ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25"
      : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25";

  const recipientName = canSeePII
    ? order.shippingAddress?.recipientName || order.user?.name || "Pelanggan"
    : maskNameLib(order.shippingAddress?.recipientName || order.user?.name) || "Pelanggan";

  return (
    <div className="min-h-screen bg-canvas text-text-primary px-4 py-6 sm:py-10 pb-24 sm:pb-12 max-w-3xl mx-auto space-y-4 font-sans tabular-nums print:py-2 print:px-0 print:bg-white print:text-black">
      {/* Top Utility Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/catalog"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted hover:text-text-primary transition-colors"
        >
          <ArrowLeft size={14} />
          <span>Kembali ke Katalog</span>
        </Link>
        <div className="flex items-center gap-2">
          <InvoicePdfButton
            className="h-9 px-3 rounded-lg bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-sans font-medium text-xs transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            order={{
              id: order.id,
              orderNumber: order.orderNumber,
              status: order.status,
              totalIdr: order.totalIdr,
              subtotalIdr: order.subtotalIdr,
              shippingCostIdr: order.shippingCostIdr,
              discountIdr: order.discountIdr,
              trackingNumber: order.trackingNumber,
              deliveryMethod: order.deliveryMethod,
              createdAt: new Date(order.createdAt).toISOString(),
              items: order.items.map((it) => ({
                snapshotName: it.snapshotName,
                snapshotSize: it.snapshotSize,
                snapshotColorName: it.snapshotColorName,
                quantity: it.quantity,
                lineTotalIdr: it.lineTotalIdr,
              })),
            }}
          />
          <PrintInvoiceButton
            label="Cetak"
            className="h-9 px-3 rounded-lg bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-sans font-medium text-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer print:hidden"
          />
        </div>
      </div>

      {/* Main Clean Receipt Document */}
      <div className="bg-surface/90 dark:bg-[#0D0F14] border border-border-subtle rounded-2xl shadow-lg overflow-hidden print:border print:border-black print:bg-white print:shadow-none">
        {/* Header Split Row */}
        <div className="px-5 sm:px-7 py-5 border-b border-border-subtle print:border-black flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-brand-accent print:text-black">
                Kaos Kami Makassar
              </span>
              <span className="text-border-subtle print:hidden">·</span>
              <span className="text-[11px] text-text-muted print:text-black">{statusMeta.title}</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-text-primary font-mono print:text-black">
              #{order.orderNumber}
            </h1>
            <p className="text-xs text-text-muted print:text-black">
              Dibuat {createdAtStr} WITA
            </p>
          </div>

          <div className="sm:text-right space-y-1.5">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border print:bg-gray-100 print:text-black print:border-black ${badgeToneClasses}`}
            >
              {statusMeta.tone === "emerald" ? (
                <CheckCircle2 size={13} />
              ) : statusMeta.tone === "rose" ? (
                <XCircle size={13} />
              ) : (
                <Clock size={13} />
              )}
              <span>{statusMeta.label}</span>
            </span>
            <div className="text-2xl font-extrabold tracking-tight text-text-primary print:text-black">
              Rp {order.totalIdr.toLocaleString("id-ID")}
            </div>
            {needsPay && (
              <div className="print:hidden">
                <PaymentDeadline createdAtISO={new Date(order.createdAt).toISOString()} />
              </div>
            )}
          </div>
        </div>

        {/* Status / Review Callout Notices (only shown when relevant) */}
        {order.status === "DESIGN_REVIEW" && (
          <div className="px-5 sm:px-7 py-3 bg-amber-500/8 border-b border-border-subtle text-xs text-amber-600 dark:text-amber-400 print:hidden">
            Pesanan kustom sedang dalam kurasi tim workshop. Pembayaran akan dibuka setelah desain disetujui.
          </div>
        )}
        {showPayError && (
          <div className="px-5 sm:px-7 py-3 bg-rose-500/10 border-b border-border-subtle text-xs text-rose-500 font-medium print:hidden">
            Pembayaran belum selesai atau dibatalkan. Silakan gunakan tombol bayar di bawah untuk mengulangi.
          </div>
        )}
        {showPayPending && (
          <div className="px-5 sm:px-7 py-3 bg-amber-500/10 border-b border-border-subtle text-xs text-amber-500 font-medium print:hidden">
            Menunggu konfirmasi pembayaran. Status halaman ini akan otomatis diperbarui setelah dana diterima.
          </div>
        )}
        {(order.status === "REJECTED" || order.status === "CANCELLED" || order.status === "REFUNDED") && (
          <div
            className={`px-5 sm:px-7 py-3.5 border-b border-border-subtle text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 print:border-black ${
              order.status === "REFUNDED"
                ? "bg-amber-500/8 text-amber-700 dark:text-amber-300"
                : "bg-rose-500/8 text-rose-700 dark:text-rose-300"
            }`}
          >
            <div className="flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {order.status === "REJECTED"
                    ? "Desain Ditolak"
                    : order.status === "CANCELLED"
                    ? isCancelledByUser
                      ? "Pesanan Dibatalkan Pelanggan"
                      : "Pesanan Dibatalkan"
                    : "Dana Telah Dikembalikan (Refund)"}
                </p>
                {order.reviewNote && (
                  <p className="text-text-muted mt-0.5">{sanitizeCustomerNote(order.reviewNote)}</p>
                )}
              </div>
            </div>
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-brand-accent hover:underline shrink-0 print:hidden"
            >
              Hubungi CS →
            </a>
          </div>
        )}

        {/* 2-Column Customer & Delivery Metadata */}
        <div className="px-5 sm:px-7 py-5 border-b border-border-subtle print:border-black grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs print:grid-cols-2">
          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted print:text-black">
              Pemesan & Kontak
            </span>
            <p className="font-semibold text-sm text-text-primary print:text-black">{recipientName}</p>
            <p className="font-mono text-text-muted print:text-black">
              {maskPhone(order.user?.phoneNumber || order.shippingAddress?.phoneNumber)}
            </p>
            {order.user?.email && (
              <p className="text-text-muted truncate print:text-black">{maskEmail(order.user.email)}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted print:text-black">
              Pengiriman
            </span>
            <p className="font-semibold text-sm text-text-primary print:text-black">
              {getDeliveryLabel(order.deliveryMethod)}
            </p>
            {order.deliveryMethod === "PICKUP" ? (
              <p className="text-text-muted leading-relaxed print:text-black">
                {SHOP_WORKSHOP_ADDRESS}
              </p>
            ) : (
              <p className="text-text-muted leading-relaxed print:text-black">
                {canSeePII
                  ? order.shippingAddress?.fullAddress || "-"
                  : "Alamat disembunyikan demi privasi pemilik"}
              </p>
            )}
            {cleanCourierNotes && (
              <p className="text-[11px] text-text-muted print:text-black">
                Info: {cleanCourierNotes}
              </p>
            )}
            {gpsCoords && (
              <div className="pt-1 print:hidden">
                <a
                  href={`https://www.google.com/maps?q=${gpsCoords.lat},${gpsCoords.lon}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-accent hover:underline"
                >
                  <MapPin size={12} />
                  <span>Lihat Titik GPS</span>
                  <ExternalLink size={10} />
                </a>
              </div>
            )}
            {order.trackingNumber && order.status !== "PENDING_PAYMENT" && (
              <div className="pt-1 flex items-center gap-2 flex-wrap text-emerald-500 print:text-black">
                <span className="font-mono">
                  Resi:{" "}
                  {trackingUrl ? (
                    <a
                      href={trackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold underline underline-offset-2"
                    >
                      {order.trackingNumber}
                    </a>
                  ) : (
                    <span className="font-bold select-all">{order.trackingNumber}</span>
                  )}
                </span>
                <span className="print:hidden">
                  <CopyResiButton resi={order.trackingNumber} />
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Itemized Table + Financial Summary */}
        <div className="px-5 sm:px-7 py-5 border-b border-border-subtle print:border-black space-y-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-text-muted border-b border-border-subtle/70 pb-2 print:text-black print:border-black">
            <span>Item Pesanan</span>
            <span>Subtotal</span>
          </div>

          <div className="divide-y divide-border-subtle/60 print:divide-black">
            {order.items.map((item) => (
              <div key={item.id} className="py-3 first:pt-1 last:pb-1 flex items-start justify-between gap-4 text-xs">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-semibold text-text-primary print:text-black leading-snug">
                    {item.snapshotName}
                  </p>
                  <p className="text-[11px] text-text-muted print:text-black">
                    Ukuran {item.snapshotSize} · {item.snapshotColorName} · Qty {item.quantity}
                  </p>
                </div>
                <span className="font-mono font-semibold text-text-primary shrink-0 print:text-black">
                  Rp {item.lineTotalIdr.toLocaleString("id-ID")}
                </span>
              </div>
            ))}
          </div>

          {/* Right-Aligned Summary Block */}
          <div className="pt-3 border-t border-border-subtle print:border-black sm:ml-auto sm:max-w-xs space-y-1.5 text-xs">
            <div className="flex justify-between text-text-muted print:text-black">
              <span>Subtotal</span>
              <span className="font-mono">Rp {order.subtotalIdr.toLocaleString("id-ID")}</span>
            </div>
            <div className="flex justify-between text-text-muted print:text-black">
              <span>Ongkos Kirim</span>
              <span className="font-mono">
                {order.shippingCostIdr === 0
                  ? "Rp 0"
                  : `Rp ${order.shippingCostIdr.toLocaleString("id-ID")}`}
              </span>
            </div>
            {order.discountIdr > 0 && (
              <div className="flex justify-between text-emerald-500 print:text-black">
                <span>Diskon Kupon</span>
                <span className="font-mono">−Rp {order.discountIdr.toLocaleString("id-ID")}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 border-t border-border-subtle/80 text-sm font-bold text-text-primary print:border-black print:text-black">
              <span>Total</span>
              <span className="font-mono text-base">Rp {order.totalIdr.toLocaleString("id-ID")}</span>
            </div>
            {order.payment && (
              <div className="flex justify-between text-[11px] text-text-muted pt-1 print:text-black">
                <span>Metode Pembayaran</span>
                <span className="font-mono font-semibold text-text-primary print:text-black">
                  {(order.payment.method || "QRIS MANDIRI").replace(/_/g, " ")} · {order.payment.status}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Compact Status History */}
        {order.statusHistory && order.statusHistory.length > 0 && (
          <div className="px-5 sm:px-7 py-4 border-b border-border-subtle/70 print:hidden">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-text-muted mb-2.5">
              Riwayat Status
            </h2>
            <div className="space-y-1.5 text-xs">
              {order.statusHistory.map((h) => {
                const cleanHistoryNote = sanitizeCustomerNote(h.note);
                return (
                  <div key={h.id} className="flex items-baseline justify-between gap-3">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-brand-accent shrink-0 self-center" />
                      <span className="font-medium text-text-primary whitespace-nowrap shrink-0">
                        {h.status.replace(/_/g, " ")}
                      </span>
                      {canSeePII && cleanHistoryNote && (
                        <span className="text-[11px] text-text-muted break-words">
                          — {cleanHistoryNote}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-text-muted shrink-0">
                      {new Date(h.createdAt).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "short",
                      })}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <InvoiceStatusPoller orderId={order.id} initialStatus={order.status} />
        <React.Suspense fallback={null}>
          <ClearCartOnSuccess />
        </React.Suspense>

        {/* Clean Uniform Action Bar */}
        <div className="px-5 sm:px-7 py-4 bg-canvas/40 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            {needsPay && (
              <>
                <RepayButton
                  orderId={order.id}
                  orderNumber={order.orderNumber}
                  totalAmountIdr={order.totalIdr}
                  compactBar
                />
                <CancelOrderButton
                  orderId={order.id}
                  requireOwnerTokenWhenAnon={!canSeePII}
                  inline
                />
              </>
            )}
            {(order.status === "SHIPPED" || order.status === "DELIVERED" || order.status === "COMPLETED") && (
              <ComplaintForm orderId={order.id} />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-sans font-semibold text-xs transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <MessageCircle size={14} />
              <span>WhatsApp CS</span>
            </a>
            <Link
              href="/studio"
              className="h-10 px-4 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-sans font-semibold text-xs transition-colors inline-flex items-center whitespace-nowrap"
            >
              Buat Desain Lagi
            </Link>
          </div>
        </div>

        {/* Minimal Footer Strip */}
        <div className="px-5 sm:px-7 py-3 bg-surface/60 border-t border-border-subtle/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted print:hidden">
          <span>Workshop: Jl. Galangan Kapal, Lrg. Permandian 1, Makassar 90211 · support@kaoskami.biz.id</span>
          <a
            href={APK_DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
            download="kaos-kami.apk"
            className="inline-flex items-center gap-1 font-medium text-brand-accent hover:underline"
          >
            <Smartphone size={12} />
            <span>Unduh Aplikasi Android</span>
          </a>
        </div>
      </div>

      {/* Print-only legal footer */}
      <p className="hidden print:block text-[10px] text-center text-gray-600 pt-2">
        Kaos Kami Makassar · {SHOP_WORKSHOP_ADDRESS} · WhatsApp +{SHOP_WHATSAPP} · support@kaoskami.biz.id
      </p>

      {/* Mobile Sticky Pay Bar (clean h-10 alignment) */}
      {needsPay && (
        <div className="fixed bottom-0 left-0 right-0 z-40 px-4 py-3 bg-surface/95 backdrop-blur-xl border-t border-border-subtle shadow-2xl sm:hidden flex items-center justify-between gap-3 print:hidden">
          <div className="min-w-0">
            <span className="text-[10px] text-text-muted uppercase block">Total Tagihan</span>
            <span className="text-sm font-bold font-mono text-brand-accent tabular-nums">
              Rp {order.totalIdr.toLocaleString("id-ID")}
            </span>
          </div>
          <div className="shrink-0">
            <RepayButton
              orderId={order.id}
              orderNumber={order.orderNumber}
              totalAmountIdr={order.totalIdr}
              compactBar
            />
          </div>
        </div>
      )}
    </div>
  );
}
