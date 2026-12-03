// Redesign Mobile Thumb-Zone Dock (Nike By You / Printful standard):
// - 4 flat primary tool categories (>=44px tap targets): Model, Warna & Size, Sablon, Simpan.
// - Zero nested 2-row sub-tabs; horizontal snap swatches & typographic model chips.
// - Single high-contrast CTA remains SimpanOrderFooter at bottom edge.

"use client";

import React, { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import {
  ChevronDown,
  ChevronUp,
  FlaskConical,
  SlidersHorizontal,
  Trash2,
  Lock,
  Shirt,
  Copy,
  Download,
  Share2,
  Video,
  Check,
  Upload,
  Type,
  Bookmark,
  Camera,
  Maximize2,
} from "lucide-react";
import { APPAREL_CATALOG, PRODUCT_COLORS, SIZES, validSidesFor, type ApparelType, type DecalLayer, type DecalTargetSide, type SavedMockupDesign } from "@/lib/constants";
import { clampDecalXY, DECAL_MOVE_LIMITS, fitScaleToSideBox, getDecalAspect, maxDecalScaleUnits } from "@/lib/scaleCalibration";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { SimpanOrderFooter } from "./SimpanOrderFooter";
import type { StudioTab, Export360Format, DrawerPricing } from "./studioDrawerTypes";

export interface MobileCustomizerSheetProps {
  isMobileCss: boolean;
  isDrawerHidden: boolean;
  toggleDrawerCollapsed: () => void;
  currentApparelName: string;
  activeTab: StudioTab;
  setActiveTab: (t: StudioTab) => void;
  handleTabChange: (t: StudioTab) => void;
  decals: DecalLayer[];
  selectedDecalId: string | null;
  setSelectedDecalId: (id: string | null) => void;
  activeApparel: ApparelType;
  setActiveApparel: (a: ApparelType) => void;
  decalSubMode: "standard" | "team";
  toggleClothLab: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  showTextInput: boolean;
  setShowTextInput: Dispatch<SetStateAction<boolean>>;
  customTextString: string;
  setCustomTextString: (v: string) => void;
  handleAddTextDecal: () => void;
  setIsImageEditorOpen: (open: boolean) => void;
  handleRemoveDecal: (id: string) => void;
  optionSubMode: "saved" | "export";
  setOptionSubMode: (m: "saved" | "export") => void;
  savedDesigns: SavedMockupDesign[];
  session: unknown;
  setIsAuthOpen: (open: boolean) => void;
  designTitleInput: string;
  setDesignTitleInput: (v: string) => void;
  handleSaveDesign: () => void;
  enhancementMessage: string | null;
  loadSavedDesign: (id: string) => void;
  duplicateSavedDesign: (id: string) => void;
  deleteSavedDesign: (id: string) => void;
  toggleExportModal: () => void;
  exportBgMode: "studio" | "transparent";
  setExportBgMode: (m: "studio" | "transparent") => void;
  handleExportFrontPNG: (viewName: string) => void;
  handleExportBackPNG: (viewName: string) => void;
  handleExportCurrentPNG: (viewName: string) => void;
  isExportingImage: boolean;
  handleShareMockup: () => void;
  isSharing: boolean;
  export360Format: Export360Format;
  setExport360Format: (f: Export360Format) => void;
  isRecording360: boolean;
  recordingProgress: number;
  handleExport360Video: () => void;
  pricing: DrawerPricing;
  selectedSize: string;
  showPriceBreakdown: boolean;
  setShowPriceBreakdown: (v: boolean) => void;
  openCheckoutWithMasterGate: () => void;
  isCurrentVariantOut: boolean;
  currentVariantStock?: number;
  variantsLoaded?: boolean;
}

type MobileDockTool = "model" | "style" | "decals" | "save";

export const MobileCustomizerSheet: React.FC<MobileCustomizerSheetProps> = ({
  isMobileCss,
  isDrawerHidden,
  toggleDrawerCollapsed,
  currentApparelName,
  activeTab,
  handleTabChange,
  decals,
  selectedDecalId,
  setSelectedDecalId,
  activeApparel,
  setActiveApparel,
  toggleClothLab,
  fileInputRef,
  showTextInput,
  setShowTextInput,
  customTextString,
  setCustomTextString,
  handleAddTextDecal,
  setIsImageEditorOpen,
  handleRemoveDecal,
  savedDesigns,
  session,
  setIsAuthOpen,
  designTitleInput,
  setDesignTitleInput,
  handleSaveDesign,
  enhancementMessage,
  loadSavedDesign,
  duplicateSavedDesign,
  deleteSavedDesign,
  toggleExportModal,
  exportBgMode,
  setExportBgMode,
  handleExportFrontPNG,
  handleExportBackPNG,
  handleExportCurrentPNG,
  isExportingImage,
  handleShareMockup,
  isSharing,
  export360Format,
  setExport360Format,
  isRecording360,
  recordingProgress,
  handleExport360Video,
  pricing,
  selectedSize,
  showPriceBreakdown,
  setShowPriceBreakdown,
  openCheckoutWithMasterGate,
  isCurrentVariantOut,
  currentVariantStock,
  variantsLoaded = true,
}) => {
  const { selectedColor, activeColorName, setSelectedColor, setSelectedSize, updateDecal, setCameraPreset, setIsHideWebsiteUI } = useConfiguratorStore(
    useShallow((s) => ({
      selectedColor: s.selectedColor,
      activeColorName: s.activeColorName,
      setSelectedColor: s.setSelectedColor,
      setSelectedSize: s.setSelectedSize,
      updateDecal: s.updateDecal,
      setCameraPreset: s.setCameraPreset,
      setIsHideWebsiteUI: s.setIsHideWebsiteUI,
    }))
  );
  const activeDecal = decals.find((d) => d.id === selectedDecalId) ?? decals[0];

  const [mobileTool, setMobileTool] = useState<MobileDockTool>(() => {
    if (activeTab === "decals") return "decals";
    if (activeTab === "options" || activeTab === "saved" || activeTab === "export") return "save";
    return "model";
  });
  const [showAllMobileModels, setShowAllMobileModels] = useState(false);
  const [showAllMobileColors, setShowAllMobileColors] = useState(false);
  const [showAllMobileSizes, setShowAllMobileSizes] = useState(false);

  // Sinkronkan bila tab berubah dari luar (mis. StudioTour atau edit teks decal)
  useEffect(() => {
    if (activeTab === "decals") setMobileTool("decals");
    else if (activeTab === "options" || activeTab === "saved" || activeTab === "export") setMobileTool("save");
  }, [activeTab]);

  const selectTool = (tool: MobileDockTool) => {
    setMobileTool(tool);
    if (tool === "model" || tool === "style") handleTabChange("apparel");
    else if (tool === "decals") handleTabChange("decals");
    else handleTabChange("options");
  };

  return (
    <>
      {isMobileCss && !isDrawerHidden && (
        <BottomSheet
          onClose={toggleDrawerCollapsed}
          footer={
            <SimpanOrderFooter
              variant="mobile"
              pricing={pricing}
              currentApparelName={currentApparelName}
              selectedSize={selectedSize}
              showPriceBreakdown={showPriceBreakdown}
              setShowPriceBreakdown={setShowPriceBreakdown}
              openCheckoutWithMasterGate={openCheckoutWithMasterGate}
              isCurrentVariantOut={isCurrentVariantOut}
            />
          }
        >
          <div className="space-y-3 font-sans text-xs">
            {/* Compact Header: Model Name, Quick Spec Summary & Close */}
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border-subtle/70">
              <div className="min-w-0">
                <span className="font-display font-semibold text-[13px] text-text-primary truncate block">
                  {currentApparelName}
                </span>
                <span className="text-[11px] text-text-muted truncate block">
                  {activeColorName} · Ukuran {selectedSize}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={toggleClothLab}
                  className="h-9 px-2.5 rounded-lg bg-surface border border-border-subtle text-text-primary text-[11px] font-medium flex items-center gap-1 active:scale-95 transition-transform"
                  title="Simulasi 3D"
                >
                  <FlaskConical size={13} />
                  <span>Kain</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsHideWebsiteUI(true)}
                  className="h-9 px-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface flex items-center gap-1 text-[11px] font-medium shrink-0"
                  title="Sembunyikan semua menu (lihat 3D penuh)"
                  aria-label="Sembunyikan semua menu"
                >
                  <Maximize2 size={14} />
                  <span>3D Penuh</span>
                </button>
                <button
                  type="button"
                  onClick={toggleDrawerCollapsed}
                  className="w-9 h-9 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface flex items-center justify-center shrink-0"
                  title="Perkecil panel ke bawah"
                  aria-label="Perkecil panel"
                >
                  <ChevronDown size={18} />
                </button>
              </div>
            </div>

            {/* 4 Flat Thumb-Zone Categories (>=44px tap height, frameless pill bar with brand blue accent) */}
            <div
              className="grid grid-cols-4 gap-1 p-1 bg-surface/75 rounded-xl"
              role="tablist"
              aria-label="Alat studio mobile"
            >
              {(
                [
                  { id: "model", label: "Model" },
                  { id: "style", label: "Warna" },
                  { id: "decals", label: decals.length > 0 ? `Sablon (${decals.length})` : "Sablon" },
                  { id: "save", label: "Simpan" },
                ] as Array<{ id: MobileDockTool; label: string }>
              ).map((t) => {
                const isActive = mobileTool === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => selectTool(t.id)}
                    className={`min-h-[44px] px-1 rounded-lg text-xs transition-[color,background-color,box-shadow] text-center whitespace-nowrap ${
                      isActive
                        ? "bg-white dark:bg-[#171923] text-brand-accent font-semibold shadow-xs"
                        : "text-text-muted hover:text-text-primary font-medium"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* 1. MODEL PAKAIAN */}
            {mobileTool === "model" && (() => {
              const allModels = Object.keys(APPAREL_CATALOG) as Array<keyof typeof APPAREL_CATALOG>;
              const compactOrder: Array<keyof typeof APPAREL_CATALOG> = ["tshirt", "longsleeve", "hoodie", "crewneck"];
              const visibleModels = showAllMobileModels
                ? allModels
                : allModels.filter((t) => compactOrder.includes(t) || t === activeApparel);
              return (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    {visibleModels.map((type) => {
                      const info = APPAREL_CATALOG[type];
                      const locked = !info.mockupEnabled;
                      const comingSoon = !info.orderable;
                      const isSelected = activeApparel === type;
                      const label =
                        type === "tshirt"
                          ? "Kaos Polos"
                          : type === "longsleeve"
                          ? "Lengan Panjang"
                          : type === "crewneck"
                          ? "Sweater"
                          : type === "hoodie"
                          ? "Hoodie"
                          : type === "shirt"
                          ? "Jacket"
                          : type === "cap"
                          ? "Topi"
                          : type === "shorts"
                          ? "Shorts"
                          : "Celana";

                      return (
                        <button
                          key={type}
                          type="button"
                          onClick={() => {
                            if (!locked) setActiveApparel(type as any);
                          }}
                          disabled={locked}
                          aria-disabled={locked}
                          className={`min-h-[46px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                            isSelected
                              ? "bg-brand-accent/10 text-brand-accent border-brand-accent/70"
                              : locked
                                ? "bg-surface/40 border-border-subtle/50 text-text-muted opacity-45"
                                : "bg-surface/60 border-border-subtle/60 text-text-primary"
                          }`}
                        >
                          <span className="text-xs font-semibold truncate">{label}</span>
                          <span className={`text-[10px] tabular-nums shrink-0 ${isSelected ? "text-brand-accent font-semibold" : "text-text-muted"}`}>
                            {comingSoon ? "Segera" : `${Math.round(info.basePriceIdr / 1000)}rb`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {allModels.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setShowAllMobileModels((v) => !v)}
                      className="w-full py-1.5 rounded-lg text-[11px] font-medium text-brand-accent bg-brand-accent/8 flex items-center justify-center gap-1"
                    >
                      <span>{showAllMobileModels ? "Tampilkan Ringkas" : `Selengkapnya (${allModels.length - visibleModels.length} model lagi)`}</span>
                      {showAllMobileModels ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                    </button>
                  )}
                </div>
              );
            })()}

            {/* 2. WARNA & UKURAN */}
            {mobileTool === "style" && (() => {
              const compactColorIds = ["chalk", "obsidian", "misty", "cobalt"];
              const activeMatchedColor = PRODUCT_COLORS.find((c) => c.hex.toLowerCase() === selectedColor.toLowerCase());
              const visibleColors = showAllMobileColors
                ? PRODUCT_COLORS
                : PRODUCT_COLORS.filter((c) => compactColorIds.includes(c.id) || c.id === activeMatchedColor?.id);
              const availSizes = APPAREL_CATALOG[activeApparel]?.sizes ?? SIZES;
              const coreSizes = ["M", "L", "XL", "XXL"];
              const visibleSizes =
                showAllMobileSizes || availSizes.length <= 4
                  ? availSizes
                  : availSizes.filter((s) => coreSizes.includes(s.toUpperCase()) || s === selectedSize);
              return (
              <div className="space-y-3.5">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-medium text-text-muted">Warna Kain</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-text-primary">{activeColorName}</span>
                      <button
                        type="button"
                        onClick={() => setShowAllMobileColors((v) => !v)}
                        className="text-[11px] font-medium text-brand-accent flex items-center gap-0.5"
                      >
                        <span>{showAllMobileColors ? "Ringkas" : `+${PRODUCT_COLORS.length - visibleColors.length}`}</span>
                        {showAllMobileColors ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                      </button>
                    </div>
                  </div>
                  <div className="flex gap-2.5 overflow-x-auto no-scrollbar py-1.5 px-1">
                    {visibleColors.map((c) => {
                      const active = selectedColor.toLowerCase() === c.hex.toLowerCase();
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => setSelectedColor(c.hex, c.name)}
                          aria-label={`Pilih warna ${c.name}`}
                          title={c.name}
                          className={`w-10 h-10 rounded-full border shrink-0 flex items-center justify-center transition-transform active:scale-95 ${
                            active
                              ? "border-transparent ring-2 ring-brand-accent ring-offset-2 ring-offset-white dark:ring-offset-[#0B0C10]"
                              : "border-border-strong/80"
                          }`}
                          style={{ backgroundColor: c.hex }}
                        >
                          {active && (
                            <Check size={14} className={c.id === "chalk" ? "text-neutral-900 stroke-[2.75]" : "text-white stroke-[2.75]"} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-text-muted">
                        Ukuran Baju
                      </span>
                      {availSizes.length > 4 && (
                        <button
                          type="button"
                          onClick={() => setShowAllMobileSizes((v) => !v)}
                          className="text-[11px] font-medium text-brand-accent flex items-center gap-0.5"
                        >
                          <span>{showAllMobileSizes ? "Ringkas" : "Selengkapnya"}</span>
                          {showAllMobileSizes ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                        </button>
                      )}
                    </div>
                    {currentVariantStock !== undefined ? (
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border flex items-center gap-1.5 tabular-nums ${
                          currentVariantStock <= 0
                            ? "bg-rose-50 border-rose-300 text-rose-800 dark:bg-rose-950/60 dark:border-rose-700/60 dark:text-rose-300"
                            : currentVariantStock <= 10
                              ? "bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/60 dark:border-amber-700/60 dark:text-amber-300"
                              : "bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-700/60 dark:text-emerald-300"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            currentVariantStock <= 0 ? "bg-rose-600" : currentVariantStock <= 10 ? "bg-amber-600" : "bg-emerald-600"
                          }`}
                        />
                        <span>
                          {currentVariantStock <= 0
                            ? "Stok Habis (0)"
                            : currentVariantStock <= 10
                              ? `Sisa ${currentVariantStock} pcs`
                              : `Stok ${currentVariantStock} pcs`}
                        </span>
                      </span>
                    ) : variantsLoaded ? (
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border bg-surface border-border-strong/70 text-text-primary flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-brand-accent" />
                        <span>Made to Order</span>
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {visibleSizes.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setSelectedSize(sz)}
                        className={`min-h-[44px] min-w-[54px] px-2.5 flex-1 rounded-xl border text-xs font-semibold transition-colors tabular-nums ${
                          selectedSize === sz
                            ? "bg-brand-accent text-white border-brand-accent"
                            : "bg-surface/60 border-border-subtle/70 text-text-primary"
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              );
            })()}

            {/* 3. SABLON (Upload, Text, Active Layers + Precision Position & Size Sliders for Mobile) */}
            {mobileTool === "decals" && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-brand-accent/12 border border-brand-accent/35 text-brand-accent font-semibold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98]"
                  >
                    <Upload size={14} />
                    <span>Unggah Gambar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTextInput((v) => !v)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border font-semibold text-xs flex items-center justify-center gap-1.5 ${
                      showTextInput
                        ? "bg-brand-accent text-white border-brand-accent"
                        : "bg-surface/70 border-border-subtle text-text-primary"
                    }`}
                  >
                    <Type size={14} className={showTextInput ? "text-white" : "text-brand-accent"} />
                    <span>Tambah Teks</span>
                  </button>
                </div>

                {showTextInput && (
                  <div className="flex gap-2">
                    <input
                      value={customTextString}
                      onChange={(e) => setCustomTextString(e.target.value)}
                      placeholder="Tulis teks sablon…"
                      maxLength={24}
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-canvas border border-border-subtle text-text-primary text-base"
                    />
                    <button
                      type="button"
                      onClick={handleAddTextDecal}
                      className="min-h-[44px] px-4 rounded-xl bg-brand-accent text-white font-semibold text-xs"
                    >
                      Pasang
                    </button>
                  </div>
                )}

                {decals.length === 0 ? (
                  <p className="text-xs text-text-muted py-2 text-center">
                    Belum ada sablon. Unggah gambar atau tambahkan teks di atas.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    <div className="space-y-1.5">
                      {decals.map((d) => (
                        <div
                          key={d.id}
                          className={`flex items-center justify-between px-3 py-1 rounded-xl border ${
                            selectedDecalId === d.id
                              ? "border-brand-accent/60 bg-brand-accent/8"
                              : "border-border-subtle/70 bg-surface/50"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedDecalId(d.id)}
                            className="flex-1 text-left text-xs font-medium text-text-primary truncate min-h-[44px] flex items-center"
                          >
                            {d.name}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDecalId(d.id);
                              setIsImageEditorOpen(true);
                            }}
                            aria-label={`Edit gambar ${d.name}`}
                            className="min-w-[44px] min-h-[44px] text-brand-accent flex items-center justify-center"
                          >
                            <SlidersHorizontal size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveDecal(d.id)}
                            aria-label={`Hapus ${d.name}`}
                            className="min-w-[44px] min-h-[44px] text-rose-500 flex items-center justify-center"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Mobile Precision Placement & Nudge Panel (anti-kepotong di layar sentuh) */}
                    {activeDecal && (
                      <div className="p-3 rounded-xl bg-surface/60 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-text-muted">Posisi &amp; Geser Presisi</span>
                          {Math.abs(activeDecal.x) > 0.005 && (
                            <button
                              type="button"
                              onClick={() => {
                                const jepit = clampDecalXY(activeDecal.targetSide, 0, activeDecal.y);
                                updateDecal(activeDecal.id, { x: jepit.x, y: jepit.y });
                              }}
                              className="text-[11px] font-semibold text-brand-accent"
                            >
                              Pusatkan
                            </button>
                          )}
                        </div>

                        {/* Sisi Sablon */}
                        <div className="grid grid-cols-4 gap-1">
                          {(
                            [
                              { id: "front" as DecalTargetSide, label: "Dada" },
                              { id: "back" as DecalTargetSide, label: "Punggung" },
                              { id: "left_sleeve" as DecalTargetSide, label: "L. Kiri" },
                              { id: "right_sleeve" as DecalTargetSide, label: "L. Kanan" },
                            ]
                          )
                            .filter((s) => (validSidesFor(activeApparel) as string[]).includes(s.id))
                            .map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => {
                                  setCameraPreset(
                                    s.id === "left_sleeve"
                                      ? "left"
                                      : s.id === "right_sleeve"
                                        ? "right"
                                        : s.id === "back"
                                          ? "back"
                                          : "front"
                                  );
                                  updateDecal(activeDecal.id, {
                                    targetSide: s.id,
                                    x: 0,
                                    y: s.id.includes("sleeve") ? 0.02 : -0.05,
                                  });
                                }}
                                className={`min-h-[34px] rounded-lg text-[11px] font-medium transition-colors ${
                                  activeDecal.targetSide === s.id
                                    ? "bg-brand-accent text-white font-semibold"
                                    : "bg-canvas text-text-muted"
                                }`}
                              >
                                {s.label}
                              </button>
                            ))}
                        </div>

                        {/* Sliders: Geser X, Geser Y, Ukuran */}
                        <div className="space-y-2 pt-1">
                          <div>
                            <div className="flex justify-between text-[10.5px] text-text-muted mb-0.5 tabular-nums">
                              <span>Geser Kiri–Kanan</span>
                              <span className="font-semibold text-text-primary">{activeDecal.x.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={-(activeDecal.targetSide.includes("sleeve") ? DECAL_MOVE_LIMITS.sleeveSlideX : DECAL_MOVE_LIMITS.frontBackX)}
                              max={activeDecal.targetSide.includes("sleeve") ? DECAL_MOVE_LIMITS.sleeveSlideX : DECAL_MOVE_LIMITS.frontBackX}
                              step="0.01"
                              value={activeDecal.x}
                              onChange={(e) => {
                                const jepit = clampDecalXY(activeDecal.targetSide, parseFloat(e.target.value), activeDecal.y);
                                updateDecal(activeDecal.id, { x: jepit.x, y: jepit.y });
                              }}
                              className="w-full accent-brand-accent cursor-pointer"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[10.5px] text-text-muted mb-0.5 tabular-nums">
                              <span>Geser Atas–Bawah</span>
                              <span className="font-semibold text-text-primary">{activeDecal.y.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={-(activeDecal.targetSide.includes("sleeve") ? DECAL_MOVE_LIMITS.sleeveY : DECAL_MOVE_LIMITS.frontBackY)}
                              max={activeDecal.targetSide.includes("sleeve") ? DECAL_MOVE_LIMITS.sleeveY : DECAL_MOVE_LIMITS.frontBackY}
                              step="0.01"
                              value={activeDecal.y}
                              onChange={(e) => {
                                const jepit = clampDecalXY(activeDecal.targetSide, activeDecal.x, parseFloat(e.target.value));
                                updateDecal(activeDecal.id, { x: jepit.x, y: jepit.y });
                              }}
                              className="w-full accent-brand-accent cursor-pointer"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[10.5px] text-text-muted mb-0.5 tabular-nums">
                              <span>Ukuran Sablon</span>
                              <span className="font-semibold text-text-primary">{Math.round(activeDecal.scale * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              min="0.04"
                              max={maxDecalScaleUnits(activeApparel, activeDecal.targetSide)}
                              step="0.004"
                              value={activeDecal.scale}
                              onChange={(e) => {
                                const rawScale = parseFloat(e.target.value);
                                const maxS = maxDecalScaleUnits(activeApparel, activeDecal.targetSide);
                                const realAspect = getDecalAspect(activeDecal);
                                const fitFactor = fitScaleToSideBox(activeApparel, activeDecal.targetSide, rawScale, realAspect);
                                updateDecal(activeDecal.id, { scale: Number((Math.min(rawScale, maxS) * fitFactor).toFixed(4)) });
                              }}
                              className="w-full accent-brand-accent cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 4. SIMPAN & EKSPOR (Flat Unified View — Zero Nested Tabs) */}
            {mobileTool === "save" && (
              <div className="space-y-3 pb-1">
                {/* Save Design Section */}
                {!session ? (
                  <div className="p-3.5 rounded-xl bg-surface/70 border border-border-subtle flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-surface border border-border-subtle flex items-center justify-center text-text-secondary shrink-0">
                        <Lock size={15} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-text-primary truncate">Simpan ke Akun</p>
                        <p className="text-[11px] text-text-muted truncate">Masuk untuk menyimpan desain</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsAuthOpen(true)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-brand-accent text-white font-semibold text-xs shrink-0"
                    >
                      Masuk
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <input
                        value={designTitleInput}
                        onChange={(e) => setDesignTitleInput(e.target.value.slice(0, 60))}
                        placeholder="Nama desain…"
                        maxLength={60}
                        className="flex-1 min-h-[44px] px-3 rounded-xl bg-canvas border border-border-subtle text-text-primary text-base"
                      />
                      <button
                        type="button"
                        onClick={handleSaveDesign}
                        className="min-h-[44px] px-4 rounded-xl bg-brand-accent text-white font-semibold text-xs flex items-center gap-1.5"
                      >
                        <Bookmark size={14} />
                        <span>Simpan</span>
                      </button>
                    </div>
                    {enhancementMessage && (
                      <div role="status" className="p-2.5 rounded-xl bg-surface border border-border-subtle text-text-primary text-[11px]">
                        {enhancementMessage}
                      </div>
                    )}
                    {savedDesigns.length > 0 && (
                      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                        {savedDesigns.map((d) => (
                          <div
                            key={d.id}
                            className="w-52 shrink-0 p-2.5 rounded-xl border border-border-subtle bg-surface/70 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {d.previewUrl ? (
                                <img
                                  src={d.previewUrl}
                                  alt={d.title}
                                  className="w-9 h-9 rounded-lg object-contain bg-canvas border border-border-subtle shrink-0"
                                />
                              ) : (
                                <div
                                  className="w-9 h-9 rounded-lg border border-border-subtle flex items-center justify-center shrink-0"
                                  style={{ backgroundColor: d.colorHex }}
                                >
                                  <Shirt size={15} className="text-white/80" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <span className="block text-xs font-semibold text-text-primary truncate">{d.title}</span>
                                <span className="block text-[10px] text-text-muted truncate">{d.size}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => loadSavedDesign(d.id)}
                                className="px-2 py-1 rounded-md bg-text-primary text-canvas font-semibold text-[10px]"
                              >
                                Muat
                              </button>
                              <button
                                type="button"
                                onClick={() => duplicateSavedDesign(d.id)}
                                className="p-1.5 text-text-muted hover:text-text-primary"
                                aria-label="Duplikat desain"
                              >
                                <Copy size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteSavedDesign(d.id)}
                                className="p-1.5 text-text-muted hover:text-rose-500"
                                aria-label="Hapus desain"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Export Actions */}
                <div className="p-3 rounded-xl bg-surface/60 border border-border-subtle/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-text-muted">Ekspor Mockup</span>
                    <div className="flex gap-1 bg-canvas p-0.5 rounded-lg border border-border-subtle">
                      <button
                        type="button"
                        onClick={() => setExportBgMode("studio")}
                        className={`px-2 py-1 rounded-md text-[10px] font-medium ${
                          exportBgMode === "studio" ? "bg-text-primary text-canvas" : "text-text-muted"
                        }`}
                      >
                        Studio
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportBgMode("transparent")}
                        className={`px-2 py-1 rounded-md text-[10px] font-medium ${
                          exportBgMode === "transparent" ? "bg-text-primary text-canvas" : "text-text-muted"
                        }`}
                      >
                        Transparan
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleExportFrontPNG("front-view")}
                      disabled={isExportingImage}
                      className="min-h-[42px] px-2.5 rounded-xl bg-surface border border-border-subtle text-text-primary font-medium text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Camera size={13} />
                      <span>PNG Depan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportBackPNG("back-view")}
                      disabled={isExportingImage}
                      className="min-h-[42px] px-2.5 rounded-xl bg-surface border border-border-subtle text-text-primary font-medium text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Camera size={13} />
                      <span>PNG Belakang</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleExportCurrentPNG("current-view")}
                      disabled={isExportingImage}
                      className="min-h-[44px] px-3 rounded-xl bg-brand-accent/12 border border-brand-accent/35 text-brand-accent font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Download size={13} />
                      <span>{isExportingImage ? "Merender…" : "Unduh 2K"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareMockup()}
                      disabled={isSharing}
                      className="min-h-[44px] px-3 rounded-xl bg-surface border border-border-subtle text-text-primary font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Share2 size={13} />
                      <span>{isSharing ? "Menyiapkan…" : "Bagikan"}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    <div className="flex bg-canvas p-0.5 rounded-lg border border-border-subtle shrink-0" role="radiogroup" aria-label="Format video 360">
                      {(["mp4", "webm", "gif"] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          role="radio"
                          aria-checked={export360Format === f}
                          onClick={() => setExport360Format(f)}
                          disabled={isRecording360}
                          className={`px-2 py-1.5 rounded-md text-[10px] font-semibold uppercase ${
                            export360Format === f ? "bg-text-primary text-canvas" : "text-text-muted"
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleExport360Video()}
                      disabled={isRecording360}
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-surface border border-border-subtle text-text-primary font-medium text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Video size={13} />
                      <span>
                        {isRecording360 ? `${recordingProgress}%…` : `Video 360°`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </BottomSheet>
      )}
    </>
  );
};
