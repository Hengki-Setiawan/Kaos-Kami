"use client";

import React, { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Package,
  Layers,
  MapPin,
  Sparkles,
  ChevronRight,
  Clock,
  CheckCircle2,
  Truck,
  Copy,
  Check,
  Palette,
  Printer,
  MessageSquare,
  ShoppingBag,
  Tag,
  Eye,
  X,
  Bell,
  CreditCard,
  ShieldCheck,
  AlertCircle,
  UserCheck,
  LogOut,
  Settings,
  KeyRound,
} from "lucide-react";
import { signOut, authClient } from "@/lib/auth-client";
import { useCartStore } from "@/store/useCartStore";
import { ReorderButton } from "@/components/commerce/ReorderButton";
import { DesignCardActions } from "@/components/commerce/DesignCardActions";
import { AddressBook } from "@/components/commerce/AddressBook";
import { UserProfileCard } from "@/components/commerce/UserProfileCard";
import { OrderDetailModal } from "@/components/commerce/OrderDetailModal";
import { NotificationList } from "@/components/commerce/NotificationList";
import { VoucherShelf } from "@/components/commerce/VoucherShelf";
import { UserAvatar, GarmentSilhouette } from "@/lib/avatarPresets";
import { Z_CLASS_MODAL, Z_CLASS_POPOVER } from "@/lib/zIndex";

interface OrderItemData {
  id: string;
  productVariantId: string | null;
  designId: string | null;
  quantity: number;
  unitPriceIdr: number;
  lineTotalIdr: number;
  snapshotName: string;
  snapshotImageUrl?: string | null;
  snapshotSize: string;
  snapshotColorName: string;
}

interface OrderData {
  id: string;
  userId: string;
  orderNumber: string;
  status: string;
  deliveryMethod: string;
  subtotalIdr: number;
  shippingCostIdr: number;
  discountIdr: number;
  totalIdr: number;
  trackingNumber: string | null;
  courierNotes: string | null;
  notes: string | null;
  reviewNote?: string | null;
  createdAt: string | Date;
  items: OrderItemData[];
  shippingAddress?: {
    recipientName?: string;
    fullAddress?: string;
    city?: string;
    notes?: string | null;
  } | null;
  payment?: {
    method?: string | null;
    status?: string;
  } | null;
}

interface DesignData {
  id: string;
  title: string;
  colorHex: string;
  colorName: string;
  size: string;
  calculatedPriceIdr: number;
  previewImageFrontUrl?: string | null;
  previewImageBackUrl?: string | null;
  decals?: any;
  createdAt: string | Date;
  updatedAt?: string | Date | null;
  category?: {
    name?: string;
    slug?: string;
  } | null;
}

interface CustomerDashboardViewProps {
  orders: OrderData[];
  designs: DesignData[];
  addresses: any[];
  user: {
    id: string;
    name?: string | null;
    email?: string | null;
    phoneNumber?: string | null;
    phoneVerified?: boolean;
    image?: string | null;
    agreementAcceptedAt?: string | null;
    role?: string;
  } | null;
  ordersNextCursor?: string | null;
  designsNextCursor?: string | null;
  addressesNextCursor?: string | null;
  currentCursors?: {
    ordersCursor?: string | null;
    designsCursor?: string | null;
    addressesCursor?: string | null;
  };
  scope?: "mine" | "all";
  canSeeAll?: boolean;
  maxDesignsQuota?: number;
  initialNotifications?: any[];
}

const STATUS_DISPLAY: Record<string, { label: string; cls: string }> = {
  DESIGN_REVIEW: {
    label: "Pengecekan Desain",
    cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25",
  },
  PENDING_PAYMENT: {
    label: "Menunggu Bayar",
    cls: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25",
  },
  PAYMENT_CONFIRMED: {
    label: "Pembayaran Lunas",
    cls: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/25",
  },
  IN_PRODUCTION_QUEUE: {
    label: "Masuk Antrean Cetak",
    cls: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/25",
  },
  PRINTING: {
    label: "Sedang Dicetak & Disablon",
    cls: "bg-brand-accent/10 text-brand-accent border-brand-accent/25",
  },
  PRESSING: {
    label: "Sedang Dicetak & Disablon",
    cls: "bg-brand-accent/10 text-brand-accent border-brand-accent/25",
  },
  QUALITY_CHECK: {
    label: "Pengecekan Kualitas",
    cls: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/25",
  },
  PACKAGING: {
    label: "Sedang Dikemas",
    cls: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/25",
  },
  READY_TO_SHIP: {
    label: "Siap Diambil / Dikirim",
    cls: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/25",
  },
  SHIPPED: {
    label: "Dalam Pengiriman",
    cls: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/25",
  },
  DELIVERED: {
    label: "Sudah Sampai",
    cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
  },
  COMPLETED: {
    label: "Selesai",
    cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
  },
  CANCELLED: {
    label: "Dibatalkan",
    cls: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25",
  },
  REJECTED: {
    label: "Ditolak Workshop",
    cls: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25",
  },
  REFUNDED: {
    label: "Dana Dikembalikan",
    cls: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25",
  },
};

function getDeliveryLabel(method: string): string {
  switch (method) {
    case "PICKUP":
      return "Ambil di Workshop";
    case "FREE_MAKASSAR":
      return "Gratis Antar Makassar";
    case "EXPEDITION":
    case "EXPEDITION_MANUAL":
    case "NATIONAL":
      return "Ekspedisi Luar Kota";
    default:
      return method.replace(/_/g, " ");
  }
}

function formatRupiah(n: number) {
  return "Rp " + Number(n || 0).toLocaleString("id-ID");
}

