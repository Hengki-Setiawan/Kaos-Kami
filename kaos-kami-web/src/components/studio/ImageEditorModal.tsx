"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  X,
  RotateCcw,
  SlidersHorizontal,
  Crop,
  Palette,
  RotateCw,
  FlipHorizontal,
  Undo2,
  Scissors,
  Loader2,
  Sparkles,
} from "lucide-react";
import { removeSolidBackground, upscaleImageForDtf, vectorizeLogoToDtfPng } from "@/lib/enhancers/removeSolidBackground";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useDeviceTier } from "@/hooks/useDeviceTier";
import { BottomSheet } from "@/components/ui/BottomSheet";
import {
  DEFAULT_EDIT_JOB,
  SABLON_PRESETS,
  applyImageEdits,
  evaluateEditedQuality,
  getOriginalMasterDataUrl,
  hasOriginalMaster,
  setMasterDataUrl,
  setOriginalMasterDataUrl,
  type AdjustParams,
  type CropState,
  type EditJob,
  type SablonPresetId,
  type EditedQuality,
} from "@/lib/imageEditPipeline";

export interface ImageEditorModalProps {
  decalId: string;
  /** URL sumber edit — idealnya MASTER (resolusi penuh), bukan preview 1200px. */
  sourceUrl: string;
  decalName: string;
  printWidthCm?: number;
  printHeightCm?: number;
  onClose: () => void;
  onSaved?: (info: { dataUrl: string; quality: EditedQuality }) => void;
}

type EditorTab = "sesuaikan" | "potong" | "efek" | "hapus_latar";

const HISTORY_LIMIT = 10;

function cloneJob(j: EditJob): EditJob {
  return {
    ...j,
    adjust: { ...j.adjust },
    crop: j.crop ? { ...j.crop } : null,
  };
}

/* ---------- Komponen baris slider (Bahasa Indonesia) ---------- */

function SliderRow(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[11px] font-sans text-slate-600 dark:text-slate-300">
        <span className="font-semibold">{props.label}</span>
        <span className="text-slate-900 dark:text-white font-bold font-mono text-[11px] tabular-nums">{props.display}</span>
      </div>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(parseFloat(e.target.value))}
        className="w-full accent-brand-accent cursor-pointer h-1.5"
      />
    </div>
  );
}

/* ---------- Modal / bottom-sheet ---------- */

