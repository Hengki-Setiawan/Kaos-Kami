"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  Sun,
  Moon,
  Maximize2,
  Minimize2,
  CircleHelp,
  ShieldCheck,
  User as UserIcon,
  FlaskConical,
  Download,
  Printer,
  CheckCircle2,
  MoreHorizontal,
  Camera,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { AuthModal } from "@/components/ui/AuthModal";
import { ClothLabModal } from "@/components/studio/ClothLabModal";
import { ExportStudioModal } from "@/components/studio/ExportStudioModal";
const ARViewerModal = dynamic(
  () => import("@/components/studio/ARViewerModal").then((m) => m.ARViewerModal),
  { ssr: false }
);
import { CanvasErrorBoundary } from "@/components/ui/JsonLd";
// P0 bundle: CanvasStage (three/fiber/drei) lazy client-only agar
// chunk 3D tak masuk bundle awal.
const CanvasStage = dynamic(
  () => import("@/components/3d/CanvasStage").then((m) => m.CanvasStage),
  {
    ssr: false,
    loading: () => (
      <div className="absolute inset-0 bg-canvas flex items-center justify-center pointer-events-none z-20">
        <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-surface/90 border border-border-subtle shadow-md text-xs font-sans font-semibold text-text-primary">
          <span className="w-3.5 h-3.5 rounded-full border-2 border-brand-accent border-t-transparent animate-spin" />
          <span>Menyiapkan Studio 3D…</span>
        </div>
      </div>
    ),
  }
);
import { StudioHUD } from "@/components/studio/StudioHUD";
import { CustomizerDrawer } from "@/components/ui/CustomizerDrawer";
import { CartDrawer } from "@/components/ui/CartDrawer";
import { StudioDesignLoader } from "@/components/studio/StudioDesignLoader";
import { StudioTour, openStudioTour } from "@/components/studio/StudioTour";
import { StudioPublishModal } from "@/components/studio/StudioPublishModal";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";
import { useWebglSupport } from "@/hooks/useWebglSupport";

