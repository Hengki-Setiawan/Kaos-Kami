"use client";

import React, { Suspense, useEffect, useState, useRef, lazy } from "react";
import { Canvas, useThree, type RootState } from "@react-three/fiber";
import * as THREE from "three";
import { AdaptiveDpr, PerformanceMonitor, useGLTF } from "@react-three/drei";
import { StudioLighting } from "./StudioLighting";
import { ApparelMeshRenderer } from "./ApparelMeshRenderer";
import { CameraRig } from "./CameraRig";
import { TestLabOverlay3D } from "./TestLabOverlay3D";
import { PrintZoneGuide } from "./PrintZoneGuide";
import { SilentModelFallback } from "@/components/ui/ModelErrorBoundary";

const LazyHighTierPostFX = lazy(async () => {
  const mod = await import("@react-three/postprocessing");
  const HighTierEffects: React.FC = () => {
    const gl = useThree((s) => s.gl);
    const isSoftwareOrAutomated = React.useMemo(() => {
      try {
        if (typeof navigator !== "undefined" && navigator.webdriver) return true;
        const ctx = gl.getContext();
        const rawRenderer = String(ctx?.getParameter(ctx.RENDERER) || "").toLowerCase();
        if (rawRenderer.includes("swiftshader") || rawRenderer.includes("llvmpipe") || rawRenderer.includes("software")) {
          return true;
        }
        const dbg = ctx?.getExtension("WEBGL_debug_renderer_info");
        if (dbg) {
          const r = String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "").toLowerCase();
          if (r.includes("swiftshader") || r.includes("llvmpipe") || r.includes("software")) return true;
        }
        return false;
      } catch {
        return false;
      }
    }, [gl]);
    if (isSoftwareOrAutomated || !gl.capabilities.isWebGL2) return null;
    return (
      <mod.EffectComposer multisampling={4} enableNormalPass>
        <mod.N8AO
          aoRadius={0.26}
          distanceFalloff={0.85}
          intensity={1.05}
          aoSamples={8}
          denoiseSamples={4}
          quality="performance"
          halfRes
        />
      </mod.EffectComposer>
    );
  };
  return { default: HighTierEffects };
});

/**
 * Cermin transform grup model agar overlay kain (PrintZoneGuide) menempel 1:1
 * walau user menggeser/zoom model. Rumus SAMA dengan semua *Model.tsx
 * (story: pos tetap + scale 1; studio: modelPos + modelScale).
 */
const ModelTransformMirror: React.FC = () => {
  const { viewMode, modelPosX, modelPosY, modelScale } = useConfiguratorStore(
    useShallow((s) => ({
      viewMode: s.viewMode,
      modelPosX: s.modelPosX,
      modelPosY: s.modelPosY,
      modelScale: s.modelScale,
    }))
  );
  const posX = viewMode === "story" ? 0 : modelPosX;
  const posY = viewMode === "story" ? -0.05 : modelPosY - 0.05;
  const scale = viewMode === "story" ? 1.0 : modelScale;
  return (
    <group position={[posX, posY, 0]} scale={[scale, scale, scale]}>
      <PrintZoneGuide />
    </group>
  );
};
import { disposeSceneHierarchy } from "@/lib/3d/disposeScene";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";
import {
  useDeviceTier,
  HOODIE_MODEL_CANDIDATES,
  JACKET_MODEL_CANDIDATES,
  TSHIRT_MODEL_CANDIDATES,
  LONGSLEEVE_MODEL_CANDIDATES,
  CREWNECK_MODEL_CANDIDATES,
  CAP_MODEL_CANDIDATES,
} from "@/hooks/useDeviceTier";

import { patchThreeMeshBvh } from "@/lib/3d/bvhMesh";

// Draco decoder path + BVH raycast patch (client-only)
if (typeof window !== "undefined") {
  try {
    (useGLTF as any).setDecoderPath?.("/decoders/draco/");
    patchThreeMeshBvh();
  } catch { }
}

