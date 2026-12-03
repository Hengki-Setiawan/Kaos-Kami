"use client";

import React, { useState, useEffect, useRef } from "react";
import { MessageCircle, X, ExternalLink, Clock, Send, Sparkles } from "lucide-react";
import { haptic } from "@/lib/bridge/haptics";
import { Z_CLASS_CHAT } from "@/lib/zIndex";
import { shopWaLink } from "@/lib/shop";

const QUICK_TOPICS = [
  {
    label: "Konsultasi Sablon DTF & Ukuran",
    text: "Halo Kaos Kami Makassar! Saya mau konsultasi sablon DTF dan ukuran cetak dari aplikasi mobile.",
  },
  {
    label: "Tanya Harga Grosir / Komunitas",
    text: "Halo Kaos Kami! Saya mau tanya paket harga grosir untuk kaos sablon custom.",
  },
  {
    label: "Cek Status / Pengiriman Pesanan",
    text: "Halo Kaos Kami! Saya ingin menanyakan progres pesanan saya.",
  },
];

/**
 * Launcher WhatsApp Mobile (pengganti Live Chat polling).
 * 100% client-side, nol beban server, langsung buka WhatsApp workshop.
 */
export function MobileKamitoChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const handleOpen = (e: Event) => {
      const customEvent = e as CustomEvent<{ orderNumber?: string; message?: string }>;
      setIsOpen(true);
      if (customEvent.detail?.orderNumber) {
        setMessage(
          `Halo Kaos Kami Makassar, saya mau tanya update Pesanan #${customEvent.detail.orderNumber}: `
        );
      } else if (customEvent.detail?.message) {
        setMessage(customEvent.detail.message);
      }
      setTimeout(() => inputRef.current?.focus(), 180);
    };

    window.addEventListener("open-kamito-chat", handleOpen);
    return () => window.removeEventListener("open-kamito-chat", handleOpen);
  }, []);

  const openWhatsApp = (customText?: string) => {
    haptic.tap();
    const finalMsg =
      (customText ?? message).trim() ||
      "Halo Kaos Kami Makassar! Saya ingin konsultasi sablon DTF / pesanan kaos.";
    window.open(shopWaLink(finalMsg), "_blank", "noopener,noreferrer");
  };

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            setIsOpen(true);
          }}
          className={`fixed bottom-20 right-4 ${Z_CLASS_CHAT} flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-[#0F1013] border border-emerald-500/40 shadow-2xl text-white hover:border-emerald-400 transition-transform active:scale-95`}
          aria-label="Chat WhatsApp Workshop"
        >
          <div className="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
            <MessageCircle className="w-4 h-4" />
          </div>
          <div className="text-left">
            <span className="text-[11px] font-bold block leading-tight font-sans text-emerald-400">
              Chat WhatsApp
            </span>
            <span className="text-[9px] text-neutral-400 block leading-none font-mono">
              Workshop 09–21 WITA
            </span>
          </div>
        </button>
      )}

      {isOpen && (
        <div
          className={`fixed inset-x-3 bottom-20 ${Z_CLASS_CHAT} max-w-sm ml-auto rounded-2xl bg-[#121318] border border-white/15 shadow-2xl text-white overflow-hidden`}
          role="dialog"
          aria-label="Chat WhatsApp Workshop"
        >
          <div className="px-4 py-3 bg-emerald-500/15 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-emerald-500 flex items-center justify-center shrink-0">
                <MessageCircle className="w-4 h-4 text-white" />
              </div>
              <div>
                <h3 className="text-xs font-bold font-sans">Admin Kaos Kami (WA)</h3>
                <p className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>Senin–Sabtu 09.00–21.00 WITA</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-zinc-300 active:scale-90"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3.5 space-y-2.5">
            <span className="text-[10px] font-mono uppercase text-zinc-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-emerald-400" />
              <span>Topik Cepat WhatsApp</span>
            </span>

            <div className="space-y-1.5">
              {QUICK_TOPICS.map((t) => (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => openWhatsApp(t.text)}
                  className="w-full text-left px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs text-zinc-100 flex items-center justify-between gap-2 active:scale-[0.98]"
                >
                  <span className="truncate">{t.label}</span>
                  <ExternalLink className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                </button>
              ))}
            </div>

            <textarea
              ref={inputRef}
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tulis pesan atau nomor order..."
              className="w-full rounded-xl bg-zinc-900 border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500 resize-none"
            />

            <button
              type="button"
              onClick={() => openWhatsApp()}
              className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98]"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Buka WhatsApp Sekarang</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
