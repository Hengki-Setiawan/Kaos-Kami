// Blueprint Bab 53 Fase 5 — pecahan CustomizerDrawer (TAB 2: SABLON DTF).
//
// Presentasional murni: JSX dipindah verbatim dari CustomizerDrawer.tsx,
// state berasal dari useConfiguratorStore yang sama via props (tanpa duplikasi).
// Tanpa ubah pricing/gate/stok/checkout/2D-dewire — hanya relokasi.

"use client";

import React, { useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  Upload,
  Trash2,
  Copy,
  FlaskConical,
  Type,
  SlidersHorizontal,
  Scissors,
  Plus,
  Info,
  Loader2,
  Sliders,
  Move,
  RotateCw,
  RotateCcw,
  ChevronDown,
  Ruler,
  Pencil,
  Check,
} from "lucide-react";
import {
  validSidesFor,
  type ApparelType,
  type CameraViewPreset,
  type DecalLayer,
  type DecalTargetSide,
} from "@/lib/constants";
import {
  maxDecalScaleUnits,
  fitScaleToSideBox,
  getDecalAspect,
  APPAREL_PHYSICAL_SPECS,
  DECAL_MOVE_LIMITS,
  clampDecalXY,
} from "@/lib/scaleCalibration";
import { classifyPrintTierByCm, printTierCost, PRINT_TIER_LABEL } from "@/lib/printTiers";
import { FONT_PRESETS, type TextDecalOptions } from "@/lib/typography/textDecalGenerator";
import type { LogoPresetIndex } from "@/store/useConfiguratorStore";
import type {
  StudioTab,
  DrawerPricing,
  DrawerPhysicalDimensions,
  DrawerQualityReport,
} from "./studioDrawerTypes";

export interface SablonTabContentProps {
  activeTab: StudioTab;
  decalSubMode: "standard" | "team";
  decals: DecalLayer[];
  selectedDecalId: string | null;
  setSelectedDecalId: (id: string | null) => void;
  activeDecal: DecalLayer | undefined;
  activeApparel: ApparelType;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  handleFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  showTextInput: boolean;
  setShowTextInput: Dispatch<SetStateAction<boolean>>;
  customTextString: string;
  setCustomTextString: (v: string) => void;
  customTextFont: TextDecalOptions["fontFamily"];
  setCustomTextFont: (f: TextDecalOptions["fontFamily"]) => void;
  customTextColor: string;
  setCustomTextColor: (c: string) => void;
  setHasManuallyPickedTextColor: (b: boolean) => void;
  customTextShadow: boolean;
  setCustomTextShadow: (b: boolean) => void;
  handleAddTextDecal: () => void;
  pricingDecalLayers: DrawerPricing["decalLayers"];
  updateDecal: (id: string, partial: Partial<DecalLayer>) => void;
  setCameraPreset: (preset: CameraViewPreset | null) => void;
  physicalDimensions: DrawerPhysicalDimensions | null;
  qualityReport: DrawerQualityReport | null;
  enhancementMessage: string | null;
  setIsImageEditorOpen: (open: boolean) => void;
  showBgRemover: boolean;
  setShowBgRemover: Dispatch<SetStateAction<boolean>>;
  bgTarget: "white" | "black";
  setBgTarget: (t: "white" | "black") => void;
  bgTolerance: number;
  setBgTolerance: (n: number) => void;
  isEnhancingImage: boolean;
  handleRemoveWhiteBg: () => void;
  handleRestoreOriginal: () => void;
  hasOriginalMaster: (id: string) => boolean;
  applyLogoPreset: (posIndex?: LogoPresetIndex) => void;
  handleRemoveDecal: (id: string) => void;
  handleDuplicateDecal: (id: string) => void;
  handleEditTextDecal: (id: string) => void;
  toggleClothLab: () => void;
}