// B2: PerformanceMonitor (pada high-tier turun minimal ke 1.25 bukan 1.0 agar
// tetap tajam di layar HiDPI) + AdaptiveDpr hanya di mid/low.
const PerfAdaptive: React.FC<{ isHighTier: boolean }> = ({ isHighTier }) => {
  const setDpr = useThree((s) => s.setDpr);
  return (
    <>
      <PerformanceMonitor flipflops={3} onFallback={() => setDpr(isHighTier ? 1.25 : 1)} />
      {!isHighTier && <AdaptiveDpr />}
    </>
  );
};

// D3: Dev-only tuning overlay (leva + r3f-perf opsional). NOL BYTE di build prod:
// - Tanpa top-level import "leva"/"r3f-perf".
// - import() dinamis HANYA di dalam cabang `process.env.NODE_ENV !== "production"`
//   sehingga SWC dead-code-eliminate blok dev pada build production.
// - Perilaku render prod TIDAK berubah: props Canvas (dpr/exposure) tetap;
//   overlay hanya override runtime via setDpr/toneMappingExposure di dev.
// - r3f-perf SENGAJA tidak ditambah ke package.json (R3F9 belum teruji, lihat
const DevPerfInCanvas: React.FC<{ baseMaxDpr: number }> = () => null;
const DevLevaPanel: React.FC = () => null;

/** Melepas VRAM (geometri/material/tekstur) & context WebGL saat canvas unmount/remount */
function SceneDisposer() {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    return () => {
      try {
        disposeSceneHierarchy(scene);
      } catch { }
      try {
        if (typeof gl.forceContextLoss === "function") {
          gl.forceContextLoss();
        } else {
          const rawGl = gl.getContext?.();
          const loseExt = rawGl?.getExtension?.("WEBGL_lose_context");
          loseExt?.loseContext?.();
        }
      } catch { }
    };
  }, [scene, gl]);
  return null;
}

interface CanvasStageProps {
  camPos?: { x: number; y: number; z: number };
  lookAtPos?: { x: number; y: number; z: number };
}

