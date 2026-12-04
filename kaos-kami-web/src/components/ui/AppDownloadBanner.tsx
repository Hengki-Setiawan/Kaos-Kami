"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";

// URL unduhan APK rilis (SSOT lib/shop.ts — JANGAN hardcode ganda).
import { APK_DOWNLOAD_URL as APK_URL } from "@/lib/shop";
const DISMISS_KEY = "kk-app-banner-dismissed";

/**
 * Banner "Download Aplikasi" pengganti PWA (keputusan Sep 2026):
 * - Android: tawarkan APK (cek HEAD dulu — sembunyi bila file hilang).
 * - iOS: tak ada APK → tawarkan versi web + "Add to Home Screen".
 * - Di dalam aplikasi Capacitor: jangan tampilkan.
 * - Sekali ditutup → ingat selamanya (localStorage).
 */
export function AppDownloadBanner() {
  const [visible, setVisible] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [apkOk, setApkOk] = useState(true);

  useEffect(() => {
    try {
      // Di dalam aplikasi Capacitor: jangan tampilkan.
      const w = window as any;
      if (w.Capacitor?.isNativePlatform?.()) return;
      if (localStorage.getItem(DISMISS_KEY) === "1") return;
      const ua = navigator.userAgent || "";
      const ios = /iPhone|iPad|iPod/i.test(ua);
      const isAndroid = /Android/i.test(ua);
      if (!isAndroid && !ios) return;
      setIsIOS(ios && !isAndroid);
      const t = setTimeout(() => setVisible(true), 2500);
      // Cek ketersediaan APK (HEAD) agar tombol tak menunjuk file mati.
      if (isAndroid) {
        const ctrl = new AbortController();
        const t2 = setTimeout(() => ctrl.abort(), 8000);
        fetch(APK_URL, { method: "HEAD", signal: ctrl.signal })
          .then((r) => {
            clearTimeout(t2);
            if (!r.ok) setApkOk(false);
          })
          .catch(() => clearTimeout(t2));
      }
      return () => clearTimeout(t);
    } catch {
      return;
    }
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {}
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Unduh aplikasi Kaos Kami"
      className="fixed bottom-0 left-0 right-0 z-50 px-3"
      style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
    >
      <div className="mx-auto max-w-xl rounded-full border border-border-strong bg-surface/95 backdrop-blur-2xl p-2 sm:p-2.5 px-3.5 sm:px-4 flex items-center gap-3 shadow-lg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/logo-white-clean.png"
          alt="Kaos Kami"
          className="h-8 w-8 rounded-full object-contain bg-surface border border-border-subtle shrink-0 logo-dark-mode p-0.5"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/logo-black-clean.png"
          alt="Kaos Kami"
          className="h-8 w-8 rounded-full object-contain bg-surface border border-border-subtle shrink-0 logo-light-mode p-0.5"
        />
        <div className="flex-1 min-w-0">
          <p className="font-bold text-text-primary text-xs sm:text-sm leading-tight flex items-center gap-1.5 truncate">
            <span>{isIOS ? "Kaos Kami di iPhone" : "Buka di Aplikasi Android"}</span>
            {!isIOS && (
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-brand-accent/12 text-brand-accent border border-brand-accent/25 leading-none shrink-0">
                BETA
              </span>
            )}
          </p>
          <p className="font-sans text-[11px] text-text-muted leading-tight mt-0.5 truncate hidden sm:block">
            {isIOS
              ? "Aplikasi iOS belum tersedia — pakai versi web + Add to Home Screen."
              : "Lebih cepat, hemat kuota & render 3D responsif."}
          </p>
        </div>
        {!isIOS && apkOk && (
          <a
            href={APK_URL}
            className="shrink-0 px-3.5 py-2 rounded-full bg-brand-accent text-white font-bold text-xs uppercase tracking-wider active:scale-[0.97] transition-transform shadow-xs"
          >
            Unduh
          </a>
        )}
        <button
          type="button"
          onClick={dismiss}
          aria-label="Tutup banner aplikasi"
          className="shrink-0 w-9 h-9 rounded-full text-text-muted hover:text-text-primary hover:bg-surface-elevated transition-colors flex items-center justify-center"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
