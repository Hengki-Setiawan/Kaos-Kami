"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, ContactShadows } from "@react-three/drei";
import {
  X,
  Camera,
  SwitchCamera,
  Box,
  Download,
  Smartphone,
  RotateCcw,
  UserRound,
  Zap,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ScanFace,
  Maximize2,
  Sparkles,
} from "lucide-react";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";
import { ApparelMeshRenderer } from "@/components/3d/ApparelMeshRenderer";
import { StudioLighting } from "@/components/3d/StudioLighting";
import {
  exportObjectToGlbBlob,
  exportObjectToUsdzBlob,
  triggerBlobDownload,
} from "@/lib/3d/arSceneExport";
import { useArPoseTracking, type ArPoseTransform } from "@/lib/3d/useArPoseTracking";

/**
 * Helper internal di dalam Canvas AR untuk mengekspor scene mesh, menangkap WebGL,
 * dan menyelaraskan baju/topi/celana ke pose tubuh real-time saat "Auto Try-On Orang" aktif.
 */
function ArSceneBridge({
  sceneGroupRef,
  onGlReady,
  arAutoTrack,
  poseRef,
  manualOffsetX,
  manualOffsetY,
  manualScale,
}: {
  sceneGroupRef: React.MutableRefObject<THREE.Group | null>;
  onGlReady: (gl: THREE.WebGLRenderer) => void;
  arAutoTrack: boolean;
  poseRef: React.MutableRefObject<ArPoseTransform>;
  manualOffsetX: number;
  manualOffsetY: number;
  manualScale: number;
}) {
  const { gl } = useThree();
  const trackGroupRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    onGlReady(gl);
  }, [gl, onGlReady]);

  useFrame((_, delta) => {
    const grp = trackGroupRef.current;
    if (!grp) return;
    const dt = Math.min(delta, 0.05);
    const t = Math.min(1, dt * 14);
    if (arAutoTrack && poseRef.current.confidence > 0.25) {
      const p = poseRef.current;
      grp.position.x = THREE.MathUtils.lerp(grp.position.x, p.x + manualOffsetX * 0.35, t);
      grp.position.y = THREE.MathUtils.lerp(grp.position.y, p.y + manualOffsetY * 0.35, t);
      grp.scale.setScalar(THREE.MathUtils.lerp(grp.scale.x, p.scale * manualScale, t));
      grp.rotation.y = THREE.MathUtils.lerp(grp.rotation.y, p.rotY, t);
      grp.rotation.z = THREE.MathUtils.lerp(grp.rotation.z, p.rotZ, t);
    } else {
      grp.position.x = THREE.MathUtils.lerp(grp.position.x, manualOffsetX, t);
      grp.position.y = THREE.MathUtils.lerp(grp.position.y, manualOffsetY, t);
      grp.scale.setScalar(THREE.MathUtils.lerp(grp.scale.x, manualScale, t));
      grp.rotation.y = THREE.MathUtils.lerp(grp.rotation.y, 0, t);
      grp.rotation.z = THREE.MathUtils.lerp(grp.rotation.z, 0, t);
    }
  });

  return (
    <group ref={trackGroupRef}>
      <group ref={sceneGroupRef}>
        <ApparelMeshRenderer />
      </group>
    </group>
  );
}

