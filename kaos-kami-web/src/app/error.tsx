"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, RefreshCw, Home } from "lucide-react";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[RouteError]", error);
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-md rounded-3xl bg-surface border border-border-subtle p-6 sm:p-8 text-center space-y-4 shadow-lg">
        <div className="w-12 h-12 rounded-2xl bg-rose-500/12 text-rose-500 flex items-center justify-center mx-auto">
          <AlertCircle size={24} />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-text-primary">
            Terjadi Kendala di Halaman Ini
          </h2>
          <p className="text-xs text-text-muted leading-relaxed">
            Halaman mengalami gangguan sementara. Silakan muat ulang atau kembali ke beranda.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="flex-1 py-2.5 px-4 rounded-xl bg-brand-accent text-white text-xs font-semibold hover:brightness-110 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={14} />
            <span>Coba Lagi</span>
          </button>
          <Link
            href="/"
            className="flex-1 py-2.5 px-4 rounded-xl bg-canvas border border-border-subtle text-text-primary text-xs font-semibold hover:border-brand-accent transition-colors flex items-center justify-center gap-1.5"
          >
            <Home size={14} />
            <span>Beranda</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