function getPreviewSrc(url: string | null | undefined, updatedAt?: string | Date | null): string {
  if (!url) return "";
  if (url.startsWith("data:") || url.startsWith("blob:")) return url;
  const v = updatedAt ? new Date(updatedAt).getTime() : Date.now();
  return url.includes("?") ? `${url}&v=${v}` : `${url}?v=${v}`;
}

export function isExpressOrder(order: { courierNotes?: string | null }): boolean {
  const n = order.courierNotes || "";
  return n.includes("[TIER:EXPRESS_24H]") || n.includes("EXPRESS");
}

function getOrderEta(order: OrderData): string {
  if (isExpressOrder(order)) {
    return "Layanan Kilat: estimasi siap ~24 jam";
  }
  const orderDate = new Date(order.createdAt);
  const targetDate = new Date(orderDate);
  targetDate.setDate(targetDate.getDate() + 2);
  if (targetDate.getDay() === 0) targetDate.setDate(targetDate.getDate() + 1);
  const dateStr = targetDate.toLocaleDateString("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  return `Estimasi selesai ~${dateStr}`;
}

export function CustomerDashboardView({
  orders,
  designs,
  addresses,
  user,
  ordersNextCursor,
  designsNextCursor,
  addressesNextCursor,
  currentCursors,
  canSeeAll = false,
  maxDesignsQuota = 30,
  initialNotifications = [],
}: CustomerDashboardViewProps) {
  const moreHref = (key: "ordersCursor" | "designsCursor" | "addressesCursor", val: string | null | undefined) => {
    if (!val) return null;
    const params = new URLSearchParams();
    if (currentCursors?.ordersCursor) params.set("ordersCursor", currentCursors.ordersCursor);
    if (currentCursors?.designsCursor) params.set("designsCursor", currentCursors.designsCursor);
    if (currentCursors?.addressesCursor) params.set("addressesCursor", currentCursors.addressesCursor);
    params.set(key, val);
    return `/dashboard/orders?${params.toString()}`;
  };

  const [currentUser, setCurrentUser] = useState(user);
  const [activeTab, setActiveTab] = useState<"orders" | "designs" | "account">("orders");
  const [orderFilter, setOrderFilter] = useState<"ALL" | "ACTIVE" | "SHIPPED" | "COMPLETED" | "CANCELLED">("ALL");
  const [copiedResi, setCopiedResi] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  // Notifikasi drawer/modal ringkas lewat ikon lonceng di header
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(initialNotifications.length);
  const [prefetchedNotifs, setPrefetchedNotifs] = useState<any[] | null>(initialNotifications);

  // Pesan langsung dari desain tersimpan
  const addItem = useCartStore((s) => s.addItem);
  const openCart = useCartStore((s) => s.openCart);
  const [orderingDesign, setOrderingDesign] = useState<DesignData | null>(null);
  const [orderDesignSize, setOrderDesignSize] = useState("L");
  const [orderDesignQty, setOrderDesignQty] = useState(1);

  // Pratinjau desain modal
  const [previewDesign, setPreviewDesign] = useState<DesignData | null>(null);
  const [previewSide, setPreviewSide] = useState<"front" | "back" | "artwork">("front");

  // Modal detail pesanan
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const selectedOrder = selectedOrderId ? orders.find((o) => o.id === selectedOrderId) || null : null;

  useEffect(() => {
    setMounted(true);
    try {
      const seenAt = Number(localStorage.getItem("kaoskami_notif_seen") || 0);
      const unread = initialNotifications.filter((i: any) => new Date(i.createdAt).getTime() > seenAt).length;
      setUnreadNotifCount(unread);
    } catch {}
  }, [initialNotifications]);

  useEffect(() => {
    if (!notifOpen && !previewDesign && !orderingDesign) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (notifOpen) setNotifOpen(false);
      if (previewDesign) setPreviewDesign(null);
      if (orderingDesign) setOrderingDesign(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [notifOpen, previewDesign, orderingDesign]);

  const copyResi = async (resi: string) => {
    setCopyError(null);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(resi);
      } else {
        throw new Error("no-clipboard");
      }
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = resi;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (!ok) throw new Error("copy-failed");
      } catch {
        setCopyError("Gagal menyalin otomatis — silakan salin nomor resi secara manual.");
        return;
      }
    }
    setCopiedResi(resi);
    setTimeout(() => setCopiedResi(null), 2500);
  };

  // Hitungan checklist Siap Pesan Kilat
  const isWaVerified = Boolean(currentUser?.phoneVerified && currentUser?.phoneNumber);
  const hasAddress = addresses.length > 0;
  const hasAgreement = Boolean(currentUser?.agreementAcceptedAt);
  const readyCount = [isWaVerified, hasAddress, hasAgreement].filter(Boolean).length;
  const isExpressReady = readyCount === 3;

  const orderCounts = useMemo(() => {
    let active = 0;
    let shipped = 0;
    let completed = 0;
    let cancelled = 0;
    for (const o of orders) {
      if (["CANCELLED", "REFUNDED"].includes(o.status)) {
        cancelled++;
      } else if (o.status === "COMPLETED") {
        completed++;
      } else if (["READY_TO_SHIP", "SHIPPED", "DELIVERED"].includes(o.status)) {
        shipped++;
      } else {
        active++;
      }
    }
    return { all: orders.length, active, shipped, completed, cancelled };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    if (orderFilter === "ACTIVE") {
      return orders.filter(
        (o) =>
          !["CANCELLED", "REFUNDED", "COMPLETED", "READY_TO_SHIP", "SHIPPED", "DELIVERED"].includes(
            o.status
          )
      );
    }
    if (orderFilter === "SHIPPED") {
      return orders.filter((o) => ["READY_TO_SHIP", "SHIPPED", "DELIVERED"].includes(o.status));
    }
    if (orderFilter === "COMPLETED") {
      return orders.filter((o) => o.status === "COMPLETED");
    }
    if (orderFilter === "CANCELLED") {
      return orders.filter((o) => ["CANCELLED", "REFUNDED"].includes(o.status));
    }
    return orders;
  }, [orders, orderFilter]);

  return (
    <div className="space-y-5 font-sans">
      {/* ============================================================== */}
      {/* 1. HEADER AKUN BERSIH (CALM FLAT SURFACE + AVATAR + LONCENG)   */}
      {/* ============================================================== */}
      <section
        aria-label="Profil Pengguna"
        className="p-5 sm:p-6 rounded-2xl bg-surface border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab("account")}
            title="Ubah avatar & profil"
            className="rounded-2xl focus:outline-none focus:ring-2 focus:ring-brand-accent/40 cursor-pointer shrink-0 transition-transform hover:scale-[1.03]"
          >
            <UserAvatar
              image={currentUser?.image}
              seed={currentUser?.id}
              name={currentUser?.name}
              size={52}
              className="border border-border-subtle"
            />
          </button>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display font-bold text-lg sm:text-xl tracking-tight text-text-primary truncate">
                {currentUser?.name || "Pelanggan Kaos Kami"}
              </h1>
              {isWaVerified ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold">
                  <ShieldCheck size={12} />
                  <span>WA Terverifikasi</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab("account")}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-400 text-[11px] font-semibold hover:bg-amber-500/20 cursor-pointer transition-colors"
                >
                  <AlertCircle size={12} />
                  <span>Verifikasi WA</span>
                </button>
              )}
            </div>
            <p className="text-xs text-text-muted truncate">
              {currentUser?.email || "-"} · {currentUser?.phoneNumber || "Belum ada nomor WA"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setNotifOpen(true)}
            aria-label="Buka notifikasi pesanan"
            className="relative px-3.5 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-slate-300 text-text-primary text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors shadow-xs"
          >
            <Bell size={15} className="text-text-muted" />
            <span className="hidden sm:inline">Notifikasi</span>
            {unreadNotifCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-brand-accent text-white text-[10px] font-bold leading-4">
                {unreadNotifCount}
              </span>
            )}
          </button>

          <Link
            href="/studio"
            className="flex-1 sm:flex-none justify-center py-2.5 px-4 sm:px-5 rounded-xl bg-brand-accent text-white font-semibold text-xs hover:brightness-110 active:scale-[0.98] transition-[filter,transform] flex items-center gap-2"
          >
            <Sparkles size={14} />
            <span>Buat Desain</span>
          </Link>

          <button
            type="button"
            onClick={async () => {
              try {
                await signOut();
              } finally {
                window.location.href = "/";
              }
            }}
            aria-label="Keluar dari akun"
            title="Keluar dari akun"
            className="px-3 py-2.5 rounded-xl bg-canvas border border-border-subtle hover:border-red-500/40 hover:text-red-500 text-text-muted text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <LogOut size={14} />
            <span className="hidden md:inline">Keluar</span>
          </button>
        </div>
      </section>

      {/* ============================================================== */}
      {/* 2. CHECKLIST SIAP PESAN KILAT (EXPRESS CHECKOUT READINESS)     */}
      {/* ============================================================== */}
      {isExpressReady ? (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/8 border border-emerald-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
            <UserCheck size={15} className="shrink-0" />
            <span>
              <strong>Siap Pesan Kilat:</strong> Checkout lebih cepat tanpa ulang isi alamat atau verifikasi WA.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("account")}
            className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            Kelola Akun
          </button>
        </div>
      ) : (
        <section
          aria-label="Kelengkapan Siap Pesan Kilat"
          className="p-3.5 sm:p-4 rounded-2xl bg-surface border border-border-subtle space-y-2.5 sm:space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-text-primary">
              Siap Pesan Kilat ({readyCount}/3)
            </span>
            <button
              type="button"
              onClick={() => setActiveTab("account")}
              className="text-xs font-semibold text-brand-accent hover:underline cursor-pointer shrink-0"
            >
              Lengkapi sekarang →
            </button>
          </div>

          <div className="hidden sm:grid sm:grid-cols-3 gap-2 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("account")}
              className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                isWaVerified
                  ? "bg-emerald-500/8 border-emerald-500/25 text-emerald-700 dark:text-emerald-400"
                  : "bg-canvas border-border-subtle text-text-muted hover:border-brand-accent/40 hover:text-text-primary"
              }`}
            >
              <span className="font-medium truncate">1. Nomor WA Terverifikasi</span>
              {isWaVerified ? <CheckCircle2 size={14} className="shrink-0" /> : <ChevronRight size={14} className="shrink-0" />}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("account")}
              className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                hasAddress
                  ? "bg-emerald-500/8 border-emerald-500/25 text-emerald-700 dark:text-emerald-400"
                  : "bg-canvas border-border-subtle text-text-muted hover:border-brand-accent/40 hover:text-text-primary"
              }`}
            >
              <span className="font-medium truncate">2. Alamat Pengiriman Utama</span>
              {hasAddress ? <CheckCircle2 size={14} className="shrink-0" /> : <ChevronRight size={14} className="shrink-0" />}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("account")}
              className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                hasAgreement
                  ? "bg-emerald-500/8 border-emerald-500/25 text-emerald-700 dark:text-emerald-400"
                  : "bg-canvas border-border-subtle text-text-muted hover:border-brand-accent/40 hover:text-text-primary"
              }`}
            >
              <span className="font-medium truncate">3. Ketentuan & Garansi</span>
              {hasAgreement ? <CheckCircle2 size={14} className="shrink-0" /> : <ChevronRight size={14} className="shrink-0" />}
            </button>
          </div>
        </section>
      )}

      {/* ============================================================== */}
      {/* 3. NAVIGASI 3 TAB UTAMA (RAPI DI DESKTOP & MOBILE)             */}
      {/* ============================================================== */}
      <nav
        aria-label="Menu Dashboard Pelanggan"
        className="grid grid-cols-3 sm:flex sm:items-center gap-1 border-b border-border-subtle pb-px"
      >
          <button
            type="button"
            onClick={() => setActiveTab("orders")}
            className={`px-2 sm:px-4 py-2.5 text-[11px] sm:text-sm font-semibold flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "orders"
                ? "border-brand-accent text-brand-accent"
                : "border-transparent text-slate-600 dark:text-slate-300 hover:text-text-primary"
            }`}
          >
          <Package size={14} className="shrink-0" />
          <span>Pesanan</span>
          <span className="px-1.5 py-0.2 rounded-full bg-surface-elevated text-text-muted text-[10px] sm:text-[11px] font-mono">
            {orders.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("designs")}
          className={`px-2 sm:px-4 py-2.5 text-[11px] sm:text-sm font-semibold flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === "designs"
              ? "border-brand-accent text-brand-accent"
              : "border-transparent text-slate-600 dark:text-slate-300 hover:text-text-primary"
          }`}
        >
          <Layers size={14} className="shrink-0" />
          <span className="sm:hidden">Desain</span>
          <span className="hidden sm:inline">Desain Saya</span>
          <span className="px-1.5 py-0.2 rounded-full bg-surface-elevated text-text-muted text-[10px] sm:text-[11px] font-mono">
            {designs.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("account")}
          className={`px-2 sm:px-4 py-2.5 text-[11px] sm:text-sm font-semibold flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === "account"
              ? "border-brand-accent text-brand-accent"
              : "border-transparent text-slate-600 dark:text-slate-300 hover:text-text-primary"
          }`}
        >
          <Settings size={14} className="shrink-0" />
          <span className="sm:hidden">Pengaturan</span>
          <span className="hidden sm:inline">Pengaturan Akun</span>
        </button>
      </nav>

      {/* ============================================================== */}
      {/* TAB 1: PESANAN                                                 */}
      {/* ============================================================== */}
      {activeTab === "orders" && (
        <div className="space-y-4">
          {orders.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {[
                { key: "ALL", label: "Semua", count: orderCounts.all },
                { key: "ACTIVE", label: "Diproses", count: orderCounts.active },
                { key: "SHIPPED", label: "Dikirim", count: orderCounts.shipped },
                { key: "COMPLETED", label: "Selesai", count: orderCounts.completed },
                { key: "CANCELLED", label: "Dibatalkan", count: orderCounts.cancelled },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setOrderFilter(tab.key as any)}
                  className={`py-1.5 px-3 rounded-full text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer border ${
                    orderFilter === tab.key
                      ? "bg-brand-accent text-white border-brand-accent"
                      : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[10px] font-mono ${
                      orderFilter === tab.key ? "text-white/90" : "text-text-muted"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          )}

          {copyError && (
            <p className="text-xs text-amber-500 px-1">{copyError}</p>
          )}

          {orders.length === 0 ? (
            <div className="p-8 sm:p-10 text-center rounded-2xl bg-surface border border-border-subtle text-text-muted space-y-3">
              <Package size={32} className="mx-auto text-text-muted/60" />
              <p className="text-sm font-bold text-text-primary">Belum Ada Pesanan</p>
              <p className="text-xs max-w-sm mx-auto text-text-muted">
                Buka Studio Desain untuk membuat kaos atau hoodie sablon sesuai selera Anda.
              </p>
              <Link
                href="/studio"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-accent text-white text-xs font-semibold hover:brightness-110 transition-[filter]"
              >
                <Sparkles size={13} />
                <span>Mulai Desain</span>
              </Link>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-surface border border-border-subtle text-text-muted space-y-2.5">
              <p className="text-xs font-semibold text-text-primary">
                Tidak ada pesanan pada filter status ini.
              </p>
              <button
                type="button"
                onClick={() => setOrderFilter("ALL")}
                className="px-4 py-1.5 rounded-xl bg-canvas border border-border-subtle hover:border-brand-accent text-brand-accent text-xs font-semibold cursor-pointer"
              >
                Tampilkan Semua ({orders.length})
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((order) => {
                const statusMeta = STATUS_DISPLAY[order.status] || {
                  label: order.status.replace(/_/g, " "),
                  cls: "bg-surface-elevated text-text-primary border-border-subtle",
                };
                const isCancelled = order.status === "CANCELLED" || order.status === "REFUNDED";
                const isFinished = order.status === "COMPLETED";
                const firstItem = order.items[0];
                const extraItemsCount = Math.max(0, order.items.length - 1);
                const totalPcs = order.items.reduce((s, it) => s + it.quantity, 0);

                return (
                  <div
                    key={order.id}
                    onClick={(e) => {
                      const t = e.target as HTMLElement | null;
                      if (t?.closest?.("button, a, input, textarea, select")) return;
                      setSelectedOrderId(order.id);
                    }}
                    className="rounded-2xl bg-surface border border-border-subtle p-4 sm:p-5 space-y-3.5 hover:border-brand-accent/40 transition-colors cursor-pointer"
                    title="Klik untuk melihat detail & perjalanan pesanan"
                  >
                    {/* Top Row: Nomor Order + Status + Total */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-border-subtle/70">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-text-primary text-sm">
                            {order.orderNumber}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusMeta.cls}`}
                          >
                            {statusMeta.label}
                          </span>
                        </div>
                        <p className="text-text-muted text-[11px]">
                          {new Date(order.createdAt).toLocaleDateString("id-ID", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}{" "}
                          · {getDeliveryLabel(order.deliveryMethod)}
                          {!isCancelled && !isFinished ? ` · ${getOrderEta(order)}` : ""}
                        </p>
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <span className="text-[11px] text-text-muted block">Total</span>
                        <span className="font-mono font-bold text-brand-accent text-base">
                          {formatRupiah(order.totalIdr)}
                        </span>
                      </div>
                    </div>

                    {/* Ringkasan Item Ringkas */}
                    {firstItem && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-text-primary truncate">
                            {firstItem.snapshotName}
                            {extraItemsCount > 0 ? ` (+${extraItemsCount} item lain)` : ""}
                          </p>
                          <p className="text-[11px] text-text-muted">
                            {firstItem.snapshotSize} · {firstItem.snapshotColorName} · Total {totalPcs} pcs
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Resi Pengiriman (bila ada) */}
                    {order.trackingNumber && (
                      <div className="px-3 py-2 rounded-xl bg-emerald-500/8 border border-emerald-500/25 flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <Truck size={14} className="text-emerald-500 shrink-0" />
                          <span className="text-text-muted text-[11px] shrink-0">Resi:</span>
                          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 truncate">
                            {order.trackingNumber}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyResi(order.trackingNumber!)}
                          className="py-1 px-2.5 rounded-lg bg-surface border border-border-subtle hover:border-emerald-500 text-text-primary font-semibold text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {copiedResi === order.trackingNumber ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                          <span>{copiedResi === order.trackingNumber ? "Tersalin" : "Salin"}</span>
                        </button>
                      </div>
                    )}

                    {/* Footer Aksi Bersih (Maksimal 1 Tombol Utama + Detail + Utilitas Ringan) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {order.status === "PENDING_PAYMENT" ? (
                          <button
                            type="button"
                            onClick={() => setSelectedOrderId(order.id)}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <CreditCard size={13} />
                            <span>Bayar Sekarang</span>
                          </button>
                        ) : order.status === "COMPLETED" || order.status === "DELIVERED" ? (
                          <ReorderButton
                            userId={order.userId || user?.id || ""}
                            items={(order.items || []).map((it) => ({
                              productVariantId: it.productVariantId,
                              designId: it.designId,
                              quantity: it.quantity,
                              unitPriceIdr: it.unitPriceIdr,
                              name: it.snapshotName,
                              size: it.snapshotSize,
                              colorName: it.snapshotColorName,
                              image: it.snapshotImageUrl,
                            }))}
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => setSelectedOrderId(order.id)}
                            className="px-3.5 py-2 rounded-xl bg-brand-accent text-white font-semibold text-xs flex items-center gap-1.5 hover:brightness-110 cursor-pointer transition-[filter]"
                          >
                            <Clock size={13} />
                            <span>Lacak & Detail</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setSelectedOrderId(order.id)}
                          className="px-3 py-2 rounded-xl bg-canvas border border-border-subtle hover:border-border-strong text-text-primary font-semibold text-xs flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <span>Detail</span>
                          <ChevronRight size={13} />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            window.dispatchEvent(
                              new CustomEvent("open-kamito-chat", {
                                detail: { orderId: order.id, orderNumber: order.orderNumber },
                              })
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-elevated text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <MessageSquare size={12} />
                          <span>Tanya CS</span>
                        </button>

                        <Link
                          href={`/orders/${order.id}`}
                          className="px-2.5 py-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-elevated text-[11px] font-medium flex items-center gap-1 transition-colors"
                        >
                          <Printer size={12} />
                          <span>{order.status === "PENDING_PAYMENT" ? "Tagihan" : "Nota"}</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {(() => {
            const href = moreHref("ordersCursor", ordersNextCursor);
            if (!href) return null;
            return (
              <div className="pt-2 text-center">
                <Link
                  href={href}
                  className="inline-block px-4 py-2 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-brand-accent text-xs font-semibold"
                >
                  Muat Pesanan Sebelumnya
                </Link>
              </div>
            );
          })()}

          {selectedOrder && (
            <OrderDetailModal
              order={selectedOrder}
              onClose={() => setSelectedOrderId(null)}
              isAdmin={canSeeAll}
            />
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: DESAIN SAYA                                             */}
      {/* ============================================================== */}
      {activeTab === "designs" && (
        <div className="space-y-4">
          <div className="px-4 py-3 rounded-xl bg-surface border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-text-primary">
              {designs.length} Desain Tersimpan
            </span>
            <span className="text-text-muted text-[11px]">
              Kapasitas simpan maksimal {maxDesignsQuota} desain di akun Anda
            </span>
          </div>

          {designs.length === 0 ? (
            <div className="p-8 sm:p-10 text-center rounded-2xl bg-surface border border-border-subtle text-text-muted space-y-3">
              <Layers size={32} className="mx-auto text-text-muted/60" />
              <p className="text-sm font-bold text-text-primary">Belum Ada Desain Tersimpan</p>
              <p className="text-xs max-w-sm mx-auto text-text-muted">
                Buka Studio Desain, pasang gambar atau teks pilihan Anda, lalu simpan agar mudah dipesan kapan saja.
              </p>
              <Link
                href="/studio"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-accent text-white text-xs font-semibold hover:brightness-110 transition-[filter]"
              >
                <Sparkles size={13} />
                <span>Buka Studio Desain</span>
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {designs.map((design) => (
                <div
                  key={design.id}
                  className="rounded-2xl bg-surface border border-border-subtle p-4 space-y-3 hover:border-brand-accent/40 transition-colors flex flex-col justify-between"
                >
                  <div className="space-y-2.5">
                    <div className="w-full h-52 rounded-xl bg-canvas border border-border-subtle overflow-hidden flex items-center justify-center relative">
                      {(design.previewImageFrontUrl || design.previewImageBackUrl) &&
                      /^(https?:\/\/|data:image\/|\/)/.test(
                        (design.previewImageFrontUrl || design.previewImageBackUrl) as string
                      ) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={getPreviewSrc(
                            design.previewImageFrontUrl || design.previewImageBackUrl,
                            design.updatedAt
                          )}
                          alt={design.title}
                          loading="lazy"
                          className="w-full h-full object-contain p-2 hover:scale-[1.03] transition-transform duration-300"
                        />
                      ) : (
                        <div className="text-center space-y-1.5 p-3 flex flex-col items-center justify-center">
                          <GarmentSilhouette
                            slug={design.category?.slug}
                            title={design.title}
                            colorHex={design.colorHex}
                          />
                          <span className="text-[11px] font-medium text-text-muted">
                            {design.colorName} · {design.size}
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setPreviewSide("front");
                          setPreviewDesign(design);
                        }}
                        className="absolute bottom-2 left-2 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/70 hover:bg-brand-accent text-white text-[11px] font-semibold transition-colors cursor-pointer"
                        title="Lihat tampilan penuh"
                      >
                        <Eye size={12} />
                        <span>Lihat</span>
                      </button>
                    </div>

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-bold text-text-primary text-sm line-clamp-2 leading-snug" title={design.title}>
                          {design.title}
                        </h3>
                        <p className="text-[11px] text-text-muted truncate mt-0.5">
                          {design.size} · {design.colorName}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-brand-accent text-xs shrink-0 pt-0.5">
                        {formatRupiah(design.calculatedPriceIdr)}
                      </span>
                    </div>
                  </div>

                  {/* Toolbar Bawah: Pesan + Edit + Menu Titik Tiga */}
                  <div className="flex items-center gap-2 pt-2 border-t border-border-subtle/70">
                    <button
                      type="button"
                      onClick={() => {
                        setOrderingDesign(design);
                        setOrderDesignSize(design.size || "L");
                        setOrderDesignQty(1);
                      }}
                      className="flex-1 h-9 px-3 rounded-xl bg-brand-accent hover:brightness-110 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-[filter]"
                    >
                      <ShoppingBag size={13} />
                      <span>Pesan</span>
                    </button>

                    <Link
                      href={`/studio?designId=${design.id}`}
                      className="flex-1 h-9 px-3 rounded-xl bg-canvas border border-border-subtle hover:border-brand-accent text-text-primary font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Sparkles size={12} className="text-brand-accent" />
                      <span>Edit Desain</span>
                    </Link>

                    <DesignCardActions
                      id={design.id}
                      title={design.title}
                      compactMenu
                      downloadUrl={design.previewImageFrontUrl}
                      downloadFilename={`${design.title.toLowerCase().replace(/\s+/g, "-")}-desain.png`}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {(() => {
            const href = moreHref("designsCursor", designsNextCursor);
            if (!href) return null;
            return (
              <div className="pt-2 text-center">
                <Link
                  href={href}
                  className="inline-block px-4 py-2 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-brand-accent text-xs font-semibold"
                >
                  Muat Desain Lainnya
                </Link>
              </div>
            );
          })()}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: AKUN, ALAMAT & VOUCHER                                  */}
      {/* ============================================================== */}
      {activeTab === "account" && (
        <div className="space-y-6">
          <UserProfileCard
            user={currentUser}
            onProfileUpdated={(updated) => setCurrentUser((prev: any) => ({ ...prev, ...updated }))}
          />

          <div className="space-y-2">
            <AddressBook
              initial={addresses}
              defaultRecipientName={currentUser?.name || ""}
              defaultPhoneNumber={currentUser?.phoneNumber || ""}
            />
            {(() => {
              const href = moreHref("addressesCursor", addressesNextCursor);
              if (!href) return null;
              return (
                <div className="pt-1 text-center">
                  <Link
                    href={href}
                    className="inline-block px-4 py-2 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-brand-accent text-xs font-semibold"
                  >
                    Muat Alamat Lainnya
                  </Link>
                </div>
              );
            })()}
          </div>

          <section aria-label="Voucher Promo Saya" className="space-y-3">
            <div className="flex items-center gap-2 text-text-primary font-bold text-sm">
              <Tag size={15} className="text-brand-accent" />
              <span>Voucher Promo Tersedia</span>
            </div>
            <VoucherShelf />
          </section>

          <AccountPasswordCard />
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL NOTIFIKASI RINGKAS (PENGGANTI TAB NOTIFIKASI)            */}
      {/* ============================================================== */}
      {mounted && notifOpen && createPortal(
        <div
          className={`fixed inset-0 ${Z_CLASS_POPOVER} flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/65 backdrop-blur-xs`}
          onClick={() => {
            setNotifOpen(false);
            try {
              const seenAt = Number(localStorage.getItem("kaoskami_notif_seen") || 0);
              if (seenAt > 0) setUnreadNotifCount(0);
            } catch {}
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Notifikasi Status Pesanan"
        >
          <div
            className="w-full sm:max-w-lg max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-surface border border-border-subtle p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <div className="flex items-center gap-2">
                <Bell size={16} className="text-brand-accent" />
                <h3 className="font-bold text-sm text-text-primary">Kabar & Update Pesanan</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  try {
                    const seenAt = Number(localStorage.getItem("kaoskami_notif_seen") || 0);
                    if (seenAt > 0) setUnreadNotifCount(0);
                  } catch {}
                }}
                className="p-1.5 rounded-lg hover:bg-surface-elevated text-text-muted hover:text-text-primary cursor-pointer"
                aria-label="Tutup notifikasi"
              >
                <X size={16} />
              </button>
            </div>
            <NotificationList initialItems={prefetchedNotifs} />
          </div>
        </div>,
        document.body
      )}

      {/* ============================================================== */}
      {/* MODAL PESAN LANGSUNG DARI DESAIN TERSIMPAN                     */}
      {/* ============================================================== */}
      {mounted && orderingDesign && createPortal(
        <div
          className={`fixed inset-0 ${Z_CLASS_MODAL} flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs`}
          onClick={() => setOrderingDesign(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Pesan desain langsung"
        >
          <div
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-surface border border-border-subtle p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <div className="flex items-center gap-2">
                <ShoppingBag size={16} className="text-brand-accent" />
                <h3 className="font-bold text-sm text-text-primary">Pesan Desain Ini</h3>
              </div>
              <button
                type="button"
                onClick={() => setOrderingDesign(null)}
                aria-label="Tutup modal pesan desain"
                className="p-1 rounded-lg hover:bg-surface-elevated text-text-muted hover:text-text-primary cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-xl bg-canvas border border-border-subtle">
              <div className="w-12 h-12 rounded-lg bg-surface border border-border-subtle overflow-hidden flex items-center justify-center shrink-0">
                {orderingDesign.previewImageFrontUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={getPreviewSrc(orderingDesign.previewImageFrontUrl, orderingDesign.updatedAt)}
                    alt={orderingDesign.title}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div
                    className="w-6 h-6 rounded-full"
                    style={{ backgroundColor: orderingDesign.colorHex }}
                  />
                )}
              </div>
              <div className="min-w-0">
                <h4 className="font-bold text-xs text-text-primary truncate">{orderingDesign.title}</h4>
                <p className="text-[11px] text-text-muted">
                  {orderingDesign.colorName} · {orderingDesign.category?.name || "Pakaian Kustom"}
                </p>
                <p className="text-xs font-bold text-brand-accent mt-0.5 font-mono">
                  Rp {orderingDesign.calculatedPriceIdr.toLocaleString("id-ID")} / pcs
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-text-muted block">PILIH UKURAN</label>
              <div className="grid grid-cols-5 gap-1.5">
                {["S", "M", "L", "XL", "XXL"].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setOrderDesignSize(sz)}
                    className={`py-1.5 rounded-lg text-xs font-bold transition-colors border cursor-pointer ${
                      orderDesignSize === sz
                        ? "bg-brand-accent text-white border-brand-accent"
                        : "bg-canvas border-border-subtle text-text-muted hover:text-text-primary"
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-text-muted block">JUMLAH (PCS)</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOrderDesignQty((q) => Math.max(1, q - 1))}
                  className="w-9 h-9 rounded-lg bg-canvas border border-border-subtle hover:border-brand-accent font-bold text-sm flex items-center justify-center cursor-pointer"
                >
                  -
                </button>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={orderDesignQty}
                  onChange={(e) => setOrderDesignQty(Math.max(1, Math.min(100, parseInt(e.target.value) || 1)))}
                  className="flex-1 py-1.5 px-3 rounded-lg bg-canvas border border-border-subtle text-center font-mono font-bold text-sm text-text-primary focus:outline-none focus:border-brand-accent"
                />
                <button
                  type="button"
                  onClick={() => setOrderDesignQty((q) => Math.min(100, q + 1))}
                  className="w-9 h-9 rounded-lg bg-canvas border border-border-subtle hover:border-brand-accent font-bold text-sm flex items-center justify-center cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-border-subtle space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-text-muted">Subtotal ({orderDesignQty} pcs)</span>
                <span className="text-brand-accent text-sm font-mono">
                  Rp {(orderingDesign.calculatedPriceIdr * orderDesignQty).toLocaleString("id-ID")}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  addItem({
                    id: orderingDesign.id,
                    name: `${orderingDesign.title} (${orderDesignSize})`,
                    priceIdr: orderingDesign.calculatedPriceIdr,
                    size: orderDesignSize,
                    colorName: orderingDesign.colorName,
                    colorHex: orderingDesign.colorHex,
                    image: orderingDesign.previewImageFrontUrl || "/products/tshirt-black.jpg",
                    quantity: orderDesignQty,
                    isCustom: true,
                    apparelSlug: orderingDesign.category?.slug || "tshirt",
                    designId: orderingDesign.id,
                  });
                  setOrderingDesign(null);
                  openCart();
                }}
                className="w-full py-2.5 rounded-xl bg-brand-accent hover:brightness-110 text-white font-semibold text-xs transition-[filter] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ShoppingBag size={14} />
                <span>Masukkan ke Keranjang</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ============================================================== */}
      {/* MODAL PRATINJAU DESAIN RINGKAS                                 */}
      {/* ============================================================== */}
      {mounted && previewDesign && createPortal(
        <div
          className={`fixed inset-0 ${Z_CLASS_MODAL} flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs`}
          onClick={() => setPreviewDesign(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau desain ${previewDesign.title}`}
        >
          <div
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-surface border border-border-subtle p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
              <div className="flex items-center gap-2 min-w-0">
                <Eye size={16} className="text-brand-accent shrink-0" />
                <h3 className="font-bold text-sm text-text-primary truncate" title={previewDesign.title}>
                  {previewDesign.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDesign(null)}
                aria-label="Tutup pratinjau desain"
                className="p-1 rounded-lg hover:bg-surface-elevated text-text-muted hover:text-text-primary cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {(() => {
              const parsedDecals: any[] = (() => {
                if (!previewDesign.decals) return [];
                try {
                  return typeof previewDesign.decals === "string"
                    ? JSON.parse(previewDesign.decals)
                    : previewDesign.decals;
                } catch {
                  return [];
                }
              })();
              const primaryDecal = parsedDecals[0];

              return (
                <>
                  <div className="w-full h-72 sm:h-80 rounded-xl bg-canvas border border-border-subtle overflow-hidden flex items-center justify-center relative">
                    {previewSide === "artwork" && primaryDecal?.url ? (
                      <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center space-y-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={primaryDecal.url}
                          alt={primaryDecal.name || "Gambar Desain"}
                          loading="lazy"
                          className="max-h-48 max-w-full object-contain drop-shadow-md"
                        />
                        <div className="space-y-0.5">
                          <span className="text-[11px] font-bold text-text-primary block">
                            {primaryDecal.name || "Gambar Desain"}
                          </span>
                          {primaryDecal.widthCm && primaryDecal.heightCm && (
                            <span className="text-[10px] text-brand-accent font-mono block">
                              Ukuran Cetak {primaryDecal.widthCm} × {primaryDecal.heightCm} cm
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (() => {
                      const rawSrc =
                        previewSide === "back" && previewDesign.previewImageBackUrl
                          ? previewDesign.previewImageBackUrl
                          : previewDesign.previewImageFrontUrl || previewDesign.previewImageBackUrl;
                      const src = getPreviewSrc(rawSrc, previewDesign.updatedAt);
                      return src && /^(https?:\/\/|data:image\/|\/)/.test(src) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={src}
                          alt={`${previewDesign.title} — ${previewSide === "front" ? "depan" : "belakang"}`}
                          loading="lazy"
                          className="w-full h-full object-contain p-1.5"
                        />
                      ) : (
                        <div
                          className="w-12 h-12 rounded-xl border border-border-strong"
                          style={{ backgroundColor: previewDesign.colorHex }}
                        />
                      );
                    })()}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewSide("front")}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                        previewSide === "front"
                          ? "bg-brand-accent text-white border-brand-accent"
                          : "bg-canvas border-border-subtle text-text-muted hover:text-text-primary"
                      }`}
                    >
                      Tampak Depan
                    </button>
                    {previewDesign.previewImageBackUrl && (
                      <button
                        type="button"
                        onClick={() => setPreviewSide("back")}
                        className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          previewSide === "back"
                            ? "bg-brand-accent text-white border-brand-accent"
                            : "bg-canvas border-border-subtle text-text-muted hover:text-text-primary"
                        }`}
                      >
                        Tampak Belakang
                      </button>
                    )}
                    {primaryDecal?.url && (
                      <button
                        type="button"
                        onClick={() => setPreviewSide("artwork")}
                        className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          previewSide === "artwork"
                            ? "bg-brand-accent text-white border-brand-accent"
                            : "bg-canvas border-border-subtle text-text-muted hover:text-text-primary"
                        }`}
                      >
                        Gambar Asli
                      </button>
                    )}
                  </div>
                </>
              );
            })()}

            <p className="text-[11px] text-text-muted">
              Ukuran: {previewDesign.size} · Warna: {previewDesign.colorName} ·{" "}
              {formatRupiah(previewDesign.calculatedPriceIdr)}
            </p>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border-subtle">
              <Link
                href={`/studio?designId=${previewDesign.id}`}
                className="py-2 px-3 rounded-xl bg-brand-accent hover:brightness-110 text-white font-semibold text-center flex items-center justify-center gap-1.5 transition-[filter] text-xs cursor-pointer"
              >
                <Sparkles size={13} />
                <span>Edit Desain</span>
              </Link>
              <button
                type="button"
                onClick={() => setPreviewDesign(null)}
                className="py-2 px-3 rounded-xl bg-canvas border border-border-subtle hover:border-border-strong text-text-primary font-semibold text-center transition-colors text-xs cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function AccountPasswordCard() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    if (newPassword.length < 8) {
      setStatus({ type: "err", text: "Kata sandi baru minimal 8 karakter." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setStatus({ type: "err", text: "Konfirmasi kata sandi baru tidak cocok." });
      return;
    }
    setSaving(true);
    try {
      const res = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: false,
      });
      if ((res as any)?.error) {
        setStatus({
          type: "err",
          text: (res as any).error.message || "Gagal mengubah kata sandi. Periksa sandi lama Anda.",
        });
      } else {
        setStatus({ type: "ok", text: "Kata sandi berhasil diperbarui." });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      }
    } catch (err: any) {
      setStatus({ type: "err", text: err?.message || "Gagal mengubah kata sandi." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label="Keamanan & Kata Sandi" className="p-5 rounded-2xl bg-surface border border-border-subtle space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-text-primary font-bold text-sm">
          <KeyRound size={15} className="text-brand-accent" />
          <span>Keamanan &amp; Kata Sandi</span>
        </div>
        <button
          type="button"
          onClick={async () => {
            try {
              await signOut();
            } finally {
              window.location.href = "/";
            }
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-500 text-xs font-semibold hover:bg-red-500/20 cursor-pointer transition-colors"
        >
          <LogOut size={13} />
          <span>Keluar dari Akun</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div>
          <label className="block text-[11px] font-medium text-text-muted mb-1">Kata Sandi Lama</label>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full px-3 py-2 rounded-xl bg-canvas border border-border-subtle text-text-primary focus:outline-none focus:border-brand-accent"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-text-muted mb-1">Kata Sandi Baru (min. 8)</label>
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full px-3 py-2 rounded-xl bg-canvas border border-border-subtle text-text-primary focus:outline-none focus:border-brand-accent"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-text-muted mb-1">Ulangi Kata Sandi Baru</label>
          <input
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full px-3 py-2 rounded-xl bg-canvas border border-border-subtle text-text-primary focus:outline-none focus:border-brand-accent"
          />
        </div>

        <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 pt-1">
          {status ? (
            <span className={`text-xs font-medium ${status.type === "ok" ? "text-emerald-500" : "text-red-500"}`}>
              {status.text}
            </span>
          ) : (
            <span className="text-[11px] text-text-muted">
              Jika Anda login dengan Google dan belum memiliki kata sandi, gunakan Lupa Password di halaman login untuk menyetel sandi baru.
            </span>
          )}
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-brand-accent text-white font-semibold text-xs hover:brightness-110 disabled:opacity-50 cursor-pointer transition-all"
          >
            {saving ? "Menyimpan..." : "Simpan Kata Sandi"}
          </button>
        </div>
      </form>
    </section>
  );
}