export const CanvasStage: React.FC<CanvasStageProps> = ({ camPos, lookAtPos }) => {
  const {
    viewMode,
    studioTheme,
    isHideWebsiteUI,
    interactionTool,
    isRotating,
    animationPreset,
    cameraPreset,
    isGizmoDragging,
    selectedColor,
    materialFinish,
    activeApparel,
    partColors,
    activeColorMode,
    isWireframe,
    testLabMode,
    showMannequin,
    npcClip,
    ragdollImpulseNonce,
    isArModalOpen,
    isAccurateColor,
    mannequinSkin,
    mannequinColorHex,
    npcLayeringEnabled,
    npcBodyMorphs,
  } = useConfiguratorStore(
    useShallow((s) => ({
      viewMode: s.viewMode,
      studioTheme: s.studioTheme,
      isHideWebsiteUI: s.isHideWebsiteUI,
      interactionTool: s.interactionTool,
      isRotating: s.isRotating,
      animationPreset: s.animationPreset,
      cameraPreset: s.cameraPreset,
      isGizmoDragging: s.isGizmoDragging,
      selectedColor: s.selectedColor,
      materialFinish: s.materialFinish,
      activeApparel: s.activeApparel,
      partColors: s.partColors,
      activeColorMode: s.activeColorMode,
      isWireframe: s.isWireframe,
      testLabMode: s.testLabMode,
      showMannequin: s.showMannequin,
      npcClip: s.npcClip,
      ragdollImpulseNonce: s.ragdollImpulseNonce,
      isArModalOpen: s.isArModalOpen,
      isAccurateColor: s.isAccurateColor,
      mannequinSkin: s.mannequinSkin,
      mannequinColorHex: s.mannequinColorHex,
      npcLayeringEnabled: s.npcLayeringEnabled,
      npcBodyMorphs: s.npcBodyMorphs,
    }))
  );
  const deviceTier = useDeviceTier();

  // Sinkronkan isMobile dengan viewport nyata (<768px) agar Landing Page &
  // Studio selalu menata posisi/skala 3D dengan benar di HP maupun saat resize.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => useConfiguratorStore.getState().setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Track real THREE.DefaultLoadingManager progress -> store studioLoadProgress for Preloader
  useEffect(() => {
    const store = useConfiguratorStore.getState();
    store.setStudioLoadProgress(30);
    const mgr = THREE.DefaultLoadingManager;
    const prevStart = mgr.onStart;
    const prevProgress = mgr.onProgress;
    const prevLoad = mgr.onLoad;
    mgr.onStart = (url, loaded, total) => {
      try { prevStart?.(url, loaded, total); } catch {}
      useConfiguratorStore.getState().setStudioLoadProgress(40);
    };
    mgr.onProgress = (url, loaded, total) => {
      try { prevProgress?.(url, loaded, total); } catch {}
      if (total > 0) {
        const pct = 40 + Math.round((loaded / total) * 52);
        useConfiguratorStore.getState().setStudioLoadProgress(pct);
      }
    };
    mgr.onLoad = () => {
      try { prevLoad?.(); } catch {}
      useConfiguratorStore.getState().setStudioLoadProgress(94);
    };
    return () => {
      mgr.onStart = prevStart;
      mgr.onProgress = prevProgress;
      mgr.onLoad = prevLoad;
    };
  }, []);

  // PERF 14 Sep 2026 cermin CanvasStageMobile: dengar webglcontextlost/
  // restored di kanvas R3F. Hilang → tampilkan tombol reload (remount Canvas
  // = konteks baru); pulih → tutup fallback. Tanpa ini kanvas mati diam.
  const [contextLost, setContextLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const retryCountRef = useRef(0);

  useEffect(() => {
    if (!contextLost) {
      retryCountRef.current = 0;
      return;
    }
    // Auto-recovery 1x setelah 1.5 detik jika GPU hanya mengalami reset transien
    if (retryCountRef.current < 1) {
      retryCountRef.current += 1;
      const timer = setTimeout(() => {
        setCanvasKey((k) => k + 1);
        setContextLost(false);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [contextLost]);

  // B1: frameloop="demand" saat idle — tiru pola TERBUKTI mobile
  // (CanvasStageMobile.tsx:83). 'always' hanya saat animasi berjalan:
  // story-float, putar otomatis, preset wind/walking/knit, transisi preset
  // kamera, drag gizmo, + jendela transien 800ms tiap ganti warna/finish/
  // apparel/mode-warna-part/wireframe agar easing.dampC sempat konvergen mulus
  // (demand hanya render 1 frame per commit React). Tanpa partColors/
  // activeColorMode/isWireframe di deps, ganti warna part & toggle wireframe
  // hanya dapat 1 frame demand = loncatan warna kasar (audit). OrbitControls
  // drei memanggil invalidate() sendiri tiap interaksi, jadi orbit/zoom
  // idle-demand tetap responsif.
  const [transientMotion, setTransientMotion] = useState(true);
  useEffect(() => {
    setTransientMotion(true);
    // PERF 14 Sep 2026: 3000→800ms cermin mobile (CanvasStageMobile) — cukup
    // untuk easing.dampC konvergen; idle lebih cepat turun ke demand (0fps).
    const t = setTimeout(() => setTransientMotion(false), 800);
    return () => clearTimeout(t);
  }, [selectedColor, materialFinish, activeApparel, partColors, activeColorMode, isWireframe, showMannequin, npcClip, ragdollImpulseNonce, isArModalOpen, mannequinSkin, mannequinColorHex, npcLayeringEnabled, npcBodyMorphs]);
  const needsContinuous =
    viewMode === "story" ||
    isRotating ||
    animationPreset !== "static" ||
    (showMannequin && npcClip !== "idle") ||
    testLabMode !== "none" ||
    cameraPreset !== null ||
    isGizmoDragging ||
    transientMotion;

  // B1: preserveDrawingBuffer:false permanen (hemat VRAM, hindari slow-path
  // WebGL). Ekspor PNG tetap TIDAK blank: onCreated menambal toDataURL kanvas
  // ini agar render sinkron sekali sebelum baca piksel — buffer masih valid
  // dalam task yang sama. CustomizerDrawer.handleExportPNG tak perlu diubah.
  // Trade-off jujur: (1) PNG ekspor melewati EffectComposer, jadi tanpa
  // bloom/vignette di tier-high (mockup bersih untuk produksi — justru pas);
  // (2) video 360 via captureStream aman karena saat rekam isRotating=true
  // sehingga frameloop otomatis 'always'.
  const handleCreated = (state: RootState) => {
    try {
      useConfiguratorStore.getState().setStudioLoadProgress(38);
      const { gl, scene, camera } = state;
      const canvas = gl.domElement;
      // Cermin CanvasStageMobile: context hilang → fallback + tombol reload.
      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
      };
      canvas.addEventListener("webglcontextlost", handleContextLost, false);
      canvas.addEventListener("webglcontextrestored", handleContextRestored, false);
      const origToDataURL = canvas.toDataURL.bind(canvas) as (...a: any[]) => string;
      (canvas as any).toDataURL = (...args: any[]) => {
        // DPR ekspor PNG KUNCI 3 — mockup ultra tajam di semua resolusi
        let prevDpr = 0;
        try {
          prevDpr = gl.getPixelRatio();
          if (prevDpr !== 3) state.setDpr(3);
          gl.render(scene, camera);
          const url = origToDataURL(...args);
          if (prevDpr !== 0 && prevDpr !== 3) {
            state.setDpr(prevDpr);
            try {
              gl.render(scene, camera);
            } catch { }
          }
          return url;
        } catch {
          return origToDataURL(...args);
        }
      };

      // Cek ketersediaan mesh pakaian 3D (apakah model GLTF sudah tuntas dimuat)
      (canvas as any).hasApparelMesh = (): boolean => {
        let found = false;
        scene.traverse((obj) => {
          if (
            (obj as any).isMesh &&
            obj.name !== "studio-floor" &&
            (obj as any).geometry?.attributes?.position?.count > 100
          ) {
            found = true;
          }
        });
        return found;
      };

      // Engine Ekspor Resolusi Tinggi (2K/HD/Standard) & Latar Transparan (PNG Alpha / WebP)
      (canvas as any).exportMockup = async (options?: {
        resolution?: "standard" | "hd" | "2k";
        transparent?: boolean;
        side?: "front" | "back";
        aspectRatio?: number;
        format?: "png" | "webp";
        quality?: number;
      }): Promise<string> => {
        const res = options?.resolution || "2k";
        const isTransparent = options?.transparent !== false;
        const targetDim = res === "standard" ? 1024 : res === "hd" ? 1536 : 2048;

        const rect = canvas.getBoundingClientRect();
        const aspect =
          typeof options?.aspectRatio === "number" && options.aspectRatio > 0
            ? options.aspectRatio
            : rect.width && rect.height
              ? rect.width / rect.height
              : 1;

        let w = targetDim;
        let h = Math.round(targetDim / aspect);
        if (aspect < 1) {
          h = targetDim;
          w = Math.round(targetDim * aspect);
        }

        const prevClearAlpha = gl.getClearAlpha();
        const prevClearColor = new THREE.Color();
        gl.getClearColor(prevClearColor);
        const prevAspect = (camera as any).aspect;
        const prevView = (camera as any).view ? { ...(camera as any).view } : null;
        const prevCamPos = camera.position.clone();
        const prevCamQuat = camera.quaternion.clone();
        const hiddenObjects: THREE.Object3D[] = [];

        if (isTransparent) {
          gl.setClearColor(0x000000, 0);
          scene.traverse((obj) => {
            if (
              obj.name === "studio-floor" ||
              ((obj as any).isMesh &&
                (obj as any).receiveShadow &&
                !(obj as any).castShadow &&
                obj.position.y < -0.5)
            ) {
              if (obj.visible) {
                obj.visible = false;
                hiddenObjects.push(obj);
              }
            }
          });
        } else {
          const stTheme = useConfiguratorStore.getState().studioTheme;
          const solidHex =
            stTheme === "gallery" ? "#D8E0EC" : stTheme === "concrete" ? "#141518" : "#0A0B10";
          gl.setClearColor(solidHex, 1);
        }

        try {
          gl.setSize(w, h, false);
          // 1. Bersihkan frustum skew/shear bawaan drawer (-280px) -> Nol kemiringan (0% tilt)!
          (camera as any).clearViewOffset?.();

          // 2. Presisi Poros Kamera Tegak Lurus & Auto-Zoom Proporsional (Hero 88% Fill)
          const st = useConfiguratorStore.getState();
          const cx = st.modelPosX || 0;
          const cy = st.modelPosY || 0;

          // Hitung Bounding Box mesh pakaian untuk auto-framing heroik
          const apparelBox = new THREE.Box3();
          let apparelMeshCount = 0;
          scene.traverse((obj) => {
            if (
              (obj as any).isMesh &&
              obj.name !== "studio-floor" &&
              !obj.name.toLowerCase().includes("mannequin") &&
              !obj.name.toLowerCase().includes("floor") &&
              !obj.name.toLowerCase().includes("ground") &&
              !obj.name.toLowerCase().includes("shadow") &&
              !obj.name.toLowerCase().includes("helper") &&
              (obj as any).geometry?.attributes?.position?.count > 50
            ) {
              apparelBox.expandByObject(obj);
              apparelMeshCount++;
            }
          });

          let targetX = cx;
          let targetY = cy - 0.08;
          let zoomZ = 1.12;

          if (apparelMeshCount > 0 && !apparelBox.isEmpty()) {
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            apparelBox.getSize(size);
            apparelBox.getCenter(center);

            targetX = center.x;
            targetY = center.y;

            // Sudut pandang FOV vertikal kamera Three.js
            const fovRad =
              ((camera as THREE.PerspectiveCamera).fov || 40) * (Math.PI / 180);
            const tanHalfFov = Math.tan(fovRad / 2);
            const frameAspect = w / h;

            // Target isi 88% frame (heroic framing, margin 6% sekeliling tanpa terpotong)
            const targetFillRatio = 0.88;
            const distForHeight = size.y / 2 / (tanHalfFov * targetFillRatio);
            const distForWidth =
              size.x / 2 / (tanHalfFov * frameAspect * targetFillRatio);

            zoomZ = Math.max(distForHeight, distForWidth);
            // Batas aman [0.55m s/d 2.0m]
            zoomZ = Math.max(0.55, Math.min(zoomZ, 2.0));
          } else {
            // Preset fallback per-apparel jika bounding box kosong
            const apparel = st.activeApparel;
            zoomZ =
              apparel === "hoodie"
                ? 1.25
                : apparel === "pants"
                  ? 1.45
                  : apparel === "cap"
                    ? 0.70
                    : 1.10;
            targetY = apparel === "pants" ? cy - 0.25 : cy - 0.08;
          }

          if (options?.side === "back") {
            camera.position.set(targetX, targetY, -zoomZ);
            camera.lookAt(targetX, targetY, 0);
          } else if (options?.side === "front") {
            camera.position.set(targetX, targetY, zoomZ);
            camera.lookAt(targetX, targetY, 0);
          }

          if ((camera as any).aspect !== undefined) {
            (camera as any).aspect = w / h;
            camera.updateProjectionMatrix();
          }

          gl.render(scene, camera);
          const outFormat = options?.format === "webp" ? "image/webp" : "image/png";
          const outQuality = options?.quality ?? 0.92;
          return origToDataURL(outFormat, outQuality);
        } finally {
          for (const obj of hiddenObjects) {
            obj.visible = true;
          }
          if (isTransparent) {
            gl.setClearColor(prevClearColor, prevClearAlpha);
          } else {
            gl.setClearColor(prevClearColor, prevClearAlpha);
          }
          camera.position.copy(prevCamPos);
          camera.quaternion.copy(prevCamQuat);
          gl.setSize(rect.width || 800, rect.height || 600, false);
          if (prevView && prevView.enabled) {
            (camera as any).setViewOffset?.(
              prevView.fullWidth,
              prevView.fullHeight,
              prevView.offsetX,
              prevView.offsetY,
              prevView.width,
              prevView.height
            );
          }
          if ((camera as any).aspect !== undefined && prevAspect !== undefined) {
            (camera as any).aspect = prevAspect;
            camera.updateProjectionMatrix();
          }
          try {
            gl.render(scene, camera);
          } catch { }
        }
      };
    } catch { }
  };

  // PERF (ganti E1 lama): preload PRIORITAS (kandidat pertama = draco/
  // master, tanpa HEAD probe = hemat 6 round-trip + kebal HEAD diblokir) —
  // HANYA apparel aktif + tetangga katalog, dijadwalkan saat idle agar tak
  // berebut bandwidth first paint. Fallback DIAM: rantai draco→master→legacy
  // di tiap model via SilentModelFallback (404 = turun rantai, tanpa error).
  // Urutan = urutan picker katalog. Celana coming-soon (pants/shorts):
  // file tunggal non-Draco, ikut diprefetch sebagai tetangga (murah).
  useEffect(() => {
    if (!deviceTier.isResolved || showMannequin) return;
    const set = deviceTier.tier === "low" || deviceTier.tier === "no-webgl" ? "low" : "high";
    const firstOf = (c: { high: string[]; low: string[] }) => c[set][0] as string | undefined;
    const priorityFor = (apparel: string): string | undefined => {
      switch (apparel) {
        case "hoodie":
          return firstOf(HOODIE_MODEL_CANDIDATES);
        case "shirt":
          return firstOf(JACKET_MODEL_CANDIDATES);
        case "longsleeve":
          return firstOf(LONGSLEEVE_MODEL_CANDIDATES);
        case "crewneck":
          return firstOf(CREWNECK_MODEL_CANDIDATES);
        case "cap":
          return firstOf(CAP_MODEL_CANDIDATES);
        case "pants":
          // F2-fix: varian draco tak ada di disk (Draco soft-disable) — non-Draco.
          return "/models/pants.glb?v=20";
        case "shorts":
          return "/models/shorts.glb?v=20";
        case "tshirt":
        default:
          return firstOf(TSHIRT_MODEL_CANDIDATES);
      }
    };
    const order = ["tshirt", "longsleeve", "crewneck", "hoodie", "shirt", "cap", "pants", "shorts"];
    const idx = order.indexOf(activeApparel);
    const wanted = [activeApparel, order[idx - 1], order[idx + 1]].filter(Boolean) as string[];
    const urls = wanted
      .map((a) => priorityFor(a))
      .filter((u): u is string => !!u);
    let handle: number | null = null;
    const run = () => {
      for (const url of urls) {
        try {
          useGLTF.preload(url);
        } catch { }
      }
    };
    try {
      if (typeof window !== "undefined" && typeof (window as any).requestIdleCallback === "function") {
        handle = (window as any).requestIdleCallback(run, { timeout: 2000 });
      } else {
        handle = setTimeout(run, 1200) as unknown as number;
      }
    } catch {
      handle = null;
    }
    return () => {
      try {
        if (handle === null) return;
        if (typeof window !== "undefined" && typeof (window as any).cancelIdleCallback === "function") {
          (window as any).cancelIdleCallback(handle);
        } else {
          clearTimeout(handle);
        }
      } catch { }
    };
  }, [deviceTier.isResolved, deviceTier.tier, activeApparel, showMannequin]);

  // Tajamkan render desktop high-tier hingga DPR 2 dengan hardware MSAA native
  // (menghilangkan softening dari EffectComposer offscreen multisampling=0).
  const cappedMaxDpr = deviceTier.tier === "high" ? 2 : deviceTier.maxDpr;

  const isFlashlightMode = testLabMode === "flashlight";

  const themeBgHex =
    isFlashlightMode
      ? "#050505"
      : studioTheme === "gallery"
        ? "#F8FAFC"
        : studioTheme === "concrete"
          ? "#141518"
          : "#090A0F";
  // M2.6: gradient studio via CSS (nol biaya GPU, semua tier — ganti
  // plane gradient 3D yang butuh draw call + depth tuning). Lantai 3D
  // (lingkaran matte + reflektor high-tier) ada di StudioLighting.
  const themeGradientTo =
    isFlashlightMode
      ? "#000000"
      : studioTheme === "gallery"
        ? "#E2E8F0"
        : studioTheme === "concrete"
          ? "#0E0F12"
          : "#090A0F";

  const isInteractive = viewMode === "studio" || isHideWebsiteUI;

  return (
    <>
      {process.env.NODE_ENV !== "production" ? <DevLevaPanel /> : null}
      {contextLost ? (
        <div className="webgl-canvas-container w-full h-full flex flex-col items-center justify-center p-6 text-center rounded-3xl border border-border-subtle transition-colors">
          <p className="text-sm font-bold text-amber-400 mb-1">Akselerasi Grafis 3D Terputus</p>
          <p className="text-xs text-text-muted max-w-sm mb-3">
            Driver GPU browser sempat mereset WebGL (biasa terjadi saat memori GPU penuh atau banyak tab aktif di localhost).
          </p>
          <div className="flex flex-wrap gap-2 justify-center">
            <button
              onClick={() => {
                setCanvasKey((k) => k + 1);
                setContextLost(false);
              }}
              className="px-4 py-2 rounded-xl bg-brand-accent text-white text-xs font-bold transition-[color,background-color,border-color,opacity,transform,box-shadow] shadow-md hover:brightness-110 active:scale-95"
            >
              Muat Ulang Studio 3D
            </button>
            <button
              onClick={() => window.location.reload()}
              className="px-3 py-2 rounded-xl bg-surface border border-border-subtle text-text-muted hover:text-text-primary text-xs font-mono transition-[color,background-color,border-color,opacity,transform,box-shadow] active:scale-95"
            >
              Segarkan Halaman (F5)
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`webgl-canvas-container transition-colors duration-500 ${
            isInteractive
              ? interactionTool === "pan"
                ? "interactive cursor-move"
                : "interactive cursor-grab active:cursor-grabbing"
              : ""
          }`}
          // TOUCH: pan-y agar 1-jari horizontal = rotate 3D, swipe vertikal =
          // scroll halaman (cermin perilaku mobile TouchOrbitControls).
          style={{
            backgroundColor: themeBgHex,
            backgroundImage:
              studioTheme === "gallery" && !isFlashlightMode
                ? "radial-gradient(ellipse at 62% 44%, #FFFFFF 0%, #F5F7FA 58%, #EAEFF6 100%)"
                : `linear-gradient(180deg, ${themeBgHex} 0%, ${themeGradientTo} 100%)`,
            touchAction: "pan-y",
          }}
        >
          <Canvas
            // PERF: stabilkan key agar transisi isResolved tidak memaksa WebGL remount + re-compile shader.
            // TOUCH: pan-y selaras container (swipe vertikal = scroll halaman).
            style={{ touchAction: "pan-y" }}
            key={`k${canvasKey}`}
            shadows={deviceTier.enableShadows}
            dpr={[1, cappedMaxDpr]}
            frameloop={isArModalOpen ? "never" : needsContinuous ? "always" : "demand"}
            // M2.10: fov 40 TETAP (klaim skala cm/DPI tak boleh drift). Z=1.46 untuk tampilan megah dengan elevasi aman dari HUD dock. near 0.02 anti-clipping macro zoom
            camera={{ position: [0, 0.01, 1.46], fov: 40, near: 0.02, far: 20 }}
            gl={{
              antialias: true,
              powerPreference: "high-performance",
              toneMapping: THREE.ACESFilmicToneMapping,
              // M2.9: exposure KUNCI 1.0 semua tema (dulu 1.05/1.15 = hitam
              // jadi abu susu). Sinkron dengan ReactiveExposure StudioLighting.
              toneMappingExposure: 1.0,
              preserveDrawingBuffer: false,
            }}
            onCreated={handleCreated}
          >
            <SceneDisposer />
            <PerfAdaptive isHighTier={deviceTier.tier === "high"} />
            {process.env.NODE_ENV !== "production" ? (
              <DevPerfInCanvas baseMaxDpr={cappedMaxDpr} />
            ) : null}
            <Suspense fallback={null}>
              <StudioLighting />
              <ApparelMeshRenderer />
              <TestLabOverlay3D />
              <ModelTransformMirror />
              <CameraRig targetPosition={camPos} targetLookAt={lookAtPos} />
              {deviceTier.tier === "high" && !isAccurateColor && !isArModalOpen && viewMode === "studio" && (
                <SilentModelFallback fallback={null}>
                  <Suspense fallback={null}>
                    <LazyHighTierPostFX />
                  </Suspense>
                </SilentModelFallback>
              )}
            </Suspense>
          </Canvas>
        </div>
      )}
    </>
  );
};
