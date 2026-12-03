"use client";

import React from "react";
import { Maximize2, RotateCw, Layers } from "lucide-react";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";
import { APPAREL_PHYSICAL_SPECS } from "@/lib/scaleCalibration";

import { useCmsContent } from "@/hooks/useCmsContent";

export const BackGraphicOverlay: React.FC = () => {
  const { activePhase, viewMode, activeApparel } = useConfiguratorStore(
    useShallow((s) => ({
      activePhase: s.activePhase,
      viewMode: s.viewMode,
      activeApparel: s.activeApparel,
    }))
  );
  const cms = useCmsContent();
  const isVisible = (activePhase === 3 || activePhase === 4) && viewMode === "story";
  const spec = APPAREL_PHYSICAL_SPECS[activeApparel];
  const maxW = spec?.maxBackWidthCm ?? 35;
  const maxH = spec?.maxBackHeightCm ?? 42;

  return (
    <section
      aria-hidden={!isVisible}
      className={`min-h-[82vh] w-full flex flex-col justify-center items-start md:items-end p-6 md:p-12 relative pointer-events-none select-none transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isVisible
          ? "opacity-100 translate-y-0"
          : "opacity-0 translate-y-12 pointer-events-none"
      }`}
    >
      <div className="max-w-md lg:max-w-lg space-y-5 text-left z-20">
        <div className="space-y-2">
          <span className="text-[11px] font-semibold text-brand-accent tracking-wide uppercase block">
            Kalibrasi Skala Cetak 1:1
          </span>
          <h2 className="text-2xl sm:text-3xl md:text-[34px] font-display font-bold leading-[1.08] tracking-tight text-text-primary">
            Cek Posisi &amp; Ukuran Sablon Sebelum Dicetak
          </h2>
          <p className="text-xs sm:text-sm text-text-muted leading-relaxed">
            {cms.backGraphicSubtitle ||
              "Atur sendiri posisi sablon di dada, punggung, atau lengan langsung pada model 3D dengan skala sentimeter nyata—hasil cetak akurat sesuai pratinjau tanpa meleset."}
          </p>
        </div>

        {/* Ringkas 3 Baris Frameless Hairline */}
        <div className="pt-3 border-t border-slate-300/70 dark:border-white/15 space-y-2.5 font-sans text-xs">
          <div className="flex items-center justify-between py-1">
            <div className="flex items-center gap-2 text-text-muted">
              <RotateCw size={13} className="text-brand-accent" />
              <span>Area Desain</span>
            </div>
            <strong className="text-text-primary font-semibold">Dada, Punggung &amp; Lengan</strong>
          </div>

          <div className="flex items-center justify-between py-1">
            <div className="flex items-center gap-2 text-text-muted">
              <Maximize2 size={13} className="text-brand-accent" />
              <span>Lebar Cetak Maksimal</span>
            </div>
            <strong className="text-brand-accent font-mono">{maxW} × {maxH} cm</strong>
          </div>

          <div className="flex items-center justify-between py-1">
            <div className="flex items-center gap-2 text-text-muted">
              <Layers size={13} className="text-brand-accent" />
              <span>Minimal Order</span>
            </div>
            <strong className="text-text-primary font-semibold">Bisa Satuan (1 Pcs)</strong>
          </div>
        </div>
      </div>
    </section>
  );
};
