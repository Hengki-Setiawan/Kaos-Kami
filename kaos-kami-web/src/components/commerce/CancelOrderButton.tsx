"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useCartStore } from "@/store/useCartStore";

/**
 * Pelanggan batalkan order PENDING_PAYMENT miliknya (mendukung akun login ATAU
 * tamu dari browser pemesan via cancelToken di useCartStore).
 */
export function CancelOrderButton({
  orderId,
  cancelToken,
  requireOwnerTokenWhenAnon = false,
  onCancelled,
  compact = false,
  inline = false,
}: {
  orderId: string;
  cancelToken?: string;
  requireOwnerTokenWhenAnon?: boolean;
  onCancelled?: () => void;
  compact?: boolean;
  inline?: boolean;
}) {
  const router = useRouter();
  const pendingQrisOrders = useCartStore((s) => s.pendingQrisOrders);
  const removePendingQrisOrder = useCartStore((s) => s.removePendingQrisOrder);
  const matchedPending = pendingQrisOrders.find((p) => p.orderId === orderId);
  const matchedToken = cancelToken || matchedPending?.cancelToken;

  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  const [asking, setAsking] = useState(false);

  if (requireOwnerTokenWhenAnon && !matchedToken) {
    return null;
  }

  const cancel = async () => {
    if (state === "busy" || state === "done") return;
    setAsking(false);
    setState("busy");
    setMsg("");
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 15000);
      const res = await fetch(`/api/orders/${orderId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(matchedToken ? { cancelToken: matchedToken } : {}),
        signal: ctrl.signal,
      });
      clearTimeout(t);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.error) throw new Error(data?.error || "Gagal batalkan");
      removePendingQrisOrder(orderId);
      setState("done");
      onCancelled?.();
      router.refresh();
    } catch (e: any) {
      setState("error");
      setMsg(e?.message || "Gagal. Login dulu / hubungi workshop.");
    }
  };

  if (state === "done") {
    return <p className="font-mono text-xs text-text-muted text-center">Order dibatalkan.</p>;
  }

  return (
    <div className={compact || inline ? "inline-flex flex-col" : "space-y-1"}>
      <button
        type="button"
        onClick={() => setAsking(true)}
        disabled={state === "busy"}
        className={
          compact
            ? "px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-500 hover:bg-rose-500/20 font-sans font-semibold text-[11px] disabled:opacity-50 transition-colors cursor-pointer"
            : inline
            ? "h-10 px-4 rounded-xl bg-surface border border-rose-500/30 text-rose-500 dark:text-rose-400 hover:bg-rose-500/10 font-sans font-semibold text-xs disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            : "w-full py-2.5 px-4 rounded-xl bg-surface border border-border-subtle text-text-muted hover:text-rose-500 hover:border-rose-500/40 font-sans font-semibold text-xs disabled:opacity-50 transition-colors cursor-pointer"
        }
      >
        {state === "busy" ? "Membatalkan…" : compact ? "Batalkan" : inline ? "Batalkan Pesanan" : "Batalkan pesanan ini"}
      </button>
      {msg && <p className="font-mono text-[11px] text-amber-600 dark:text-amber-300 text-center">{msg}</p>}
      <ConfirmDialog
        open={asking}
        title="Batalkan pesanan?"
        message="Pesanan belum dibayar ini akan dibatalkan. Kuota kupon (jika ada) akan dikembalikan otomatis. Lanjutkan?"
        confirmLabel="YA, BATALKAN"
        danger
        busy={state === "busy"}
        onConfirm={cancel}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}
