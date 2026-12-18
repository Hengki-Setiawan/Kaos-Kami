"use client";

import React, { useState, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { MessageCircle, X, ExternalLink, Clock, Send } from "lucide-react";
import { shopWaLink, SHOP_HOURS, SHOP_PHONE_DISPLAY } from "@/lib/shop";
import { Z_CLASS_CHAT } from "@/lib/zIndex";

const QUICK_TOPICS = [
  {
    label: "Konsultasi Sablon DTF & Ukuran",
    text: "Halo Kaos Kami Makassar! Saya mau konsultasi seputar sablon DTF dan rekomendasi ukuran cetak.",
  },
  {
    label: "Tanya Harga & Pesan Partai/Grosir",
    text: "Halo Kaos Kami! Saya mau tanya estimasi harga dan proses pengerjaan untuk pesanan jumlah banyak/komunitas.",
  },
  {
    label: "Cek Kualitas File Desain Saya",
    text: "Halo Kaos Kami! Saya mau kirim file desain untuk dibantu cek kesiapan resolusi cetak DTF-nya.",
  },
  {
    label: "Tanya Alamat Workshop & Ambil Langsung",
    text: "Halo Kaos Kami! Saya mau tanya jam buka workshop Kaluku Bodoa Makassar untuk ambil pesanan langsung.",
  },
];

/**
 * Widget Konsultasi WhatsApp Kaos Kami (pengganti Live Chat polling).
 * 100% client-side: nol polling server, nol kuota KV/Turso, langsung terhubung
 * ke WhatsApp resmi workshop agar respons admin real-time.
 */
export function KamitoChatWidget() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, originX: 0, originY: 0 });
  const suppressClickRef = useRef(false);

  // Jangan tampilkan tombol melayang di area panel admin/produksi & studio 3D (menghindari tumpang tindih pill kamera bawah)
  const isHiddenRoute = pathname?.startsWith("/admin") || pathname?.startsWith("/studio");
  const isDashboardMobileHidden = pathname?.startsWith("/dashboard");

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds.active) return;
      const dx = e.clientX - ds.startX;
      const dy = e.clientY - ds.startY;
      if (!ds.moved && Math.hypot(dx, dy) > 5) {
        ds.moved = true;
      }
      if (ds.moved) {
        const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
        const vh = typeof window !== "undefined" ? window.innerHeight : 800;
        // Clamp offset cleanly inside viewport bounds
        const clampedX = Math.max(-(vw - 120), Math.min(8, ds.originX + dx));
        const clampedY = Math.max(-(vh - 100), Math.min(8, ds.originY + dy));
        setDragOffset({ x: clampedX, y: clampedY });
      }
    };

    const handlePointerUp = () => {
      const ds = dragStateRef.current;
      if (!ds.active) return;
      if (ds.moved) {
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 60);
      }
      ds.active = false;
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, []);

  const handleLauncherPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: dragOffset.x,
      originY: dragOffset.y,
    };
  };

  useEffect(() => {
    const handleOpen = (e: Event) => {
      const customEvent = e as CustomEvent<{ orderId?: string; orderNumber?: string; prompt?: string }>;
      setIsOpen(true);
      if (customEvent.detail?.orderNumber) {
        setMessage(
          `Halo Kaos Kami Makassar, saya mau menanyakan update Pesanan #${customEvent.detail.orderNumber}: `
        );
      } else if (customEvent.detail?.prompt) {
        setMessage(customEvent.detail.prompt);
      }
      setTimeout(() => inputRef.current?.focus(), 120);
    };

    window.addEventListener("open-kamito-chat", handleOpen);
    return () => window.removeEventListener("open-kamito-chat", handleOpen);
  }, []);

  if (isHiddenRoute) return null;

  const openWhatsApp = (customText?: string) => {
    const finalMsg =
      (customText ?? message).trim() ||
      "Halo Kaos Kami Makassar! Saya ingin konsultasi pesanan sablon DTF / kaos custom.";
    window.open(shopWaLink(finalMsg), "_blank", "noopener,noreferrer");
  };

  return (
    <div
      className={`fixed bottom-4 right-4 sm:bottom-5 sm:right-5 ${Z_CLASS_CHAT} flex flex-col items-end`}
      style={{ transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)` }}
    >
      {isOpen && (
        <div
          role="dialog"
          aria-label="Konsultasi WhatsApp Kaos Kami"
          className="mb-3 w-[min(92vw,360px)] rounded-2xl bg-surface/95 backdrop-blur-xl border border-border-subtle shadow-2xl overflow-hidden text-text-primary dialog-spring-in"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-gradient-to-r from-emerald-600/20 via-brand-accent/10 to-surface border-b border-border-subtle flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative w-9 h-9 rounded-full overflow-hidden border border-emerald-500/40 bg-emerald-500/15 shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/mascot/kamito-avatar.png"
                  alt="Kamito CS WhatsApp"
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-surface" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-sans font-bold text-text-primary truncate flex items-center gap-1.5">
                  <span>Admin Workshop (WhatsApp)</span>
                </h3>
                <p className="text-[10px] font-mono text-emerald-500 flex items-center gap-1 truncate">
                  <Clock size={10} />
                  <span>{SHOP_HOURS}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="w-8 h-8 rounded-full bg-canvas/60 border border-border-subtle text-text-muted hover:text-text-primary flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Tutup panel WhatsApp"
            >
              <X size={14} />
            </button>
          </div>

          {/* Body */}
          <div className="p-3.5 space-y-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-text-secondary leading-relaxed">
              Pilih topik cepat atau tulis pesanmu di bawah untuk terhubung langsung ke WhatsApp resmi workshop{" "}
              <span className="font-semibold text-text-primary tabular-nums">{SHOP_PHONE_DISPLAY}</span>.
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-sans font-medium text-text-muted block">
                Topik Cepat
              </span>
              <div className="grid grid-cols-1 gap-1.5">
                {QUICK_TOPICS.map((topic) => (
                  <button
                    key={topic.label}
                    type="button"
                    onClick={() => openWhatsApp(topic.text)}
                    className="w-full text-left px-3 py-2 rounded-xl bg-canvas/60 hover:bg-emerald-500/10 border border-border-subtle hover:border-emerald-500/40 text-xs font-medium text-text-primary transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate">{topic.label}</span>
                    <ExternalLink size={12} className="text-emerald-500 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-1 border-t border-border-subtle/60">
              <textarea
                ref={inputRef}
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    openWhatsApp();
                  }
                }}
                placeholder="Tulis pertanyaanmu atau nomor pesanan di sini..."
                className="w-full rounded-xl bg-canvas/80 border border-border-subtle px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-emerald-500 resize-none"
              />
              <button
                type="button"
                onClick={() => openWhatsApp()}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-sans font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer active:scale-[0.98]"
              >
                <Send size={13} />
                <span>Kirim ke WhatsApp Workshop</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compact Draggable WhatsApp Launcher */}
      <button
        type="button"
        onPointerDown={handleLauncherPointerDown}
        onClick={() => {
          if (suppressClickRef.current) return;
          setIsOpen((v) => !v);
        }}
        aria-label="Konsultasi WhatsApp Kaos Kami"
        title="Chat WhatsApp Workshop · Seret untuk memindahkan posisi"
        className={`${isDashboardMobileHidden ? "hidden sm:flex" : "flex"} items-center gap-2 p-2 sm:pl-2 sm:pr-3.5 sm:py-1.5 rounded-full bg-white dark:bg-[#141720] shadow-md hover:shadow-lg text-text-primary transition-shadow cursor-grab active:cursor-grabbing select-none touch-none border border-slate-200 dark:border-white/15`}
      >
        <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
          <MessageCircle size={16} />
        </div>
        <span className="hidden sm:inline text-xs font-sans font-semibold text-text-primary pr-0.5">
          WhatsApp
        </span>
      </button>
    </div>
  );
}
