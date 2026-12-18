"use client";

import React from "react";
import Link from "next/link";
import { ChevronDown, Box, RotateCw } from "lucide-react";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";

const HERO_SWATCHES = [
  { name: "Putih", hex: "#F5F5F5" },
  { name: "Hitam", hex: "#141416" },
  { name: "Abu-abu", hex: "#9E9E9E" },
] as const;

export const HeroOverlay: React.FC = () => {
  const { activePhase, viewMode, selectedColor, setSelectedColor, isRotating, toggleRotating } =
    useConfiguratorStore(
      useShallow((s) => ({
        activePhase: s.activePhase,
        viewMode: s.viewMode,
        selectedColor: s.selectedColor,
        setSelectedColor: s.setSelectedColor,
        isRotating: s.isRotating,
        toggleRotating: s.toggleRotating,
      }))
    );
  const isVisible = activePhase === 1 && viewMode === "story";
  // Judul hero dari CMS (R2) — gagal = default editorial.
  // Inisialisasi null di SSR agar markup server & client identik (0 hydration mismatch),
  // lalu baca cache sessionStorage dan revalidasi CMS di useEffect.
  const [cmsTitle, setCmsTitle] = React.useState<string | null>(null);
  const [cmsSubtitle, setCmsSubtitle] = React.useState<string | null>(null);

  React.useEffect(() => {
    try {
      const raw = sessionStorage.getItem("kaos-hero-cms");
      if (raw) {
        const d = JSON.parse(raw);
        if (typeof d?.heroTitle === "string" && d.heroTitle && !d.heroTitle.startsWith("E2E ")) {
          setCmsTitle(d.heroTitle.slice(0, 80));
        } else if (d?.heroTitle?.startsWith("E2E ")) {
          sessionStorage.removeItem("kaos-hero-cms");
        }
        if (typeof d?.heroSubtitle === "string" && d.heroSubtitle && d.heroSubtitle !== "subtitle E2E") {
          setCmsSubtitle(String(d.heroSubtitle).slice(0, 200));
        }
      }
    } catch {}

    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 20000);
    (async () => {
      try {
        const r = await fetch("/api/admin/cms", { signal: ctrl.signal });
        const d = await r.json().catch(() => null);
        clearTimeout(t);
        if (!r.ok || !d) return;
        // Sanitasi: abaikan teks pengujian otomatis E2E
        if (d?.heroTitle) {
          const v = String(d.heroTitle).slice(0, 80);
          if (!v.startsWith("E2E ")) {
            setCmsTitle(v);
            try {
              const prev = JSON.parse(sessionStorage.getItem("kaos-hero-cms") || "{}");
              sessionStorage.setItem("kaos-hero-cms", JSON.stringify({ ...prev, heroTitle: v }));
            } catch {}
          } else {
            try { sessionStorage.removeItem("kaos-hero-cms"); } catch {}
          }
        }
        if (d?.heroSubtitle) {
          const v = (d.heroSubtitle as string).slice(0, 200);
          if (v !== "subtitle E2E") {
            setCmsSubtitle(v);
            try {
              const prev = JSON.parse(sessionStorage.getItem("kaos-hero-cms") || "{}");
              sessionStorage.setItem("kaos-hero-cms", JSON.stringify({ ...prev, heroSubtitle: v }));
            } catch {}
          }
        }
      } catch {}
    })();
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, []);

  const isE2EText = (str: string | null) => !str || str.includes("E2E");
  const cleanTitle = cmsTitle && !isE2EText(cmsTitle) ? cmsTitle : "SABLON KAOS\nDESAIN SENDIRI";
  const titleLines = cleanTitle.split("\n");
  const subtitle = cmsSubtitle && !isE2EText(cmsSubtitle) ? cmsSubtitle : "Desain kustom langsung di simulator 3D 360°, atau pilih koleksi distro siap kirim. Cetak sablon DTF katun combed 24s tanpa minimal order.";

  return (
    <section
      className={`min-h-[100svh] h-[100dvh] w-full flex flex-col justify-between p-6 md:p-12 lg:p-16 pt-20 sm:pt-24 pb-8 relative isolate pointer-events-none select-none transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isVisible
          ? "opacity-100 translate-y-0"
          : "opacity-0 -translate-y-12 pointer-events-none"
      }`}
    >
      {/* Spacer pengaman agar teks hero tidak pernah terpotong atau tertabrak navbar */}
      <div className="h-1 sm:h-2 shrink-0" aria-hidden="true" />

      {/* Main Editorial Title: Di HP posisikan di paruh bawah agar kaos 3D tampil penuh di atas */}
      <div className="mt-auto mb-4 md:my-auto max-w-xl lg:max-w-2xl space-y-3 sm:space-y-4 z-20 pt-1 sm:pt-2 rounded-2xl bg-canvas/70 md:bg-transparent backdrop-blur-md md:backdrop-blur-none p-4 md:p-0 border border-border-subtle/50 md:border-none">
        {/* CWV: min-h cadangkan slot judul agar swap teks CMS tak menggeser layout */}
        <h1 suppressHydrationWarning className="text-[clamp(2rem,3.6vw+0.75rem,3.35rem)] font-display font-bold uppercase tracking-[-0.03em] leading-[1.06] text-text-primary min-h-[4rem] sm:min-h-[5rem]">
          {titleLines.map((line, i) => (
            <React.Fragment key={i}>
              {i > 0 && <br />}
              <span className={i > 0 ? "text-brand-accent" : undefined}>{line}</span>
            </React.Fragment>
          ))}
        </h1>
        <p className="font-sans text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed max-w-md">
          {subtitle}
        </p>

        {/* Action Buttons */}
        <div className="pt-1 pointer-events-auto flex flex-wrap items-center gap-3">
          <Link
            href="/studio"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-brand-accent text-white font-sans font-semibold text-sm whitespace-nowrap hover:brightness-110 transition-[filter,transform] duration-150 shadow-lg shadow-brand-accent/25 active:scale-[0.97]"
          >
            <Box size={16} />
            <span>Desain Mockup 3D</span>
          </Link>
          <a
            href="#etalase"
            onClick={(e) => {
              const el = document.getElementById("etalase");
              if (el) {
                e.preventDefault();
                el.scrollIntoView({ behavior: "smooth" });
              }
            }}
            className="group inline-flex items-center gap-1.5 px-6 py-3 rounded-full bg-white dark:bg-white/10 border border-slate-200 dark:border-white/20 hover:border-slate-300 dark:hover:border-white/35 text-slate-900 dark:text-white font-sans font-medium text-sm whitespace-nowrap shadow-xs transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97]"
          >
            <span>Belanja Katalog</span>
            <span aria-hidden="true" className="inline-block transition-transform duration-150 group-hover:translate-x-0.5">→</span>
          </a>
        </div>

        {/* Interactive 3D Quick-Preview Bar: bersih tanpa kapsul pop-up transparan */}
        <div className="pt-2 pointer-events-auto inline-flex items-center gap-3.5">
          <div className="flex items-center gap-1.5" role="group" aria-label="Pilih warna pratinjau 3D">
            {HERO_SWATCHES.map((sw) => {
              const active = selectedColor.toLowerCase() === sw.hex.toLowerCase();
              return (
                <button
                  key={sw.hex}
                  type="button"
                  onClick={() => setSelectedColor(sw.hex)}
                  title={`Warna ${sw.name}`}
                  aria-label={`Ubah warna kaos ke ${sw.name}`}
                  className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                    active ? "scale-110 ring-2 ring-brand-accent ring-offset-2 ring-offset-surface border-transparent" : "border-border-strong hover:scale-105"
                  }`}
                  style={{ backgroundColor: sw.hex }}
                />
              );
            })}
          </div>
          <span className="h-3.5 w-px bg-border-subtle" aria-hidden="true" />
          <button
            type="button"
            onClick={toggleRotating}
            className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
              isRotating ? "text-brand-accent" : "text-text-muted hover:text-text-primary"
            }`}
            title="Putar model 3D 360 derajat"
          >
            <RotateCw size={13} className={isRotating ? "animate-spin" : ""} style={{ animationDuration: "5s" }} />
            <span>{isRotating ? "Berputar 360°" : "Putar 360°"}</span>
          </button>
        </div>
      </div>

      {/* Bottom Scroll Indicator: Aligned with left editorial flow */}
      <div className="pb-2 sm:pb-4 flex items-center justify-start pointer-events-auto">
        <button
          type="button"
          onClick={() => {
            window.scrollBy({ top: window.innerHeight * 0.85, behavior: "smooth" });
          }}
          className="group flex items-center gap-2 text-text-primary/75 hover:text-brand-accent transition-colors duration-200 cursor-pointer select-none py-1.5 px-2"
          aria-label="Gulir ke bawah"
          title="Klik untuk gulir ke bawah"
        >
          <span className="font-sans text-xs sm:text-sm font-semibold tracking-wide">
            Gulir ke bawah
          </span>
          <ChevronDown
            size={16}
            className="text-brand-accent transition-transform duration-300 group-hover:translate-y-1"
          />
        </button>
      </div>
    </section>
  );
};
