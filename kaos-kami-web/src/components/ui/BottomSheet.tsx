"use client";
import React, { useEffect, useRef, useState } from "react";
import { Z_CLASS_DRAWER } from "@/lib/zIndex";

/**
 * Bottom-sheet untuk CustomizerDrawer di <768px.
 * Snap peek/half/full via drag pointer beneran (audit #4 — sebelumnya cuma klik),
 * + semantik dialog, ESC untuk tutup, scroll-lock, dan handle 44px.
 */
export const BottomSheet: React.FC<{
  children: React.ReactNode;
  footer?: React.ReactNode;
  defaultSnap?: "peek" | "half" | "full";
  onClose?: () => void;
}> = ({ children, footer, defaultSnap = "half", onClose }) => {
  const [snap, setSnap] = useState<"peek" | "half" | "full">(defaultSnap);
  const [dragY, setDragY] = useState<number | null>(null);
  const startY = useRef(0);
  const startSnap = useRef(snap);
  const sheetRef = useRef<HTMLDivElement>(null);

  const ORDER = ["peek", "half", "full"] as const;

  // ESC menutup + kunci scroll body saat sheet terbuka.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && onClose) onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const onPointerDown = (e: React.PointerEvent) => {
    startY.current = e.clientY;
    startSnap.current = snap;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (e.buttons === 0) return;
    setDragY(e.clientY - startY.current);
  };

  const onPointerUp = () => {
    if (dragY === null) return;
    const idx = ORDER.indexOf(startSnap.current);
    // Swipe jauh ke bawah saat sudah di "peek" -> minimize penuh (onClose)
    if (dragY > 50 && idx === 0 && onClose) {
      setDragY(null);
      onClose();
      return;
    }
    // Ambang 50px untuk pindah snap.
    const next =
      dragY < -50 ? ORDER[Math.min(2, idx + 1)]! : dragY > 50 ? ORDER[Math.max(0, idx - 1)]! : startSnap.current;
    setSnap(next);
    setDragY(null);
  };

  // Sinkronkan tinggi sheet ke CSS variable agar StudioHUD mobile selalu duduk tepat di atas bibir sheet.
  useEffect(() => {
    const offset =
      snap === "peek"
        ? "calc(13dvh + 10px)"
        : snap === "half"
          ? "calc(42dvh + 10px)"
          : "calc(82dvh + 10px)";
    document.documentElement.style.setProperty("--studio-mobile-hud-bottom", offset);
    document.documentElement.dataset.studioSheetSnap = snap;
    return () => {
      document.documentElement.style.removeProperty("--studio-mobile-hud-bottom");
      delete document.documentElement.dataset.studioSheetSnap;
    };
  }, [snap]);

  const heightClass =
    snap === "peek" ? "h-[13dvh]" : snap === "half" ? "h-[42dvh]" : "h-[82dvh]";

  return (
    <div
      ref={sheetRef}
      role="dialog"
      aria-modal="true"
      aria-label="Panel kustomisasi"
      className={`fixed bottom-0 left-0 right-0 ${Z_CLASS_DRAWER} md:hidden bg-white dark:bg-[#0B0C10] border-t border-border-subtle rounded-t-[22px] shadow-[0_-14px_40px_rgba(0,0,0,0.18)] flex flex-col transition-[height] duration-300 ease-out ${heightClass}`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label="Geser atau ketuk untuk buka atau kecilkan panel studio"
        onClick={() => setSnap(snap === "full" ? "half" : snap === "half" ? "peek" : "half")}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setSnap(snap === "full" ? "half" : snap === "half" ? "peek" : "half");
          }
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDragY(null)}
        className="mx-auto w-full flex flex-col items-center justify-center pt-2 pb-1.5 px-6 cursor-grab active:cursor-grabbing touch-none select-none shrink-0"
      >
        <div className="w-9 h-1 bg-text-muted/30 rounded-full" />
        {snap === "peek" && (
          <span className="text-[10px] font-sans text-text-muted mt-1">
            Tarik / ketuk untuk buka panel
          </span>
        )}
      </div>
      <div className="flex-1 overflow-y-auto min-h-0 px-4 pb-3">{children}</div>
      {footer && (
        <div className="shrink-0 border-t border-border-subtle bg-white dark:bg-[#0B0C10] px-4 py-2.5 pb-safe">
          {footer}
        </div>
      )}
    </div>
  );
};
