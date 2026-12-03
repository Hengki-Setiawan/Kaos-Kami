"use client";

import React from "react";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";

/**
 * INSPEKSI DESAIN 3D — 3 Mode Pengetesan Presisi untuk Produksi DTF:
 * 1. TURNTABLE: Putar 360 derajat kontinu untuk inspeksi menyeluruh.
 * 2. CEK TEMBUS: X-ray kain transparan untuk cek tembus & presisi posisi.
 * 3. GRID SIMETRI: Garis laser centerline & crosshair simetri dada.
 */
export const InspectControls: React.FC = () => {
  const {
    inspectMode,
    setInspectMode,
    isRotating,
    setIsRotating,
    showMannequin,
  } = useConfiguratorStore(
    useShallow((s) => ({
      inspectMode: s.inspectMode,
      setInspectMode: s.setInspectMode,
      isRotating: s.isRotating,
      setIsRotating: s.setIsRotating,
      showMannequin: s.showMannequin,
    }))
  );

  const pick = (mode: typeof inspectMode) => {
    if (mode !== "turntable" && isRotating) setIsRotating(false);
    const nextMode = inspectMode === mode ? "none" : mode;
    setInspectMode(nextMode);
    if (mode === "turntable" && nextMode === "turntable" && !isRotating) {
      setIsRotating(true);
    }
  };

  const btn = (active: boolean) =>
    `py-2.5 px-2.5 rounded-xl font-sans text-xs font-semibold border transition-[color,background-color,border-color,opacity,transform,box-shadow] flex flex-col items-center justify-center gap-1 text-center min-h-[58px] cursor-pointer ${
      active
        ? "bg-brand-accent text-white border-brand-accent shadow-sm"
        : "bg-surface border-border-subtle text-text-primary hover:border-border-strong"
    }`;

  return (
    <div className="p-3.5 rounded-2xl bg-surface/80 border border-border-subtle space-y-2.5 shadow-sm">
      <div className="flex justify-between items-center">
        <span className="text-xs font-sans font-bold text-text-primary">
          Alat Cek Posisi Sablon
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => pick("bleed")}
          aria-pressed={inspectMode === "bleed"}
          className={btn(inspectMode === "bleed")}
        >
          <span>Kain Transparan</span>
          <span className={`text-[10px] font-normal ${inspectMode === "bleed" ? "text-white/85" : "text-text-muted"}`}>
            Cek posisi sablon tembus
          </span>
        </button>

        <button
          type="button"
          onClick={() => pick("grid")}
          disabled={showMannequin}
          aria-pressed={inspectMode === "grid"}
          title={showMannequin ? "Matikan manekin untuk memakai garis tengah" : "Tampilkan garis tengah"}
          className={`${btn(inspectMode === "grid")} disabled:opacity-45 disabled:cursor-not-allowed`}
        >
          <span>Garis Tengah</span>
          <span className={`text-[10px] font-normal ${inspectMode === "grid" ? "text-white/85" : "text-text-muted"}`}>
            {showMannequin ? "Khusus tanpa manekin" : "Bantu luruskan desain"}
          </span>
        </button>
      </div>
    </div>
  );
};
