"use client";

import React, { useState } from "react";
import {
  Move,
  Maximize2,
  Scan,
  ArrowRightLeft,
  ChevronDown,
  Compass,
} from "lucide-react";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";
import type { DecalTargetSide } from "@/lib/constants";
import {
  maxDecalScaleUnits,
  fitScaleToSideBox,
  getDecalAspect,
} from "@/lib/scaleCalibration";

/**
 * Studio HUD (Quick Switcher Dock & Viewport Controls):
 * - Panel Alih Sisi 1-Klik Ringkas: Depan · Punggung · Lengan Kiri · Lengan Kanan (Bebas Emoticon)
 * - Tombol Cepat: "Pindahkan Desain ke Sisi Ini"
 * - Kontrol Kamera: Auto 360°, Reset, Saklar Kotak Sablon
 * - Tombol Perkecil (Minimize) Dock untuk tampilan kanvas 3D leluasa
 */
export function StudioHUD() {
  const [isMinimized, setIsMinimized] = useState(false);

  const {
    activeApparel,
    cameraPreset,
    setCameraPreset,
    activeViewSide,
    setActiveViewSide,
    isRotating,
    toggleRotating,
    isGizmoVisible,
    toggleGizmoVisible,
    decals,
    selectedDecalId,
    updateDecal,
    drawerPosition,
    isDrawerCollapsed,
    isHideWebsiteUI,
    isClothLabOpen,
    interactionTool,
    setInteractionTool,
    resetModelTransform,
    setModelRotY,
    setModelScale,
    showMannequin,
    toggleShowMannequin,
    setIsArModalOpen,
  } = useConfiguratorStore(
    useShallow((s) => ({
      activeApparel: s.activeApparel,
      cameraPreset: s.cameraPreset,
      setCameraPreset: s.setCameraPreset,
      activeViewSide: s.activeViewSide,
      setActiveViewSide: s.setActiveViewSide,
      isRotating: s.isRotating,
      toggleRotating: s.toggleRotating,
      isGizmoVisible: s.isGizmoVisible,
      toggleGizmoVisible: s.toggleGizmoVisible,
      decals: s.decals,
      selectedDecalId: s.selectedDecalId,
      updateDecal: s.updateDecal,
      drawerPosition: s.drawerPosition,
      isDrawerCollapsed: s.isDrawerCollapsed,
      isHideWebsiteUI: s.isHideWebsiteUI,
      isClothLabOpen: s.isClothLabOpen,
      interactionTool: s.interactionTool,
      setInteractionTool: s.setInteractionTool,
      resetModelTransform: s.resetModelTransform,
      setModelRotY: s.setModelRotY,
      setModelScale: s.setModelScale,
      showMannequin: s.showMannequin,
      toggleShowMannequin: s.toggleShowMannequin,
      setIsArModalOpen: s.setIsArModalOpen,
    }))
  );

  const currentViewSide: DecalTargetSide =
    cameraPreset === "left"
      ? "left_sleeve"
      : cameraPreset === "right"
      ? "right_sleeve"
      : cameraPreset === "back"
      ? "back"
      : cameraPreset === "front"
      ? "front"
      : activeViewSide;

  const activeDecal = decals.find((d) => d.id === selectedDecalId) ?? decals[0];
  const canMoveDecalToCurrentSide =
    Boolean(activeDecal) &&
    activeDecal?.targetSide !== currentViewSide &&
    (currentViewSide === "front" ||
      currentViewSide === "back" ||
      currentViewSide === "left_sleeve" ||
      currentViewSide === "right_sleeve");

  const handleMoveDecalToCurrentSide = () => {
    if (!activeDecal) return;
    const targetSide = currentViewSide;
    const maxScale = maxDecalScaleUnits(activeApparel, targetSide);
    const realAspect = getDecalAspect(activeDecal);
    let nextScale = Math.min(activeDecal.scale, maxScale);
    const fitFactor = fitScaleToSideBox(activeApparel, targetSide, nextScale, realAspect);
    nextScale = nextScale * fitFactor;

    updateDecal(activeDecal.id, {
      targetSide,
      x: 0,
      y: targetSide.includes("sleeve") ? 0.02 : -0.05,
      scale: Number(nextScale.toFixed(4)),
    });
  };

  const handleResetPosition = () => {
    resetModelTransform();
    setModelRotY(0);
    setModelScale(1.0);
    setInteractionTool("rotate");
    if (isRotating) toggleRotating();
    setCameraPreset("front");
    setActiveViewSide("front");
  };

  const isPanActive = interactionTool === "pan";

  const getSideLabel = (side: DecalTargetSide) => {
    switch (side) {
      case "front":
        return "Depan";
      case "back":
        return "Belakang";
      case "left_sleeve":
        return "Kiri";
      case "right_sleeve":
        return "Kanan";
      default:
        return "Depan";
    }
  };

  return (
    <aside
      aria-label="Kontrol 3D Viewport"
      className={`fixed z-30 transition-[color,background-color,border-color,opacity,transform,box-shadow,bottom] duration-300 ${
        isHideWebsiteUI ? "opacity-0 pointer-events-none" : "opacity-100 pointer-events-auto"
      } ${isClothLabOpen ? "max-md:hidden" : ""} [[data-studio-sheet-snap="full"]_&]:max-md:opacity-0 [[data-studio-sheet-snap="full"]_&]:max-md:pointer-events-none ${
        drawerPosition === "right" || isDrawerCollapsed
          ? "md:left-6 md:right-auto md:max-w-[calc(100vw-430px)]"
          : "md:right-6 md:left-auto md:max-w-[calc(100vw-430px)]"
      } ${
        isHideWebsiteUI
          ? "bottom-5"
          : isDrawerCollapsed
            ? "bottom-20"
            : "bottom-[var(--studio-mobile-hud-bottom,calc(42dvh+10px))]"
      } md:bottom-6 md:top-auto left-1/2 -translate-x-1/2 md:translate-x-0`}
    >
      {isMinimized ? (
        /* Minimized Dock Button */
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="flex items-center gap-2 px-3.5 py-1.5 rounded-full shadow-[0_6px_22px_rgba(0,0,0,0.08)] backdrop-blur-2xl bg-white/75 dark:bg-[#0B0C10]/70 text-text-primary hover:bg-white/95 dark:hover:bg-[#0B0C10]/90 active:scale-[0.97] transition-[background-color,transform] cursor-pointer font-sans text-xs font-semibold whitespace-nowrap"
          title="Buka panel kontrol sudut & kamera 3D"
        >
          <Compass size={13} className="text-brand-accent" />
          <span>Sisi: {getSideLabel(currentViewSide)}</span>
          <ChevronDown size={12} className="text-text-muted" />
        </button>
      ) : (
        /* Frameless Floating Glass Dock Bar (No nested borders) */
        <div id="studio-side-dock" className="flex flex-row items-center gap-1 sm:gap-1.5 px-2 py-1.5 rounded-full shadow-[0_8px_30px_rgba(0,0,0,0.08)] border border-white/60 dark:border-white/10 backdrop-blur-2xl bg-white/70 dark:bg-[#0B0C10]/65 overflow-x-auto no-scrollbar max-w-[calc(100vw-16px)]">
          {/* GRUP 1: 4 Sisi Ringkas (Frameless, zero inner box) */}
          <div className="flex items-center gap-0.5 sm:gap-1" role="group" aria-label="Alih Sisi Pakaian">
            {[
              { id: "front", label: "Depan", fullLabel: "Tampak Depan", preset: "front", side: "front" },
              { id: "back", label: "Belakang", fullLabel: "Tampak Belakang", preset: "back", side: "back" },
              { id: "left_sleeve", label: "Kiri", fullLabel: "Lengan Kiri", preset: "left", side: "left_sleeve" },
              { id: "right_sleeve", label: "Kanan", fullLabel: "Lengan Kanan", preset: "right", side: "right_sleeve" },
            ].map((item) => {
              const isActive = currentViewSide === item.side;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setCameraPreset(item.preset as any);
                    setActiveViewSide(item.side as any);
                  }}
                  aria-pressed={isActive}
                  className={`flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full font-sans text-xs font-semibold transition-[color,background-color,transform] active:scale-[0.97] cursor-pointer whitespace-nowrap ${
                    isActive
                      ? "bg-brand-accent text-white shadow-xs"
                      : "text-text-muted hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/10"
                  }`}
                  title={`Lihat ${item.fullLabel}`}
                >
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tombol Cepat: Pindahkan Desain ke Sisi Ini */}
          {canMoveDecalToCurrentSide && (
            <>
              <div className="h-3.5 w-px bg-text-primary/10 mx-0.5 shrink-0" />
              <button
                type="button"
                onClick={handleMoveDecalToCurrentSide}
                className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full font-sans text-xs font-bold bg-amber-500 hover:bg-amber-400 text-neutral-950 shadow-sm transition-[background-color,transform] active:scale-[0.97] cursor-pointer whitespace-nowrap"
                title="Pindahkan posisi sablon aktif langsung ke sisi yang sedang dilihat ini"
              >
                <ArrowRightLeft size={12} className="stroke-[2.5]" />
                <span className="hidden sm:inline">Pindahkan ke Sisi Ini</span>
                <span className="sm:hidden">Pindah</span>
              </button>
            </>
          )}

          <div className="h-3.5 w-px bg-text-primary/10 mx-0.5 shrink-0" />

          {/* GRUP 2: Mode Geser Bebas Posisi Asset 3D & Reset Semula */}
          <div className="flex items-center gap-0.5 sm:gap-1" role="group" aria-label="Alat Kamera">
            <button
              type="button"
              onClick={() => setInteractionTool(isPanActive ? "rotate" : "pan")}
              aria-pressed={isPanActive}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full font-sans text-xs font-semibold transition-[color,background-color,border-color,opacity,transform,box-shadow] active:scale-95 cursor-pointer whitespace-nowrap ${
                isPanActive
                  ? "bg-brand-accent text-white shadow-xs"
                  : "text-text-muted hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/10"
              }`}
              title={isPanActive ? "Kembali ke mode putar 3D" : "Geser & pindahkan posisi aset 3D secara bebas"}
            >
              <Move size={13} />
              <span className="hidden sm:inline">{isPanActive ? "Geser Aktif" : "Geser Posisi"}</span>
            </button>

            <button
              type="button"
              onClick={handleResetPosition}
              className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full font-sans text-xs font-semibold transition-[color,background-color,border-color,opacity,transform,box-shadow] active:scale-95 cursor-pointer text-text-muted hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap"
              title="Reset posisi aset 3D & kamera kembali ke awal"
            >
              <Maximize2 size={13} />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>

          {/* GRUP 3: Saklar Kotak Gizmo */}
          {decals.length > 0 && (
            <>
              <div className="h-3.5 w-px bg-text-primary/10 mx-0.5 shrink-0" />
              <button
                type="button"
                onClick={toggleGizmoVisible}
                aria-pressed={isGizmoVisible}
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full font-sans text-xs font-semibold transition-[color,background-color,border-color,opacity,transform,box-shadow] active:scale-95 cursor-pointer ${
                  isGizmoVisible
                    ? "bg-brand-accent/15 text-brand-accent"
                    : "text-text-muted hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/10"
                }`}
                title={isGizmoVisible ? "Sembunyikan kotak kontrol sablon" : "Tampilkan kotak kontrol sablon"}
              >
                <Scan size={13} />
                <span className="hidden sm:inline">{isGizmoVisible ? "Kotak Aktif" : "Kotak Sablon"}</span>
              </button>
            </>
          )}

          {/* GRUP 4: Tombol Minimize Dock */}
          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            className="p-1.5 rounded-full text-text-muted hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center shrink-0"
            title="Perkecil panel kontrol sudut"
            aria-label="Perkecil panel kontrol"
          >
            <ChevronDown size={14} />
          </button>
        </div>
      )}
    </aside>
  );
}
