// Blueprint Bab 53 Fase 5 — pecahan CustomizerDrawer (TAB 3: SIMPAN & EKSPOR).
// Presentasional murni: state berasal dari useConfiguratorStore via props.
// Desain Tier-1 Startup Studio: Bersih, langsung pada fungsi ekspor, zero AI-slop, zero marketing fluff.

"use client";

import React from "react";
import {
  Lock,
  Bookmark,
  Shirt,
  Copy,
  Trash2,
  Download,
  Share2,
  Video,
  FolderOpen,
} from "lucide-react";
import type { SavedMockupDesign } from "@/lib/constants";
import type { StudioTab, Export360Format } from "./studioDrawerTypes";

export interface SimpanEksporTabContentProps {
  activeTab: StudioTab;
  setActiveTab: (t: StudioTab) => void;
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
  exportBgMode: "studio" | "transparent";
  setExportBgMode: (m: "studio" | "transparent") => void;
  exportResolution: "standard" | "hd" | "2k";
  setExportResolution: (r: "standard" | "hd" | "2k") => void;
  toggleExportModal: () => void;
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
  handleCopyShareLink: () => void;
  copiedLink: boolean;
  handleSendToWhatsApp: () => void;
}

export const SimpanEksporTabContent: React.FC<SimpanEksporTabContentProps> = ({
  activeTab,
  setActiveTab,
  optionSubMode,
  setOptionSubMode,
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
  exportBgMode,
  setExportBgMode,
  exportResolution,
  setExportResolution,
  toggleExportModal,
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
}) => {
  const isExportActive = optionSubMode === "export" || activeTab === "export";

  return (
    <div className="space-y-3 pb-3 font-sans">
      {/* Top Segmented Control — Clean Switcher with Subtle Blue Active */}
      <div className="flex p-1 bg-surface/75 rounded-xl gap-1">
        <button
          type="button"
          onClick={() => {
            setActiveTab("options");
            setOptionSubMode("export");
          }}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
            isExportActive
              ? "bg-white dark:bg-[#171923] text-brand-accent font-semibold shadow-xs"
              : "text-text-muted hover:text-text-primary font-medium"
          }`}
        >
          <Download size={13} />
          <span>Ekspor</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab("options");
            setOptionSubMode("saved");
          }}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
            !isExportActive
              ? "bg-white dark:bg-[#171923] text-brand-accent font-semibold shadow-xs"
              : "text-text-muted hover:text-text-primary font-medium"
          }`}
        >
          <FolderOpen size={13} />
          <span>Desain Saya</span>
          {Boolean(session) && savedDesigns.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] tabular-nums bg-surface text-text-secondary border border-border-subtle">
              {savedDesigns.length}
            </span>
          )}
        </button>
      </div>

      {/* ======================================================== */}
      {/* SUBMODE: EKSPOR MOCKUP                                   */}
      {/* ======================================================== */}
      {isExportActive && (
        <div className="space-y-3">
          {/* Quick Image Export Panel */}
          <div className="p-3.5 rounded-2xl bg-surface/60 border border-border-subtle/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-text-primary">
                Ekspor Gambar (PNG)
              </span>
            </div>

            {/* Background Mode Toggle */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-text-muted">
                Latar Belakang
              </span>
              <div className="flex gap-1 bg-canvas/80 p-0.5 rounded-lg border border-border-subtle">
                <button
                  type="button"
                  onClick={() => setExportBgMode("studio")}
                  className={`py-1 px-2.5 rounded-md text-[11px] transition-colors cursor-pointer ${
                    exportBgMode === "studio"
                      ? "bg-text-primary text-canvas font-semibold"
                      : "text-text-muted hover:text-text-primary font-medium"
                  }`}
                >
                  Studio
                </button>
                <button
                  type="button"
                  onClick={() => setExportBgMode("transparent")}
                  className={`py-1 px-2.5 rounded-md text-[11px] transition-colors cursor-pointer ${
                    exportBgMode === "transparent"
                      ? "bg-text-primary text-canvas font-semibold"
                      : "text-text-muted hover:text-text-primary font-medium"
                  }`}
                >
                  Transparan
                </button>
              </div>
            </div>

            {/* Angle Preset Capture Buttons */}
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => void handleExportFrontPNG("front-view")}
                disabled={isExportingImage}
                className="py-2 px-2 rounded-xl bg-surface border border-border-subtle hover:border-text-primary/40 text-xs font-medium text-text-primary transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 active:scale-[0.98] cursor-pointer"
              >
                <span>Depan</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportBackPNG("back-view")}
                disabled={isExportingImage}
                className="py-2 px-2 rounded-xl bg-surface border border-border-subtle hover:border-text-primary/40 text-xs font-medium text-text-primary transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 active:scale-[0.98] cursor-pointer"
              >
                <span>Belakang</span>
              </button>
            </div>

            {/* Direct Download & Share Card Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleExportCurrentPNG("current-view")}
                disabled={isExportingImage}
                className="py-2.5 px-3 rounded-xl bg-text-primary hover:opacity-90 text-canvas font-semibold text-xs transition-opacity active:scale-[0.98] flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Download size={13} />
                <span>{isExportingImage ? "Merender…" : "Unduh PNG"}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleShareMockup()}
                disabled={isSharing}
                className="py-2.5 px-3 rounded-xl bg-surface border border-border-subtle hover:border-text-primary/40 text-text-primary font-semibold text-xs transition-colors active:scale-[0.98] flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Share2 size={13} />
                <span>{isSharing ? "Menyiapkan…" : "Kartu 4:5"}</span>
              </button>
            </div>
          </div>

          {/* Quick Turntable Video Section */}
          <div className="p-3.5 rounded-2xl bg-surface/60 border border-border-subtle/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-text-primary flex items-center gap-1.5">
                <Video size={13} className="text-text-secondary" />
                <span>Video Putar 360°</span>
              </span>
            </div>

            {/* Format Choice */}
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "mp4", label: "MP4", hint: "Reels" },
                  { id: "webm", label: "WebM", hint: "Web" },
                  { id: "gif", label: "GIF", hint: "Stiker" },
                ] as Array<{ id: Export360Format; label: string; hint: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setExport360Format(f.id)}
                  disabled={isRecording360}
                  className={`py-1.5 px-1 rounded-lg border text-center transition-colors disabled:opacity-50 cursor-pointer ${
                    export360Format === f.id
                      ? "bg-text-primary border-text-primary text-canvas font-semibold"
                      : "bg-surface/60 border-border-subtle text-text-muted hover:text-text-primary"
                  }`}
                >
                  <span className="block text-[11px] leading-tight">{f.label}</span>
                  <span className="block text-[9.5px] opacity-70 leading-tight">{f.hint}</span>
                </button>
              ))}
            </div>

            {/* Video Record Button with Live Progress */}
            <button
              type="button"
              onClick={handleExport360Video}
              disabled={isRecording360}
              className="w-full py-2 px-4 rounded-xl bg-surface border border-border-subtle hover:border-text-primary/40 text-text-primary font-semibold text-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-60 active:scale-[0.98] cursor-pointer"
            >
              <Video size={14} className={isRecording360 ? "animate-spin" : "text-text-secondary"} />
              <span>
                {isRecording360
                  ? `Merekam 360° (${recordingProgress}%)...`
                  : `Rekam Video 360° ${export360Format.toUpperCase()}`}
              </span>
            </button>
            {isRecording360 && (
              <div className="w-full bg-surface rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-text-primary h-full transition-all duration-150 rounded-full"
                  style={{ width: `${recordingProgress}%` }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* SUBMODE: DESAIN TERSIMPAN                                */}
      {/* ======================================================== */}
      {!isExportActive && (
        <>
          {!session ? (
            <div className="p-6 rounded-2xl bg-surface/60 border border-border-subtle text-center space-y-3.5 my-2">
              <div className="w-11 h-11 mx-auto rounded-full bg-surface border border-border-subtle flex items-center justify-center text-text-secondary">
                <Lock size={19} />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-text-primary">
                  Masuk untuk Menyimpan Desain
                </h4>
                <p className="text-xs text-text-muted leading-relaxed max-w-xs mx-auto">
                  Simpan konfigurasi sablon Anda ke akun agar bisa dibuka kembali kapan saja.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAuthOpen(true)}
                className="w-full py-2.5 px-4 rounded-xl bg-text-primary hover:opacity-90 text-canvas font-semibold text-xs transition-opacity active:scale-[0.98] cursor-pointer"
              >
                Masuk / Daftar
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Save Current Design Box */}
              <div className="p-3.5 rounded-2xl bg-surface/60 border border-border-subtle space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-text-primary">
                    Simpan Desain Saat Ini
                  </span>
                  <span className="text-[11px] text-text-muted tabular-nums">
                    {savedDesigns.length}/20 tersimpan
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={designTitleInput}
                    onChange={(e) => setDesignTitleInput(e.target.value)}
                    placeholder="Nama desain"
                    maxLength={60}
                    className="flex-1 px-3 py-2 rounded-xl bg-canvas border border-border-subtle text-xs text-text-primary focus:outline-none focus:border-text-primary focus-visible:ring-2 focus-visible:ring-brand-accent/35"
                  />
                  <button
                    type="button"
                    onClick={handleSaveDesign}
                    className="px-4 py-2 rounded-xl bg-text-primary text-canvas font-semibold text-xs hover:opacity-90 transition-opacity flex items-center gap-1.5 active:scale-95 cursor-pointer"
                  >
                    <Bookmark size={13} />
                    <span>Simpan</span>
                  </button>
                </div>
                {enhancementMessage && (
                  <div role="status" className="p-2.5 rounded-xl bg-surface border border-border-subtle text-text-primary text-[11px]">
                    {enhancementMessage}
                  </div>
                )}
              </div>

              {/* Saved Designs List */}
              <div className="space-y-2">
                <span className="text-xs text-text-muted block font-medium">
                  Koleksi Desain ({savedDesigns.length})
                </span>
                {savedDesigns.length > 0 ? (
                  savedDesigns.map((d) => (
                    <div
                      key={d.id}
                      className="p-3 rounded-xl bg-surface/70 border border-border-subtle flex items-center justify-between gap-3 hover:border-text-primary/30 transition-colors group"
                    >
                      <div className="flex items-center space-x-3 overflow-hidden min-w-0">
                        {d.previewUrl ? (
                          <img
                            src={d.previewUrl}
                            alt={d.title}
                            className="w-11 h-11 rounded-lg object-contain bg-canvas/80 border border-border-subtle shrink-0"
                          />
                        ) : (
                          <div
                            className="w-11 h-11 rounded-lg border border-border-subtle flex items-center justify-center shrink-0"
                            style={{ backgroundColor: d.colorHex }}
                          >
                            <Shirt size={18} className="text-white/80" />
                          </div>
                        )}
                        <div className="overflow-hidden min-w-0">
                          <span className="block text-xs font-semibold text-text-primary truncate">
                            {d.title}
                          </span>
                          <span className="block text-[11px] text-text-muted truncate">
                            {d.apparel} · {d.size} · {d.decals.length} sablon
                          </span>
                          <span className="block text-[10px] text-text-muted/80">
                            {d.savedAt}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center space-x-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => loadSavedDesign(d.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-surface border border-border-subtle text-[11px] font-semibold text-text-primary hover:bg-text-primary hover:text-canvas transition-colors cursor-pointer"
                          title="Muat ke Studio 3D"
                        >
                          Muat
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateSavedDesign(d.id)}
                          className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface transition-colors cursor-pointer"
                          title="Duplikat Desain"
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSavedDesign(d.id)}
                          className="p-1.5 rounded-lg text-text-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Hapus Desain"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-6 text-center rounded-xl border border-dashed border-border-subtle text-text-muted text-xs">
                    Belum ada desain tersimpan. Kustomisasi mockup Anda lalu tekan Simpan di atas.
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
