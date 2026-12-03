"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { X, ExternalLink, CreditCard, MessageCircleWarning, MapPin, Truck, Navigation, Check } from "lucide-react";
import { Z_CLASS_POPOVER } from "@/lib/zIndex";
import dynamic from "next/dynamic";
import { RepayButton } from "@/components/commerce/RepayButton";
import { CancelOrderButton } from "@/components/commerce/CancelOrderButton";
import { ComplaintForm } from "@/components/commerce/ComplaintForm";
const OrderMiniLeafletMap = dynamic(
  () => import("@/components/maps/OrderMiniLeafletMap").then((m) => m.OrderMiniLeafletMap),
  { ssr: false }
);
import { shopWaLink } from "@/lib/shop";

/**
 * OrderDetailModal — jendela detail order (klik kartu di CustomerDashboardView).
 *
 * SUMBER reviewNote/reviewedAt (kontrak agent paralel, defensif):
 * - Kolom `reviewNote`/`reviewedAt` BELUM ADA di skema (verifikasi 21 Sep 2026:
 *   tabel Order/Design/OrderStatusEvent di drizzle-schema.ts tak punya kolom itu).
 * - Maka dipakai FALLBACK string-match atas:
 *   1. Order.courierNotes / Order.notes (marker [REVIEW...]/[DITOLAK...]), dan
 *   2. OrderStatusEvent.note via GET /api/notifications (existing) difilter orderId.
 * - Marker yang dikenali: [REVIEW...], REVIEW:, OVERSELL, "triase manual",
 *   callback non-PENDING (webhook), [DITOLAK...]/"ditolak", "disetujui/diterima".
 *
 * KONTRAK BAYAR (defensif): coba POST /api/orders/[id]/request-payment →
 * {paymentUrl, reference}. Endpoint itu BELUM ADA di server (21 Sep 2026, hanya
 * ada POST /api/orders/[id]/repay bergerbang OTP) → 404 = fallback ke
 * <RepayButton/> existing (alur OTP WA, terbukti). Jangan hapus fallback ini
 * sampai request-payment benar-benar live.
 */

export interface ModalOrderItem {
  id: string;
  snapshotName: string;
  snapshotSize: string;
  snapshotColorName: string;
  quantity: number;
  lineTotalIdr: number;
}

export interface ModalOrder {
  id: string;
  orderNumber: string;
  status: string;
  totalIdr: number;
  deliveryMethod?: string | null;
  courierNotes?: string | null;
  notes?: string | null;
  shippingAddress?: {
    recipientName?: string;
    fullAddress?: string;
    city?: string;
    notes?: string | null;
  } | null;
  createdAt: string | Date;
  items: ModalOrderItem[];
}

export type ReviewKind = "REVIEW" | "REJECTED" | "APPROVED" | "NONE";

export interface ReviewInfo {
  kind: ReviewKind;
  /** Teks alasan admin (note mentah yang cocok, dipotong wajar). */
  reason: string | null;
}

