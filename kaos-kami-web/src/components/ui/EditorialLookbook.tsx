"use client";

import React, { useEffect, useState } from "react";
import { LookbookImage } from "./LookbookImage";

const FALLBACK_LOOKS = [
  { src: "/lookbook/look-01.jpg", caption: "Look 01 · Obsidian Carbon" },
  { src: "/lookbook/look-02.jpg", caption: "Look 02 · Chalk Raw Ecru" },
  { src: "/lookbook/look-03.jpg", caption: "Look 03 · Signal Acid Tangerine" },
  { src: "/lookbook/look-04.jpg", caption: "Look 04 · Tactical Olive Drab" },
];

export const EditorialLookbook: React.FC = () => {
  // Foto R2 dari /admin CMS bila ada; fallback statis bila kosong/gagal.
  const [looks, setLooks] = useState(FALLBACK_LOOKS);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch("/api/lookbook", { signal: ctrl.signal });
        clearTimeout(t);
        const data = await res.json().catch(() => null);
        if (alive && res.ok && Array.isArray(data?.items) && data.items.length > 0) {
          setLooks(
            data.items.slice(0, 8).map((it: any, i: number) => ({
              src: it.url,
              caption: `Look ${String(i + 1).padStart(2, "0")} · Koleksi Workshop`,
            }))
          );
        }
      } catch {}
    })();
    return () => {
      alive = false;
    };
  }, []);
  return (
    <section className="relative z-20 bg-canvas px-6 md:px-12 py-28 border-t border-border-subtle">
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-6">
        <div>
          <span className="block text-[11px] font-sans text-brand-accent uppercase tracking-widest mb-2">
            ARSIP VISUAL & LOOKBOOK {new Date().getFullYear()}
          </span>
          <h2 className="text-4xl sm:text-6xl font-sans font-extrabold uppercase text-text-primary">
            LOOKBOOK FISIK
          </h2>
        </div>
        <p className="max-w-md text-xs font-sans text-text-muted leading-relaxed">
          Dokumentasi visual produk kaos dan apparel Kaos Kami. Potongan boxy streetwear tegap dengan karakter warna pekat dan detail jahitan rapi.
        </p>
      </div>

      {/* Lookbook 4-Column Image Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {looks.map((look, i) => (
          <div
            key={look.caption}
            className="group relative aspect-[3/4] overflow-hidden rounded-2xl border border-border-subtle bg-surface hover:border-brand-accent/50 transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-500 shadow-lg"
          >
            <LookbookImage
              src={look.src}
              caption={look.caption}
              seed={i}
              // Look pertama = kandidat LCP mobile → priority preload.
              priority={i === 0}
              className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-canvas/90 via-canvas/20 to-transparent opacity-80 group-hover:opacity-60 transition-opacity" />
            <div className="absolute bottom-0 left-0 right-0 p-5">
              <span className="text-[10px] font-mono text-brand-accent tracking-widest block mb-1">
                {`// 0${i + 1}`}
              </span>
              <p className="font-sans text-xs font-bold text-text-primary uppercase tracking-wider">
                {look.caption}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