export function StudioClient() {
  const {
    setViewMode,
    studioTheme,
    setStudioTheme,
    isHideWebsiteUI,
    toggleHideWebsiteUI,
    syncStatus,
    toggleClothLab,
    toggleExportModal,
    activeApparel,
    decals,
    selectedDecalId,
    isArModalOpen,
    setIsArModalOpen,
  } = useConfiguratorStore(
    useShallow((s) => ({
      setViewMode: s.setViewMode,
      studioTheme: s.studioTheme,
      setStudioTheme: s.setStudioTheme,
      isHideWebsiteUI: s.isHideWebsiteUI,
      toggleHideWebsiteUI: s.toggleHideWebsiteUI,
      syncStatus: s.syncStatus,
      toggleClothLab: s.toggleClothLab,
      toggleExportModal: s.toggleExportModal,
      activeApparel: s.activeApparel,
      decals: s.decals,
      selectedDecalId: s.selectedDecalId,
      isArModalOpen: s.isArModalOpen,
      setIsArModalOpen: s.setIsArModalOpen,
    }))
  );
  const webglSupported = useWebglSupport();
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isOverflowOpen, setIsOverflowOpen] = useState(false);
  const overflowRef = useRef<HTMLDivElement>(null);
  const [pesanGangSheet, setPesanGangSheet] = useState<string | null>(null);
  const [gangSheetError, setGangSheetError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOverflowOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (overflowRef.current && !overflowRef.current.contains(e.target as Node)) {
        setIsOverflowOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOverflowOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, [isOverflowOpen]);

  const { data: session } = useSession();
  const userRole = (session?.user as any)?.role || "CUSTOMER";
  const isAdmin =
    ["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"].includes(userRole) ||
    session?.user?.email === "hengkishadow@gmail.com" ||
    session?.user?.email === "admin@kaoskami.biz.id";

  useEffect(() => {
    setViewMode("studio");
  }, [setViewMode]);

  const searchParams = useSearchParams();
  const editCatalogId = searchParams.get("editCatalogId");
  const mode = searchParams.get("mode");
  const isGangsheetMode = mode === "gangsheet" || searchParams.get("from") === "gangsheet";

  // Simpan konfigurasi 3D ke Bank Desain Gang Sheet (Offline Vault)
  const handleSimpanKeGangSheetVault = () => {
    setGangSheetError(null);
    if (decals.length === 0) {
      setGangSheetError("Silakan unggah atau tambahkan gambar desain pada baju 3D terlebih dahulu.");
      setTimeout(() => setGangSheetError(null), 5000);
      return;
    }
    const targetDecal = decals.find((d) => d.id === selectedDecalId) || decals[0];
    if (!targetDecal) {
      setGangSheetError("Silakan unggah atau tambahkan gambar desain pada baju 3D terlebih dahulu.");
      setTimeout(() => setGangSheetError(null), 5000);
      return;
    }
    const defaultW = 28.0;
    const aspect = targetDecal.printPx ? targetDecal.printPx.w / targetDecal.printPx.h : 28.0 / 35.0;
    const defaultH = Math.max(2, Math.round((defaultW / aspect) * 10) / 10);

    const vaultItem = {
      id: `studio-${Date.now().toString(36)}`,
      title: targetDecal.name || `Desain 3D ${activeApparel.toUpperCase()}`,
      customerName: "Studio 3D Kustom",
      orderRef: "STUDIO-3D",
      imageUrl: targetDecal.url,
      widthCm: defaultW,
      heightCm: defaultH,
      aspectRatio: aspect,
      placementSide: targetDecal.targetSide === "back" ? "back" : targetDecal.targetSide.includes("sleeve") ? "sleeve" : "front",
      apparel: activeApparel,
      createdAt: new Date().toISOString(),
    };

    try {
      const STORAGE_VAULT_KEY = "kaoskami_offline_print_vault";
      const raw = localStorage.getItem(STORAGE_VAULT_KEY);
      const list = raw ? JSON.parse(raw) : [];
      const updated = [vaultItem, ...(Array.isArray(list) ? list : [])];
      localStorage.setItem(STORAGE_VAULT_KEY, JSON.stringify(updated));
      window.dispatchEvent(new Event("kaoskami_vault_updated"));
      setPesanGangSheet(`Desain '${vaultItem.title}' berhasil disimpan ke Bank Desain Gang Sheet (${defaultW} × ${defaultH} cm).`);
      setTimeout(() => setPesanGangSheet(null), 6000);
    } catch (e: any) {
      setGangSheetError(`Gagal menyimpan ke Bank Desain: ${e?.message || "Kesalahan penyimpanan lokal"}`);
      setTimeout(() => setGangSheetError(null), 5000);
    }
  };

  const isLight = studioTheme === "gallery";

  return (
    <main className="relative bg-canvas text-text-primary h-[100dvh] w-screen overflow-hidden select-none">
      {/* Toast Notifikasi Khusus Gang Sheet */}
      {(pesanGangSheet || gangSheetError) && (
        <div className="fixed top-18 inset-x-4 z-60 flex justify-center pointer-events-none">
          <div className="pointer-events-auto dialog-spring-in max-w-xl">
          {gangSheetError ? (
            <div
              role="alert"
              className="px-5 py-3 rounded-2xl bg-rose-600 text-white font-bold text-xs shadow-2xl flex items-center gap-3 border border-rose-500"
            >
              <span>{gangSheetError}</span>
            </div>
          ) : (
            <div className="px-5 py-3 rounded-2xl bg-amber-400 text-black font-black text-xs shadow-2xl flex items-center gap-3 border border-amber-500">
              <CheckCircle2 size={18} className="shrink-0" />
              <span>{pesanGangSheet}</span>
              <Link
                href="/admin/gang-sheet"
                className="ml-2 px-3 py-1 rounded-xl bg-black text-white hover:bg-neutral-800 font-bold text-[11px] transition-colors"
              >
                Buka Lembar Gang Sheet →
              </Link>
            </div>
          )}
          </div>
        </div>
      )}

      {/* Studio Top Navigation Bar: Pro-Tool Slim Header */}
      <header
        className={`fixed top-0 inset-x-0 w-full z-50 h-13 sm:h-14 backdrop-blur-2xl border-b transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-300 ${
          isLight
            ? "bg-white/88 border-border-subtle/70 text-text-primary"
            : "bg-[#0B0C10]/85 border-border-subtle/70 text-text-primary"
        } ${isHideWebsiteUI ? "opacity-0 pointer-events-none" : "opacity-100 pointer-events-auto"}`}
      >
        <div className="w-full h-full px-3 sm:px-5 flex items-center justify-between gap-2">
          {/* Left: Back, Brand & Inline Autosave */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {isGangsheetMode ? (
              <Link
                href="/admin/gang-sheet"
                className="flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-amber-500/15 border border-amber-500/50 text-amber-600 dark:text-amber-400 hover:bg-amber-500 hover:text-black transition-colors text-xs font-sans font-semibold active:scale-95 cursor-pointer shrink-0"
                title="Kembali ke Lembar Gang Sheet"
              >
                <ArrowLeft size={14} />
                <span>Gang Sheet</span>
              </Link>
            ) : editCatalogId ? (
              <button
                onClick={() => {
                  if (typeof window !== "undefined") {
                    if (window.opener && !window.opener.closed) {
                      try {
                        window.opener.location.reload();
                      } catch {}
                      try {
                        window.close();
                        return;
                      } catch {}
                    }
                    window.location.href = "/admin/catalog";
                  }
                }}
                className="flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500 hover:text-black transition-colors text-xs font-sans font-semibold active:scale-95 cursor-pointer shrink-0"
                title="Tutup Studio & Kembali ke Admin Catalog"
              >
                <ArrowLeft size={14} />
                <span className="hidden sm:inline">Admin</span>
              </button>
            ) : (
              <Link
                href="/"
                prefetch={true}
                className="flex items-center gap-1.5 px-2 h-8 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface/80 transition-colors text-xs font-sans font-medium active:scale-95 cursor-pointer shrink-0"
                title="Kembali ke Beranda"
                aria-label="Kembali ke Beranda"
              >
                <ArrowLeft size={15} />
                <span className="hidden sm:inline">Kembali</span>
              </Link>
            )}

            <div className="h-4 w-px bg-border-subtle/70 hidden sm:block shrink-0" />

            <Link href="/" className="hover:opacity-80 transition-opacity flex items-center shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element -- logo mungil lokal; images.unoptimized=true sehingga next/image tak menambah nilai */}
              <img
                src={isLight ? "/brand/logo-black-clean.png" : "/brand/logo-white-clean.png"}
                alt="Kaos Kami"
                className="h-6 sm:h-7 w-auto object-contain"
              />
            </Link>

            {/* Inline minimal autosave status */}
            <span
              role="status"
              title={
                syncStatus === "saving"
                  ? "Menyimpan desain ke cloud…"
                  : syncStatus === "saved"
                    ? "Desain tersimpan aman di cloud"
                    : syncStatus === "error"
                      ? "Gagal sinkron: tersimpan di penyimpanan lokal"
                      : "Autosave aktif"
              }
              className="hidden md:flex items-center gap-1.5 pl-1 text-[11px] font-sans font-medium text-text-muted"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  syncStatus === "saving"
                    ? "bg-amber-400"
                    : syncStatus === "saved"
                      ? "bg-emerald-500"
                      : syncStatus === "error"
                        ? (typeof navigator !== "undefined" && !navigator.onLine ? "bg-rose-400" : "bg-sky-400")
                        : "bg-text-muted/50"
                }`}
              />
              <span>
                {syncStatus === "saving"
                  ? "Menyimpan…"
                  : syncStatus === "saved"
                    ? "Tersimpan"
                    : syncStatus === "error"
                      ? (typeof navigator !== "undefined" && !navigator.onLine ? "Offline" : "Draft Lokal")
                      : "Autosave"}
              </span>
            </span>
          </div>

          {/* Right: Core Studio Tools + Single Overflow Menu */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Admin Studio Publish to Showcase */}
            {isAdmin && <StudioPublishModal />}

            {/* Admin Quick Jump Pill */}
            {isAdmin && (
              <Link
                href="/admin"
                className="hidden sm:flex items-center gap-1.5 px-2.5 h-8 rounded-lg font-sans text-xs font-semibold border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500 hover:text-black transition-colors active:scale-95"
                title="Buka Dashboard Admin & Workshop DTF"
              >
                <ShieldCheck size={13} />
                <span>Admin</span>
              </Link>
            )}

            {/* Simulasi 3D Modal Trigger (dengan badge BETA) */}
            <button
              id="studio-btn-labkain"
              type="button"
              onClick={toggleClothLab}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 h-8 rounded-lg bg-transparent hover:bg-surface border border-transparent hover:border-border-subtle text-text-secondary hover:text-text-primary transition-colors font-sans text-xs font-medium cursor-pointer active:scale-95"
              title="Simulasi 3D (Beta): regang kain, angin, manekin & cahaya"
              aria-label="Simulasi 3D"
            >
              <FlaskConical size={14} />
              <span className="hidden md:inline">Simulasi 3D</span>
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-brand-accent/12 text-brand-accent border border-brand-accent/25 leading-none">
                BETA
              </span>
            </button>

            {/* Tombol Simpan ke Gang Sheet */}
            {isGangsheetMode && (
              <button
                type="button"
                onClick={handleSimpanKeGangSheetVault}
                className="flex items-center gap-1.5 px-3 h-8 rounded-lg bg-amber-400 hover:bg-amber-300 text-black transition-colors font-sans text-xs font-bold cursor-pointer active:scale-95"
                title="Simpan desain aktif ini ke Bank Desain Gang Sheet"
                aria-label="Simpan ke Gang Sheet"
              >
                <Printer size={14} />
                <span className="hidden sm:inline">Simpan Gang Sheet</span>
              </button>
            )}

            {/* User Account */}
            {session?.user ? (
              <Link
                href="/dashboard/orders"
                className="flex items-center gap-1.5 px-2.5 h-8 rounded-lg font-sans text-xs font-medium border border-border-subtle bg-surface/80 text-text-primary hover:bg-surface transition-colors cursor-pointer active:scale-95"
                title={`Dashboard Pesanan: ${session.user.name}`}
                aria-label="Buka Dashboard Pesanan"
              >
                <UserIcon size={13} />
                <span className="hidden sm:inline max-w-[90px] truncate">
                  {session.user.name?.split(" ")[0]}
                </span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setIsAuthOpen(true)}
                className="flex items-center gap-1.5 px-2.5 h-8 rounded-lg font-sans text-xs font-medium border border-border-subtle bg-surface/80 text-text-secondary hover:text-text-primary hover:bg-surface transition-colors cursor-pointer active:scale-95"
                title="Masuk / Akun Saya"
                aria-label="Masuk Akun Pengguna"
              >
                <UserIcon size={13} />
                <span className="hidden sm:inline">Masuk</span>
              </button>
            )}

            {/* Overflow Menu (Panduan, Tema, Tampil Bersih) */}
            <div className="relative" ref={overflowRef}>
              <button
                type="button"
                onClick={() => setIsOverflowOpen((v) => !v)}
                aria-expanded={isOverflowOpen}
                aria-haspopup="menu"
                aria-label="Menu studio lainnya"
                title="Pengaturan & Panduan Studio"
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer active:scale-95 ${
                  isOverflowOpen || isHideWebsiteUI
                    ? "bg-surface border border-border-strong text-text-primary"
                    : "text-text-muted hover:text-text-primary hover:bg-surface/80"
                }`}
              >
                <MoreHorizontal size={16} />
              </button>

              {isOverflowOpen && (
                <div
                  role="menu"
                  aria-label="Opsi Studio"
                  className="absolute right-0 mt-2 w-52 rounded-xl bg-white dark:bg-[#12141A] border border-border-subtle shadow-xl py-1.5 z-[70] font-sans text-xs animate-fadeIn"
                >
                  <button
                    id="studio-btn-ar"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsOverflowOpen(false);
                      setIsArModalOpen(true);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-text-primary hover:bg-surface transition-colors cursor-pointer"
                  >
                    <Camera size={14} className="text-text-muted shrink-0" />
                    <span>Kamera AR</span>
                  </button>

                  <button
                    id="studio-btn-ekspor"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsOverflowOpen(false);
                      toggleExportModal();
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-text-primary hover:bg-surface transition-colors cursor-pointer"
                  >
                    <Download size={14} className="text-text-muted shrink-0" />
                    <span>Ekspor Mockup</span>
                  </button>

                  <div className="my-1 border-t border-border-subtle" />

                  <button
                    id="studio-guide-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsOverflowOpen(false);
                      openStudioTour();
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-text-primary hover:bg-surface transition-colors cursor-pointer"
                  >
                    <CircleHelp size={14} className="text-text-muted shrink-0" />
                    <span>Panduan Interaktif</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setStudioTheme(isLight ? "obsidian" : "gallery");
                      setIsOverflowOpen(false);
                    }}
                    className="w-full px-3.5 py-2 flex items-center justify-between text-left text-text-primary hover:bg-surface transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      {isLight ? (
                        <Moon size={14} className="text-text-muted shrink-0" />
                      ) : (
                        <Sun size={14} className="text-text-muted shrink-0" />
                      )}
                      <span>{isLight ? "Tema Gelap" : "Tema Terang"}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      toggleHideWebsiteUI();
                      setIsOverflowOpen(false);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-text-primary hover:bg-surface transition-colors cursor-pointer"
                  >
                    {isHideWebsiteUI ? (
                      <Minimize2 size={14} className="text-text-muted shrink-0" />
                    ) : (
                      <Maximize2 size={14} className="text-text-muted shrink-0" />
                    )}
                    <span>{isHideWebsiteUI ? "Tampilkan Panel" : "Tampilan Bersih"}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Fullscreen 3D WebGL Canvas Layer — dengan fallback non-WebGL (audit H5) */}
      {webglSupported === false ? (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
          <div className="max-w-sm space-y-3 font-sans text-xs">
            <p className="text-text-primary font-bold text-sm">Perangkat tidak mendukung 3D</p>
            <p className="text-text-muted">
              Studio 3D butuh WebGL yang tidak tersedia di browser ini. Kamu tetap bisa pesan via katalog atau hubungi workshop langsung.
            </p>
            <div className="flex gap-2 justify-center">
              <Link href="/catalog" className="px-5 py-2.5 rounded-xl bg-brand-accent text-canvas font-bold">
                BUKA KATALOG
              </Link>
              <Link href="/" className="px-5 py-2.5 rounded-xl bg-surface border border-border-subtle text-text-primary font-bold">
                BERANDA
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <div id="studio-canvas-stage" className="contents">
          <CanvasErrorBoundary
            fallback={
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center bg-canvas">
                <div className="max-w-md p-6 rounded-3xl bg-surface/80 border border-border-subtle shadow-xl backdrop-blur-md space-y-3">
                  <p className="text-sm font-bold text-amber-400">Akselerasi Grafis 3D Mengalami Kendala</p>
                  <p className="text-xs text-text-muted">
                    WebGL driver browser sempat mereset kanvas 3D. Segarkan tampilan untuk melanjutkan kustomisasi desain Anda.
                  </p>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="px-5 py-2.5 rounded-xl bg-brand-accent text-canvas font-bold text-xs hover:brightness-110 active:scale-95 transition-[color,background-color,border-color,opacity,transform,box-shadow] shadow-md"
                  >
                    Segarkan Studio 3D (F5)
                  </button>
                </div>
              </div>
            }
          >
            <CanvasStage />
          </CanvasErrorBoundary>
        </div>
      )}

      {/* Deep-link desain tersimpan (?designId=) */}
      <Suspense fallback={null}>
        <StudioDesignLoader />
      </Suspense>

      {/* M4.3 — Tur panduan 3 langkah (upload → atur → order) */}
      <StudioTour />

      {/* Unified 3D Viewport HUD Dock */}
      <StudioHUD />

      {/* Floating Customizer Drawer */}
      <CustomizerDrawer />

      {/* Cart Drawer for Studio Order Checkout */}
      <CartDrawer />

      {/* User Auth & Dashboard Modal */}
      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />

      {/* Laboratorium Kain 3D Modal */}
      <ClothLabModal />

      {/* Unified Export Studio Modal */}
      <ExportStudioModal />

      {/* Live WebAR & Native USDZ/GLB Viewer Modal */}
      {isArModalOpen && <ARViewerModal />}

      {/* Floating Restore Button saat semua menu ditutup penuh (Desktop & HP) */}
      {isHideWebsiteUI && (
        <button
          type="button"
          onClick={toggleHideWebsiteUI}
          className="fixed bottom-5 right-5 z-[60] flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/85 dark:bg-[#0B0C10]/85 backdrop-blur-xl border border-border-subtle shadow-xl text-text-primary font-sans text-xs font-semibold hover:bg-brand-accent hover:text-white hover:border-brand-accent transition-colors active:scale-95 cursor-pointer"
          aria-label="Tampilkan kembali menu studio"
        >
          <Minimize2 size={14} />
          <span>Tampilkan Menu</span>
        </button>
      )}
    </main>
  );
}
