"use client";

import React from "react";
import {
  UserRound,
  Palette,
} from "lucide-react";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";

type NpcClipType =
  | "idle"
  | "relaxed"
  | "walk"
  | "backrest"
  | "inspect"
  | "sit";

const NPC_ANIMATIONS: Array<{
  id: NpcClipType;
  label: string;
  desc: string;
}> = [
  { id: "idle", label: "Berdiri Tegak", desc: "Posisi berdiri standar" },
  { id: "relaxed", label: "Tangan di Pinggang", desc: "Gaya santai editorial" },
  { id: "walk", label: "Jalan", desc: "Posisi melangkah" },
  { id: "backrest", label: "Tangan di Belakang", desc: "Area dada bebas halangan" },
  { id: "inspect", label: "Angkat Lengan", desc: "Cek ketiak & lengan" },
  { id: "sit", label: "Duduk", desc: "Posisi duduk santai" },
];

const SKIN_OPTIONS: Array<{
  id: "studio_clay" | "matte_obsidian" | "titanium" | "warm_sand";
  label: string;
  swatch: string;
}> = [
  { id: "studio_clay", label: "Clay Studio", swatch: "#cbc0b0" },
  { id: "matte_obsidian", label: "Obsidian", swatch: "#222732" },
  { id: "titanium", label: "Titanium", swatch: "#9aa3b2" },
  { id: "warm_sand", label: "Warm Sand", swatch: "#d7b899" },
];

const GENDER_OPTIONS: Array<{
  id: "male" | "female";
  label: string;
  desc: string;
}> = [
  { id: "male", label: "Manekin Pria", desc: "177 cm • Bahu tegap" },
  { id: "female", label: "Manekin Wanita", desc: "165 cm • Pinggang & bahu proporsional" },
];