export const ImageEditorModal: React.FC<ImageEditorModalProps> = ({
  decalId,
  sourceUrl,
  decalName,
  printWidthCm,
  printHeightCm,
  onClose,
  onSaved,
}) => {
  const updateDecal = useConfiguratorStore((s) => s.updateDecal);
  const { isMobile } = useDeviceTier();

  const [tab, setTab] = useState<EditorTab>("sesuaikan");
  const [jobState, setJobState] = useState<EditJob>(() => cloneJob(DEFAULT_EDIT_JOB));
  const [historyState, setHistoryState] = useState<EditJob[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string>(sourceUrl);
  const [isPreviewBusy, setIsPreviewBusy] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [pesan, setPesan] = useState<string | null>(null);
  const [previewBg, setPreviewBg] = useState<"dark" | "light" | "checker">("checker");
  const [bgTarget, setBgTarget] = useState<"white" | "black">("white");
  const [bgTolerance, setBgTolerance] = useState<number>(32);
  const [dtfHardAlpha, setDtfHardAlpha] = useState<boolean>(true);
  const [isRemovingBg, setIsRemovingBg] = useState<boolean>(false);
  const [isUpscaling, setIsUpscaling] = useState<boolean>(false);
  const [isVectorizing, setIsVectorizing] = useState<boolean>(false);
  const lastPushAt = useRef(0);
  const previewToken = useRef(0);
  // Mirror ref: updater setState wajib murni (StrictMode memanggilnya 2x) —
  // semua push history lewat ref agar tak ada setState di dalam updater.
  const jobRef = useRef<EditJob>(jobState);
  const historyRef = useRef<EditJob[]>(historyState);
  const job = jobState;
  const history = historyState;

  const pushHistory = (snapshot: EditJob) => {
    const next = [...historyRef.current.slice(-(HISTORY_LIMIT - 1)), cloneJob(snapshot)];
    historyRef.current = next;
    setHistoryState(next);
  };

  const applyJob = (next: EditJob) => {
    jobRef.current = next;
    setJobState(next);
  };

  const showPesan = useCallback((text: string, ms = 4000) => {
    setPesan(text);
    window.setTimeout(() => setPesan(null), ms);
  }, []);

  /** Commit job baru; snapshot ringan (time-guard) agar drag slider tak penuhi stack. */
  const commit = (
    next: EditJob,
    snapshot: "auto" | "force" | "skip" = "auto",
  ) => {
    if (snapshot !== "skip") {
      const now = Date.now();
      if (snapshot === "force" || now - lastPushAt.current > 600) {
        lastPushAt.current = now;
        pushHistory(jobRef.current);
      }
    }
    applyJob(next);
  };

  const patchAdjust = (partial: Partial<AdjustParams>) => {
    const now = Date.now();
    if (now - lastPushAt.current > 600) {
      lastPushAt.current = now;
      pushHistory(jobRef.current);
    }
    applyJob({ ...jobRef.current, adjust: { ...jobRef.current.adjust, ...partial } });
  };

  const handleUndo = () => {
    const h = historyRef.current;
    if (h.length === 0) return;
    const prev = cloneJob(h[h.length - 1]!);
    const next = h.slice(0, -1);
    historyRef.current = next;
    setHistoryState(next);
    applyJob(prev);
  };

  const handleReset = () => {
    commit(cloneJob(DEFAULT_EDIT_JOB), "force");
    showPesan("Semua pengaturan dikembalikan ke gambar asli.");
  };

  // Basis edit = prop sourceUrl (master resolusi penuh).
  const editBaseRef = useRef<string>(sourceUrl);
  useEffect(() => {
    editBaseRef.current = sourceUrl;
  }, [sourceUrl]);

  // M3.3 — Original tak tersentuh: simpan master awal SEKALI (first-write-wins)
  // agar "Kembalikan asli" selalu bisa pulihkan file upload awal walau user
  // sudah BG/sharp/edit berkali-kali. Best-effort, tak gagalkan buka modal.
  useEffect(() => {
    try {
      if (sourceUrl && sourceUrl.startsWith("data:image")) {
        setOriginalMasterDataUrl(decalId, sourceUrl);
      } else if (sourceUrl) {
        // Master https pun disimpan (restore tetap bisa tanpa re-upload).
        try { setOriginalMasterDataUrl(decalId, sourceUrl); } catch {}
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decalId]);
  const [hasOriginal, setHasOriginal] = useState<boolean>(() => {
    try { return hasOriginalMaster(decalId); } catch { return false; }
  });
  useEffect(() => {
    try { setHasOriginal(hasOriginalMaster(decalId)); } catch {}
  }, [decalId, previewUrl]);

  const handleRestoreOriginal = useCallback(() => {
    try {
      const orig = getOriginalMasterDataUrl(decalId);
      if (!orig) {
        showPesan("Original belum tersimpan untuk decal ini.");
        return;
      }
      pushHistory(jobRef.current);
      editBaseRef.current = orig;
      applyJob(cloneJob(DEFAULT_EDIT_JOB));
      // Simpan langsung ke kaos + master agar 3D/produksi sinkron.
      void (async () => {
        try {
          updateDecal(decalId, { url: orig });
          setMasterDataUrl(decalId, orig);
          try {
            const { getImageSize: _sz } = await import("@/lib/imageEditPipeline");
            const s = await _sz(orig);
            updateDecal(decalId, { printPx: { w: s.w, h: s.h } });
          } catch {}
          showPesan("Dikembalikan ke file asli upload awal.");
          setHasOriginal(true);
        } catch (e: any) {
          showPesan(`Gagal kembalikan: ${e?.message ?? e}`);
        }
      })();
    } catch (e: any) {
      showPesan(`Gagal kembalikan: ${e?.message ?? e}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decalId]);

  // ESC menutup (desktop; BottomSheet HP sudah punya ESC sendiri).
  useEffect(() => {
    if (isMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isMobile, onClose]);

  const handleRotate90 = () => {
    pushHistory(jobRef.current);
    let next = jobRef.current.rotateDeg + 90;
    if (next > 180) next -= 360;
    applyJob({ ...jobRef.current, rotateDeg: next });
  };

  const handleFlipX = () => {
    pushHistory(jobRef.current);
    applyJob({ ...jobRef.current, flipX: !jobRef.current.flipX });
  };

  const handleClearCrop = () => {
    pushHistory(jobRef.current);
    applyJob({ ...jobRef.current, crop: null });
  };

  const patchCrop = (partial: Partial<CropState>) => {
    const base: CropState = jobRef.current.crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const next: CropState = {
      x: Math.min(0.9, Math.max(0, partial.x ?? base.x)),
      y: Math.min(0.9, Math.max(0, partial.y ?? base.y)),
      w: Math.min(1, Math.max(0.05, partial.w ?? base.w)),
      h: Math.min(1, Math.max(0.05, partial.h ?? base.h)),
    };
    if (next.x + next.w > 1) next.w = 1 - next.x;
    if (next.y + next.h > 1) next.h = 1 - next.y;
    applyJob({ ...jobRef.current, crop: next });
  };

  const handlePreset = (id: SablonPresetId) => {
    commit({ ...jobRef.current, preset: id }, "force");
    const found = SABLON_PRESETS.find((p) => p.id === id);
    if (found && id !== "none") showPesan(`Efek "${found.nama}" diterapkan di pratinjau. Klik Simpan untuk pakai.`);
  };

  const handleApplyBgRemoval = async () => {
    if (isRemovingBg) return;
    setIsRemovingBg(true);
    try {
      try { setOriginalMasterDataUrl(decalId, editBaseRef.current); } catch {}
      const resDataUrl = await removeSolidBackground(editBaseRef.current, bgTarget, bgTolerance, {
        dtfHardAlpha,
      });
      editBaseRef.current = resDataUrl;
      setMasterDataUrl(decalId, resDataUrl);
      try {
        const { getImageSize } = await import("@/lib/imageEditPipeline");
        const sz = await getImageSize(resDataUrl);
        updateDecal(decalId, { url: resDataUrl, printPx: { w: sz.w, h: sz.h } });
      } catch {
        updateDecal(decalId, { url: resDataUrl });
      }
      // Re-render preview with current job adjustments on top of the transparent image
      const previewOut = await applyImageEdits(resDataUrl, jobRef.current).catch(() => resDataUrl);
      setPreviewUrl(previewOut);
      setHasOriginal(true);
      showPesan(`Latar ${bgTarget === "white" ? "putih" : "hitam"} berhasil dihapus.`, 3500);
    } catch (err: any) {
      showPesan(`Gagal menghapus latar: ${err?.message ?? "kesalahan tidak diketahui"}`, 5000);
    } finally {
      setIsRemovingBg(false);
    }
  };

  const handleVectorizeDtf = async () => {
    if (isVectorizing) return;
    setIsVectorizing(true);
    try {
      try { setOriginalMasterDataUrl(decalId, editBaseRef.current); } catch {}
      const { pngDataUrl } = await vectorizeLogoToDtfPng(editBaseRef.current, 8, 2400);
      editBaseRef.current = pngDataUrl;
      setMasterDataUrl(decalId, pngDataUrl);
      try {
        const { getImageSize } = await import("@/lib/imageEditPipeline");
        const sz = await getImageSize(pngDataUrl);
        updateDecal(decalId, { url: pngDataUrl, printPx: { w: sz.w, h: sz.h } });
      } catch {
        updateDecal(decalId, { url: pngDataUrl });
      }
      const previewOut = await applyImageEdits(pngDataUrl, jobRef.current).catch(() => pngDataUrl);
      setPreviewUrl(previewOut);
      setHasOriginal(true);
      showPesan("Logo berhasil divektorisasi tajam (2400px / 300 DPI DTF).", 3500);
    } catch (err: any) {
      showPesan(`Gagal vektorisasi logo: ${err?.message ?? "kesalahan tidak diketahui"}`, 5000);
    } finally {
      setIsVectorizing(false);
    }
  };

  const handleUpscaleDtf = async () => {
    if (isUpscaling) return;
    setIsUpscaling(true);
    try {
      try { setOriginalMasterDataUrl(decalId, editBaseRef.current); } catch {}
      const hdUrl = await upscaleImageForDtf(editBaseRef.current, 2);
      editBaseRef.current = hdUrl;
      setMasterDataUrl(decalId, hdUrl);
      try {
        const { getImageSize } = await import("@/lib/imageEditPipeline");
        const sz = await getImageSize(hdUrl);
        updateDecal(decalId, { url: hdUrl, printPx: { w: sz.w, h: sz.h } });
      } catch {
        updateDecal(decalId, { url: hdUrl });
      }
      const previewOut = await applyImageEdits(hdUrl, jobRef.current).catch(() => hdUrl);
      setPreviewUrl(previewOut);
      setHasOriginal(true);
      showPesan("Resolusi gambar berhasil ditingkatkan 2x (HD DTF).", 3500);
    } catch (err: any) {
      showPesan(`Gagal upscale gambar: ${err?.message ?? "kesalahan tidak diketahui"}`, 5000);
    } finally {
      setIsUpscaling(false);
    }
  };

  // Preview live (debounce ~90ms, target <100ms per spek F1) dari basis aktif.
  useEffect(() => {
    const base = editBaseRef.current;
    const token = ++previewToken.current;
    setIsPreviewBusy(true);
    const t = window.setTimeout(() => {
      void applyImageEdits(base, job)
        .then((url) => {
          if (previewToken.current === token) setPreviewUrl(url);
        })
        .catch(() => {
          if (previewToken.current === token) setPreviewUrl(base);
        })
        .finally(() => {
          if (previewToken.current === token) setIsPreviewBusy(false);
        });
    }, 90);
    return () => window.clearTimeout(t);
    // `sourceUrl` ikut deps agar ganti decal me-render ulang pratinjau.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job, sourceUrl]);

  // F5 — Simpan: render final dari piksel BARU → updateDecal → master → DPI re-check.
  // M3.3: BG/sharp/edit tulis MASTER PENUH (EDIT_MAX_SIDE=3000 = batas master,
  // tanpa cap 1600/2400 diam-diam). Bila sumber >3000 (import besar), hasil
  // di-cap + badge "master turun resolusi" tampil via pesan (jujur).
  const handleSave = useCallback(async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      // Pastikan original tersimpan SEBELUM timpa (first-write-wins aman).
      try { setOriginalMasterDataUrl(decalId, editBaseRef.current); } catch {}
      const finalUrl = await applyImageEdits(editBaseRef.current, job);
      updateDecal(decalId, { url: finalUrl });
      setMasterDataUrl(decalId, finalUrl);
      try {
        const srcSz = await (await import("@/lib/imageEditPipeline")).getImageSize(editBaseRef.current).catch(() => null);
        const outSz = await (await import("@/lib/imageEditPipeline")).getImageSize(finalUrl).catch(() => null);
        if (srcSz && outSz && Math.max(srcSz.w, srcSz.h) > 3000 && Math.max(outSz.w, outSz.h) <= 3000) {
          showPesan("Master turun resolusi ke 3000px (cap aman HP) — file asli tetap di tombol Kembalikan asli.", 6000);
        }
      } catch {}
      let quality: EditedQuality | null = null;
      try {
        quality = await evaluateEditedQuality(
          finalUrl,
          printWidthCm && printWidthCm > 0 ? printWidthCm : 21,
          printHeightCm && printHeightCm > 0 ? printHeightCm : undefined
        );
      } catch {
        quality = null;
      }
      if (quality) {
        onSaved?.({ dataUrl: finalUrl, quality });
      } else {
        onSaved?.({
          dataUrl: finalUrl,
          quality: {
            dpi: 0,
            tier: "GOOD",
            badgeLabel: "Tersimpan — badge DPI menyusul",
            badgeColor: "",
            recommendation: "",
            pxW: 0,
            pxH: 0,
          },
        });
      }
      onClose();
    } catch (err: any) {
      showPesan(`Gagal menyimpan: ${err?.message ?? "kesalahan tak dikenal"}`, 5000);
    } finally {
      setIsSaving(false);
    }
  }, [decalId, isSaving, job, onClose, onSaved, printHeightCm, printWidthCm, showPesan, updateDecal]);

  const a = job.adjust;
  const crop = job.crop;

  const content = (
    <div className="space-y-3.5 font-sans text-xs text-slate-800 dark:text-slate-100">
      {/* Pratinjau Gambar + Pilihan Latar Pratinjau */}
      <div className="space-y-1.5">
        <div
          className={`rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 flex items-center justify-center min-h-[150px] max-h-[200px] p-3 relative shadow-inner transition-colors ${
            previewBg === "dark"
              ? "bg-neutral-950"
              : previewBg === "light"
              ? "bg-slate-100"
              : "bg-slate-200 dark:bg-neutral-900"
          }`}
          style={
            previewBg === "checker"
              ? {
                  backgroundImage:
                    "linear-gradient(45deg, rgba(148,163,184,0.22) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.22) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.22) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.22) 75%)",
                  backgroundSize: "16px 16px",
                  backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
                }
              : undefined
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt={`Pratinjau edit ${decalName}`}
            className="max-h-[172px] w-auto object-contain select-none drop-shadow-sm"
          />
          {isPreviewBusy && (
            <div className="absolute inset-0 bg-black/45 backdrop-blur-[1px] flex items-center justify-center text-[11px] text-white font-semibold">
              Merender pratinjau…
            </div>
          )}
        </div>
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Latar Pratinjau
          </span>
          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
            {(
              [
                { id: "checker", label: "Transparan" },
                { id: "light", label: "Terang" },
                { id: "dark", label: "Gelap" },
              ] as const
            ).map((bg) => (
              <button
                key={bg.id}
                type="button"
                onClick={() => setPreviewBg(bg.id)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                  previewBg === bg.id
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                {bg.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tab Navigasi */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10" role="tablist" aria-label="Mode edit gambar">
        {(
          [
            { id: "sesuaikan", label: "Sesuaikan", icon: SlidersHorizontal },
            { id: "potong", label: "Potong", icon: Crop },
            { id: "efek", label: "Efek", icon: Palette },
            { id: "hapus_latar", label: "Hapus Latar", icon: Scissors },
          ] as Array<{ id: EditorTab; label: string; icon: any }>
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center justify-center gap-1 py-2 px-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                tab === t.id
                  ? "bg-brand-accent text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10"
              }`}
            >
              <Icon size={12} className="shrink-0" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* F1 — Sesuaikan */}
      {tab === "sesuaikan" && (
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
            <SliderRow label="Kecerahan" value={a.brightness} min={-1} max={1} step={0.01}
              display={Math.round(a.brightness * 100).toString()} onChange={(v) => patchAdjust({ brightness: v })} />
            <SliderRow label="Kontras" value={a.contrast} min={-1} max={1} step={0.01}
              display={Math.round(a.contrast * 100).toString()} onChange={(v) => patchAdjust({ contrast: v })} />
            <SliderRow label="Saturasi" value={a.saturation} min={-1} max={1} step={0.01}
              display={Math.round(a.saturation * 100).toString()} onChange={(v) => patchAdjust({ saturation: v })} />
            <SliderRow label="Vibrance" value={a.vibrance} min={-1} max={1} step={0.01}
              display={Math.round(a.vibrance * 100).toString()} onChange={(v) => patchAdjust({ vibrance: v })} />
            <SliderRow label="Hue Warna" value={a.hue} min={-180} max={180} step={1}
              display={`${Math.round(a.hue)}°`} onChange={(v) => patchAdjust({ hue: v })} />
            <SliderRow label="Gamma" value={a.gamma} min={0.2} max={3} step={0.01}
              display={a.gamma.toFixed(2)} onChange={(v) => patchAdjust({ gamma: v })} />
            <SliderRow label="Blur" value={a.blur} min={0} max={5} step={0.1}
              display={`${a.blur.toFixed(1)}px`} onChange={(v) => patchAdjust({ blur: v })} />
            <SliderRow label="Ketajaman" value={a.sharpen} min={0} max={1} step={0.01}
              display={`${Math.round(a.sharpen * 100)}%`} onChange={(v) => patchAdjust({ sharpen: v })} />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => patchAdjust({ grayscale: !a.grayscale })}
              className={`py-2 px-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                a.grayscale
                  ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white"
                  : "bg-white dark:bg-white/5 border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
              }`}
            >
              {a.grayscale ? "Grayscale (Aktif)" : "Grayscale"}
            </button>
            <button
              type="button"
              onClick={() => patchAdjust({ sepia: !a.sepia })}
              className={`py-2 px-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                a.sepia
                  ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white"
                  : "bg-white dark:bg-white/5 border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
              }`}
            >
              {a.sepia ? "Sepia (Aktif)" : "Sepia"}
            </button>
          </div>
        </div>
      )}

      {/* F2 — Potong & Putar */}
      {tab === "potong" && (
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleRotate90}
              className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:border-brand-accent transition-colors cursor-pointer"
            >
              <RotateCw size={13} />
              <span>Putar 90°</span>
            </button>
            <button
              type="button"
              onClick={handleFlipX}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                job.flipX
                  ? "bg-brand-accent/15 border-brand-accent text-brand-accent"
                  : "bg-white dark:bg-white/5 border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:border-brand-accent"
              }`}
            >
              <FlipHorizontal size={13} />
              <span>{job.flipX ? "Balik Aktif" : "Balik Horizontal"}</span>
            </button>
          </div>
          <p className="text-[11px] font-sans text-slate-500 dark:text-slate-400 leading-relaxed">
            Balik horizontal untuk teks sablon agar terbaca benar. Putaran tersimpan permanen di gambar master.
          </p>
          <SliderRow label="Putar Bebas" value={job.rotateDeg} min={-180} max={180} step={1}
            display={`${Math.round(job.rotateDeg)}°`}
            onChange={(v) => commit({ ...job, rotateDeg: v })} />
          <div className="pt-1 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs font-sans text-slate-800 dark:text-slate-200">Bingkai Potong (% Gambar)</span>
              {crop && (
                <button type="button" onClick={handleClearCrop} className="text-xs text-brand-accent hover:underline font-semibold cursor-pointer">
                  Hapus Potong
                </button>
              )}
            </div>
            {!crop ? (
              <button
                type="button"
                onClick={() => patchCrop({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 })}
                className="w-full py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-white/20 text-slate-600 dark:text-slate-300 text-xs font-semibold hover:border-brand-accent hover:text-brand-accent transition-colors cursor-pointer"
              >
                + Mulai Potong (80% Area Tengah)
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <SliderRow label="Kiri %" value={Math.round(crop.x * 100)} min={0} max={90} step={1}
                  display={`${Math.round(crop.x * 100)}%`} onChange={(v) => patchCrop({ x: v / 100 })} />
                <SliderRow label="Atas %" value={Math.round(crop.y * 100)} min={0} max={90} step={1}
                  display={`${Math.round(crop.y * 100)}%`} onChange={(v) => patchCrop({ y: v / 100 })} />
                <SliderRow label="Lebar %" value={Math.round(crop.w * 100)} min={5} max={100} step={1}
                  display={`${Math.round(crop.w * 100)}%`} onChange={(v) => patchCrop({ w: v / 100 })} />
                <SliderRow label="Tinggi %" value={Math.round(crop.h * 100)} min={5} max={100} step={1}
                  display={`${Math.round(crop.h * 100)}%`} onChange={(v) => patchCrop({ h: v / 100 })} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* F4 — Efek Sablon */}
      {tab === "efek" && (
        <div className="space-y-1.5">
          {SABLON_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handlePreset(p.id)}
              className={`w-full p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                job.preset === p.id
                  ? "bg-brand-accent/12 border-brand-accent shadow-sm"
                  : "bg-slate-50 dark:bg-white/[0.04] border-slate-200 dark:border-white/10 hover:border-brand-accent/50"
              }`}
            >
              <span className={`block text-xs font-semibold ${job.preset === p.id ? "text-brand-accent font-bold" : "text-slate-900 dark:text-white"}`}>
                {job.preset === p.id ? "• " : ""}{p.nama}
              </span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{p.deskripsi}</span>
            </button>
          ))}
        </div>
      )}

      {/* Hapus Latar Belakang */}
      {tab === "hapus_latar" && (
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-3">
          <div className="space-y-1">
            <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
              Target Latar Belakang
            </span>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Hapus latar putih atau hitam pekat secara otomatis agar hasil sablon DTF bersih tanpa kotak latar.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setBgTarget("white")}
              aria-pressed={bgTarget === "white"}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                bgTarget === "white"
                  ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white shadow-xs"
                  : "bg-white dark:bg-white/5 border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:border-brand-accent/50"
              }`}
            >
              <span className="w-3.5 h-3.5 rounded-full bg-white border border-slate-300 shrink-0" />
              <span>Latar Putih</span>
            </button>
            <button
              type="button"
              onClick={() => setBgTarget("black")}
              aria-pressed={bgTarget === "black"}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                bgTarget === "black"
                  ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white shadow-xs"
                  : "bg-white dark:bg-white/5 border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:border-brand-accent/50"
              }`}
            >
              <span className="w-3.5 h-3.5 rounded-full bg-neutral-900 border border-neutral-600 shrink-0" />
              <span>Latar Hitam</span>
            </button>
          </div>
          <SliderRow
            label="Toleransi Warna"
            value={bgTolerance}
            min={5}
            max={80}
            step={1}
            display={`${bgTolerance}`}
            onChange={(v) => setBgTolerance(v)}
          />
          <label className="flex items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer select-none">
            <span>Anti-Halo Putih DTF (Tepi Tajam)</span>
            <input
              type="checkbox"
              checked={dtfHardAlpha}
              onChange={(e) => setDtfHardAlpha(e.target.checked)}
              className="accent-brand-accent h-3.5 w-3.5"
            />
          </label>
          <button
            type="button"
            disabled={isRemovingBg}
            onClick={() => void handleApplyBgRemoval()}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-brand-accent text-white text-xs font-semibold hover:opacity-90 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer shadow-sm"
          >
            {isRemovingBg ? <Loader2 size={14} className="animate-spin" /> : <Scissors size={14} />}
            <span>{isRemovingBg ? "Menghapus Latar…" : "Terapkan Hapus Latar"}</span>
          </button>
          <button
            type="button"
            disabled={isUpscaling}
            onClick={() => void handleUpscaleDtf()}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl border border-brand-accent/40 bg-brand-accent/10 text-brand-accent text-xs font-semibold hover:bg-brand-accent/15 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer"
          >
            {isUpscaling ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            <span>{isUpscaling ? "Meningkatkan HD…" : "Perjelas HD 2× (300 DPI DTF)"}</span>
          </button>
          <button
            type="button"
            disabled={isVectorizing}
            onClick={() => void handleVectorizeDtf()}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/15 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer"
          >
            {isVectorizing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            <span>{isVectorizing ? "Memvektorisasi…" : "Vektorisasi Logo SVG (Tajam 300 DPI)"}</span>
          </button>
        </div>
      )}

      {pesan && (
        <div className="p-2.5 rounded-xl bg-brand-accent/15 border border-brand-accent/30 text-brand-accent text-xs font-medium">
          {pesan}
        </div>
      )}

      {/* Kembalikan Asli */}
      {hasOriginal && (
        <button
          type="button"
          onClick={handleRestoreOriginal}
          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/15 transition-colors cursor-pointer"
          title="Pulihkan file upload awal (batalkan semua edit)"
        >
          <RotateCcw size={13} />
          <span>Kembalikan ke File Asli</span>
        </button>
      )}

      {/* Footer Aksi */}
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={handleUndo}
          disabled={history.length === 0}
          title={`Urungkan (${history.length}/10)`}
          className="flex items-center gap-1 py-2 px-3 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 text-xs font-semibold disabled:opacity-40 hover:border-brand-accent transition-colors cursor-pointer"
        >
          <Undo2 size={13} />
          <span>{history.length}/10</span>
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="py-2 px-3 rounded-xl bg-surface border border-border-subtle text-text-primary text-xs font-semibold hover:border-brand-accent transition-[color,background-color,border-color,opacity,transform,box-shadow] cursor-pointer"
        >
          Reset
        </button>
        <button
          type="button"
          onClick={onClose}
          className="flex-1 py-2 px-3 rounded-xl bg-surface border border-border-subtle text-text-muted text-xs font-semibold hover:text-text-primary transition-[color,background-color,border-color,opacity,transform,box-shadow] cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={isSaving}
          className="flex-[2] py-2 px-4 rounded-xl bg-brand-accent text-canvas text-xs font-bold disabled:opacity-50 hover:brightness-110 active:scale-95 transition-[color,background-color,border-color,opacity,transform,box-shadow] cursor-pointer shadow-sm"
        >
          {isSaving ? "Menyimpan…" : "Simpan ke Mockup"}
        </button>
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <BottomSheet defaultSnap="full" onClose={onClose}>
        <div className="text-xs mb-2">
          <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-brand-accent/15 text-brand-accent">Edit Gambar</span>
          <h3 className="text-sm font-bold text-text-primary truncate mt-1">{decalName}</h3>
        </div>
        {content}
      </BottomSheet>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Edit gambar ${decalName}`}
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-md animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-3xl bg-white dark:bg-[#111318] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-white/15 shadow-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-slate-200 dark:border-white/10">
          <div className="min-w-0">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-brand-accent/15 text-brand-accent">
              Edit Gambar Sablon
            </span>
            <h3 className="text-sm sm:text-base font-sans font-bold text-slate-900 dark:text-white truncate mt-1">{decalName}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup editor gambar"
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors flex items-center justify-center cursor-pointer shadow-xs"
          >
            <X size={15} />
          </button>
        </div>
        {content}
      </div>
    </div>
  );
};
