"use client";

import React from "react";
import {
  Activity,
  Flashlight,
  Wind,
  Sparkles,
  Sliders,
  ArrowRightLeft,
  ArrowUpDown,
  Move,
  ShieldCheck,
  Package,
  Scissors,
  Thermometer,
  Footprints,
  Zap,
} from "lucide-react";
import {
  useConfiguratorStore,
  type TestLabMode,
  type SpecialInkEffect,
  type StretchDirection,
  type WindDirection,
} from "@/store/useConfiguratorStore";
import type { DecalTargetSide } from "@/lib/constants";
import { QC_GRAZING_PRESETS } from "@/lib/qcLighting";
import { windAnimationSpeed } from "@/lib/3d/windDirection";
import { useShallow } from "zustand/shallow";
import {
  U_MAX_ELONG,
  elongationPercent,
  recoveryEstimate,
} from "@/lib/3d/stretchPhysics";

const INK_OPTIONS: Array<{ id: SpecialInkEffect; label: string; desc: string }> = [
  { id: "standard", label: "DTF Standar", desc: "Matte Katun Alami (Produksi)" },
  { id: "reflective3m", label: "3M Reflective", desc: "Pantulan Flash Terang" },
  { id: "glow", label: "Glow in Dark", desc: "Fosfor Neon Ruang Gelap" },
  { id: "goldfoil", label: "Gold Foil", desc: "Kilau Logam Emas Metalik" },
  { id: "holographic", label: "Holo Prism", desc: "Spektrum Pelangi Iridescent" },
];

const QC_SIDES: Array<{ id: DecalTargetSide; label: string }> = [
  { id: "front", label: "Depan" },
  { id: "back", label: "Belakang" },
  { id: "left_sleeve", label: "Lgn Kiri" },
  { id: "right_sleeve", label: "Lgn Kanan" },
];

