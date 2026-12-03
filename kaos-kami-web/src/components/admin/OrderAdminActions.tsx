"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CheckCircle2, Package, Truck, CheckCheck, RefreshCw } from "lucide-react";

// Resi Indonesia: alfanumerik + beberapa tanda, 5–64 karakter.
const RESI_RE = /^[A-Za-z0-9][A-Za-z0-9 .\-/]{3,62}[A-Za-z0-9]$/;

const TERMINAL = ["COMPLETED", "CANCELLED", "REFUNDED"];
// Cermin guard refund server (route admin): refund hanya untuk order berbayar yg belum selesai.
const REFUNDABLE = [
  "PAYMENT_CONFIRMED",
  "IN_PRODUCTION_QUEUE",
  "PRINTING",
  "QUALITY_CHECK",
  "READY_TO_SHIP",
  "SHIPPED",
];
// COMPLETED hanya dari state akhir pengiriman/ambil (cermin mesin transisi).
const COMPLETABLE = ["READY_TO_SHIP", "SHIPPED", "DELIVERED"];

/** Aksi workshop di halaman detail order: isi resi + batalkan + selesaikan order. */
export function OrderAdminActions({
  orderId,
  currentTracking,
  orderStatus,
  deliveryMethod,
  latePaymentRefundPending = false,
}: {
  orderId: string;
  currentTracking?: string | null;
  orderStatus?: string;
  deliveryMethod?: string;
  /** Order batal/ditolak yang tetap menerima uang (late payment). */
  latePaymentRefundPending?: boolean;
}) {
  const router = useRouter();
  const [tracking, setTracking] = useState(currentTracking || "");
  const [busyAction, setBusyAction] = useState<"resi" | "batal" | "refund" | "completed" | "queue" | "ready" | "shipped" | "delivered" | "sync" | "manualConfirm" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [asking, setAsking] = useState<"batal" | "refund" | "completed" | "manualConfirm" | null>(null);
  const [reasonInput, setReasonInput] = useState("");

  // Kelayakan aksi per status — tombol ilegal disembunyikan (server tetap memvalidasi).
  const isTerminal = TERMINAL.includes(orderStatus || "");
  const isPickup = deliveryMethod === "PICKUP";
  const canCancel = orderStatus === "PENDING_PAYMENT" || orderStatus === "PAYMENT_CONFIRMED";
  const canSyncPayment = orderStatus === "PENDING_PAYMENT";
  const canRefund =
    REFUNDABLE.includes(orderStatus || "") ||
    (latePaymentRefundPending &&
      ["CANCELLED", "REJECTED", "DESIGN_REVIEW"].includes(orderStatus || ""));
  const canQueue = orderStatus === "PAYMENT_CONFIRMED";
  const canComplete = COMPLETABLE.includes(orderStatus || "");
  const canReady = orderStatus === "QUALITY_CHECK";
  const canShip = orderStatus === "READY_TO_SHIP" && !isPickup;
  const canDeliver = orderStatus === "SHIPPED" && !isPickup;
  // I4 cermin server: resi hanya bila lunas + bukan PICKUP.
  const showResi =
    !isTerminal && orderStatus !== "PENDING_PAYMENT" && !isPickup;
  const showQuickAdvance = !isTerminal && (canQueue || canReady || canShip || canDeliver || canComplete);

  const callApi = async (body: object) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.error) throw new Error(data?.error || "Gagal");
      return data;
    } finally {
      clearTimeout(t);
    }
  };

  const syncIpaymu = async () => {
    setBusyAction("sync");
    setMsg(null);
    try {
      const res = await callApi({ syncPayment: true });
      if (res?.message) setMsg(res.message);
      if (res?.synced) router.refresh();
    } catch (e: any) {
      setMsg(e?.message || "Gagal sinkronisasi iPaymu");
    } finally {
      setBusyAction(null);
    }
  };

  const confirmManualPaid = async () => {
    setBusyAction("manualConfirm");
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/confirm-payment`, {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.error) throw new Error(data?.error || "Gagal konfirmasi pembayaran");
      setMsg(data.message || "Pesanan berhasil dikonfirmasi LUNAS.");
      router.refresh();
    } catch (e: any) {
      setMsg(e?.message || "Gagal konfirmasi pembayaran");
    } finally {
      setBusyAction(null);
      setAsking(null);
    }
  };

  const saveTracking = async () => {
    const v = tracking.trim();
    if (!v) {
      setMsg("Nomor resi tidak boleh kosong.");
      return;
    }
    if (!RESI_RE.test(v)) {
      setMsg("Format resi tidak valid (5–64 karakter alfanumerik).");
      return;
    }
    setBusyAction("resi");
    setMsg(null);
    try {
      await callApi({ trackingNumber: v });
      setMsg("Resi berhasil disimpan.");
      router.refresh();
    } catch (e: any) {
      setMsg(e?.message || "Gagal menyimpan resi");
    } finally {
      setBusyAction(null);
    }
  };

  const BUSY_BY_STATUS: Record<string, typeof busyAction> = {
    COMPLETED: "completed",
    IN_PRODUCTION_QUEUE: "queue",
    READY_TO_SHIP: "ready",
    SHIPPED: "shipped",
    DELIVERED: "delivered",
  };

  const doSetStatus = async (status: string) => {
    setAsking(null);
    setBusyAction(BUSY_BY_STATUS[status] ?? "ready");
    setMsg(null);
    try {
      await callApi({ status });
      setMsg(`Status pesanan diubah ke ${status}.`);
      router.refresh();
    } catch (e: any) {
      setMsg(e?.message || "Gagal update status");
    } finally {
      setBusyAction(null);
    }
  };

  const doAsk = async (kind: "batal" | "refund") => {
    const reason = reasonInput.trim();
    setAsking(null);
    setBusyAction(kind);
    setMsg(null);
    try {
      if (kind === "batal") {
        await callApi({
          cancel: true,
          cancelReason: reason || "Dibatalkan oleh workshop via admin.",
        });
        setMsg("Order berhasil dibatalkan.");
      } else {
        await callApi({
          refund: true,
          refundReason: reason || "Dana dikembalikan manual via transfer/QRIS oleh admin.",
        });
        setMsg("Order ditandai REFUNDED.");
      }
      setReasonInput("");
      router.refresh();
    } catch (e: any) {
      setMsg(e?.message || "Gagal memproses aksi");
    } finally {
      setBusyAction(null);
    }
  };

  if (isTerminal) {
    return (
      <div className="p-4 rounded-xl bg-surface/60 border border-border-subtle space-y-3 font-sans text-sm">
        <p className="text-[11px] text-text-muted">
          Order {orderStatus} bersifat final — tidak ada aksi workshop yang tersedia.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-xl bg-surface/60 border border-border-subtle space-y-3 font-sans text-sm">
      {/* Quick Status Advance Buttons */}
      {showQuickAdvance && (
        <div className="flex flex-wrap gap-2 pb-2 border-b border-border-subtle">
          {canComplete && (
            <button
              onClick={() => setAsking("completed")}
              disabled={busyAction !== null}
              title="Tandai pesanan selesai dan sudah diterima pembeli"
              className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-300 font-bold uppercase tracking-wider text-[11px] disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 size={13} />
              <span>{busyAction === "completed" ? "…" : "Selesai"}</span>
            </button>
          )}

          {canQueue && (
            <button
              onClick={() => void doSetStatus("IN_PRODUCTION_QUEUE")}
              disabled={busyAction !== null}
              title="Masukkan pesanan lunas ke antrean proses/penyiapan barang"
              className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 hover:bg-amber-600 hover:text-white text-amber-700 dark:text-amber-300 font-bold uppercase tracking-wider text-[11px] disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Package size={13} />
              <span>{busyAction === "queue" ? "…" : "Proses / Antre"}</span>
            </button>
          )}

          {canReady && (
            <button
              onClick={() => void doSetStatus("READY_TO_SHIP")}
              disabled={busyAction !== null}
              title={isPickup ? "Tandai pesanan siap diambil pelanggan di workshop" : "Tandai pesanan siap dikirim"}
              className="px-3 py-1.5 rounded-xl bg-blue-500/15 border border-blue-500/40 hover:bg-blue-600 hover:text-white text-blue-700 dark:text-blue-300 font-bold uppercase tracking-wider text-[11px] disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Package size={13} />
              <span>{busyAction === "ready" ? "…" : isPickup ? "Siap Diambil" : "Siap Kirim"}</span>
            </button>
          )}

          {canShip && (
            <button
              onClick={() => void doSetStatus("SHIPPED")}
              disabled={busyAction !== null}
              title="Tandai pesanan sedang dikirim oleh kurir"
              className="px-3 py-1.5 rounded-xl bg-sky-500/15 border border-sky-500/40 hover:bg-sky-600 hover:text-white text-sky-700 dark:text-sky-300 font-bold uppercase tracking-wider text-[11px] disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Truck size={13} />
              <span>{busyAction === "shipped" ? "…" : "Dikirim"}</span>
            </button>
          )}

          {canDeliver && (
            <button
              onClick={() => void doSetStatus("DELIVERED")}
              disabled={busyAction !== null}
              title="Tandai paket telah diterima pelanggan"
              className="px-3 py-1.5 rounded-xl bg-surface border border-border-subtle hover:border-emerald-500/50 text-text-primary font-bold uppercase tracking-wider text-[11px] disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCheck size={13} />
              <span>{busyAction === "delivered" ? "…" : "Diterima"}</span>
            </button>
          )}
        </div>
      )}

      {/* Input Resi */}
      {showResi && (
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={tracking}
            onChange={(e) => setTracking(e.target.value.slice(0, 64))}
            placeholder="Nomor resi ekspedisi…"
            maxLength={64}
            aria-label="Nomor resi ekspedisi"
            className="flex-1 px-3 py-2 rounded-xl bg-canvas border border-border-subtle text-text-primary placeholder:text-text-muted"
          />
          <button
            onClick={saveTracking}
            disabled={busyAction !== null}
            className="px-4 py-2 rounded-xl bg-brand-accent text-white font-bold uppercase tracking-wider text-[11px] hover:brightness-110 disabled:opacity-50 transition-[filter] cursor-pointer"
          >
            {busyAction === "resi" ? "…" : "Simpan Resi"}
          </button>
        </div>
      )}

      {/* Cek & sinkronkan status pembayaran */}
      {canSyncPayment && (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setAsking("manualConfirm")}
            disabled={busyAction !== null}
            title="Konfirmasi pembayaran masuk secara manual (1-klik untuk QRIS Mandiri / transfer)"
            className="px-3.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-bold uppercase tracking-wider text-[11px] hover:bg-emerald-600 hover:text-white disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 size={12} />
            <span>{busyAction === "manualConfirm" ? "Memproses…" : "Konfirmasi Lunas (1-Klik)"}</span>
          </button>
          <button
            onClick={() => void syncIpaymu()}
            disabled={busyAction !== null}
            title="Sinkronisasi status transaksi langsung dari gateway iPaymu"
            className="px-3.5 py-1.5 rounded-xl bg-blue-500/15 border border-blue-500/40 text-blue-700 dark:text-blue-300 font-bold uppercase tracking-wider text-[11px] hover:bg-blue-500/25 disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={12} className={busyAction === "sync" ? "animate-spin" : ""} />
            <span>{busyAction === "sync" ? "Memeriksa…" : "Cek iPaymu"}</span>
          </button>
        </div>
      )}

      {/* Batal / Refund */}
      {(canCancel || canRefund) && (
        <div className="flex flex-wrap gap-2">
          {canCancel && (
            <button
              onClick={() => setAsking("batal")}
              disabled={busyAction !== null}
              className="px-3.5 py-1.5 rounded-xl bg-red-500/10 border border-red-500/40 text-red-700 dark:text-red-300 font-bold uppercase tracking-wider text-[11px] hover:bg-red-500/20 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {busyAction === "batal" ? "…" : "Batalkan"}
            </button>
          )}
          {canRefund && (
            <button
              onClick={() => setAsking("refund")}
              disabled={busyAction !== null}
              className="px-3.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-700 dark:text-amber-300 font-bold uppercase tracking-wider text-[11px] hover:bg-amber-500/20 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {busyAction === "refund" ? "…" : "Refund"}
            </button>
          )}
        </div>
      )}
      {msg && <p className="text-[11px] text-text-muted">{msg}</p>}

      <ConfirmDialog
        open={asking === "manualConfirm"}
        title="Konfirmasi pembayaran lunas?"
        message="Pastikan dana dari pembeli SUDAH benar-benar masuk ke rekening DANA Bisnis / Bank Anda sesuai nominal tagihan. Aksi ini akan mengubah status ke PAYMENT_CONFIRMED dan menerbitkan tiket produksi."
        confirmLabel="YA, SUDAH MASUK"
        busy={busyAction === "manualConfirm"}
        onConfirm={() => void confirmManualPaid()}
        onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={asking === "completed"}
        title="Tandai pesanan selesai?"
        message="Pastikan SEMUA task produksi sudah PACKAGING/DONE (cek kanban). PICKUP = sudah diambil pembeli; ekspedisi = paket terkirim/diterima. Server menolak COMPLETED bila masih ada task terbuka."
        confirmLabel="YA, SELESAIKAN"
        busy={busyAction === "completed"}
        onConfirm={() => void doSetStatus("COMPLETED")}
        onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={asking === "batal"}
        title="Batalkan order?"
        message="Hanya untuk status PENDING/CONFIRMED. Masukkan alasan pembatalan agar pembeli mengetahui penjelasannya di halaman pesanan:"
        confirmLabel="YA, BATALKAN"
        danger
        busy={busyAction === "batal"}
        onConfirm={() => doAsk("batal")}
        onCancel={() => {
          setAsking(null);
          setReasonInput("");
        }}
      >
        <div className="space-y-1.5 mt-2">
          <label className="block text-[11px] font-mono text-text-muted">
            Alasan Pembatalan (Dilihat Pelanggan):
          </label>
          <textarea
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value.slice(0, 300))}
            placeholder="Contoh: Stok warna kain habis di distributor / Permintaan pembeli via WhatsApp"
            rows={2}
            className="w-full px-3 py-2 rounded-xl bg-surface border border-border-subtle text-xs text-text-primary placeholder:text-text-muted focus-visible:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500"
          />
        </div>
      </ConfirmDialog>
      <ConfirmDialog
        open={asking === "refund"}
        title="Tandai refund dana?"
        message={
          latePaymentRefundPending
            ? "Order ini batal/ditolak tetapi tetap menerima pembayaran (late payment). Pastikan dana SUDAH ditransfer balik ke pembeli. Stok TIDAK akan di-restore karena order tidak pernah memotong stok. Masukkan catatan refund:"
            : "Pastikan dana SUDAH ditransfer balik ke pembeli via transfer bank / QRIS iPaymu. Masukkan catatan refund:"
        }
        confirmLabel="YA, TANDAI REFUND"
        danger
        busy={busyAction === "refund"}
        onConfirm={() => doAsk("refund")}
        onCancel={() => {
          setAsking(null);
          setReasonInput("");
        }}
      >
        <div className="space-y-1.5 mt-2">
          <label className="block text-[11px] font-mono text-text-muted">
            Keterangan Refund (Dilihat Pelanggan):
          </label>
          <textarea
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value.slice(0, 300))}
            placeholder="Contoh: Pengembalian dana Rp 150.000 ke Rek BCA pembeli karena kendala file cetak"
            rows={2}
            className="w-full px-3 py-2 rounded-xl bg-surface border border-border-subtle text-xs text-text-primary placeholder:text-text-muted focus-visible:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}
