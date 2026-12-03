// Blueprint Bab 53 Fase 5 — pecahan CustomizerDrawer (TAB 1: PRODUK).
//
// Presentasional murni: JSX dipindah verbatim dari CustomizerDrawer.tsx,
// state berasal dari useConfiguratorStore yang sama via props (tanpa duplikasi).
// Tanpa ubah pricing/gate/stok/checkout/2D-dewire — hanya relokasi.

"use client";

import React, { useState } from "react";
import { Check, ChevronDown, ChevronUp, Ruler } from "lucide-react";
import { PRODUCT_COLORS, APPAREL_CATALOG, type ApparelType } from "@/lib/constants";
import { formatQuickDimensions } from "@/lib/apparelSizing";
import type { VariantStockInfo } from "./studioDrawerTypes";

export interface ApparelTabContentProps {
  activeApparel: ApparelType;
  setActiveApparel: (apparel: ApparelType) => void;
  activeColorName: string;
  colorTreatmentSurchargeIdr: number;
  sizeSurchargeIdr: number;
  activeColorMode: "single" | "multi-part";
  partColors: Record<string, string>;
  selectedColor: string;
  activePartId: string;
  setActivePartId: (id: string) => void;
  setSelectedColor: (hex: string, name?: string) => void;
  setPartColor: (partId: string, hex: string) => void;
  selectedSize: string;
  setSelectedSize: (size: string) => void;
  setIsSizeGuideOpen: (open: boolean) => void;
  currentVariantStock?: number;
  currentVariantSku?: string;
  variantsLoaded?: boolean;
  currentApparelSizes: readonly string[];
  resolveVariantInfo: (
    apparel: string,
    colorHex: string,
    size: string
  ) => VariantStockInfo | undefined;
}