export const TestLabControls: React.FC = () => {
  const {
    testLabMode,
    setTestLabMode,
    specialInkEffect,
    setSpecialInkEffect,
    windTunnelSpeed,
    setWindTunnelSpeed,
    windDirection,
    setWindDirection,
    stretchIntensity,
    setStretchIntensity,
    foldProgress,
    setFoldProgress,
    stretchDirection,
    setStretchDirection,
    flashlightFocus,
    setFlashlightFocus,
    qcGrazingDeg,
    setQcGrazingDeg,
    qcSide,
    setQcSide,
    qcAzimuth,
    setQcAzimuth,
    qcLux,
    materialFinish,
    studioTheme,
    setStudioTheme,
    setAnimationPreset,
    setAnimationSpeed,
    resetClothLab,
    activeApparel,
  } = useConfiguratorStore(
    useShallow((s) => ({
      testLabMode: s.testLabMode,
      setTestLabMode: s.setTestLabMode,
      specialInkEffect: s.specialInkEffect,
      setSpecialInkEffect: s.setSpecialInkEffect,
      windTunnelSpeed: s.windTunnelSpeed,
      setWindTunnelSpeed: s.setWindTunnelSpeed,
      windDirection: s.windDirection,
      setWindDirection: s.setWindDirection,
      stretchIntensity: s.stretchIntensity,
      setStretchIntensity: s.setStretchIntensity,
      foldProgress: s.foldProgress,
      activeApparel: s.activeApparel,
      setFoldProgress: s.setFoldProgress,
      stretchDirection: s.stretchDirection,
      setStretchDirection: s.setStretchDirection,
      flashlightFocus: s.flashlightFocus,
      setFlashlightFocus: s.setFlashlightFocus,
      qcGrazingDeg: s.qcGrazingDeg,
      setQcGrazingDeg: s.setQcGrazingDeg,
      qcSide: s.qcSide,
      setQcSide: s.setQcSide,
      qcAzimuth: s.qcAzimuth,
      setQcAzimuth: s.setQcAzimuth,
      qcLux: s.qcLux,
      materialFinish: s.materialFinish,
      studioTheme: s.studioTheme,
      setStudioTheme: s.setStudioTheme,
      setAnimationPreset: s.setAnimationPreset,
      setAnimationSpeed: s.setAnimationSpeed,
      resetClothLab: s.resetClothLab,
    }))
  );

  const handleSelectMode = (mode: TestLabMode) => {
    setTestLabMode(mode);
    if (mode === "windtunnel") {
      setAnimationPreset("wind");
      setAnimationSpeed(windAnimationSpeed(windTunnelSpeed));
    } else if (mode === "none") {
      setAnimationPreset("static");
      setStretchIntensity(0);
    } else {
      setAnimationPreset("static");
    }
  };

  const finishStiffness =
    materialFinish === "poplin" ? 0.42 : materialFinish === "french-terry" ? 0.72 : 1.0;
  const stretchPercentage = Math.round(stretchIntensity * 100);
  const elongationPct = elongationPercent(stretchDirection, stretchIntensity) * finishStiffness;
  const elongationMaxPct = Math.round(U_MAX_ELONG[stretchDirection] * finishStiffness * 100);
  const recoveryPctLabel = `${recoveryEstimate(stretchIntensity).toFixed(1)}%`;
  const isDtfSafe = elongationPct <= 18;

  return (
    <div className="p-4 rounded-2xl glass-panel border border-border-subtle space-y-3.5 shadow-sm">
      {/* Header Test Lab */}
      <div className="flex justify-between items-center pb-2 border-b border-border-subtle/60">
        <span className="text-xs font-sans font-bold tracking-wider text-text-primary flex items-center gap-1.5">
          <Activity size={14} className="text-brand-accent" />
          <span>Mode Simulasi 3D</span>
        </span>
        <div className="flex items-center gap-1.5">
          {testLabMode !== "none" && (
            <button
              type="button"
              onClick={resetClothLab}
              className="text-[10px] font-sans font-semibold px-2 py-0.5 rounded-full border border-border-subtle text-text-muted hover:text-text-primary hover:border-brand-accent/40 transition-colors cursor-pointer"
            >
              Reset
            </button>
          )}
          <span className="text-[10px] font-sans font-bold uppercase px-2 py-0.5 rounded-full border border-brand-accent/30 bg-brand-accent/10 text-brand-accent">
            {testLabMode === "none"
              ? "Standar"
              : testLabMode === "stretch"
                ? "Tarik Kain"
                : testLabMode === "flashlight"
                  ? "Senter"
                  : testLabMode === "windtunnel"
                    ? "Kibar Angin"
                    : testLabMode === "ghost_walk"
                      ? "Jalan"
                      : testLabMode === "ghost_run"
                        ? "Lari"
                        : testLabMode === "fold"
                          ? "Lipat Kemas"
                          : testLabMode === "stitch"
                            ? "Pola Jahitan"
                            : "Peta Ukuran"}
          </span>
        </div>
      </div>

      {/* Mode Selector Tabs (Row 1: Fisika & Kibar, Row 2: Animasi Tanpa Badan, Row 3: Konstruksi Startup) */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { id: "none", label: "Standar", icon: Sliders },
            { id: "stretch", label: "Tarik Kain", icon: Activity },
            { id: "flashlight", label: "Senter", icon: Flashlight },
            { id: "windtunnel", label: "Angin", icon: Wind },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectMode(id as TestLabMode)}
              aria-pressed={testLabMode === id}
              className={`py-2 px-1 rounded-xl text-center border font-sans text-[11px] font-semibold transition-[color,background-color,border-color,opacity,transform,box-shadow] flex flex-col items-center gap-1 cursor-pointer ${
                testLabMode === id
                  ? "bg-brand-accent text-white border-brand-accent shadow-md scale-[1.02]"
                  : "bg-surface border-border-subtle text-text-muted hover:text-text-primary hover:border-border-strong"
              }`}
            >
              <Icon size={13} />
              <span className="truncate max-w-full">{label}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { id: "ghost_walk", label: "Jalan", icon: Footprints },
            { id: "ghost_run", label: "Lari", icon: Zap },
            { id: "fold", label: "Lipat Kemas", icon: Package },
          ].map(({ id, label, icon: Icon }) => {
            const isDisabled = id === "fold" && activeApparel === "cap";
            return (
              <button
                key={id}
                type="button"
                disabled={isDisabled}
                title={isDisabled ? "Topi tidak mendukung simulasi lipat" : undefined}
                onClick={() => handleSelectMode(id as TestLabMode)}
                aria-pressed={testLabMode === id}
                className={`py-2 px-1.5 rounded-xl text-center border font-sans text-[11px] font-semibold transition-[color,background-color,border-color,opacity,transform,box-shadow] flex flex-col items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  testLabMode === id
                    ? "bg-emerald-600 text-white border-emerald-500 shadow-md scale-[1.02]"
                    : "bg-surface border-border-subtle text-text-muted hover:text-text-primary hover:border-border-strong"
                }`}
              >
                <Icon size={13} />
                <span className="truncate max-w-full">{label}</span>
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {[
            { id: "stitch", label: "Pola Jahit", icon: Scissors },
            { id: "heatmap", label: "Peta Ukuran", icon: Thermometer },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectMode(id as TestLabMode)}
              aria-pressed={testLabMode === id}
              className={`py-2 px-1.5 rounded-xl text-center border font-sans text-[11px] font-semibold transition-[color,background-color,border-color,opacity,transform,box-shadow] flex flex-col items-center gap-1 cursor-pointer ${
                testLabMode === id
                  ? "bg-emerald-600 text-white border-emerald-500 shadow-md scale-[1.02]"
                  : "bg-surface border-border-subtle text-text-muted hover:text-text-primary hover:border-border-strong"
              }`}
            >
              <Icon size={13} />
              <span className="truncate max-w-full">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* --- PANEL 1: UJI TARIK KAIN & ELASTISITAS --- */}
      {testLabMode === "stretch" && (
        <div className="p-3.5 rounded-xl bg-surface/80 border border-border-subtle space-y-3 dialog-spring-in">
          <div className="flex justify-between items-center">
            <span className="text-xs font-sans font-bold text-text-primary flex items-center gap-1.5">
              <Activity size={13} className="text-brand-accent" />
              Kelenturan Bahan &amp; Tarikan Kain
            </span>
            <span className="text-xs font-mono font-bold text-brand-accent">
              {stretchPercentage}%
            </span>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-sans font-semibold text-text-muted">
              Arah Gaya Tarik:
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: "horizontal", label: "Horizontal", icon: ArrowRightLeft },
                { id: "vertical", label: "Vertikal", icon: ArrowUpDown },
                { id: "biaxial", label: "2 Arah", icon: Move },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStretchDirection(id as StretchDirection)}
                  aria-pressed={stretchDirection === id}
                  className={`py-1.5 px-1 rounded-xl border text-center transition-[color,background-color,border-color,opacity,transform,box-shadow] flex flex-col items-center gap-0.5 cursor-pointer ${
                    stretchDirection === id
                      ? "bg-brand-accent/20 border-brand-accent text-brand-accent font-semibold"
                      : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                  }`}
                >
                  <Icon size={12} />
                  <span className="text-[10px] font-sans">{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[10px] font-mono text-text-muted">
              <span>INTENSITAS TARIK:</span>
              <span className="text-brand-accent font-bold">{stretchPercentage}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={stretchIntensity}
              onChange={(e) => setStretchIntensity(parseFloat(e.target.value))}
              className="w-full accent-brand-accent cursor-pointer"
              aria-label="Intensitas tarikan kain"
              aria-valuetext={`${stretchPercentage} persen`}
            />
          </div>

          <div className="grid grid-cols-4 gap-1">
            {[0, 0.35, 0.7, 1.0].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setStretchIntensity(v)}
                className={`py-1 rounded text-[10px] font-mono border transition-[color,background-color,border-color,opacity,transform,box-shadow] cursor-pointer ${
                  Math.abs(stretchIntensity - v) < 0.05
                    ? "bg-brand-accent text-canvas font-bold border-brand-accent"
                    : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                }`}
              >
                {Math.round(v * 100)}%
              </button>
            ))}
          </div>

          {/* Telemetri elongasi, recovery & ketahanan DTF */}
          <div className="p-2.5 rounded-lg bg-surface border border-border-subtle text-[10px] font-sans space-y-1.5">
            <div className="flex justify-between text-text-muted">
              <span>Tarikan Kain (maks {elongationMaxPct}%):</span>
              <span className="font-bold text-text-primary tabular-nums">
                {elongationPct.toFixed(1)}%
              </span>
            </div>
            <div className="flex justify-between text-text-muted">
              <span>Daya Balik Kain:</span>
              <span className="font-bold text-emerald-500">{recoveryPctLabel}</span>
            </div>
            <div className="flex justify-between items-center pt-1 border-t border-border-subtle/50">
              <span className="flex items-center gap-1 text-text-muted">
                <ShieldCheck size={11} className={isDtfSafe ? "text-emerald-400" : "text-amber-400"} />
                <span>Ketahanan Sablon:</span>
              </span>
              <span className={`font-bold ${isDtfSafe ? "text-emerald-400" : "text-amber-400"}`}>
                {isDtfSafe ? "Aman Lentur" : "Batas Ekstrem"}
              </span>
            </div>
          </div>
          <p className="text-[10px] text-text-muted leading-snug">
            Tarik langsung pada area dada kaos di layar 3D untuk menguji pantulan elastis kain &amp; sablon.
          </p>
        </div>
      )}

      {/* --- PANEL 2: SENTER 3D, SUDUT RAKING QC & TINTA SPESIAL --- */}
      {testLabMode === "flashlight" && (
        <div className="p-3.5 rounded-xl bg-surface/80 border border-border-subtle space-y-3 dialog-spring-in">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-text-primary flex items-center gap-1.5">
              <Flashlight size={13} className="text-brand-accent" />
              Senter &amp; Efek Tinta
            </span>
            <span className="text-[10px] font-sans text-text-muted">
              Arahkan kursor ke baju
            </span>
          </div>

          {/* Preset Sudut Sorot */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-sans font-semibold text-text-muted">
              Sudut Sorot Senter:
            </span>
            <div className="grid grid-cols-4 gap-1">
              {QC_GRAZING_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.label}
                  onClick={() => setQcGrazingDeg(p.deg)}
                  aria-pressed={qcGrazingDeg === p.deg}
                  className={`py-1.5 rounded-lg border text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                    qcGrazingDeg === p.deg
                      ? "bg-brand-accent text-canvas border-brand-accent"
                      : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                  }`}
                >
                  {p.deg}°
                </button>
              ))}
            </div>
            <p className="text-[9.5px] font-mono text-text-muted">
              {QC_GRAZING_PRESETS.find((p) => p.deg === qcGrazingDeg)?.label}
            </p>
          </div>

          {/* Sisi Inspeksi & Azimuth */}
          <div className="grid grid-cols-4 gap-1">
            {QC_SIDES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setQcSide(s.id)}
                aria-pressed={qcSide === s.id}
                className={`py-1 px-1 rounded-lg border text-[10px] font-sans font-semibold cursor-pointer transition-colors ${
                  qcSide === s.id
                    ? "bg-brand-accent/20 border-brand-accent text-brand-accent"
                    : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[10px] font-sans text-text-muted">
              <span>Putar Arah Senter:</span>
              <span className="text-brand-accent font-bold">{qcAzimuth}°</span>
            </div>
            <input
              type="range"
              min="0"
              max="360"
              step="15"
              value={qcAzimuth}
              onChange={(e) => setQcAzimuth(parseInt(e.target.value, 10))}
              className="w-full accent-brand-accent cursor-pointer"
              aria-label="Arah azimuth cahaya senter"
            />
          </div>

          {/* Fokus Berkas Senter */}
          <div className="space-y-1.5 pt-1 border-t border-border-subtle/50">
            <div className="flex justify-between text-[10px] font-mono text-text-muted">
              <span>LEBAR BERKAS SENTER:</span>
              <span className="text-brand-accent font-bold">
                {Math.round((flashlightFocus * 180) / Math.PI)}°{" "}
                {flashlightFocus <= 0.35 ? "TAJAM" : flashlightFocus <= 0.55 ? "SEDANG" : "LUAS"}
              </span>
            </div>
            <input
              type="range"
              min="0.15"
              max="0.85"
              step="0.02"
              value={flashlightFocus}
              onChange={(e) => setFlashlightFocus(parseFloat(e.target.value))}
              className="w-full accent-brand-accent cursor-pointer"
              aria-label="Fokus berkas senter"
              aria-valuetext={`Cone ${Math.round((flashlightFocus * 180) / Math.PI)} derajat`}
            />
          </div>

          {/* Efek Tinta / Finishing Sablon */}
          <div className="pt-2 border-t border-border-subtle/50 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-bold text-text-muted uppercase flex items-center gap-1">
                <Sparkles size={11} className="text-brand-accent" />
                <span>Simulasi Tinta &amp; Finishing</span>
              </span>
              <span className="text-[9px] font-mono text-text-muted">Preview Visual</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {INK_OPTIONS.map((ink) => {
                const isSelected = specialInkEffect === ink.id;
                return (
                  <button
                    key={ink.id}
                    type="button"
                    onClick={() => setSpecialInkEffect(ink.id)}
                    aria-pressed={isSelected}
                    className={`p-2 rounded-xl text-left border transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-brand-accent/15 border-brand-accent text-brand-accent"
                        : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                    } ${ink.id === "holographic" ? "col-span-2" : ""}`}
                  >
                    <div className="text-[11px] font-bold">{ink.label}</div>
                    <div className="text-[9px] font-mono opacity-75 truncate">{ink.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* --- PANEL 3: TEROWONGAN ANGIN 3D --- */}
      {testLabMode === "windtunnel" && (
        <div className="p-3.5 rounded-xl bg-surface/80 border border-border-subtle space-y-3 dialog-spring-in">
          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-text-primary flex items-center gap-1.5">
              <Wind size={13} className="text-sky-400" />
              Simulasi Terpaan Angin &amp; Drape
            </span>
            <span className="text-xs font-mono font-bold text-sky-400">
              {windTunnelSpeed} km/jam
            </span>
          </div>

          <div className="space-y-1">
            <span className="text-[10px] font-sans font-bold text-text-muted uppercase">
              ARAH TERPAAN ANGIN:
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: "front", label: "DEPAN", desc: "Dari Depan" },
                { id: "side", label: "SAMPING", desc: "Dari Samping" },
                { id: "up", label: "BAWAH", desc: "Dari Bawah" },
              ].map(({ id, label, desc }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setWindDirection(id as WindDirection)}
                  aria-pressed={windDirection === id}
                  className={`py-1.5 px-1 rounded-lg border text-center transition-[color,background-color,border-color,opacity,transform,box-shadow] cursor-pointer ${
                    windDirection === id
                      ? "bg-sky-500 text-white border-sky-400 shadow-sm"
                      : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                  }`}
                >
                  <div className="text-[10px] font-mono font-bold">{label}</div>
                  <span className="text-[8.5px] opacity-75 block">{desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={windTunnelSpeed}
              onChange={(e) => {
                const spd = parseInt(e.target.value, 10);
                setWindTunnelSpeed(spd);
                setAnimationSpeed(windAnimationSpeed(spd));
              }}
              className="flex-1 accent-sky-400 cursor-pointer"
              aria-label="Kecepatan angin terowongan"
              aria-valuetext={`${windTunnelSpeed} kilometer per jam`}
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {[
              { spd: 20, label: "Sepoi (20)" },
              { spd: 50, label: "Kencang (50)" },
              { spd: 85, label: "Badai (85)" },
            ].map(({ spd, label }) => (
              <button
                key={spd}
                type="button"
                onClick={() => {
                  setWindTunnelSpeed(spd);
                  setAnimationSpeed(windAnimationSpeed(spd));
                }}
                className={`py-1.5 px-1 rounded-lg text-[10px] font-mono font-bold border transition-[color,background-color,border-color,opacity,transform,box-shadow] text-center cursor-pointer ${
                  windTunnelSpeed === spd
                    ? "bg-sky-500 text-white border-sky-400"
                    : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* --- PANEL GHOST MOTION: KAOS JALAN / LARI TANPA BADAN --- */}
      {(testLabMode === "ghost_walk" || testLabMode === "ghost_run") && (
        <div className="p-3.5 rounded-xl bg-surface/80 border border-border-subtle space-y-2.5 dialog-spring-in">
          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-text-primary flex items-center gap-1.5">
              {testLabMode === "ghost_run" ? (
                <Zap size={13} className="text-emerald-500" />
              ) : (
                <Footprints size={13} className="text-emerald-500" />
              )}
              {testLabMode === "ghost_run" ? "Simulasi Lari (Tanpa Manekin)" : "Simulasi Jalan (Tanpa Manekin)"}
            </span>
          </div>
          <p className="text-[10px] text-text-muted leading-snug">
            Lihat gerakan alami baju saat dipakai berjalan atau berlari tanpa manekin.
          </p>
        </div>
      )}

      {/* --- PANEL 4: LIPAT KEMAS (PACKING FOLD) --- */}
      {testLabMode === "fold" && (
        <div className="p-3.5 rounded-xl bg-surface/80 border border-border-subtle space-y-3 dialog-spring-in">
          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-text-primary flex items-center gap-1.5">
              <Package size={13} className="text-emerald-500" />
              Simulasi Lipat Kemasan Retail
            </span>
            <span className="text-xs font-mono font-bold text-emerald-500">
              {Math.round(foldProgress * 100)}%
            </span>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] font-mono text-text-muted">
              <span>PROGRES LIPATAN POLA:</span>
              <span className="text-emerald-500 font-bold">{Math.round(foldProgress * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={foldProgress}
              onChange={(e) => setFoldProgress(parseFloat(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
              aria-label="Progres lipat kemasan 3D"
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { val: 0, label: "Terbuka (0%)" },
              { val: 0.5, label: "Lengan (50%)" },
              { val: 1.0, label: "Siap Kirim (100%)" },
            ].map((p) => (
              <button
                key={p.val}
                type="button"
                onClick={() => setFoldProgress(p.val)}
                className={`py-1.5 px-1 rounded-lg text-[10px] font-mono font-bold border transition-colors cursor-pointer ${
                  Math.abs(foldProgress - p.val) < 0.08
                    ? "bg-emerald-600 text-white border-emerald-500"
                    : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-text-muted leading-snug">
            Melipat lengan ke dalam dan menekuk badan pakaian menjadi paket kemas standar UMKM (estimasi paket ±28×34 cm).
          </p>
        </div>
      )}

      {/* --- PANEL 5: ANIMASI JAHITAN POLA (STITCH TRACE) --- */}
      {testLabMode === "stitch" && (
        <div className="p-3.5 rounded-xl bg-surface/80 border border-border-subtle space-y-2.5 dialog-spring-in">
          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-text-primary flex items-center gap-1.5">
              <Scissors size={13} className="text-amber-500" />
              Pola &amp; Jalur Jahitan
            </span>
          </div>
          <p className="text-[10px] text-text-muted leading-snug">
            Menampilkan alur garis jahitan pada bahu, kerah, lengan, dan bagian bawah pakaian.
          </p>
        </div>
      )}

      {/* --- PANEL 6: HEATMAP TEKANAN POLA (FIT MAP) --- */}
      {testLabMode === "heatmap" && (
        <div className="p-3.5 rounded-xl bg-surface/80 border border-border-subtle space-y-2.5 dialog-spring-in">
          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-text-primary flex items-center gap-1.5">
              <Thermometer size={13} className="text-rose-500" />
              Peta Kelonggaran Baju
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 text-center text-[9.5px] font-mono">
            <div className="p-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-600 dark:text-sky-300 font-bold">
              Longgar<br />&gt;2.5cm
            </div>
            <div className="p-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 font-bold">
              Pas Nyaman<br />1.2–2.5cm
            </div>
            <div className="p-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-300 font-bold">
              Pas Dada<br />0.8–1.2cm
            </div>
            <div className="p-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-300 font-bold">
              Ketat<br />&lt;0.8cm
            </div>
          </div>
          <p className="text-[10px] text-text-muted leading-snug">
            Memvisualisasikan jarak toleransi kain nyata terhadap anatomi manekin pria &amp; wanita saat diam maupun bergerak.
          </p>
        </div>
      )}
    </div>
  );
};