export const NpcLabControls: React.FC = () => {
  const {
    showMannequin,
    setShowMannequin,
    mannequinGender,
    setMannequinGender,
    npcClip,
    setNpcClip,
    mannequinSkin,
    setMannequinSkin,
    mannequinColorHex,
    setMannequinColorHex,
    npcLayeringEnabled,
    setNpcLayeringEnabled,
    setIsArModalOpen,
    setTestLabMode,
    setAnimationPreset,
  } = useConfiguratorStore(
    useShallow((s) => ({
      showMannequin: s.showMannequin,
      setShowMannequin: s.setShowMannequin,
      mannequinGender: s.mannequinGender,
      setMannequinGender: s.setMannequinGender,
      npcClip: s.npcClip,
      setNpcClip: s.setNpcClip,
      mannequinSkin: s.mannequinSkin,
      setMannequinSkin: s.setMannequinSkin,
      mannequinColorHex: s.mannequinColorHex,
      setMannequinColorHex: s.setMannequinColorHex,
      npcLayeringEnabled: s.npcLayeringEnabled,
      setNpcLayeringEnabled: s.setNpcLayeringEnabled,
      setIsArModalOpen: s.setIsArModalOpen,
      setTestLabMode: s.setTestLabMode,
      setAnimationPreset: s.setAnimationPreset,
    }))
  );

  const clearConflictingSim = () => {
    setTestLabMode("none");
    setAnimationPreset("static");
  };

  const handleSelectAction = (id: typeof npcClip) => {
    clearConflictingSim();
    if (!showMannequin) setShowMannequin(true);
    setNpcClip(id);
  };

  return (
    <div className="space-y-3">
      {/* Aktivasi Mode Manekin NPC */}
      <div className="p-3.5 rounded-2xl bg-surface/80 border border-border-subtle space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-xs font-sans font-bold text-text-primary flex items-center gap-1.5">
              <UserRound size={14} className="text-brand-accent" />
              <span>Tampilkan Manekin</span>
            </span>
            <span className="text-[10px] text-text-muted block mt-0.5">
              Cek pas badan pada 6 pilihan pose manekin.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !showMannequin;
              if (next) clearConflictingSim();
              setShowMannequin(next);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
              showMannequin
                ? "bg-brand-accent text-white shadow-xs"
                : "bg-canvas border border-border-subtle text-text-muted hover:text-text-primary"
            }`}
          >
            {showMannequin ? "Aktif" : "Pasang"}
          </button>
        </div>

        {/* Outfit Layering Toggle (Celana / Singlet Pengiring Netral) */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-border-subtle/70">
          <span className="text-[11px] font-sans font-semibold text-text-primary">
            Pakaian Dalam Pelengkap
          </span>
          <button
            type="button"
            onClick={() => setNpcLayeringEnabled(!npcLayeringEnabled)}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
              npcLayeringEnabled
                ? "bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300"
                : "bg-canvas border border-border-subtle text-text-muted"
            }`}
          >
            {npcLayeringEnabled ? "Lengkap" : "Solo Saja"}
          </button>
        </div>
      </div>

      {/* Pilihan Anatomi Manekin Tetap (Pria / Wanita) — Zero Stretch Tearing */}
      <div className="p-3.5 rounded-2xl bg-surface/80 border border-border-subtle space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-xs font-sans font-bold text-text-primary">
            Bentuk Tubuh Manekin
          </span>
          <span className="text-[10px] font-sans text-text-muted">Ukuran 1:1</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {GENDER_OPTIONS.map((g) => {
            const active = mannequinGender === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  if (!showMannequin) setShowMannequin(true);
                  setMannequinGender(g.id);
                }}
                aria-pressed={active}
                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  active
                    ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                    : "bg-canvas/70 border-border-subtle text-text-primary hover:border-border-strong"
                }`}
              >
                <div className={`text-[11px] font-bold truncate ${active ? "!text-white" : ""}`}>
                  {g.label}
                </div>
                <div className={`text-[9px] truncate ${active ? "!text-white/90" : "text-text-muted"}`}>
                  {g.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pilihan Pose Statis Manekin */}
      <div className="p-3.5 rounded-2xl bg-surface/80 border border-border-subtle space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-xs font-sans font-bold text-text-primary">
            Pilih Pose Manekin
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {NPC_ANIMATIONS.map((anim) => {
            const active = showMannequin && npcClip === anim.id;
            return (
              <button
                key={anim.id}
                type="button"
                onClick={() => handleSelectAction(anim.id)}
                aria-pressed={active}
                className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                  active
                    ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                    : "bg-canvas/70 border-border-subtle text-text-primary hover:border-border-strong"
                }`}
              >
                <div className={`text-[11px] font-bold truncate ${active ? "!text-white" : ""}`}>{anim.label}</div>
                <div className={`text-[9px] truncate ${active ? "!text-white/90" : "text-text-muted"}`}>
                  {anim.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Warna Manekin Polos Seamless (4 Preset + Color Picker Bebas) */}
      <div className="p-3.5 rounded-2xl bg-surface/80 border border-border-subtle space-y-2 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-sans font-bold text-text-primary flex items-center gap-1.5">
            <Palette size={13} className="text-brand-accent" />
            <span>Warna Manekin</span>
          </span>
          <label className="flex items-center gap-1.5 text-[10px] font-mono text-text-muted cursor-pointer">
            <span>Bebas</span>
            <input
              type="color"
              value={
                mannequinColorHex ||
                SKIN_OPTIONS.find((s) => s.id === mannequinSkin)?.swatch ||
                "#e3ddd3"
              }
              onChange={(e) => {
                if (!showMannequin) setShowMannequin(true);
                setMannequinColorHex(e.target.value);
              }}
              className="w-6 h-5 rounded border border-border-subtle bg-transparent cursor-pointer"
              aria-label="Pilih warna manekin bebas"
            />
          </label>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {SKIN_OPTIONS.map((sk) => {
            const active = !mannequinColorHex && mannequinSkin === sk.id;
            return (
              <button
                key={sk.id}
                type="button"
                onClick={() => setMannequinSkin(sk.id)}
                className={`p-1.5 rounded-xl border flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                  active
                    ? "border-brand-accent bg-brand-accent/10 text-brand-accent font-bold"
                    : "border-border-subtle bg-canvas/70 text-text-muted hover:text-text-primary"
                }`}
              >
                <span
                  className="w-5 h-5 rounded-full border border-black/15 shadow-inner"
                  style={{ backgroundColor: sk.swatch }}
                />
                <span className="text-[9px] truncate w-full text-center">{sk.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
