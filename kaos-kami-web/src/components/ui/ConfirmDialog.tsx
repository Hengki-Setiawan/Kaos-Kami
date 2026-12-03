"use client";

import React, { useEffect } from "react";
import { AlertTriangle, HelpCircle, Loader2 } from "lucide-react";
import { Z_CLASS_CONFIRM } from "@/lib/zIndex";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  children?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  children,
  confirmLabel = "Lanjutkan",
  cancelLabel = "Batal",
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  // 1 Event listener tunggal dan bersih (bug duplikasi dihapus)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 ${Z_CLASS_CONFIRM} flex items-center justify-center p-4 bg-black/75 backdrop-blur-md dialog-overlay-expo duration-200 ease-out-expo`}
      onClick={busy ? undefined : onCancel}
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-surface-elevated border border-border-strong p-6 space-y-4 shadow-2xl relative overflow-hidden dialog-spring-in duration-200 ease-out-expo"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Strip */}
        <div
          className={`absolute top-0 left-0 right-0 h-1 ${
            danger ? "bg-rose-500" : "bg-brand-accent"
          }`}
        />

        {/* Header dengan Ikon Semantik */}
        <div className="flex items-start gap-3.5">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              danger
                ? "bg-rose-500/15 text-rose-500 border border-rose-500/30"
                : "bg-brand-accent/15 text-brand-accent border border-brand-accent/30"
            }`}
          >
            {danger ? <AlertTriangle size={20} /> : <HelpCircle size={20} />}
          </div>
          <div className="space-y-1">
            <h3 className="font-sans font-semibold text-base text-text-primary leading-snug">
              {title}
            </h3>
            <p className="font-sans text-sm text-text-muted leading-relaxed">
              {message}
            </p>
            {children && <div className="pt-2">{children}</div>}
          </div>
        </div>

        {/* Tombol Aksi Taktil 4-Tier Button Architecture */}
        <div className="flex gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-surface hover:bg-surface-elevated text-text-primary border border-border-subtle font-sans font-medium text-sm transition-colors active:scale-[0.98] disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            autoFocus
            className={`flex-1 min-h-[42px] py-2.5 rounded-xl font-sans font-semibold text-sm transition-colors active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
              danger
                ? "bg-rose-600 hover:bg-rose-500 text-white"
                : "bg-brand-accent hover:brightness-110 text-white"
            }`}
          >
            {busy ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Memproses...</span>
              </>
            ) : (
              confirmLabel
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