const RE_REVIEW = /(\[REVIEW|REVIEW:|OVERSELL|triase manual|perlu triase|non-PENDING.*triase)/i;
const RE_REJECT = /(\[DITOLAK|ditolak|REJECTED)/i;
const RE_APPROVE = /(disetujui|diterima|siap dibayar|telah disetujui|pembayaran.*lunas)/i;

/** Fallback string-match review dari courierNotes/notes + note event. */
export function parseReviewInfo(
  order: Pick<ModalOrder, "status" | "courierNotes" | "notes">,
  eventNotes: string[] = []
): ReviewInfo {
  const haystacks = [order.courierNotes || "", order.notes || "", ...eventNotes];
  const joined = haystacks.filter(Boolean).join("\n");
  const firstMatch = (re: RegExp): string | null => {
    for (const h of haystacks) {
      if (!h) continue;
      const m = h.match(re);
      if (m) {
        // Kembalikan kalimat sekitar kecocokan (maks 280 char) sebagai alasan.
        const idx = h.search(re);
        const start = Math.max(0, idx - 60);
        return h.slice(start, start + 280).trim();
      }
    }
    return null;
  };
  // REJECTED eksplisit (status server REJECTED tak ada di enum — defensif).
  if (order.status === "REJECTED" || RE_REJECT.test(joined)) {
    return { kind: "REJECTED", reason: firstMatch(RE_REJECT) || firstMatch(/ditolak.{0,200}/i) };
  }
  if (RE_REVIEW.test(joined)) {
    return { kind: "REVIEW", reason: firstMatch(RE_REVIEW) };
  }
  if (order.status === "PAYMENT_CONFIRMED" || RE_APPROVE.test(joined)) {
    const r = firstMatch(RE_APPROVE);
    return { kind: "APPROVED", reason: r };
  }
  // PENDING_PAYMENT = ter-ACC untuk dibayar (siap bayar) — tanpa alasan.
  if (order.status === "PENDING_PAYMENT") {
    return { kind: "APPROVED", reason: null };
  }
  return { kind: "NONE", reason: null };
}

function formatRupiah(n: number) {
  return "Rp " + Number(n || 0).toLocaleString("id-ID");
}

const MODAL_STATUS_LABEL: Record<string, string> = {
  DESIGN_REVIEW: "Pengecekan Desain",
  PENDING_PAYMENT: "Menunggu Bayar",
  PAYMENT_CONFIRMED: "Pembayaran Lunas",
  IN_PRODUCTION_QUEUE: "Antrean Cetak",
  PRINTING: "Sedang Dicetak",
  PRESSING: "Sedang Disablon",
  QUALITY_CHECK: "Pengecekan Kualitas",
  PACKAGING: "Sedang Dikemas",
  READY_TO_SHIP: "Siap Diambil / Dikirim",
  SHIPPED: "Dalam Pengiriman",
  DELIVERED: "Sudah Sampai",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
  REFUNDED: "Dana Dikembalikan",
};

const MODAL_ORDER_STEPS = [
  { key: "DESIGN_REVIEW", label: "Cek Desain" },
  { key: "PENDING_PAYMENT", label: "Bayar" },
  { key: "PAYMENT_CONFIRMED", label: "Lunas" },
  { key: "PRINTING", label: "Dicetak" },
  { key: "QUALITY_CHECK", label: "Cek Rapi" },
  { key: "READY_TO_SHIP", label: "Dikirim" },
  { key: "COMPLETED", label: "Selesai" },
];

function getModalStepIndex(status: string): number {
  switch (status) {
    case "DESIGN_REVIEW":
      return 0;
    case "PENDING_PAYMENT":
      return 1;
    case "PAYMENT_CONFIRMED":
    case "IN_PRODUCTION_QUEUE":
      return 2;
    case "PRINTING":
    case "PRESSING":
      return 3;
    case "QUALITY_CHECK":
    case "PACKAGING":
      return 4;
    case "READY_TO_SHIP":
    case "SHIPPED":
    case "DELIVERED":
      return 5;
    case "COMPLETED":
      return 6;
    default:
      return -1;
  }
}

export function OrderDetailModal({
  order,
  onClose,
  isAdmin = false,
}: {
  order: ModalOrder;
  onClose: () => void;
  isAdmin?: boolean;
}) {
  const [eventNotes, setEventNotes] = useState<string[]>([]);
  const [notesLoading, setNotesLoading] = useState(true);
  // Alur bayar cepat defensif (request-payment) — fallback RepayButton.
  const [payBusy, setPayBusy] = useState(false);
  const [payUrl, setPayUrl] = useState<string | null>(null);
  const [payRef, setPayRef] = useState<string | null>(null);
  const [payMsg, setPayMsg] = useState<string | null>(null);
  const [payFallback, setPayFallback] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Ambil note review dari /api/notifications (existing) — filter order ini.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (!alive) return;
        if (res.ok && data?.success && Array.isArray(data.items)) {
          const mine = (data.items as any[])
            .filter((i) => i?.orderId === order.id && typeof i?.note === "string" && i.note.trim())
            .map((i) => String(i.note));
          setEventNotes(mine.slice(0, 10));
        }
      } catch {
        /* defensif: modal tetap tampil tanpa note event */
      } finally {
        if (alive) setNotesLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [order.id]);

  // Tutup via Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const review = parseReviewInfo(order, eventNotes);
  const canPay = order.status === "PENDING_PAYMENT";

  if (!mounted) return null;

  return createPortal(
    <div
      className={`fixed inset-0 ${Z_CLASS_POPOVER} flex items-end sm:items-center justify-center p-0 sm:p-6`}
      role="dialog"
      aria-modal="true"
      aria-label={`Detail pesanan ${order.orderNumber}`}
    >
      <button
        type="button"
        aria-label="Tutup detail pesanan"
        onClick={onClose}
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
      />
      <div className="relative w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-surface border border-border-subtle shadow-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-bold text-text-primary text-base">{order.orderNumber}</p>
            <p className="text-[11px] text-text-muted mt-0.5">
              Dipesan:{" "}
              {(() => {
                try {
                  return new Date(order.createdAt).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  });
                } catch {
                  return String(order.createdAt);
                }
              })()}{" "}
              · Status:{" "}
              <strong className="text-text-primary">
                {MODAL_STATUS_LABEL[order.status] || order.status.replace(/_/g, " ")}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="p-2 rounded-full bg-canvas border border-border-subtle text-text-muted hover:text-text-primary"
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>

        {/* Status review + alasan tolak */}
        {review.kind === "REJECTED" ? (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs space-y-1.5">
            <p className="font-bold text-rose-600 dark:text-rose-400">Desain / Pesanan Ditolak Workshop</p>
            {review.reason ? (
              <p className="text-rose-700 dark:text-rose-200/90 break-words">Alasan admin: “{review.reason}”</p>
            ) : (
              <p className="text-rose-700/80 dark:text-rose-200/70">Alasan belum tercatat. Silakan hubungi workshop via WhatsApp.</p>
            )}
          </div>
        ) : review.kind === "REVIEW" ? (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1.5">
            <p className="font-bold text-amber-600 dark:text-amber-400">Sedang dalam Peninjauan Workshop</p>
            {review.reason ? (
              <p className="text-amber-700 dark:text-amber-200/90 break-words">Catatan: “{review.reason}”</p>
            ) : (
              <p className="text-amber-700/80 dark:text-amber-200/70">Tim sedang memeriksa pesanan Anda dan status akan diperbarui otomatis.</p>
            )}
          </div>
        ) : review.kind === "APPROVED" ? (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs space-y-1">
            <p className="font-bold text-emerald-600 dark:text-emerald-400">Disetujui dan Siap Dibayar</p>
            {review.reason && <p className="text-emerald-700 dark:text-emerald-200/80 break-words">{review.reason}</p>}
            {!canPay && (
              <p className="text-emerald-700/80 dark:text-emerald-200/70">Pesanan sudah melewati tahap pembayaran.</p>
            )}
          </div>
        ) : notesLoading ? (
          <p className="text-[11px] text-text-muted">Memuat catatan status…</p>
        ) : null}

        {/* Progres pesanan ringkas */}
        {(() => {
          const stepIdx = getModalStepIndex(order.status);
          if (stepIdx < 0 || order.status === "CANCELLED" || order.status === "REFUNDED") return null;
          return (
            <div className="rounded-xl bg-canvas border border-border-subtle p-3 space-y-2">
              <p className="text-[11px] font-semibold text-text-muted">Perjalanan Pesanan</p>
              <div className="grid grid-cols-7 gap-1">
                {MODAL_ORDER_STEPS.map((st, idx) => {
                  const done = stepIdx > idx;
                  const active = stepIdx === idx;
                  return (
                    <div key={st.key} className="text-center space-y-1">
                      <div
                        className={`w-5 h-5 mx-auto rounded-full flex items-center justify-center text-[9px] font-bold ${
                          done
                            ? "bg-emerald-500 text-white"
                            : active
                            ? "bg-brand-accent text-white ring-2 ring-brand-accent/25"
                            : "bg-surface border border-border-subtle text-text-muted"
                        }`}
                      >
                        {done ? <Check size={10} /> : idx + 1}
                      </div>
                      <span
                        className={`block text-[9px] leading-tight ${
                          active ? "font-bold text-brand-accent" : done ? "font-medium text-text-primary" : "text-text-muted"
                        }`}
                      >
                        {st.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Ringkasan item */}
        <div className="rounded-xl bg-black/5 dark:bg-white/5 border border-border-subtle p-3 text-xs space-y-1.5">
          {order.items.map((it, idx) => (
            <div key={it.id} className="flex justify-between gap-3">
              <span className="text-text-primary font-bold">
                #{idx + 1} {it.snapshotName}{" "}
                <span className="font-normal text-text-muted">
                  ({it.snapshotSize} · {it.snapshotColorName} × {it.quantity})
                </span>
              </span>
              <span className="font-bold text-text-primary shrink-0">{formatRupiah(it.lineTotalIdr)}</span>
            </div>
          ))}
          <div className="flex justify-between pt-1.5 border-t border-border-subtle font-bold">
            <span className="text-text-muted">Total</span>
            <span className="text-brand-accent">{formatRupiah(order.totalIdr)}</span>
          </div>
        </div>

        {/* Informasi Pengiriman & Lokasi OpenStreetMap (OSM) */}
        <div className="rounded-xl bg-surface/70 dark:bg-black/30 border border-border-subtle p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-text-primary flex items-center gap-1.5">
              <Truck size={14} className="text-brand-accent" />
              <span>Pengiriman & Lokasi Antar</span>
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-brand-accent/10 text-brand-accent border border-brand-accent/20">
              {order.deliveryMethod === "FREE_MAKASSAR"
                ? "🚀 Gratis Antar Makassar"
                : order.deliveryMethod === "PICKUP"
                  ? "🏬 Ambil di Workshop"
                  : "📦 Ekspedisi Nasional"}
            </span>
          </div>

          <div className="text-xs text-text-secondary space-y-1">
            {order.shippingAddress?.recipientName && (
              <p className="font-semibold text-text-primary">
                Penerima: {order.shippingAddress.recipientName}
              </p>
            )}
            <p className="text-[11px] leading-relaxed text-text-muted">
              {order.shippingAddress?.fullAddress
                ? `${order.shippingAddress.fullAddress}${order.shippingAddress.city ? `, ${order.shippingAddress.city}` : ""}`
                : order.deliveryMethod === "PICKUP"
                  ? "Workshop Kaos Kami Makassar (Kota Makassar, Sulawesi Selatan)"
                  : "Alamat pengiriman tercatat di sistem."}
            </p>
            {order.courierNotes &&
              (() => {
                const cleanNotes = order.courierNotes
                  .replace(/\[(CATSTOCK|CATSTOCK_OK|TIER|STOCK_OK|REVIEW|DITOLAK|E2E|TEST)[^\]]*\]/gi, "")
                  .replace(/\|+/g, " ")
                  .replace(/\s{2,}/g, " ")
                  .trim();
                if (!cleanNotes) return null;
                return (
                  <p className="text-[11px] text-amber-500/90 italic">
                    Catatan kurir: {cleanNotes}
                  </p>
                );
              })()}
          </div>

          {/* Peta Interaktif OpenStreetMap (OSM) */}
          <div className="pt-1">
            <OrderMiniLeafletMap
              orderId={order.id}
              orderNumber={order.orderNumber}
              recipientName={order.shippingAddress?.recipientName || "Pelanggan"}
              addressText={
                order.shippingAddress?.fullAddress ||
                (order.deliveryMethod === "PICKUP"
                  ? "Workshop Kaos Kami Makassar"
                  : "Kota Makassar")
              }
              notes={[order.courierNotes, order.shippingAddress?.notes].filter(Boolean).join(" ") || null}
              deliveryMethod={order.deliveryMethod}
              heightClass="h-40"
            />
          </div>
        </div>

        {/* Aksi: BAYAR (bila PENDING_PAYMENT) / INVOICE / KOMPLAIN */}
        {canPay && (
          <div className="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/25 space-y-2.5">
            <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <CreditCard size={14} /> Selesaikan pembayaran
            </p>
            <RepayButton
              orderId={order.id}
              orderNumber={order.orderNumber}
              totalAmountIdr={order.totalIdr}
            />
            <CancelOrderButton orderId={order.id} onCancelled={onClose} />
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/orders/${order.id}`}
            className="flex-1 min-w-[140px] px-3.5 py-2.5 rounded-xl bg-canvas border border-border-subtle hover:border-brand-accent text-text-primary font-semibold hover:text-brand-accent transition-colors flex items-center justify-center gap-1.5 text-xs"
            title="Buka nota resmi pesanan"
          >
            <ExternalLink size={13} className="text-brand-accent" />
            <span>Lihat Nota</span>
          </Link>
          <a
            href={shopWaLink(`Halo Admin Kaos Kami! Saya ingin menanyakan pesanan ${order.orderNumber}.`)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-w-[140px] px-3.5 py-2.5 rounded-xl bg-canvas border border-border-subtle hover:border-emerald-500 text-text-primary font-semibold hover:text-emerald-500 transition-colors flex items-center justify-center gap-1.5 text-xs"
          >
            <MessageCircleWarning size={13} className="text-emerald-500" />
            <span>Tanya Admin</span>
          </a>
        </div>

        <ComplaintForm orderId={order.id} />
      </div>
    </div>,
    document.body
  );
}