export const ARViewerModal: React.FC = () => {
  const {
    isArModalOpen,
    setIsArModalOpen,
    activeApparel,
    showMannequin,
    setShowMannequin,
    npcClip,
    setNpcClip,
    triggerRagdollPoke,
  } = useConfiguratorStore(
    useShallow((s) => ({
      isArModalOpen: s.isArModalOpen,
      setIsArModalOpen: s.setIsArModalOpen,
      activeApparel: s.activeApparel,
      showMannequin: s.showMannequin,
      setShowMannequin: s.setShowMannequin,
      npcClip: s.npcClip,
      setNpcClip: s.setNpcClip,
      triggerRagdollPoke: s.triggerRagdollPoke,
    }))
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const occlusionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const arStageRef = useRef<HTMLDivElement | null>(null);
  const sceneGroupRef = useRef<THREE.Group | null>(null);
  const glRef = useRef<THREE.WebGLRenderer | null>(null);
  const quickLookLinkRef = useRef<HTMLAnchorElement | null>(null);

  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [arScale, setArScale] = useState(1.0);
  const [arOffsetY, setArOffsetY] = useState(0);
  const [arOffsetX, setArOffsetX] = useState(0);
  const [arAutoTrack, setArAutoTrack] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [isExportingAr, setIsExportingAr] = useState(false);
  const [webXrSupported, setWebXrSupported] = useState(false);

  const { poseRef, status: poseStatus, errorMessage: poseError } = useArPoseTracking({
    enabled: isArModalOpen && arAutoTrack,
    cameraActive,
    facingMode,
    apparel: activeApparel,
    videoRef,
    occlusionCanvasRef,
  });

  // Automatically hide Mannequin when Auto Try-On Orang is ON so user's designed 3D garment overlays live body cleanly
  const handleToggleAutoTryOn = useCallback(() => {
    setArAutoTrack((prev) => {
      const next = !prev;
      if (next) setShowMannequin(false);
      return next;
    });
  }, [setShowMannequin]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (mode: "environment" | "user") => {
      stopCamera();
      setCameraError(null);
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError("Browser ini belum mendukung akses kamera langsung. Mode Simulasi Ruang AR aktif.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
      } catch (err: any) {
        setCameraError(
          err?.name === "NotAllowedError"
            ? "Izin kamera ditolak. Aktifkan izin kamera browser atau gunakan Mode Simulasi AR & Ekspor USDZ/GLB."
            : "Kamera tidak terdeteksi di perangkat ini. Mode Simulasi Ruang AR tetap siap dipakai."
        );
      }
    },
    [stopCamera]
  );

  useEffect(() => {
    if (!isArModalOpen) {
      stopCamera();
      return;
    }
    startCamera(facingMode);
    if (typeof navigator !== "undefined" && (navigator as any).xr?.isSessionSupported) {
      (navigator as any).xr
        .isSessionSupported("immersive-ar")
        .then((ok: boolean) => setWebXrSupported(Boolean(ok)))
        .catch(() => setWebXrSupported(false));
    }
    return () => {
      stopCamera();
    };
  }, [isArModalOpen, facingMode, startCamera, stopCamera]);

  useEffect(() => {
    if (!isArModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsArModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isArModalOpen, setIsArModalOpen]);

  if (!isArModalOpen) return null;

  const canWearOnMannequin = true;

  const handleCaptureSnapshot = () => {
    const webglCanvas = arStageRef.current?.querySelector("canvas");
    if (!webglCanvas) return;
    const w = webglCanvas.width || 1280;
    const h = webglCanvas.height || 720;
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const ctx = out.getContext("2d");
    if (!ctx) return;

    if (cameraActive && videoRef.current && videoRef.current.readyState >= 2) {
      const vw = videoRef.current.videoWidth || w;
      const vh = videoRef.current.videoHeight || h;
      const scaleCover = Math.max(w / vw, h / vh);
      const dw = vw * scaleCover;
      const dh = vh * scaleCover;
      const dx = (w - dw) / 2;
      const dy = (h - dh) / 2;
      ctx.save();
      if (facingMode === "user") {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(videoRef.current, dx, dy, dw, dh);
      ctx.restore();
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "#10131c");
      grad.addColorStop(1, "#1e2433");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Force immediate synchronous render before grabbing transparent pixels
    try {
      ctx.drawImage(webglCanvas, 0, 0, w, h);
    } catch {}
    if (arAutoTrack && occlusionCanvasRef.current && occlusionCanvasRef.current.width > 0) {
      try {
        ctx.drawImage(occlusionCanvasRef.current, 0, 0, w, h);
      } catch {}
    }

    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.fillRect(20, h - 48, 235, 30);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText("KAOS KAMI · AR PREVIEW", 32, h - 29);

    out.toBlob((blob) => {
      if (blob) triggerBlobDownload(blob, `kaos-kami-ar-${activeApparel}-${Date.now()}.png`);
    }, "image/png");
    setExportStatus("Foto AR berhasil diambil & diunduh!");
    setTimeout(() => setExportStatus(null), 3500);
  };

  const handleExportNativeAR = async (format: "usdz" | "glb") => {
    if (!sceneGroupRef.current) return;
    setIsExportingAr(true);
    setExportStatus(
      format === "usdz"
        ? "Mengompilasi aset AR Quick Look (.USDZ)…"
        : "Mengompilasi aset 3D kustom (.GLB)…"
    );
    try {
      if (format === "usdz") {
        const blob = await exportObjectToUsdzBlob(sceneGroupRef.current);
        const url = URL.createObjectURL(blob);
        if (quickLookLinkRef.current) {
          quickLookLinkRef.current.href = url;
          quickLookLinkRef.current.download = `kaos-kami-${activeApparel}.usdz`;
          quickLookLinkRef.current.click();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
        } else {
          triggerBlobDownload(blob, `kaos-kami-${activeApparel}.usdz`);
        }
        setExportStatus("File AR .USDZ siap! (Di iPhone/iPad langsung terbuka di Apple AR Quick Look)");
      } else {
        const blob = await exportObjectToGlbBlob(sceneGroupRef.current);
        triggerBlobDownload(blob, `kaos-kami-${activeApparel}-ar.glb`);
        setExportStatus("Model 3D .GLB beserta desain sablon berhasil diunduh.");
      }
    } catch (err: any) {
      setExportStatus(`Gagal mengekspor ${format.toUpperCase()}: ${err?.message || "Kesalahan WebGL"}`);
    } finally {
      setIsExportingAr(false);
    }
  };

  const handleLaunchWebXR = async () => {
    const gl = glRef.current;
    const xr = (navigator as any).xr;
    if (!gl || !xr) return;
    try {
      const session = await xr.requestSession("immersive-ar", {
        optionalFeatures: ["local-floor", "hit-test", "dom-overlay"],
        domOverlay: { root: arStageRef.current },
      });
      gl.xr.enabled = true;
      await gl.xr.setSession(session);
      setExportStatus("Sesi WebXR AR aktif — arahkan kamera ke lantai ruangan.");
    } catch (err: any) {
      setExportStatus(`WebXR AR belum didukung perangkat ini: ${err?.message || "Gunakan Kamera AR Langsung"}`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kamera AR & Virtual Try-On 3D"
      className="fixed inset-0 z-[90] bg-black flex flex-col overflow-hidden"
    >
      {/* Hidden anchor for iOS Quick Look rel="ar" */}
      <a ref={quickLookLinkRef} rel="ar" className="hidden" aria-hidden="true">
        <img alt="" />
      </a>

      {/* Live Camera + Transparent WebGL AR Viewport */}
      <div ref={arStageRef} className="relative flex-1 w-full h-full overflow-hidden">
        {/* Background 1: Live Video Camera Stream */}
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`absolute inset-0 w-full h-full object-cover ${
            facingMode === "user" ? "scale-x-[-1]" : ""
          } ${cameraActive ? "opacity-100" : "opacity-0"}`}
        />

        {/* Background 2: Clean Spatial Grid Fallback if no camera */}
        {!cameraActive && (
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at 50% 35%, #1d2538 0%, #0d1018 70%, #07080d 100%)",
            }}
          >
            <div
              className="absolute inset-0 opacity-25"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(148,163,184,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.22) 1px, transparent 1px)",
                backgroundSize: "48px 48px",
                transform: "perspective(650px) rotateX(62deg) translateY(38%)",
                transformOrigin: "center bottom",
              }}
            />
          </div>
        )}

        {/* Front Selfie Try-On Body Alignment Guide */}
        {facingMode === "user" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-[62vw] max-w-[340px] h-[52vh] rounded-[42px] border-2 border-dashed border-white/40 flex flex-col items-center justify-between py-4 px-4">
              <span className="px-3 py-1 rounded-full bg-black/55 backdrop-blur-md text-[10px] font-mono text-white/90 uppercase tracking-wider flex items-center gap-1.5">
                <ScanFace size={12} className="text-sky-400" />
                Sejajarkan Bahu &amp; Dada
              </span>
              <span className="text-[10px] font-sans text-white/75 bg-black/45 px-2.5 py-1 rounded-full">
                Geser posisi atau atur skala di bawah
              </span>
            </div>
          </div>
        )}

        {/* Transparent WebGL Three.js Layer */}
        <div className="absolute inset-0 z-10">
          <Canvas
            shadows
            dpr={[1, 2]}
            camera={{ position: [0, 0.05, 1.75], fov: 42, near: 0.02, far: 25 }}
            gl={{
              alpha: true,
              antialias: true,
              preserveDrawingBuffer: true,
              toneMapping: THREE.ACESFilmicToneMapping,
            }}
          >
            <Suspense fallback={null}>
              <StudioLighting />
              <ArSceneBridge
                sceneGroupRef={sceneGroupRef}
                onGlReady={(gl) => {
                  glRef.current = gl;
                }}
                arAutoTrack={arAutoTrack}
                poseRef={poseRef}
                manualOffsetX={arOffsetX}
                manualOffsetY={arOffsetY}
                manualScale={arScale}
              />
              {!arAutoTrack && (
                <ContactShadows
                  position={[0, -0.52, 0]}
                  frames={1}
                  resolution={256}
                  opacity={0.32}
                  scale={3.0}
                  blur={2.4}
                  far={2}
                />
              )}
              <OrbitControls enableDamping dampingFactor={0.08} minDistance={0.85} maxDistance={4.2} />
            </Suspense>
          </Canvas>
        </div>

        {/* MediaPipe Foreground Hand/Forearm Occlusion Layer (renders limbs in front of chest above 3D apparel) */}
        {arAutoTrack && cameraActive && (
          <canvas
            ref={occlusionCanvasRef}
            className="pointer-events-none absolute inset-0 z-[15] w-full h-full object-cover"
          />
        )}

        {/* Top AR Header Overlay */}
        <div className="absolute top-3 inset-x-3 sm:inset-x-5 z-20 flex items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/65 backdrop-blur-xl border border-white/15 text-white text-xs">
            <span
              className={`w-2 h-2 rounded-full ${
                arAutoTrack && poseStatus === "locked"
                  ? "bg-emerald-400 animate-pulse"
                  : arAutoTrack && poseStatus === "error"
                    ? "bg-rose-400"
                    : cameraActive
                      ? "bg-sky-400 animate-pulse"
                      : "bg-amber-400"
              }`}
            />
            <span className="font-bold">
              {arAutoTrack
                ? poseStatus === "locked"
                  ? "Terkunci di Tubuh ✓"
                  : poseStatus === "loading"
                    ? "Memuat Pelacak Tubuh…"
                    : poseStatus === "error"
                      ? "Pelacak Error — Mode Manual"
                      : "Mendeteksi Bahu & Tubuh…"
                : facingMode === "user"
                  ? "Try-On Kamera Depan"
                  : "AR Ruang 3D (Lantai Transparan)"}
            </span>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const nextMode = facingMode === "environment" ? "user" : "environment";
                setFacingMode(nextMode);
                if (nextMode === "user") {
                  setArAutoTrack(true);
                  setShowMannequin(false);
                }
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-xl border border-white/15 text-white text-xs font-semibold cursor-pointer transition-colors"
              title="Ganti Kamera Depan (Try-On) / Kamera Belakang"
            >
              <SwitchCamera size={14} className="text-sky-400" />
              <span className="hidden sm:inline">
                {facingMode === "environment" ? "Kamera Selfie (Try-On)" : "Kamera Belakang"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsArModalOpen(false)}
              className="w-9 h-9 rounded-full bg-black/65 hover:bg-rose-600 backdrop-blur-xl border border-white/15 text-white flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Tutup Mode AR"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Camera Fallback Info Banner / Export Feedback */}
        {(cameraError || exportStatus || (arAutoTrack && poseError)) && (
          <div className="absolute top-16 inset-x-4 z-20 flex justify-center pointer-events-none">
            <div className="pointer-events-auto max-w-md px-3.5 py-2 rounded-2xl bg-black/80 backdrop-blur-xl border border-white/15 text-white text-[11px] flex items-center gap-2 shadow-lg">
              {exportStatus && !exportStatus.startsWith("Gagal") ? (
                <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle size={14} className="text-amber-400 shrink-0" />
              )}
              <span>{exportStatus || poseError || cameraError}</span>
            </div>
          </div>
        )}

        {/* Bottom AR Controls Dock */}
        <div className="absolute bottom-4 inset-x-3 sm:inset-x-6 z-20 flex flex-col items-center gap-2 pointer-events-none">
          {/* Scale & Position Quick Sliders */}
          <div className="pointer-events-auto w-full max-w-xl p-3 rounded-2xl bg-black/70 backdrop-blur-2xl border border-white/15 text-white space-y-2.5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={handleToggleAutoTryOn}
                  data-testid="ar-auto-tryon-btn"
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                    arAutoTrack
                      ? "bg-emerald-500 text-white border-emerald-400 shadow-sm shadow-emerald-500/30"
                      : "bg-white/10 text-white/90 border-white/15 hover:bg-white/20"
                  }`}
                  title="Deteksi bahu & pinggul otomatis di kamera sehingga kaos/hoodie menempel ke tubuh"
                >
                  <Sparkles size={12} />
                  <span>{arAutoTrack ? "Auto Try-On Orang ✓" : "Auto Try-On Orang"}</span>
                </button>

                {canWearOnMannequin && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showMannequin;
                      if (next) setArAutoTrack(false);
                      setShowMannequin(next);
                    }}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                      showMannequin
                        ? "bg-brand-accent text-white border-brand-accent"
                        : "bg-white/10 text-white/90 border-white/15 hover:bg-white/20"
                    }`}
                  >
                    <UserRound size={12} />
                    <span>{showMannequin ? "Manekin Aktif" : "Pasang Manekin"}</span>
                  </button>
                )}

                {showMannequin && canWearOnMannequin && (
                  <button
                    type="button"
                    onClick={() =>
                      setNpcClip(
                        npcClip === "idle"
                          ? "relaxed"
                          : npcClip === "relaxed"
                            ? "walk"
                            : npcClip === "walk"
                              ? "inspect"
                              : "idle"
                      )
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-semibold cursor-pointer"
                  >
                    Pose:{" "}
                    {npcClip === "relaxed"
                      ? "Santai"
                      : npcClip === "walk"
                        ? "Jalan"
                        : npcClip === "inspect"
                          ? "Angkat Lengan"
                          : "Berdiri"}
                  </button>
                )}

                {webXrSupported && (
                  <button
                    type="button"
                    onClick={handleLaunchWebXR}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                  >
                    <Box size={12} />
                    <span>WebXR Ruang</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setArScale(1.0);
                  setArOffsetX(0);
                  setArOffsetY(0);
                }}
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-mono text-white/80 cursor-pointer"
              >
                <RotateCcw size={11} />
                <span>Reset AR</span>
              </button>
            </div>

            {/* Sliders: Ukuran AR + Tinggi AR */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[10px] font-mono">
              <label className="flex items-center gap-2">
                <Maximize2 size={11} className="text-sky-400 shrink-0" />
                <span className="w-14 text-white/75">Skala {Math.round(arScale * 100)}%</span>
                <input
                  type="range"
                  min="0.45"
                  max="1.75"
                  step="0.05"
                  value={arScale}
                  onChange={(e) => setArScale(parseFloat(e.target.value))}
                  className="flex-1 accent-sky-400 cursor-pointer"
                />
              </label>
              <label className="flex items-center gap-2">
                <span className="w-14 text-white/75">Geser X</span>
                <input
                  type="range"
                  min="-0.6"
                  max="0.6"
                  step="0.02"
                  value={arOffsetX}
                  onChange={(e) => setArOffsetX(parseFloat(e.target.value))}
                  className="flex-1 accent-sky-400 cursor-pointer"
                />
              </label>
              <label className="flex items-center gap-2">
                <span className="w-14 text-white/75">Tinggi Y</span>
                <input
                  type="range"
                  min="-0.6"
                  max="0.6"
                  step="0.02"
                  value={arOffsetY}
                  onChange={(e) => setArOffsetY(parseFloat(e.target.value))}
                  className="flex-1 accent-sky-400 cursor-pointer"
                />
              </label>
            </div>

            {/* Primary Actions: Shutter Snapshot + iOS QuickLook USDZ + Android/Universal GLB */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={handleCaptureSnapshot}
                className="flex-1 min-w-[140px] py-2.5 px-3 rounded-xl bg-white text-black hover:bg-slate-100 font-sans text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
              >
                <Camera size={14} />
                <span>Ambil Foto AR</span>
              </button>

              <button
                type="button"
                disabled={isExportingAr}
                onClick={() => handleExportNativeAR("usdz")}
                className="py-2.5 px-3 rounded-xl bg-brand-accent hover:brightness-110 text-white font-sans text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="Buka di Apple AR Quick Look (iOS Safari) atau unduh berkas USDZ"
              >
                {isExportingAr ? <Loader2 size={13} className="animate-spin" /> : <Smartphone size={13} />}
                <span>AR iPhone (.USDZ)</span>
              </button>

              <button
                type="button"
                disabled={isExportingAr}
                onClick={() => handleExportNativeAR("glb")}
                className="py-2.5 px-3 rounded-xl bg-white/12 hover:bg-white/22 border border-white/20 text-white font-sans text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="Unduh file 3D .GLB lengkap dengan sablon DTF Anda"
              >
                <Download size={13} />
                <span>Ekspor .GLB</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
