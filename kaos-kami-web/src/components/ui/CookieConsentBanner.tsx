"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, X } from "lucide-react";

const STORAGE_KEY = "kaoskami_cookie_consent_v1";

/**
 * Banner persetujuan cookie ringan & non-intrusif (UU PDP & GA4).
 * Diposisikan di kiri bawah agar tidak bertabrakan dengan KamitoChatWidget di kanan bawah.
 */
export function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) {
        const timer = window.setTimeout(() => setVisible(true), 1200);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // Abaikan jika storage diblokir
    }
  }, []);

  const dismiss = (choice: "accepted" | "essential") => {
    try {
      window.localStorage.setItem(STORAGE_KEY, `${choice}:${new Date().toISOString()}`);
      window.dispatchEvent(new CustomEvent("kaos-cookie-consent-change", { detail: choice }));
    } catch {
      // Abaikan jika storage diblokir
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <aside
      aria-label="Informasi Privasi & Cookie"
      className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-sm z-40 rounded-2xl bg-surface/95 backdrop-blur-md border border-border-subtle shadow-xl p-3.5 text-xs text-text-secondary"
    >
      <div className="flex items-start gap-2.5">
        <div className="w-7 h-7 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
          <ShieldCheck size={15} />
        </div>
        <div className="flex-1 space-y-2">
          <p className="leading-relaxed text-[11px] text-text-secondary">
            Kami menggunakan cookie esensial &amp; analitik ringan untuk menyimpan keranjang, sesi login, dan kenyamanan belanja Anda.{" "}
            <Link href="/privacy" className="font-semibold text-text-primary underline underline-offset-2 hover:text-brand-accent">
              Kebijakan Privasi
            </Link>
            {" & "}
            <Link href="/cookies" className="font-semibold text-text-primary underline underline-offset-2 hover:text-brand-accent">
              Cookie
            </Link>
            .
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => dismiss("accepted")}
              className="px-3 py-1.5 rounded-lg bg-text-primary text-canvas font-semibold text-[11px] hover:opacity-90 transition-opacity cursor-pointer"
            >
              Mengerti
            </button>
            <button
              type="button"
              onClick={() => dismiss("essential")}
              className="px-2.5 py-1.5 rounded-lg bg-canvas border border-border-subtle text-text-muted hover:text-text-primary text-[11px] transition-colors cursor-pointer"
            >
              Esensial Saja
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => dismiss("essential")}
          aria-label="Tutup banner cookie"
          className="text-text-muted hover:text-text-primary p-1 rounded-lg cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>
    </aside>
  );
}
