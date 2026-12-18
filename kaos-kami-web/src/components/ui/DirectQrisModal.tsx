"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import {
  X,
  Download,
  CheckCircle2,
  Loader2,
  Copy,
  Check,
  Clock,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { Z_CLASS_QRIS } from "@/lib/zIndex";
import { useCartStore } from "@/store/useCartStore";

const DEFAULT_QRIS_SECONDS = 2 * 60 * 60; // 2 jam (sesuai payload expired: 2 hours ke iPaymu)

function calcRemainingSeconds(expiredAt?: string): number {
  if (expiredAt) {
    const ms = new Date(expiredAt).getTime() - Date.now();
    if (Number.isFinite(ms)) return Math.max(0, Math.floor(ms / 1000));
  }
  return DEFAULT_QRIS_SECONDS;
}

export interface DirectQrisModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderId: string;
  orderNumber: string;
  amountIdr: number;
  qrImage?: string;
  qrString?: string;
  paymentUrl?: string;
  invoiceUrl?: string;
  expiredAt?: string;
  cancelToken?: string;
  uniqueCodeDiscountIdr?: number;
  paymentProvider?: string;
  onPaymentSuccess?: () => void;
  onOrderCancelled?: () => void;
}

export const DirectQrisModal: React.FC<DirectQrisModalProps> = ({
  isOpen,
  onClose,
  orderId,
  orderNumber,
  amountIdr,
  qrImage,
  qrString,
  paymentUrl,
  invoiceUrl,
  expiredAt,
  cancelToken,
  uniqueCodeDiscountIdr,
  paymentProvider,
  onPaymentSuccess,
  onOrderCancelled,
}) => {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [isPaid, setIsPaid] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [claimingPaid, setClaimingPaid] = useState(false);
  const [claimPaidMsg, setClaimPaidMsg] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  // Render QR lokal dari QrString resmi iPaymu (lib qrcode) agar bebas ketergantungan endpoint pihak ketiga.
  const [localQrDataUrl, setLocalQrDataUrl] = useState<string | null>(null);
  const [qrRenderFailed, setQrRenderFailed] = useState(false);
  const [timeLeftSeconds, setTimeLeftSeconds] = useState(() => calcRemainingSeconds(expiredAt));
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setLocalQrDataUrl(null);
      setQrRenderFailed(false);
      setIsPaid(false);
      setConfirmCancel(false);
      setCancelError(null);
    } else {
      setTimeLeftSeconds(calcRemainingSeconds(expiredAt));
    }
  }, [isOpen, expiredAt]);

  // Tutup dengan tombol Escape bila tidak sedang membatalkan order
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !cancelling) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, cancelling, onClose]);

  useEffect(() => {
    if (!isOpen || !qrString) return;
    let active = true;
    QRCode.toDataURL(qrString, {
      width: 600,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#09090b", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setLocalQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrRenderFailed(true);
      });
    return () => {
      active = false;
    };
  }, [isOpen, qrString]);

  const nmidMatch = qrString?.match(/0215(ID[0-9A-Z]{13})/);
  const nmid = nmidMatch ? nmidMatch[1] : null;

  // Countdown timer mengikuti masa aktif QRIS iPaymu (default 2 jam)
  useEffect(() => {
    if (!isOpen || isPaid) return;
    const t = setInterval(() => {
      setTimeLeftSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [isOpen, isPaid]);

  // Real-time polling deteksi pembayaran otomatis
  useEffect(() => {
    if (!isOpen || !orderId || isPaid) return;

    let isSubscribed = true;
    const checkStatus = async () => {
      try {
        let res = await fetch(`/api/orders/${orderId}`, { cache: "no-store" });
        if (!res.ok) {
          res = await fetch(`/api/mobile/orders/${orderId}/status`, { cache: "no-store" });
        }
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        const order = data?.order || data;
        const status = order?.status || data?.status;
        const paymentStatus = order?.payment?.status || data?.payment?.status;

        if (
          status === "PAYMENT_CONFIRMED" ||
          status === "IN_PRODUCTION_QUEUE" ||
          status === "PRINTING" ||
          status === "QUALITY_CHECK" ||
          status === "READY_TO_SHIP" ||
          status === "SHIPPED" ||
          status === "DELIVERED" ||
          status === "COMPLETED" ||
          paymentStatus === "SETTLEMENT"
        ) {
          if (isSubscribed) {
            setIsPaid(true);
            useCartStore.getState().removePendingQrisOrder(orderId);
            onPaymentSuccess?.();
            setTimeout(() => {
              window.location.href = invoiceUrl || `/orders/${orderId}?status=success`;
            }, 1600);
          }
        }
      } catch {
        // Polling silent error
      }
    };

    pollTimerRef.current = setInterval(checkStatus, 6000);
    return () => {
      isSubscribed = false;
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [isOpen, orderId, isPaid, invoiceUrl, onPaymentSuccess]);

  const handleDownloadQris = async () => {
    const source = localQrDataUrl || qrImage;
    if (!source) {
      if (qrString) copyQrString();
      return;
    }
    setDownloading(true);
    if (source.startsWith("data:image/")) {
      const a = document.createElement("a");
      a.href = source;
      a.download = `QRIS-KAOSKAMI-${orderNumber || orderId}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setDownloading(false);
      return;
    }
    try {
      const response = await fetch(source, { mode: "cors" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `QRIS-KAOSKAMI-${orderNumber || orderId}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch {
      const a = document.createElement("a");
      a.href = source;
      a.target = "_blank";
      a.download = `QRIS-KAOSKAMI-${orderNumber || orderId}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setDownloading(false);
    }
  };

  const copyQrString = () => {
    if (!qrString) return;
    navigator.clipboard?.writeText(qrString).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCancelOrder = async () => {
    if (cancelling || !orderId) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const storeList = useCartStore.getState().pendingQrisOrders;
      const storePending = storeList.find((o) => o.orderId === orderId);
      const effectiveToken = cancelToken || storePending?.cancelToken;
      const res = await fetch(`/api/orders/${orderId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(effectiveToken ? { cancelToken: effectiveToken } : {}),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.error) {
        throw new Error(data?.error || "Gagal membatalkan pesanan.");
      }
      useCartStore.getState().removePendingQrisOrder(orderId);
      setConfirmCancel(false);
      onOrderCancelled?.();
      onClose();
    } catch (e: any) {
      setCancelError(e?.message || "Gagal membatalkan. Coba lewat halaman invoice.");
    } finally {
      setCancelling(false);
    }
  };

  if (!isOpen) return null;

  const hours = Math.floor(timeLeftSeconds / 3600);
  const minutes = Math.floor((timeLeftSeconds % 3600) / 60);
  const seconds = timeLeftSeconds % 60;
  const timeFormatted =
    hours > 0
      ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
      : `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  const isUrgent = timeLeftSeconds > 0 && timeLeftSeconds < 5 * 60;

  return createPortal(
    <div
      className={`fixed inset-0 ${Z_CLASS_QRIS} flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/65 backdrop-blur-sm animate-fadeIn overflow-y-auto`}
      style={{ zIndex: 150 }}
      data-lenis-prevent="true"
      role="dialog"
      aria-modal="true"
      aria-label="Modal Pembayaran Direct QRIS Kaos Kami"
    >
      <div className="relative w-full sm:max-w-[392px] max-h-[94dvh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-zinc-200/90 text-zinc-900 sm:my-auto">
        {isPaid && (
          <div className="absolute inset-0 z-30 bg-white/98 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-fadeIn">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mb-3.5 animate-number-pop shadow-sm shadow-emerald-500/15">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-8 h-8"
                aria-hidden="true"
              >
                <path d="M5 13l4 4L19 7" className="animate-check-draw" />
              </svg>
            </div>
            <h3 className="font-sans text-base font-bold text-zinc-900 mb-1">
              Pembayaran Terkonfirmasi
            </h3>
            <p className="font-sans text-xs text-zinc-600 mb-4 max-w-xs leading-relaxed">
              Pesanan Anda sudah lunas dan langsung masuk antrean produksi Kaos Kami.
            </p>
            <div className="inline-flex items-center gap-2 text-xs font-sans text-emerald-700 font-semibold bg-emerald-50 border border-emerald-200 px-3.5 py-1.5 rounded-full">
              <Loader2 size={13} className="animate-spin text-emerald-600" />
              <span>Membuka invoice...</span>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="px-2 py-1 rounded-md bg-[#EE2E24] text-white font-black text-[10px] tracking-tight font-sans leading-none shrink-0">
              QRIS
            </span>
            <div className="min-w-0 leading-tight">
              <h3 className="font-sans text-xs font-bold text-zinc-900 truncate">
                Kaos Kami Makassar
              </h3>
              <p className="font-mono text-[11px] text-zinc-600 truncate">
                #{orderNumber || orderId.slice(0, 10)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-600 hover:text-zinc-900 transition-colors flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Tutup modal QRIS"
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4">
          {/* Amount & Countdown Strip */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-zinc-50 border border-zinc-200/80">
            <div>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-zinc-600">
                Total Bayar
              </span>
              <span className="font-mono text-xl font-extrabold text-zinc-900 tracking-tight tabular-nums">
                Rp {amountIdr.toLocaleString("id-ID")}
              </span>
            </div>
            <div className="text-right">
              <span className="block text-[10px] font-medium uppercase tracking-wider text-zinc-600 mb-0.5">
                Batas Waktu
              </span>
              <span
                className={`inline-flex items-center gap-1 font-mono font-bold px-2 py-0.5 rounded-md text-xs tabular-nums border ${
                  timeLeftSeconds === 0
                    ? "bg-zinc-100 text-zinc-600 border-zinc-200"
                    : isUrgent
                    ? "bg-rose-50 text-rose-700 border-rose-200"
                    : "bg-amber-50 text-amber-800 border-amber-200"
                }`}
              >
                <Clock size={11} />
                <span>{timeLeftSeconds === 0 ? "Habis" : timeFormatted}</span>
              </span>
            </div>
          </div>

          {/* Disclaimer Positif Diskon Kode Unik (QRIS Mandiri) */}
          {Boolean(uniqueCodeDiscountIdr && uniqueCodeDiscountIdr > 0) && (
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Diskon Kode Unik QRIS</span>
                <span className="font-mono tabular-nums text-emerald-700">
                  -Rp {uniqueCodeDiscountIdr!.toLocaleString("id-ID")}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-emerald-800">
                Total tagihan sudah kami <strong>kurangi Rp {uniqueCodeDiscountIdr!.toLocaleString("id-ID")}</strong> sebagai kode unik (bukan biaya tambahan) agar pembayaran QRIS Anda terdeteksi otomatis. Nominal pada QR sudah terkunci sesuai tagihan.
              </p>
            </div>
          )}

          {/* QR Code Canvas Frame */}
          <div className="flex flex-col items-center">
            <div className="p-3 bg-white border border-zinc-200 rounded-2xl w-[208px] sm:w-[220px] aspect-square flex items-center justify-center shadow-xs">
              {timeLeftSeconds === 0 && !isPaid ? (
                <div className="flex flex-col items-center justify-center p-3 text-center">
                  <Clock size={22} className="text-amber-500 mb-2" />
                  <span className="text-xs font-semibold text-zinc-800 mb-1">QRIS kedaluwarsa</span>
                  <span className="text-[11px] text-zinc-600 leading-snug mb-3">
                    Terbitkan QR baru lewat halaman invoice.
                  </span>
                  <a
                    href={invoiceUrl || `/orders/${orderId}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 text-white text-[11px] font-semibold hover:bg-zinc-800"
                  >
                    <RefreshCw size={11} />
                    <span>Buka Invoice</span>
                  </a>
                </div>
              ) : localQrDataUrl || qrImage ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={localQrDataUrl || qrImage}
                  alt={`QRIS Kaos Kami Order ${orderNumber}`}
                  className="w-full h-full object-contain rounded-lg"
                  loading="eager"
                />
              ) : qrString && !qrRenderFailed ? (
                <div className="flex flex-col items-center justify-center text-zinc-400">
                  <Loader2 size={22} className="animate-spin text-zinc-700 mb-2" />
                  <span className="text-[11px] font-sans text-zinc-600">Memuat kode QR...</span>
                </div>
              ) : qrString && qrRenderFailed ? (
                <div className="text-center p-2">
                  <p className="font-mono text-[10px] text-zinc-700 break-all mb-2 max-h-28 overflow-y-auto">
                    {qrString}
                  </p>
                  <button
                    type="button"
                    onClick={copyQrString}
                    className="px-3 py-1.5 rounded-lg bg-zinc-900 text-white font-mono text-xs font-semibold hover:bg-zinc-800 cursor-pointer"
                  >
                    {copied ? "Tersalin" : "Salin Kode"}
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-zinc-400">
                  <Loader2 size={22} className="animate-spin text-zinc-700 mb-2" />
                  <span className="text-[11px] font-sans text-zinc-600">Menyiapkan QRIS...</span>
                </div>
              )}
            </div>

            <div className="mt-2 flex items-center justify-center gap-2 text-[10px] text-zinc-600">
              <span>Scan dengan e-wallet atau mobile banking</span>
              {nmid && (
                <>
                  <span className="text-zinc-300">·</span>
                  <span className="font-mono text-zinc-400">NMID {nmid}</span>
                </>
              )}
            </div>
          </div>

          {/* Equal-height Action Row */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadQris}
              disabled={downloading || (!localQrDataUrl && !qrImage)}
              className="h-10 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-sans font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer"
            >
              {downloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              <span>{downloading ? "Mengunduh..." : "Unduh QR"}</span>
            </button>
            <button
              type="button"
              onClick={copyQrString}
              disabled={!qrString}
              className="h-10 px-3 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-sans font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer"
            >
              {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
              <span>{copied ? "Tersalin" : "Salin Kode"}</span>
            </button>
          </div>

          {paymentUrl && !paymentUrl.includes("localhost") && (
            <a
              href={paymentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-10 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-sans font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs"
            >
              <span>Buka Halaman Pembayaran (VA / E-Wallet / QRIS)</span>
              <ExternalLink size={13} />
            </a>
          )}

          {/* Tombol Fallback Pembeli: Saya Sudah Bayar (khusus QRIS Mandiri / bila belum terdeteksi) */}
          {!isPaid && (paymentProvider === "QRIS_MANDIRI" || Boolean(uniqueCodeDiscountIdr)) && (
            <div className="space-y-1.5">
              <button
                type="button"
                disabled={claimingPaid}
                onClick={async () => {
                  setClaimingPaid(true);
                  setClaimPaidMsg(null);
                  try {
                    const res = await fetch(`/api/orders/${orderId}/claim-paid`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ cancelToken }),
                    });
                    const d = await res.json().catch(() => ({}));
                    setClaimPaidMsg(d?.message || d?.error || "Klaim terkirim ke Admin.");
                  } catch {
                    setClaimPaidMsg("Gagal mengirim sinyal. Cek koneksi internet Anda.");
                  } finally {
                    setClaimingPaid(false);
                  }
                }}
                className="w-full h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-sans font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {claimingPaid ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                <span>{claimingPaid ? "Mengirim Konfirmasi..." : "Saya Sudah Bayar (Kabari Admin)"}</span>
              </button>
              {claimPaidMsg && (
                <p className="text-[11px] text-center text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                  {claimPaidMsg}
                </p>
              )}
            </div>
          )}

          {/* Footer Bar */}
          <div className="pt-3 border-t border-zinc-100 flex items-center justify-between text-[11px] font-sans">
            <span className="inline-flex items-center gap-1.5 text-zinc-600">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Cek status otomatis</span>
            </span>
            <a
              href={invoiceUrl || `/orders/${orderId}`}
              className="inline-flex items-center gap-1 font-semibold text-zinc-800 hover:text-zinc-950 underline underline-offset-2"
            >
              <span>Buka Invoice</span>
              <ExternalLink size={11} />
            </a>
          </div>

          {/* Cancel Inline Control */}
          {!isPaid && (
            <div className="text-center pb-1">
              {confirmCancel ? (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                  <p className="text-[11px] text-rose-800 font-medium">
                    Batalkan transaksi #{orderNumber || orderId.slice(0, 8)}?
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={handleCancelOrder}
                      className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {cancelling ? "Membatalkan..." : "Ya, Batalkan"}
                    </button>
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={() => setConfirmCancel(false)}
                      className="h-8 px-3 rounded-lg bg-white border border-zinc-200 text-zinc-700 text-[11px] font-medium hover:bg-zinc-50 cursor-pointer"
                    >
                      Tidak
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="text-[11px] font-sans text-zinc-400 hover:text-rose-600 underline underline-offset-2 cursor-pointer transition-colors"
                >
                  Batalkan transaksi ini
                </button>
              )}
              {cancelError && (
                <p className="text-[11px] text-rose-600 font-medium mt-1">{cancelError}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
