// Blueprint Bab 53 Fase 5 — pecahan CustomizerDrawer (FOOTER: estimasi + PESAN).
//
// Presentasional murni: JSX dipindah verbatim dari CustomizerDrawer.tsx
// (varian desktop + mobile), state pricing/checkout/stok via props (tanpa duplikasi).
// Tanpa ubah pricing/gate/stok/checkout/2D-dewire — hanya relokasi.

"use client";

import React from "react";
import { ArrowRight, Info } from "lucide-react";
import type { DrawerPricing } from "./studioDrawerTypes";

export interface SimpanOrderFooterProps {
  variant: "desktop" | "mobile";
  pricing: DrawerPricing;
  currentApparelName: string;
  selectedSize: string;
  showPriceBreakdown: boolean;
  setShowPriceBreakdown: (v: boolean) => void;
  openCheckoutWithMasterGate: () => void;
  isCurrentVariantOut: boolean;
}

export const SimpanOrderFooter: React.FC<SimpanOrderFooterProps> = ({
  variant,
  pricing,
  currentApparelName,
  selectedSize,
  showPriceBreakdown,
  setShowPriceBreakdown,
  openCheckoutWithMasterGate,
  isCurrentVariantOut,
}) => {
  if (variant === "mobile") {
    return (
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="block text-[10px] font-sans text-text-muted">Total Estimasi</span>
          <span className="font-display font-bold text-base text-brand-accent tabular-nums">
            {pricing.formattedTotal}
          </span>
        </div>
        <button
          onClick={openCheckoutWithMasterGate}
          disabled={isCurrentVariantOut}
          className={`min-h-[42px] px-5 py-2 rounded-xl font-sans font-semibold text-xs shadow-sm active:scale-[0.98] transition-colors flex items-center justify-center space-x-1.5 shrink-0 cursor-pointer ${
            isCurrentVariantOut
              ? "bg-surface border border-border-subtle text-text-muted cursor-not-allowed opacity-60"
              : "bg-brand-accent text-white hover:brightness-110"
          }`}
        >
          <span>{isCurrentVariantOut ? "Stok Habis" : "Ajukan Desain"}</span>
          {!isCurrentVariantOut && <ArrowRight size={14} />}
        </button>
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-5 py-3.5 border-t border-border-subtle bg-white/95 dark:bg-[#0B0C10]/95 flex flex-col space-y-2 shrink-0">
      {/* Price Breakdown Tooltip / Accordion */}
      {showPriceBreakdown && (
        <div className="p-3 rounded-xl bg-canvas border border-border-subtle text-xs font-sans space-y-1.5 mb-1 animate-fadeIn tabular-nums">
          <div className="flex justify-between text-text-muted">
            <span>Base {currentApparelName}:</span>
            <span>Rp {pricing.basePriceIdr.toLocaleString("id-ID")}</span>
          </div>
          {pricing.fabricThicknessSurchargeIdr > 0 && (
            <div className="flex justify-between text-text-muted">
              <span>Bahan &amp; Ketebalan {pricing.fabricThicknessSlug}:</span>
              <span>+Rp {pricing.fabricThicknessSurchargeIdr.toLocaleString("id-ID")}</span>
            </div>
          )}
          {pricing.sleeveSurchargeIdr > 0 && (
            <div className="flex justify-between text-text-muted">
              <span>Lengan panjang:</span>
              <span>+Rp {pricing.sleeveSurchargeIdr.toLocaleString("id-ID")}</span>
            </div>
          )}
          {pricing.colorTreatmentSurchargeIdr > 0 && (
            <div className="flex justify-between text-brand-accent">
              <span>Special Pigment Dye:</span>
              <span>+Rp {pricing.colorTreatmentSurchargeIdr.toLocaleString("id-ID")}</span>
            </div>
          )}
          {pricing.sizeSurchargeIdr > 0 && (
            <div className="flex justify-between text-brand-accent">
              <span>Extra Fabric ({selectedSize}):</span>
              <span>+Rp {pricing.sizeSurchargeIdr.toLocaleString("id-ID")}</span>
            </div>
          )}
          {pricing.decalLayers.map((s) => (
            <div key={s.id} className="flex justify-between text-text-muted">
              <span className="truncate pr-2">{s.name} ({s.tier} {s.widthCm.toFixed(1)}×{s.heightCm.toFixed(1)}cm):</span>
              <span>+Rp {s.costIdr.toLocaleString("id-ID")}</span>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center space-x-1.5">
            <span className="text-[11px] font-sans font-medium text-text-muted">Total</span>
            <span className="font-display font-bold text-base text-text-primary tabular-nums">
              {pricing.formattedTotal}
            </span>
            <button
              onClick={() => setShowPriceBreakdown(!showPriceBreakdown)}
              className="text-text-muted hover:text-brand-accent transition-colors cursor-pointer p-0.5"
              title="Lihat rincian kalkulasi harga"
              aria-label="Rincian harga"
            >
              <Info size={12} />
            </button>
          </div>
        </div>

        <div className="shrink-0">
          <button
            id="studio-btn-pesan"
            type="button"
            onClick={openCheckoutWithMasterGate}
            disabled={isCurrentVariantOut}
            className={`py-2.5 px-4 rounded-xl font-sans font-semibold text-xs transition-[color,background-color,border-color,opacity,transform,box-shadow] flex items-center justify-center space-x-2 whitespace-nowrap ${
              isCurrentVariantOut
                ? "bg-surface border border-border-subtle text-text-muted cursor-not-allowed opacity-60"
                : "bg-brand-accent hover:brightness-110 active:scale-95 text-white shadow-[0_4px_14px_rgba(37,99,235,0.3)] cursor-pointer"
            }`}
          >
            <span>{isCurrentVariantOut ? "Stok Habis" : "Ajukan Desain"}</span>
            {!isCurrentVariantOut && <ArrowRight size={14} />}
          </button>
        </div>
      </div>
    </div>
  );
};
