"use client";

import React, { useEffect, useState } from "react";
import {
  FlaskConical,
  X,
  Sun,
  Wind,
  ArrowLeft,
  UserRound,
  Camera,
} from "lucide-react";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";
import { TestLabControls } from "@/components/ui/TestLabControls";
import { InspectControls } from "@/components/ui/InspectControls";
import { NpcLabControls } from "@/components/ui/NpcLabControls";
import { STUDIO_MOODS, APPAREL_CATALOG } from "@/lib/constants";

export const ClothLabModal: React.FC = () => {
  const {
    isClothLabOpen,
    setIsClothLabOpen,
    activeApparel,
    activeColorName,
    lightingPreset,
    setLightingPreset,
    isWireframe,
    toggleWireframe,
    drawerPosition,
    resetClothLab,
    setIsArModalOpen,
  } = useConfiguratorStore(
    useShallow((s) => ({
      isClothLabOpen: s.isClothLabOpen,
      setIsClothLabOpen: s.setIsClothLabOpen,
      activeApparel: s.activeApparel,
      activeColorName: s.activeColorName,
      lightingPreset: s.lightingPreset,
      setLightingPreset: s.setLightingPreset,
      isWireframe: s.isWireframe,
      toggleWireframe: s.toggleWireframe,
      drawerPosition: s.drawerPosition,
      resetClothLab: s.resetClothLab,
      setIsArModalOpen: s.setIsArModalOpen,
    }))
  );

  const [activeSection, setActiveSection] = useState<"physics" | "npc" | "lighting">("physics");

  const handleCloseOnly = () => {
    resetClothLab();
    setIsClothLabOpen(false);
  };

  const handleCloseAndReset = () => {
    resetClothLab();
    setIsClothLabOpen(false);
  };

  // Escape key listener (resets simulation and closes panel cleanly)
  useEffect(() => {
    if (!isClothLabOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        resetClothLab();
        setIsClothLabOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isClothLabOpen, setIsClothLabOpen]);

  if (!isClothLabOpen) return null;

  return (
    <aside
      aria-label="Panel Simulasi 3D"
      className={`fixed top-[68px] bottom-4 ${
        drawerPosition === "left" ? "left-4 sm:left-5 right-auto" : "right-4 sm:right-5 left-auto"
      } z-[55] max-w-[385px] w-[calc(100%-2rem)] sm:w-[385px] flex flex-col rounded-3xl bg-white dark:bg-[#0B0C10] border border-border-subtle shadow-2xl overflow-hidden dialog-spring-in pointer-events-auto`}
    >
      {/* Back to Main Customizer Navigation Bar */}
      <div className="px-4 py-2.5 bg-canvas/80 border-b border-border-subtle flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={handleCloseOnly}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface hover:bg-brand-accent hover:text-white border border-border-subtle text-text-primary text-xs font-bold transition-colors cursor-pointer shadow-xs active:scale-[0.97] group"
        >
          <ArrowLeft size={14} className="transition-transform group-hover:-translate-x-0.5 text-brand-accent group-hover:text-white" />
          <span>Kembali</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setIsClothLabOpen(false);
            setIsArModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-accent/12 hover:bg-brand-accent border border-brand-accent/35 text-brand-accent hover:text-white text-xs font-bold transition-colors cursor-pointer"
          title="Buka Kamera AR & Try-On 3D"
        >
          <Camera size={13} />
          <span>Kamera AR</span>
        </button>
      </div>

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border-subtle bg-surface/80 shrink-0">
        <div className="flex items-center space-x-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-brand-accent/15 border border-brand-accent/30 flex items-center justify-center text-brand-accent shrink-0">
            <FlaskConical size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-text-primary font-sans truncate flex items-center gap-1.5">
              <span>Simulasi 3D</span>
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-brand-accent/12 text-brand-accent border border-brand-accent/25 leading-none">
                BETA
              </span>
            </h3>
            <p className="text-[10px] text-text-muted font-sans truncate">
              {APPAREL_CATALOG[activeApparel]?.name ?? "Pakaian 3D"} · {activeColorName}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCloseOnly}
          className="w-9 h-9 rounded-full bg-surface border border-border-subtle text-text-muted hover:text-text-primary hover:bg-surface/80 flex items-center justify-center transition-colors cursor-pointer shadow-sm shrink-0"
          aria-label="Tutup Panel Simulasi 3D"
        >
          <X size={15} />
        </button>
      </div>

      {/* 3 Primary Tabs: Simulasi | Manekin | Cahaya & Cek */}
      <div className="flex border-b border-border-subtle px-2.5 py-1.5 bg-surface/40 gap-1 shrink-0">
        <button
          type="button"
          onClick={() => setActiveSection("physics")}
          className={`flex-1 flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-xl font-sans text-[11px] font-semibold transition-colors cursor-pointer ${
            activeSection === "physics"
              ? "bg-text-primary text-canvas shadow-sm font-bold"
              : "text-text-muted hover:text-text-primary hover:bg-surface/60"
          }`}
        >
          <Wind size={12} />
          <span>Simulasi</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection("npc")}
          className={`flex-1 flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-xl font-sans text-[11px] font-semibold transition-colors cursor-pointer ${
            activeSection === "npc"
              ? "bg-text-primary text-canvas shadow-sm font-bold"
              : "text-text-muted hover:text-text-primary hover:bg-surface/60"
          }`}
        >
          <UserRound size={12} />
          <span>Manekin</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection("lighting")}
          className={`flex-1 flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-xl font-sans text-[11px] font-semibold transition-[color,background-color,border-color,opacity,transform,box-shadow] cursor-pointer ${
            activeSection === "lighting"
              ? "bg-text-primary text-canvas shadow-sm font-bold"
              : "text-text-muted hover:text-text-primary hover:bg-surface/60"
          }`}
        >
          <Sun size={12} />
          <span>Cahaya &amp; Cek</span>
        </button>
      </div>

      {/* Scrollable Content Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-0 text-text-primary">
        {/* TAB 1: SIMULASI KAIN & SENTER */}
        {activeSection === "physics" && (
          <div className="space-y-3">
            <TestLabControls />
          </div>
        )}

        {/* TAB 2: MANEKIN & POSE */}
        {activeSection === "npc" && <NpcLabControls />}

        {/* TAB 3: CAHAYA & CEK TAMPILAN */}
        {activeSection === "lighting" && (
          <div className="space-y-3">
            <InspectControls />
            <div className="p-3.5 rounded-2xl bg-surface/80 border border-border-subtle space-y-3 shadow-sm">
              <div className="flex justify-between items-center pb-2 border-b border-border-subtle/60">
                <span className="text-xs font-sans font-bold text-text-primary">
                  Suasana Pencahayaan
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {STUDIO_MOODS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setLightingPreset(m.id)}
                    className={`p-2 rounded-xl border text-center transition-[color,background-color,border-color,opacity,transform,box-shadow] cursor-pointer ${
                      lightingPreset === m.id
                        ? "bg-brand-accent/20 border-brand-accent text-brand-accent font-bold"
                        : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                    }`}
                  >
                    <span className="block text-xs font-sans font-bold truncate">{m.label}</span>
                    <span className="block text-[9px] text-text-muted truncate mt-0.5">{m.desc}</span>
                  </button>
                ))}
              </div>

              {/* Mode Kerangka (Wireframe) */}
              <div className="pt-2.5 border-t border-border-subtle/50 flex justify-between items-center">
                <div>
                  <span className="text-xs font-sans text-text-primary font-bold block">Jaring Model 3D</span>
                  <span className="text-[10px] font-sans text-text-muted block">Lihat rangka garis permukaan baju</span>
                </div>
                <button
                  type="button"
                  onClick={toggleWireframe}
                  className={`px-3 py-1.5 rounded-xl font-sans text-xs font-bold transition-[color,background-color,border-color,opacity,transform,box-shadow] cursor-pointer ${
                    isWireframe
                      ? "bg-brand-accent text-canvas shadow-sm"
                      : "bg-surface text-text-muted border border-border-subtle hover:text-text-primary"
                  }`}
                >
                  {isWireframe ? "Aktif" : "Mati"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-2.5 border-t border-border-subtle bg-surface/80 flex justify-between items-center text-xs font-sans text-text-muted shrink-0">
        <span className="text-[10px]">ESC untuk menutup</span>
        <button
          type="button"
          onClick={handleCloseAndReset}
          className="px-3 py-1 rounded-xl bg-surface border border-border-subtle hover:bg-surface/80 text-text-primary font-sans text-xs font-semibold cursor-pointer transition-[color,background-color,border-color,opacity,transform,box-shadow] shadow-sm"
        >
          Tutup &amp; Reset
        </button>
      </div>
    </aside>
  );
};
