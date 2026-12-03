"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Bell, CheckCircle2, X, Loader2 } from "lucide-react";
import { isNotificationSupported, requestNotificationPermission } from "@/lib/browserNotifications";

const STORAGE_KEY = "kk-prompt-permissions-v1";
const COOLDOWN_DAYS = 7;

export function NotificationGpsPrompt() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [notifGranted, setNotifGranted] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsData, setGpsData] = useState<{
    lat: number;
    lon: number;
    address?: string;
  } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    // Jangan munculkan di native Capacitor atau halaman dashboard/admin agar tak menutupi tombol/tab
    if (
      (typeof window !== "undefined" && (window as any).Capacitor?.isNativePlatform?.()) ||
      pathname?.startsWith("/dashboard") ||
      pathname?.startsWith("/admin")
    ) {
      return;
    }

    try {
      const dismissed = localStorage.getItem(STORAGE_KEY);
      if (dismissed) {
        const time = parseInt(dismissed, 10);
        if (!isNaN(time) && Date.now() - time < COOLDOWN_DAYS * 24 * 60 * 60 * 1000) {
          return;
        }
      }

      // Jika notifikasi sudah granted & GPS sudah pernah diizinkan, tak perlu tanya lagi
      if (isNotificationSupported() && Notification.permission === "granted") {
        const cachedGps = localStorage.getItem("kk-last-gps-coords");
        if (cachedGps) return;
      }

      // Delay pemunculan agar tidak mengagetkan user saat pertama buka website
      const timer = setTimeout(() => {
        setVisible(true);
      }, 3000);

      return () => clearTimeout(timer);
    } catch {
      return;
    }
  }, []);

  // Auto-tutup bila sudah selesai setelah 4.5 detik
  useEffect(() => {
    if (isDone) {
      const t = setTimeout(() => setVisible(false), 4500);
      return () => clearTimeout(t);
    }
  }, [isDone]);

  if (!visible || pathname?.startsWith("/studio") || pathname?.startsWith("/admin")) return null;

  const handleDismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, Date.now().toString());
    } catch {}
    setVisible(false);
  };

  const handleEnablePermissions = async () => {
    // 1. Minta Izin Notifikasi Web
    if (isNotificationSupported()) {
      const perm = await requestNotificationPermission();
      if (perm === "granted") {
        setNotifGranted(true);
      }
    }

    // 2. Minta Izin Geolocation GPS Real-time
    if (navigator.geolocation) {
      try {
        const ps = (navigator as any).permissions;
        if (ps?.query) {
          const st = await ps.query({ name: "geolocation" });
          if (st?.state === "denied") {
            setGpsError(
              "Izin lokasi diblokir browser. Klik ikon gembok pada address bar untuk mengizinkan."
            );
            setIsDone(true);
            return;
          }
        }
      } catch {}
      setGpsLoading(true);
      setGpsError(null);
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          try {
            const res = await fetch(`/api/geocode/reverse?lat=${lat}&lon=${lon}`);
            const data = await res.json();
            const displayName = data?.result?.displayName || `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
            setGpsData({ lat, lon, address: displayName });
            localStorage.setItem(
              "kk-last-gps-coords",
              JSON.stringify({ lat, lon, address: displayName, timestamp: Date.now() })
            );
          } catch {
            setGpsData({ lat, lon });
          } finally {
            setGpsLoading(false);
            setIsDone(true);
            try {
              localStorage.setItem(STORAGE_KEY, Date.now().toString());
            } catch {}
          }
        },
        (err) => {
          setGpsLoading(false);
          setGpsError("Izin GPS dilewati / ditolak.");
          setIsDone(true);
        },
        { timeout: 15000, enableHighAccuracy: true }
      );
    } else {
      setIsDone(true);
    }
  };

  return (
    <aside
      role="region"
      aria-label="Izin Notifikasi dan Lokasi Hyperlocal"
      className="fixed bottom-20 inset-x-3 sm:bottom-5 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-lg z-[35] dialog-spring-in font-sans pointer-events-auto"
    >
      {!isDone ? (
        <div className="bg-surface-elevated/95 backdrop-blur-xl border border-border-strong rounded-full px-3.5 py-1.5 shadow-lg flex items-center justify-between gap-2.5 transition-colors duration-200 hover:border-brand-accent/40">
          <div className="flex items-center gap-2 min-w-0">
            <Bell size={14} className="text-brand-accent shrink-0" />
            <p className="text-xs font-medium text-text-primary truncate">
              Aktifkan notifikasi &amp; lokasi?
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={handleEnablePermissions}
              disabled={gpsLoading}
              className="py-1.5 px-3.5 rounded-full bg-brand-accent text-white font-semibold text-xs hover:brightness-110 active:scale-95 transition-transform flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {gpsLoading ? (
                <>
                  <Loader2 size={12} className="animate-spin" />
                  <span>Proses…</span>
                </>
              ) : (
                <span>Izinkan</span>
              )}
            </button>
            <button
              onClick={handleDismiss}
              aria-label="Tutup"
              className="w-8 h-8 rounded-full hover:bg-surface text-text-muted hover:text-text-primary flex items-center justify-center transition-colors cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-surface-elevated/95 backdrop-blur-xl border border-emerald-500/35 rounded-full px-4 py-2 shadow-xl flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />
            <span className="text-emerald-700 dark:text-emerald-300 font-medium truncate">
              {gpsData
                ? `Lokasi terkunci: ${gpsData.address || `${gpsData.lat.toFixed(4)}, ${gpsData.lon.toFixed(4)}`}`
                : gpsError
                ? gpsError
                : "Pengaturan Berhasil Diterapkan!"}
            </span>
          </div>
          <button
            onClick={() => setVisible(false)}
            className="text-text-muted hover:text-text-primary text-[11px] font-bold px-2.5 py-1 rounded-full hover:bg-surface transition-colors cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}
    </aside>
  );
}