export const SablonTabContent: React.FC<SablonTabContentProps> = ({
  activeTab,
  decalSubMode,
  decals,
  selectedDecalId,
  setSelectedDecalId,
  activeDecal,
  activeApparel,
  fileInputRef,
  handleFileUpload,
  showTextInput,
  setShowTextInput,
  customTextString,
  setCustomTextString,
  customTextFont,
  setCustomTextFont,
  customTextColor,
  setCustomTextColor,
  setHasManuallyPickedTextColor,
  customTextShadow,
  setCustomTextShadow,
  handleAddTextDecal,
  pricingDecalLayers,
  updateDecal,
  setCameraPreset,
  physicalDimensions,
  qualityReport,
  enhancementMessage,
  setIsImageEditorOpen,
  showBgRemover,
  setShowBgRemover,
  bgTarget,
  setBgTarget,
  bgTolerance,
  setBgTolerance,
  isEnhancingImage,
  handleRemoveWhiteBg,
  handleRestoreOriginal,
  hasOriginalMaster,
  applyLogoPreset,
  handleRemoveDecal,
  handleDuplicateDecal,
  handleEditTextDecal,
  toggleClothLab,
}) => {
  const [isRenamingLayer, setIsRenamingLayer] = useState(false);
  const [renameInput, setRenameInput] = useState("");
  // Bab 52/53 (4) — Smart Zone: tooltip saat seret melewati batas dada.
  const [smartZoneHint, setSmartZoneHint] = useState<string | null>(null);
  const smartZoneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashSmartZone = () => {
    setSmartZoneHint("Maksimal Lebar Sablon DTF (35 cm)");
    if (smartZoneTimer.current) clearTimeout(smartZoneTimer.current);
    smartZoneTimer.current = setTimeout(() => setSmartZoneHint(null), 2500);
  };
  return (
    <div className="space-y-4 font-sans">
      {/* Sub-mode 1: Sablon DTF Standard */}
      {((decalSubMode === "standard") || activeTab === "decals") && (
        <>
      {/* Add Decal & Text Creation Suite */}
      <div className="space-y-2">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileUpload}
          accept="image/png, image/jpeg, image/webp"
          className="hidden"
        />
        <div className="grid grid-cols-2 gap-2">
          <button
            id="studio-btn-upload"
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-brand-accent/35 hover:border-brand-accent bg-brand-accent/8 hover:bg-brand-accent/14 text-xs font-semibold text-brand-accent transition-colors cursor-pointer"
          >
            <Upload size={14} />
            <span>Unggah Gambar</span>
          </button>

          <button
            id="studio-btn-text"
            type="button"
            onClick={() => setShowTextInput(!showTextInput)}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
              showTextInput
                ? "bg-brand-accent text-white border-brand-accent"
                : "border-border-subtle hover:border-brand-accent/40 bg-surface/60 text-text-primary hover:bg-surface"
            }`}
          >
            <Type size={14} className={showTextInput ? "text-white" : "text-brand-accent"} />
            <span>Tambah Teks</span>
          </button>
        </div>

        {/* Interactive Text Generator Drawer Input */}
        {showTextInput && (
          <div className="p-3.5 rounded-xl bg-surface/80 border border-border-subtle space-y-3 animate-fadeIn text-xs">
            <div>
              <label className="block text-[11px] text-text-muted mb-1 font-medium">
                Teks Sablon
              </label>
              <input
                type="text"
                value={customTextString}
                onChange={(e) => setCustomTextString(e.target.value)}
                placeholder="Ketik teks sablon"
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-border-subtle text-text-primary focus:outline-none focus:border-text-primary text-xs font-medium"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-text-muted mb-1 font-medium">
                  Jenis Huruf
                </label>
                <select
                  value={customTextFont}
                  onChange={(e) => setCustomTextFont(e.target.value as any)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-canvas border border-border-subtle text-text-primary text-xs focus:outline-none focus:border-text-primary"
                >
                  {FONT_PRESETS.map((font) => (
                    <option key={font.id} value={font.id}>
                      {font.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-text-muted mb-1 font-medium">
                  Warna Huruf
                </label>
                <div className="flex items-center space-x-1.5 pt-1">
                  {["#FFFFFF", "#000000", "#E65100", "#FFD700", "#E53935", "#1E88E5"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setCustomTextColor(c);
                        setHasManuallyPickedTextColor(true);
                      }}
                      className={`w-5 h-5 rounded-full border cursor-pointer ${
                        customTextColor === c ? "border-transparent ring-2 ring-text-primary ring-offset-1" : "border-border-strong"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* M3.4 — Shadow teks opsional, default MATI (DTF jujur). */}
            <label className="flex items-center gap-2 text-[11px] text-text-muted cursor-pointer select-none">
              <input
                type="checkbox"
                checked={customTextShadow}
                onChange={(e) => setCustomTextShadow(e.target.checked)}
                className="accent-brand-accent w-4 h-4"
              />
              <span>Bayangan Teks</span>
            </label>

            <button
              type="button"
              onClick={handleAddTextDecal}
              className="w-full py-2 rounded-xl bg-brand-accent text-white font-semibold text-xs hover:brightness-110 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} />
              <span>Pasang Teks di Kaos</span>
            </button>
          </div>
        )}
      </div>

      {/* Decal Layer List */}
      {decals.length > 0 ? (
        <div className="space-y-3">
          <span className="block text-[11px] text-text-muted font-medium">
            Lapisan Aktif ({decals.length})
          </span>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {decals.map((d, index) => {
              const sablonInfo = pricingDecalLayers.find((s) => s.id === d.id);
              const isSelected = (selectedDecalId ?? decals[0]?.id) === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setSelectedDecalId(d.id);
                    if (d.targetSide === "left_sleeve" || d.targetSide === "side_left") {
                      setCameraPreset("left");
                    } else if (d.targetSide === "right_sleeve" || d.targetSide === "side_right") {
                      setCameraPreset("right");
                    } else if (d.targetSide === "back" || d.targetSide === "hood") {
                      setCameraPreset("back");
                    } else {
                      setCameraPreset("front");
                    }
                  }}
                  title={`Pilih layer #${index + 1} & arahkan kamera ke ${d.targetSide}`}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs border transition-colors shrink-0 cursor-pointer tabular-nums ${
                    isSelected
                      ? "bg-brand-accent border-brand-accent text-white font-semibold"
                      : "bg-surface/70 border-border-subtle text-text-muted hover:text-text-primary"
                  }`}
                >
                  <span>#{index + 1} {d.targetSide.replace("_", " ")}</span>
                  {sablonInfo?.tier && (
                    <span className="text-[10px] opacity-75 font-normal">· {sablonInfo.tier}</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Decal Transformation & Inspector Card */}
          {activeDecal && (
            <div className="p-3.5 rounded-2xl bg-surface/60 border border-border-subtle/80 space-y-3.5">
              {/* Header: Decal Name (Inline Editable) + Actions */}
              <div className="flex justify-between items-center pb-2 border-b border-border-subtle/70 gap-2">
                {isRenamingLayer ? (
                  <div className="flex items-center gap-1 flex-1 min-w-0">
                    <input
                      type="text"
                      value={renameInput}
                      onChange={(e) => setRenameInput(e.target.value.slice(0, 40))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          const trimmed = renameInput.trim();
                          if (trimmed) updateDecal(activeDecal.id, { name: trimmed });
                          setIsRenamingLayer(false);
                        } else if (e.key === "Escape") {
                          setIsRenamingLayer(false);
                        }
                      }}
                      autoFocus
                      placeholder="Nama sablon"
                      className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-canvas border border-brand-accent text-xs font-medium text-text-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = renameInput.trim();
                        if (trimmed) updateDecal(activeDecal.id, { name: trimmed });
                        setIsRenamingLayer(false);
                      }}
                      className="p-1 rounded-lg bg-brand-accent text-white hover:brightness-110 cursor-pointer shrink-0"
                      title="Simpan nama sablon"
                      aria-label="Simpan nama sablon"
                    >
                      <Check size={12} />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-semibold text-text-primary truncate max-w-[140px]" title={activeDecal.name}>
                      {activeDecal.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameInput(activeDecal.name);
                        setIsRenamingLayer(true);
                      }}
                      className="p-1 rounded-md text-text-muted hover:text-brand-accent hover:bg-surface transition-colors cursor-pointer shrink-0"
                      title="Ubah nama sablon"
                      aria-label="Ubah nama sablon"
                    >
                      <Pencil size={11} />
                    </button>
                  </div>
                )}
                <div className="flex items-center space-x-1">
                  {activeDecal.textMetadata && (
                    <button
                      type="button"
                      onClick={() => handleEditTextDecal(activeDecal.id)}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg bg-surface border border-border-subtle text-text-secondary hover:text-text-primary transition-colors cursor-pointer text-[11px] font-medium"
                      title={`Edit teks: "${activeDecal.textMetadata.text}"`}
                    >
                      <Type size={12} />
                      <span>Edit Teks</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDuplicateDecal(activeDecal.id)}
                    className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface transition-colors cursor-pointer"
                    title="Duplikat lapisan ini"
                    aria-label="Duplikat lapisan"
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveDecal(activeDecal.id)}
                    className="p-1.5 rounded-lg text-text-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    title="Hapus sablon ini"
                    aria-label="Hapus sablon"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {/* Placement Selector & Real Dimensions */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="block text-[11px] text-text-muted font-medium">
                    Posisi Sablon
                  </span>
                  {physicalDimensions && (
                    <span className="text-[11px] font-semibold text-text-primary tabular-nums">
                      {physicalDimensions.widthCm} × {physicalDimensions.heightCm} cm
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 text-[11px]">
                  {(
                    [
                      {
                        id: "front" as DecalTargetSide,
                        label: activeApparel === "cap" ? "Depan" : activeApparel === "pants" || activeApparel === "shorts" ? "Paha Dpn" : "Dada",
                      },
                      {
                        id: "back" as DecalTargetSide,
                        label: activeApparel === "cap" ? "Belakang" : activeApparel === "pants" || activeApparel === "shorts" ? "Paha Blk" : "Punggung",
                      },
                      { id: "side_left" as DecalTargetSide, label: activeApparel === "pants" || activeApparel === "shorts" ? "Strip Kiri" : "Samping Kiri" },
                      { id: "side_right" as DecalTargetSide, label: activeApparel === "pants" || activeApparel === "shorts" ? "Strip Kanan" : "Samping Kanan" },
                      { id: "left_sleeve" as DecalTargetSide, label: "Lengan Kiri" },
                      { id: "right_sleeve" as DecalTargetSide, label: "Lengan Kanan" },
                      { id: "hood" as DecalTargetSide, label: "Tudung" },
                    ]
                  )
                    .filter((side) =>
                      (validSidesFor(activeApparel) as string[]).includes(side.id)
                    )
                    .map((side) => (
                      <button
                        key={side.id}
                        type="button"
                        onClick={() => {
                          if (side.id === "left_sleeve" || side.id === "side_left") {
                            setCameraPreset("left");
                          } else if (side.id === "right_sleeve" || side.id === "side_right") {
                            setCameraPreset("right");
                          } else if (side.id === "back" || side.id === "hood") {
                            setCameraPreset("back");
                          } else if (side.id === "front") {
                            setCameraPreset("front");
                          }

                          let newX = 0;
                          let newY = 0;
                          if (side.id === "side_left" || side.id === "side_right") {
                            newY = activeApparel === "pants" ? 0.0 : -0.05;
                          } else if (side.id === "left_sleeve" || side.id === "right_sleeve") {
                            newY = 0.02;
                          } else if (side.id === "front" || side.id === "back") {
                            if (activeApparel === "pants" || activeApparel === "shorts") {
                              newX = -0.11;
                              newY = activeApparel === "pants" ? 0.05 : 0.0;
                            } else if (activeApparel === "cap") {
                              newX = 0;
                              newY = side.id === "front" ? -0.01 : 0.0;
                            } else {
                              newY = -0.05;
                            }
                          }

                          updateDecal(activeDecal.id, {
                            targetSide: side.id,
                            x: newX,
                            y: newY,
                          });
                        }}
                        className={`py-1.5 px-1.5 rounded-lg border font-medium text-center transition-colors cursor-pointer truncate ${
                          activeDecal.targetSide === side.id
                            ? "bg-brand-accent text-white border-brand-accent font-semibold"
                            : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                        }`}
                      >
                        {side.label}
                      </button>
                    ))}
                </div>

                {/* Detail dimensi fisik */}
                {physicalDimensions && (
                  <div className="space-y-1 pt-2 border-t border-border-subtle/50 text-[11px] text-text-muted tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <Ruler size={11} />
                        <span>Ukuran cetak DTF</span>
                      </span>
                      <span className="font-semibold text-text-primary">
                        {physicalDimensions.widthCm.toFixed(1)} × {physicalDimensions.heightCm.toFixed(1)} cm
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span>Jarak dari kerah</span>
                      <span className="font-semibold text-text-primary">
                        {physicalDimensions.offsetFromCollarCm} cm
                      </span>
                    </div>
                  </div>
                )}

                {qualityReport && (
                  <div className="flex items-center justify-between pt-1.5 border-t border-border-subtle/50 text-[11px]">
                    <span className="text-text-muted">Resolusi cetak</span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border tabular-nums ${qualityReport.badgeColor}`}
                      title={qualityReport.warningMessage || qualityReport.recommendation}
                    >
                      {qualityReport.badgeLabel} · {qualityReport.dpi} DPI
                    </span>
                  </div>
                )}
              </div>

              {/* Enhancement Message Notification */}
              {enhancementMessage && (
                <div className="p-2.5 rounded-xl bg-surface border border-border-subtle text-text-primary text-[11px] flex items-center gap-2 animate-fadeIn">
                  <Info size={14} className="text-text-muted shrink-0" />
                  <span>{enhancementMessage}</span>
                </div>
              )}

              {/* Quick Edit Actions */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsImageEditorOpen(true)}
                  className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-surface border border-border-subtle hover:border-text-primary/40 text-xs font-semibold text-text-primary transition-colors cursor-pointer"
                  title="Crop, putar, dan atur warna gambar"
                >
                  <SlidersHorizontal size={13} className="text-text-secondary" />
                  <span>Edit Gambar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowBgRemover((v) => !v)}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    showBgRemover
                      ? "bg-text-primary border-text-primary text-canvas"
                      : "bg-surface border-border-subtle text-text-primary hover:border-text-primary/40"
                  }`}
                  title="Hapus background putih atau hitam secara instan"
                >
                  <Scissors size={13} className={showBgRemover ? "text-canvas" : "text-text-secondary"} />
                  <span>Hapus Latar</span>
                </button>
              </div>

              {/* Collapsible Background Remover Panel */}
              {showBgRemover && (
                <div className="p-3 rounded-xl bg-surface border border-border-subtle space-y-2.5 animate-fadeIn">
                  <span className="block text-[11px] text-text-muted font-medium">
                    Target Latar Belakang
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setBgTarget("white")}
                      aria-pressed={bgTarget === "white"}
                      className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        bgTarget === "white"
                          ? "bg-text-primary border-text-primary text-canvas font-semibold"
                          : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full bg-white border border-neutral-300 shrink-0" />
                      <span>Putih</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBgTarget("black")}
                      aria-pressed={bgTarget === "black"}
                      className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        bgTarget === "black"
                          ? "bg-text-primary border-text-primary text-canvas font-semibold"
                          : "bg-surface border-border-subtle text-text-muted hover:text-text-primary"
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full bg-neutral-900 border border-neutral-700 shrink-0" />
                      <span>Hitam</span>
                    </button>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-text-muted mb-1">
                      <span>Toleransi</span>
                      <span className="text-text-primary font-semibold tabular-nums">{bgTolerance}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={80}
                      step={1}
                      value={bgTolerance}
                      onChange={(e) => setBgTolerance(parseInt(e.target.value, 10))}
                      className="w-full accent-brand-accent cursor-pointer"
                      aria-label="Toleransi hapus background"
                    />
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isEnhancingImage}
                      onClick={handleRemoveWhiteBg}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-text-primary text-canvas text-xs font-semibold hover:opacity-90 active:scale-[0.98] transition-opacity disabled:opacity-50 cursor-pointer"
                    >
                      {isEnhancingImage ? <Loader2 size={13} className="animate-spin" /> : <Scissors size={13} />}
                      <span>Terapkan</span>
                    </button>
                    {(() => {
                      try {
                        if (!hasOriginalMaster(activeDecal.id)) return null;
                      } catch { return null; }
                      return (
                        <button
                          type="button"
                          onClick={() => void handleRestoreOriginal()}
                          className="flex items-center gap-1 py-2 px-3 rounded-lg bg-surface border border-border-subtle text-text-primary text-xs font-medium hover:border-text-primary/40 transition-colors cursor-pointer"
                          title="Pulihkan file upload awal"
                        >
                          <RotateCcw size={12} />
                          <span>Asli</span>
                        </button>
                      );
                    })()}
                  </div>
                </div>
              )}

              {/* 3-Position Fast Alignment */}
              <div className="space-y-1.5 pt-0.5">
                <span className="block text-[11px] text-text-muted font-medium">
                  Posisi Cepat
                </span>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => applyLogoPreset(0)}
                    className="py-1.5 px-1 rounded-lg bg-surface border border-border-subtle hover:border-text-primary/40 text-text-primary font-medium transition-colors text-center cursor-pointer"
                    title="Posisikan logo di saku dada kiri"
                  >
                    Saku Kiri
                  </button>
                  <button
                    type="button"
                    onClick={() => applyLogoPreset(1)}
                    className="py-1.5 px-1 rounded-lg bg-surface border border-border-subtle hover:border-text-primary/40 text-text-primary font-medium transition-colors text-center cursor-pointer"
                    title="Posisikan logo di tengah dada"
                  >
                    Tengah
                  </button>
                  <button
                    type="button"
                    onClick={() => applyLogoPreset(2)}
                    className="py-1.5 px-1 rounded-lg bg-surface border border-border-subtle hover:border-text-primary/40 text-text-primary font-medium transition-colors text-center cursor-pointer"
                    title="Posisikan logo di saku dada kanan"
                  >
                    Saku Kanan
                  </button>
                </div>
              </div>

              {/* Collapsible Manual Sliders */}
              <details className="group border border-border-subtle rounded-xl p-3 bg-surface/50 transition-colors">
                <summary className="cursor-pointer flex items-center justify-between text-xs font-semibold text-text-primary list-none select-none">
                  <span className="flex items-center gap-1.5">
                    <Sliders size={12} className="text-text-muted" />
                    <span>Atur Presisi (Slider)</span>
                  </span>
                  <ChevronDown size={13} className="transition-transform group-open:rotate-180 text-text-muted" />
                </summary>
                <div className="space-y-3 pt-3 mt-2 border-t border-border-subtle/50">
                  {smartZoneHint && (
                    <div
                      role="status"
                      className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-mono font-bold flex items-center gap-1.5 animate-fadeIn"
                      title="Zona aman sablon dada"
                    >
                      <Ruler size={12} />
                      <span>{smartZoneHint}</span>
                    </div>
                  )}
                  <div>
                    <div className="flex justify-between items-center text-[11px] font-sans text-text-muted mb-1">
                      <span className="flex items-center space-x-1"><Move size={11} /> <span>GESER KIRI-KANAN</span></span>
                      <div className="flex items-center gap-2">
                        {Math.abs(activeDecal.x) > 0.005 && (
                          <button
                            type="button"
                            onClick={() => {
                              const jepit = clampDecalXY(activeDecal.targetSide, 0, activeDecal.y);
                              updateDecal(activeDecal.id, { x: jepit.x, y: jepit.y });
                            }}
                            className="text-[10px] font-mono text-brand-accent hover:underline cursor-pointer"
                            title="Pusatkan sablon di sumbu horizontal tanpa ubah ukuran & sisi"
                          >
                            Pusatkan (X=0)
                          </button>
                        )}
                        <span className="font-mono tabular-nums">{activeDecal.x.toFixed(2)}</span>
                      </div>
                    </div>
                    {(() => {
                      const limX =
                        activeDecal.targetSide === "hood"
                          ? DECAL_MOVE_LIMITS.hoodX
                          : activeDecal.targetSide === "left_sleeve" || activeDecal.targetSide === "right_sleeve"
                          ? DECAL_MOVE_LIMITS.sleeveSlideX
                          : DECAL_MOVE_LIMITS.frontBackX;
                      return (
                        <input
                          type="range"
                          min={-limX}
                          max={limX}
                          step="0.01"
                          value={activeDecal.x}
                          onChange={(e) => {
                            const rawX = parseFloat(e.target.value);
                            const jepit = clampDecalXY(activeDecal.targetSide, rawX, activeDecal.y);
                            if (
                              (activeDecal.targetSide === "front" || activeDecal.targetSide === "back") &&
                              jepit.x !== rawX
                            ) {
                              flashSmartZone();
                            }
                            updateDecal(activeDecal.id, { x: jepit.x, y: jepit.y });
                          }}
                          className="w-full accent-brand-accent cursor-pointer"
                        />
                      );
                    })()}
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] font-sans text-text-muted mb-1">
                      <span className="flex items-center space-x-1"><Move size={11} /> <span>GESER ATAS-BAWAH</span></span>
                      <span className="font-mono tabular-nums">{activeDecal.y.toFixed(2)}</span>
                    </div>
                    {(() => {
                      const limY =
                        activeDecal.targetSide === "hood"
                          ? DECAL_MOVE_LIMITS.hoodY
                          : activeDecal.targetSide === "left_sleeve" || activeDecal.targetSide === "right_sleeve"
                          ? DECAL_MOVE_LIMITS.sleeveY
                          : DECAL_MOVE_LIMITS.frontBackY;
                      return (
                        <input
                          type="range"
                          min={-limY}
                          max={limY}
                          step="0.01"
                          value={activeDecal.y}
                          onChange={(e) => {
                            const rawY = parseFloat(e.target.value);
                            const jepit = clampDecalXY(activeDecal.targetSide, activeDecal.x, rawY);
                            if (
                              (activeDecal.targetSide === "front" || activeDecal.targetSide === "back") &&
                              jepit.y !== rawY
                            ) {
                              flashSmartZone();
                            }
                            updateDecal(activeDecal.id, { x: jepit.x, y: jepit.y });
                          }}
                          className="w-full accent-brand-accent cursor-pointer"
                        />
                      );
                    })()}
                  </div>

                  {/* Scale / Size (Directly affects DTF print cost) */}
                  <div>
                    <div className="flex justify-between items-baseline text-[11px] font-mono text-text-muted mb-1">
                      <span>DIMENSI SABLON (DTF):</span>
                      <span className="text-brand-accent font-bold">
                        {(() => {
                          if (!activeDecal || !physicalDimensions) return "—";
                          if (activeDecal.targetSide.includes("sleeve")) {
                            return `Maks ${(physicalDimensions.maxWidthCm ?? 8.5).toFixed(1)} cm (Lengan) · ${physicalDimensions.widthCm.toFixed(1)} × ${physicalDimensions.heightCm.toFixed(1)} cm`;
                          }
                          const tier = classifyPrintTierByCm(
                            Math.max(physicalDimensions.widthCm, physicalDimensions.heightCm)
                          );
                          return `${PRINT_TIER_LABEL[tier]} (${physicalDimensions.widthCm.toFixed(1)} × ${physicalDimensions.heightCm.toFixed(1)} cm)`;
                        })()}
                      </span>
                    </div>
                    <div className="flex justify-between text-[10px] font-mono text-text-muted/75 mb-1.5">
                      <span>Kerah ke sablon: ~{physicalDimensions?.offsetFromCollarCm?.toFixed(1) ?? "0.0"} cm</span>
                      <span className="text-emerald-400 font-semibold">
                        {(() => {
                          if (!activeDecal || !physicalDimensions) return "";
                          const tier = classifyPrintTierByCm(
                            Math.max(physicalDimensions.widthCm, physicalDimensions.heightCm)
                          );
                          return `+Rp ${(printTierCost(tier)).toLocaleString("id-ID")}`;
                        })()}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.04"
                      max={activeDecal ? maxDecalScaleUnits(activeApparel, activeDecal.targetSide) : 0.3}
                      step="0.002"
                      value={activeDecal.scale}
                      onChange={(e) => {
                        const rawScale = parseFloat(e.target.value);
                        const maxS = maxDecalScaleUnits(activeApparel, activeDecal.targetSide);
                        const realAspect = getDecalAspect(activeDecal);
                        const fitFactor = fitScaleToSideBox(activeApparel, activeDecal.targetSide, rawScale, realAspect);
                        const safeScale = Number((Math.min(rawScale, maxS) * fitFactor).toFixed(4));
                        updateDecal(activeDecal.id, { scale: safeScale });
                      }}
                      className="w-full accent-brand-accent cursor-pointer"
                    />
                    {/* DTF Standard Size Presets (Kontekstual Area Lengan vs Dada) */}
                    <div className="grid grid-cols-4 gap-1 pt-1 font-mono text-[9px]">
                      {(() => {
                        const isSleeve = activeDecal.targetSide.includes("sleeve");
                        const mm = APPAREL_PHYSICAL_SPECS[activeApparel]?.meshMultiplier ?? 101.8;
                        const presets = isSleeve
                          ? [
                              { label: "Mini (4cm)", cm: 4 },
                              { label: "Sedang (6cm)", cm: 6 },
                              { label: `Maks (${(physicalDimensions?.maxWidthCm ?? 8.5).toFixed(1)}cm)`, cm: physicalDimensions?.maxWidthCm ?? 8.5 },
                            ].map((p) => ({ ...p, scale: p.cm / mm }))
                          : [
                              { label: "A6 (9cm)", cm: 9 },
                              { label: "A5 (15cm)", cm: 15 },
                              { label: "A4 (21cm)", cm: 21 },
                              { label: "A3 (29cm)", cm: 29 },
                            ].map((p) => ({ ...p, scale: p.cm / mm }));
                        return presets.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              const realAspect = getDecalAspect(activeDecal);
                              const fitFactor = fitScaleToSideBox(activeApparel, activeDecal.targetSide, preset.scale, realAspect);
                              updateDecal(activeDecal.id, { scale: Number((preset.scale * fitFactor).toFixed(4)) });
                            }}
                            className={`py-1 rounded bg-surface border text-center transition-[color,background-color,border-color,opacity,transform,box-shadow] ${
                              Math.abs(activeDecal.scale - preset.scale) < preset.scale * 0.15
                                ? "border-brand-accent text-brand-accent font-bold"
                                : "border-border-subtle text-text-muted hover:text-text-primary"
                            }`}
                          >
                            {preset.label}
                          </button>
                        ));
                      })()}
                    </div>
                  </div>

                  {/* Rotation */}
                  <div>
                    <div className="flex justify-between text-[11px] font-sans text-text-muted mb-1">
                      <span className="flex items-center space-x-1"><RotateCw size={11} /> <span>PUTAR</span></span>
                      <span className="font-mono tabular-nums">{activeDecal.rotation}°</span>
                    </div>
                    <input
                      type="range"
                      min="-180"
                      max="180"
                      step="5"
                      value={activeDecal.rotation}
                      onChange={(e) => updateDecal(activeDecal.id, { rotation: parseInt(e.target.value, 10) })}
                      className="w-full accent-brand-accent cursor-pointer"
                    />
                  </div>

                  {/* Opacity */}
                  <div>
                    <div className="flex justify-between text-[11px] font-mono text-text-muted mb-1">
                      <span>TRANSPARANSI</span>
                      <span>{Math.round(activeDecal.opacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0.1"
                      max="1"
                      step="0.05"
                      value={activeDecal.opacity}
                      onChange={(e) => updateDecal(activeDecal.id, { opacity: parseFloat(e.target.value) })}
                      className="w-full accent-brand-accent cursor-pointer"
                    />
                  </div>
                </div>
              </details>
            </div>
          )}
        </div>
      ) : (
        <div className="p-5 text-center rounded-xl border border-dashed border-border-subtle text-text-muted text-xs space-y-1 bg-surface/30">
          <p className="font-semibold text-text-primary">Belum ada sablon</p>
          <p className="text-[11px]">Unggah gambar atau tambahkan teks di atas.</p>
        </div>
      )}
        </>
      )}

      {/* Akses Cepat Simulasi 3D */}
      <div className="p-3 rounded-xl bg-surface/50 border border-border-subtle/80 flex items-center justify-between gap-3 mt-2">
        <div className="min-w-0">
          <span className="block text-xs font-semibold text-text-primary truncate">
            Simulasi 3D
          </span>
          <span className="block text-[10.5px] text-text-muted truncate">
            Uji angin, regang, manekin &amp; cahaya
          </span>
        </div>
        <button
          type="button"
          onClick={toggleClothLab}
          className="px-3 py-1.5 rounded-lg bg-surface border border-border-subtle hover:border-text-primary/40 text-text-primary font-semibold text-xs transition-colors shrink-0 cursor-pointer"
        >
          Buka
        </button>
      </div>
    </div>
  );
};