export const ApparelTabContent: React.FC<ApparelTabContentProps> = ({
  activeApparel,
  setActiveApparel,
  activeColorName,
  colorTreatmentSurchargeIdr,
  sizeSurchargeIdr,
  activeColorMode,
  partColors,
  selectedColor,
  activePartId,
  setActivePartId,
  setSelectedColor,
  setPartColor,
  selectedSize,
  setSelectedSize,
  setIsSizeGuideOpen,
  currentVariantStock,
  currentVariantSku,
  variantsLoaded = true,
  currentApparelSizes,
  resolveVariantInfo,
}) => {
  const [showAllModels, setShowAllModels] = useState(false);
  const [showAllColors, setShowAllColors] = useState(false);
  const [showAllSizes, setShowAllSizes] = useState(false);

  const allModels = Object.keys(APPAREL_CATALOG) as ApparelType[];
  const compactModelOrder: ApparelType[] = ["tshirt", "longsleeve", "hoodie", "crewneck"];
  const visibleModels = showAllModels
    ? allModels
    : allModels.filter((t) => compactModelOrder.includes(t) || t === activeApparel);

  const compactColorIds = ["chalk", "obsidian", "misty", "cobalt"];
  const activeMatchedColor =
    activeColorMode === "multi-part"
      ? PRODUCT_COLORS.find((c) => c.hex.toLowerCase() === (partColors[activePartId] || selectedColor).toLowerCase())
      : PRODUCT_COLORS.find((c) => c.hex.toLowerCase() === selectedColor.toLowerCase());
  const visibleColors = showAllColors
    ? PRODUCT_COLORS
    : PRODUCT_COLORS.filter((c) => compactColorIds.includes(c.id) || c.id === activeMatchedColor?.id);

  const coreSizes = ["M", "L", "XL", "XXL"];
  const visibleSizes =
    showAllSizes || currentApparelSizes.length <= 4
      ? currentApparelSizes
      : currentApparelSizes.filter((s) => coreSizes.includes(s.toUpperCase()) || s === selectedSize);

  return (
    <div className="space-y-5 font-sans">
      {/* 3D Mockup Apparel Switcher — Collapsible Clean 2-Column Typographic Tiles */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] text-text-muted font-medium">
            Model Pakaian
          </span>
          {allModels.length > visibleModels.length || showAllModels ? (
            <button
              type="button"
              onClick={() => setShowAllModels((v) => !v)}
              className="text-[11px] font-medium text-brand-accent hover:underline flex items-center gap-0.5 cursor-pointer"
            >
              <span>{showAllModels ? "Ringkas" : `Selengkapnya (+${allModels.length - visibleModels.length})`}</span>
              {showAllModels ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {visibleModels.map((type) => {
            const info = APPAREL_CATALOG[type];
            const locked = !info.mockupEnabled;
            const comingSoon = !info.orderable;
            const isActive = activeApparel === type;
            const label =
              type === "tshirt"
                ? "Kaos Polos"
                : type === "longsleeve"
                ? "Lengan Panjang"
                : type === "crewneck"
                ? "Sweater"
                : type === "hoodie"
                ? "Hoodie"
                : type === "shirt"
                ? "Jacket"
                : type === "cap"
                ? "Topi"
                : type === "shorts"
                ? "Shorts"
                : "Celana";

            return (
              <button
                key={type}
                type="button"
                onClick={() => {
                  if (!locked) setActiveApparel(type);
                }}
                disabled={locked}
                title={
                  locked
                    ? `${info.name} — Segera hadir`
                    : comingSoon
                      ? `${info.name} — Pratinjau 3D saja (segera dibuka)`
                      : `${info.name} (Rp ${info.basePriceIdr.toLocaleString("id-ID")})`
                }
                aria-disabled={locked}
                className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isActive
                    ? "bg-brand-accent/10 text-brand-accent border-brand-accent/70 shadow-xs"
                    : locked
                      ? "bg-surface/40 border-border-subtle/50 text-text-muted/45 cursor-not-allowed"
                      : "bg-surface/60 border-border-subtle/60 text-text-primary hover:bg-surface hover:border-border-strong"
                }`}
              >
                <span className="text-xs font-semibold truncate">{label}</span>
                <span
                  className={`text-[10px] tabular-nums shrink-0 ${
                    isActive
                      ? "text-brand-accent font-semibold"
                      : comingSoon
                        ? "text-text-muted/70"
                        : "text-text-muted"
                  }`}
                >
                  {comingSoon
                    ? "Segera"
                    : info.basePriceIdr > 0
                      ? `${Math.round(info.basePriceIdr / 1000)}rb`
                      : "3D"}
                </span>
              </button>
            );
          })}
          {currentApparelSizes.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAllSizes((v) => !v)}
              className="py-2 px-2.5 rounded-xl text-[11px] font-medium text-brand-accent bg-brand-accent/8 hover:bg-brand-accent/15 transition-colors flex items-center gap-1 cursor-pointer"
            >
              <span>{showAllSizes ? "Ringkas" : "Selengkapnya"}</span>
              {showAllSizes ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            </button>
          )}
        </div>
      </div>

      {/* Colorway Picker — Clean Swatches Without Corner Dots */}
      <div>
        <div className="flex justify-between items-center text-xs mb-2.5">
          <span className="text-[11px] text-text-muted font-medium">Warna Kain</span>
          <span className="text-text-primary font-semibold flex items-center gap-1.5">
            <span>{activeColorName}</span>
            {colorTreatmentSurchargeIdr > 0 ? (
              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-surface border border-border-subtle text-text-secondary font-medium tabular-nums">
                Special Dye +Rp {colorTreatmentSurchargeIdr.toLocaleString("id-ID")}
              </span>
            ) : (
              <span className="text-[10px] text-text-muted font-normal">Standar</span>
            )}
          </span>
        </div>

        {/* Multi-Part Target Selector */}
        {activeColorMode === "multi-part" && (
          <div className="p-2.5 rounded-xl bg-surface/80 border border-border-subtle mb-3 space-y-2 text-xs animate-fadeIn">
            <span className="block text-[11px] text-text-muted font-medium">
              Bagian Pakaian
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: "body", label: "Bodi" },
                { id: "sleeves", label: "Lengan" },
                { id: "collar", label: "Kerah" },
              ].map((part) => {
                const currentColor = partColors[part.id] || selectedColor;
                const isActive = activePartId === part.id;
                return (
                  <button
                    key={part.id}
                    type="button"
                    onClick={() => setActivePartId(part.id)}
                    className={`py-1.5 px-2 rounded-lg border text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      isActive
                        ? "bg-text-primary text-canvas border-text-primary font-semibold"
                        : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-border-strong shrink-0"
                      style={{ backgroundColor: currentColor }}
                    />
                    <span>{part.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Colorway Palette (Collapsible) */}
        <div className="flex flex-wrap items-center gap-2.5 py-0.5">
          {visibleColors.map((c) => {
            const isSelected =
              activeColorMode === "multi-part"
                ? (partColors[activePartId] || selectedColor).toLowerCase() === c.hex.toLowerCase()
                : selectedColor.toLowerCase() === c.hex.toLowerCase();

            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedColor(c.hex, c.name);
                  if (activeColorMode === "multi-part") {
                    setPartColor(activePartId, c.hex);
                  }
                }}
                style={{ backgroundColor: c.hex }}
                aria-label={c.name}
                title={`${c.name}${c.isSpecialPigment ? " (Special Dye +Rp 15.000)" : " (Standar)"}`}
                className={`w-8 h-8 shrink-0 rounded-full border transition-transform flex items-center justify-center cursor-pointer ${
                  isSelected
                    ? "border-transparent ring-2 ring-brand-accent ring-offset-2 ring-offset-white dark:ring-offset-[#0B0C10] scale-105"
                    : "border-border-strong/80 hover:scale-105"
                }`}
              >
                {isSelected && (
                  <Check size={12} className={c.id === "chalk" ? "text-neutral-900 stroke-[2.75]" : "text-white stroke-[2.75]"} />
                )}
              </button>
            );
          })}
          {PRODUCT_COLORS.length > compactColorIds.length && (
            <button
              type="button"
              onClick={() => setShowAllColors((v) => !v)}
              className="px-2.5 py-1 rounded-full text-[11px] font-medium text-brand-accent bg-brand-accent/8 hover:bg-brand-accent/15 transition-colors flex items-center gap-1 cursor-pointer"
            >
              <span>{showAllColors ? "Ringkas" : `+${PRODUCT_COLORS.length - visibleColors.length} Warna`}</span>
              {showAllColors ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            </button>
          )}
        </div>
      </div>

      {/* Sizing Matrix — Clean Single-Row Pills + 1 Active Stock Readout */}
      <div>
        <div className="flex justify-between items-center text-xs mb-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-text-muted font-medium">Ukuran</span>
            <button
              type="button"
              onClick={() => setIsSizeGuideOpen(true)}
              className="flex items-center gap-1 text-[11px] text-brand-accent hover:underline font-medium cursor-pointer transition-colors"
              title="Buka tabel panduan ukuran fisik"
            >
              <Ruler size={11} />
              <span>Panduan</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            {currentVariantStock !== undefined ? (
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border flex items-center gap-1.5 tabular-nums ${
                  currentVariantStock <= 0
                    ? "bg-rose-50 border-rose-300 text-rose-800 dark:bg-rose-950/60 dark:border-rose-700/60 dark:text-rose-300"
                    : currentVariantStock <= 10
                      ? "bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/60 dark:border-amber-700/60 dark:text-amber-300"
                      : "bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-700/60 dark:text-emerald-300"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    currentVariantStock <= 0 ? "bg-rose-600" : currentVariantStock <= 10 ? "bg-amber-600" : "bg-emerald-600"
                  }`}
                />
                <span>
                  {currentVariantStock <= 0
                    ? "Stok Habis (0)"
                    : currentVariantStock <= 10
                      ? `Sisa ${currentVariantStock} pcs`
                      : `Stok ${currentVariantStock} pcs`}
                </span>
                {currentVariantSku && <span className="opacity-70 text-[9.5px]">· {currentVariantSku}</span>}
              </span>
            ) : variantsLoaded ? (
              <span
                className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border bg-surface border-border-strong/70 text-text-primary flex items-center gap-1.5"
                title="Stok kombinasi warna & ukuran ini belum didata di inventaris; diproduksi sesuai pesanan (Made to Order)."
              >
                <span className="w-1.5 h-1.5 rounded-full bg-brand-accent" />
                <span>Made to Order</span>
              </span>
            ) : null}
            {sizeSurchargeIdr > 0 && (
              <span className="text-[11px] text-text-primary font-semibold tabular-nums">
                +Rp {sizeSurchargeIdr.toLocaleString("id-ID")}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {visibleSizes.map((size) => {
            const vInfo = resolveVariantInfo(activeApparel, selectedColor, size);
            const szStock = vInfo?.stockQty;
            const isSzOut = szStock !== undefined && szStock <= 0;
            const isSelected = selectedSize === size;
            const szUpper = size.toUpperCase().trim();
            const szSurcharge =
              szUpper === "XXL"
                ? 10000
                : szUpper === "XXXL" || szUpper === "3XL"
                  ? 20000
                  : szUpper === "XXXXL" || szUpper === "4XL"
                    ? 30000
                    : 0;

            return (
              <button
                key={size}
                type="button"
                onClick={() => setSelectedSize(size)}
                title={
                  szStock !== undefined
                    ? isSzOut
                      ? `${size} — Stok Habis`
                      : `${size} — Stok ${szStock} pcs`
                    : `${size} — Made to Order`
                }
                className={`py-2 px-3 min-w-[52px] rounded-xl text-xs font-semibold border transition-colors flex flex-col items-center justify-center leading-tight cursor-pointer tabular-nums ${
                  isSelected
                    ? isSzOut
                      ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                      : "bg-brand-accent text-white border-brand-accent shadow-xs"
                    : isSzOut
                      ? "bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/50 text-rose-700 dark:text-rose-300"
                      : "bg-surface/60 border-border-subtle/70 text-text-primary hover:bg-surface hover:border-brand-accent/40"
                }`}
              >
                <div className="flex items-center gap-1">
                  <span className={isSzOut ? "line-through opacity-80" : ""}>{size}</span>
                  {szSurcharge > 0 && (
                    <span
                      className={`text-[9px] font-medium ${
                        isSelected ? "text-white/85" : "text-text-muted"
                      }`}
                    >
                      +{szSurcharge / 1000}k
                    </span>
                  )}
                </div>
                {isSzOut && (
                  <span className={`text-[9px] font-semibold mt-0.5 ${isSelected ? "text-white/90" : "text-rose-600 dark:text-rose-400"}`}>
                    Habis
                  </span>
                )}
              </button>
            );
          })}
          {currentApparelSizes.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAllSizes((v) => !v)}
              className="py-2 px-2.5 rounded-xl text-[11px] font-medium text-brand-accent bg-brand-accent/8 hover:bg-brand-accent/15 transition-colors flex items-center gap-1 cursor-pointer"
            >
              <span>{showAllSizes ? "Ringkas" : "Selengkapnya"}</span>
              {showAllSizes ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            </button>
          )}
        </div>

        {/* Quick Physical Dimension Strip (1-Baris Ringkas) */}
        <div className="mt-3 px-3 py-2 rounded-xl bg-surface/60 flex items-center justify-between text-[11px] tabular-nums">
          <div className="flex items-center gap-2 truncate">
            <Ruler size={12} className="text-brand-accent shrink-0" />
            <div className="truncate">
              <strong className="text-text-primary font-semibold">{selectedSize} · </strong>
              <span className="text-text-muted">{formatQuickDimensions(activeApparel, selectedSize)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsSizeGuideOpen(true)}
            className="shrink-0 text-[11px] text-brand-accent font-semibold hover:underline ml-2 cursor-pointer"
          >
            Detail
          </button>
        </div>
      </div>
    </div>
  );
};
