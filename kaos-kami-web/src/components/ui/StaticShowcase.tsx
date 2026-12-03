"use client";

import React, { useState } from "react";
import Link from "next/link";
import { PRODUCT_COLORS, TECHNICAL_SPECS, SIZES, APPAREL_CATALOG, type ProductSize, type ProductColor } from "@/lib/constants";
import { Check } from "lucide-react";

/**
 * Fallback rendered when WebGL is not supported on the visitor's hardware or browser.
 * Delivers the complete editorial brand presentation without crashing or blanking.
 */
const DEFAULT_COLOR: ProductColor = PRODUCT_COLORS[0] ?? {
  id: "obsidian",
  name: "Obsidian Black",
  hex: "#121214",
  description: "Deep reactive dyed combed cotton with dense carbon undertones.",
};

export const StaticShowcase: React.FC = () => {
  const [selectedColor, setSelectedColor] = useState<ProductColor>(DEFAULT_COLOR);
  const [selectedSize, setSelectedSize] = useState<ProductSize>("L");
  const basePrice = APPAREL_CATALOG.tshirt?.basePriceIdr ?? 149000;
  const pigmentFee = selectedColor.isSpecialPigment ? 15000 : 0;
  // Selaras engine (pricingEngine: XXL +10k, XXXL +20k) — audit #18.
  const sz = selectedSize as string;
  const sizeFee = sz === "XXXL" || sz === "3XL" ? 20000 : sz === "XXL" ? 10000 : 0;
  const totalPrice = basePrice + pigmentFee + sizeFee;

  return (
    <div className="min-h-screen bg-canvas text-text-primary px-6 md:px-16 pt-28 sm:pt-32 pb-20 max-w-6xl mx-auto space-y-16">
      {/* Brand Header */}
      <section className="space-y-4">
        <p className="font-sans text-xs font-bold text-brand-accent tracking-widest uppercase">
          {"OVERSIZED STREETWEAR · KATUN COMBED 24S"}
        </p>
        <h1 className="text-5xl sm:text-7xl md:text-8xl font-sans font-extrabold tracking-tighter uppercase leading-[0.9]">
          OVERSIZED<br />HEAVY-KNIT
        </h1>
        <p className="max-w-xl text-sm text-text-muted font-sans leading-relaxed pt-2">
          Your browser is currently running in static display mode. Here is the full technical dossier and catalog specifications for the Kaos Kami heavyweight series.
        </p>
      </section>

      {/* Technical Specifications Grid */}
      <section className="grid md:grid-cols-2 gap-4">
        {TECHNICAL_SPECS.map((spec) => (
          <div key={spec.label} className="p-6 rounded-3xl backdrop-blur-2xl bg-surface/70 dark:bg-black/40 border border-border-subtle/80 dark:border-white/10 shadow-sm">
            <div className="flex justify-between items-baseline mb-2">
              <span className="text-[11px] font-sans text-text-muted tracking-wider uppercase">{spec.label}</span>
              <span className="text-sm font-mono font-bold text-brand-accent">{spec.value}</span>
            </div>
            <p className="text-xs font-sans text-text-muted leading-relaxed">{spec.detail}</p>
          </div>
        ))}
      </section>

      {/* Static Configurator Options */}
      <section className="p-8 rounded-3xl backdrop-blur-2xl bg-surface/80 dark:bg-black/50 border border-border-subtle/80 dark:border-white/10 shadow-xl space-y-6 max-w-2xl">
        <h2 className="font-sans font-bold text-xl uppercase">SELECT SPECIFICATIONS</h2>

        <div>
          <div className="flex justify-between text-xs font-sans mb-3">
            <span className="text-text-muted">COLORWAY:</span>
            <span className="text-text-primary font-bold">{selectedColor.name}</span>
          </div>
          <div className="flex flex-wrap gap-3">
            {PRODUCT_COLORS.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedColor(c)}
                style={{ backgroundColor: c.hex }}
                aria-label={c.name}
                className={`w-10 h-10 rounded-full border-2 transition-[color,background-color,border-color,opacity,transform,box-shadow] flex items-center justify-center ${
                  selectedColor.id === c.id ? "border-brand-accent scale-110 shadow-lg" : "border-border-subtle"
                }`}
              >
                {selectedColor.id === c.id && (
                  <Check size={16} className={c.id === "chalk" ? "text-canvas" : "text-text-primary"} />
                )}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="block text-xs font-sans text-text-muted mb-3">STREET-CUT SIZING:</span>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {SIZES.map((size) => (
              <button
                key={size}
                onClick={() => setSelectedSize(size as ProductSize)}
                className={`py-3 rounded-full font-mono text-xs font-bold border transition-[color,background-color,border-color,opacity,transform,box-shadow] ${
                  selectedSize === size
                    ? "bg-text-primary text-canvas border-text-primary shadow-sm"
                    : "bg-surface/80 dark:bg-white/5 border-border-subtle text-text-muted hover:text-text-primary"
                }`}
              >
                {size}
              </button>
            ))}
          </div>
        </div>

        {/* Tombol hidup: lanjut ke katalog/studio (audit #18 — sebelumnya mati). */}
        <Link
          href="/catalog"
          className="block text-center w-full py-4 rounded-xl bg-brand-accent text-canvas font-sans font-bold text-sm uppercase tracking-wider hover:brightness-110 active:scale-[0.98] transition-[color,background-color,border-color,opacity,transform,box-shadow] shadow-sm"
        >
          BELI MULAI IDR {totalPrice.toLocaleString("id-ID")} · BUKA KATALOG
        </Link>
        <p className="text-center text-[11px] font-sans text-text-muted">
          Mode statis (tanpa 3D). Harga final dihitung server saat checkout.
        </p>
      </section>
    </div>
  );
};
