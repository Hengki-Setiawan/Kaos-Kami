"use client";

import React, { Suspense, useMemo, useRef, useState, useEffect } from "react";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, useGLTF, Decal, useTexture } from "@react-three/drei";
import { RotateCw, RefreshCw, ZoomIn, ZoomOut, Sun, Moon, Maximize2, Minimize2, X } from "lucide-react";
import type { ApparelType } from "@/lib/constants";
import { extractApparelGeometry } from "@/lib/extractApparelGeometry";
import { SilentModelFallback } from "@/components/ui/ModelErrorBoundary";
import { isSafeImageUrl } from "@/lib/safeUrl";

interface Showcase3DOrbitViewerProps {
  apparelSlug: ApparelType;
  colorHex: string;
  frontDecalUrl?: string | null;
  className?: string;
}

const APPAREL_MODEL_PATHS: Record<string, string> = {
  tshirt: "/models/tee-basic.glb?v=20",
  hoodie: "/models/hoodie-blue.glb?v=20",
  shirt: "/models/jacket.glb?v=20",
  crewneck: "/models/sweater.glb?v=20",
  longsleeve: "/models/longsleeve.glb?v=20",
  cap: "/models/cap.glb?v=20",
  pants: "/models/pants.glb?v=20",
  shorts: "/models/shorts.glb?v=20",
};

function getSafeTextureUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith("data:") || url.startsWith("blob:") || url.startsWith("/")) return url;
  return `/api/proxy-image?url=${encodeURIComponent(url)}`;
}

/**
 * Decal Sablon DTF di dada model 3D
 */
function ShowcaseDecal({ url }: { url: string }) {
  const proxiedUrl = useMemo(() => getSafeTextureUrl(url), [url]);
  const texture = useTexture(proxiedUrl);

  useEffect(() => {
    if (texture) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      texture.needsUpdate = true;
    }
  }, [texture]);

  const aspect = useMemo(() => {
    const w = (texture.image as any)?.width || 1;
    const h = (texture.image as any)?.height || 1;
    return w > 0 && h > 0 ? w / h : 1;
  }, [texture]);

  const [scaleX, scaleY] = useMemo(() => {
    const base = 0.32;
    if (aspect >= 1) {
      return [base, base / aspect];
    } else {
      return [base * aspect, base];
    }
  }, [aspect]);

  return (
    <Decal
      position={[0, 0.05, 0.16]}
      rotation={[0, 0, 0]}
      scale={[scaleX, scaleY, 0.28]}
      map={texture}
    />
  );
}

function SafeShowcaseDecal({ url }: { url: string | null | undefined }) {
  if (!url || !isSafeImageUrl(url)) return null;
  return (
    <SilentModelFallback fallback={null}>
      <Suspense fallback={null}>
        <ShowcaseDecal url={url.trim()} />
      </Suspense>
    </SilentModelFallback>
  );
}

/**
 * Centered Apparel Model rendered as a single unified geometry.
 */
function Garment3D({
  path,
  colorHex,
  isFullscreen,
  frontDecalUrl,
}: {
  path: string;
  colorHex: string;
  isFullscreen?: boolean;
  frontDecalUrl?: string | null;
}) {
  const gltf = useGLTF(path) as any;

  // Extract, harmonize, merge, and mathematically center at (0, 0, 0)
  const geometry = useMemo(() => {
    if (!gltf?.scene) return null;
    return extractApparelGeometry(gltf.scene);
  }, [gltf.scene, path]);

  // Dynamic fabric material with realistic cotton / fleece finish
  const material = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.82,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
  }, [colorHex]);

  useEffect(() => {
    return () => {
      try {
        geometry?.dispose();
      } catch {}
    };
  }, [geometry]);

  useEffect(() => {
    return () => {
      try {
        material.dispose();
      } catch {}
    };
  }, [material]);

  // Uniform scale so every apparel fits beautifully inside the view
  const scale = useMemo(() => {
    if (!geometry) return 1.0;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    if (!box) return 1.0;
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y);
    // 0.96 preserves 15-20% breathing room in portrait & square aspect ratio views
    const targetDim = isFullscreen ? 1.25 : 0.96;
    return maxDim > 0 ? targetDim / maxDim : 1.0;
  }, [geometry, isFullscreen]);

  if (!geometry) return null;

  return (
    <mesh
      castShadow
      receiveShadow
      geometry={geometry}
      material={material}
      scale={[scale, scale, scale]}
      position={[0, 0, 0]}
    >
      {frontDecalUrl ? <SafeShowcaseDecal url={frontDecalUrl} /> : null}
    </mesh>
  );
}

function Loader() {
  return (
    <mesh>
      <boxGeometry args={[0.4, 0.4, 0.4]} />
      <meshStandardMaterial color="#888888" wireframe />
    </mesh>
  );
}

export const Showcase3DOrbitViewer: React.FC<Showcase3DOrbitViewerProps> = ({
  apparelSlug,
  colorHex,
  frontDecalUrl,
  className,
}) => {
  const [autoRotate, setAutoRotate] = useState(false);
  const [bgTheme, setBgTheme] = useState<"dark" | "light">("light");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const controlsRef = useRef<any>(null);
  const modelPath: string = APPAREL_MODEL_PATHS[apparelSlug] || "/models/tee-basic.glb";

  // Escape key closes fullscreen mode
  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFullscreen]);

  const handleResetCamera = () => {
    if (controlsRef.current) {
      controlsRef.current.reset();
      const cam = controlsRef.current.object;
      if (cam) {
        cam.position.set(0, 0, 2.30);
        controlsRef.current.target.set(0, 0, 0);
        controlsRef.current.update();
      }
    }
  };

  const handleZoom = (delta: number) => {
    if (controlsRef.current) {
      const cam = controlsRef.current.object;
      if (cam) {
        const nextZ = Math.min(3.4, Math.max(1.3, cam.position.z + delta));
        cam.position.z = nextZ;
        controlsRef.current.update();
      }
    }
  };

  const isDark = bgTheme === "dark";

  const renderCanvas = (fs = false) => (
    <div className="relative flex-1 w-full h-full min-h-[280px] cursor-grab active:cursor-grabbing select-none">
      <Canvas
        camera={{ position: [0, 0, 2.30], fov: 38 }}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      >
        <ambientLight intensity={isDark ? 1.4 : 1.7} />
        <directionalLight position={[4, 6, 4]} intensity={isDark ? 1.8 : 2.0} />
        <directionalLight position={[-4, 4, -3]} intensity={isDark ? 1.0 : 1.2} />
        <directionalLight position={[0, -3, 3]} intensity={0.5} />

        <Suspense fallback={<Loader />}>
          <Garment3D
            path={modelPath}
            colorHex={colorHex}
            isFullscreen={fs}
            frontDecalUrl={frontDecalUrl}
          />
        </Suspense>

        <OrbitControls
          ref={controlsRef}
          autoRotate={autoRotate}
          autoRotateSpeed={1.5}
          enablePan={false}
          enableZoom={false}
          minPolarAngle={Math.PI / 2.2}
          maxPolarAngle={Math.PI / 1.8}
          target={[0, 0, 0]}
        />
      </Canvas>

      {/* Top Left Hint: Frameless Minimal */}
      <div
        className={`absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-full backdrop-blur-md text-[11px] font-sans font-medium pointer-events-none transition-colors ${
          isDark
            ? "bg-black/45 text-white/90"
            : "bg-white/75 text-slate-700 shadow-xs"
        }`}
      >
        <RotateCw size={11} className="text-brand-accent" />
        <span>360°</span>
      </div>

      {/* Top Right Fullscreen Button */}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setIsFullscreen(!fs)}
          className={`px-2.5 py-1.5 rounded-full text-[11px] font-sans font-medium backdrop-blur-md transition-[color,background-color,opacity,transform,box-shadow] flex items-center gap-1.5 cursor-pointer ${
            isDark
              ? "bg-black/45 text-white/90 hover:bg-black/65"
              : "bg-white/80 text-slate-700 hover:bg-white shadow-xs"
          }`}
          title={fs ? "Tutup Layar Penuh (Esc)" : "Buka Layar Penuh"}
        >
          {fs ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          <span className="hidden sm:inline">
            {fs ? "Tutup" : "Layar penuh"}
          </span>
        </button>
      </div>

      {/* Bottom Floating Control Dock (Frameless & Sleek) */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1.5 pointer-events-auto">
        {/* Left Side: Auto-Rotate & Theme */}
        <div
          className={`flex items-center gap-0.5 p-1 rounded-full backdrop-blur-md shadow-xs ${
            isDark ? "bg-black/45 text-white/80" : "bg-white/80 text-slate-700"
          }`}
        >
          <button
            type="button"
            onClick={() => setAutoRotate(!autoRotate)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-sans font-medium transition-colors flex items-center gap-1 cursor-pointer ${
              autoRotate
                ? "bg-brand-accent text-white"
                : isDark
                ? "text-white/80 hover:text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
            title="Putaran otomatis"
          >
            <RotateCw size={11} />
            <span>Putar</span>
          </button>

          <button
            type="button"
            onClick={() => setBgTheme((prev) => (prev === "dark" ? "light" : "dark"))}
            className={`px-2.5 py-1 rounded-full text-[11px] font-sans font-medium transition-colors flex items-center gap-1 cursor-pointer ${
              isDark
                ? "text-white/85 hover:text-white"
                : "text-slate-700 hover:text-slate-950"
            }`}
            title="Ganti latar belakang studio"
          >
            {isDark ? <Sun size={11} className="text-amber-400" /> : <Moon size={11} className="text-slate-600" />}
            <span>{isDark ? "Terang" : "Gelap"}</span>
          </button>
        </div>

        {/* Right Side: Zoom & Reset */}
        <div
          className={`flex items-center gap-0.5 p-1 rounded-full backdrop-blur-md shadow-xs ${
            isDark ? "bg-black/45 text-white/80" : "bg-white/80 text-slate-700"
          }`}
        >
          <button
            type="button"
            onClick={() => handleZoom(-0.25)}
            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            title="Perbesar"
            aria-label="Perbesar tampilan 3D"
          >
            <ZoomIn size={12} />
          </button>
          <button
            type="button"
            onClick={() => handleZoom(0.25)}
            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            title="Perkecil"
            aria-label="Perkecil tampilan 3D"
          >
            <ZoomOut size={12} />
          </button>
          <button
            type="button"
            onClick={handleResetCamera}
            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            title="Reset sudut pandang"
            aria-label="Reset sudut pandang 3D"
          >
            <RefreshCw size={12} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Standard In-Modal 3D Card (Frameless studio surface) */}
      <div
        className={`relative w-full rounded-2xl overflow-hidden transition-colors duration-300 flex flex-col ${
          className || "aspect-[4/5] min-h-[340px] md:min-h-[420px]"
        } ${
          isDark
            ? "bg-gradient-to-b from-[#1f2430] to-[#11141c]"
            : "bg-gradient-to-b from-[#f8fafc] to-[#eaeff6]"
        }`}
      >
        {!isFullscreen && renderCanvas(false)}
      </div>

      {/* True Fullscreen 3D Overlay (when Layar Penuh is clicked) */}
      {isFullscreen && (
        <div
          className={`fixed inset-0 z-[120] flex flex-col p-4 sm:p-8 animate-fadeIn transition-colors ${
            isDark ? "bg-[#0e1118]/95" : "bg-[#f8fafc]/95"
          } backdrop-blur-xl`}
        >
          {/* Header Close Bar */}
          <div className="flex items-center justify-between pb-3 mb-3">
            <div className="flex items-center gap-2">
              <span className="font-display font-bold text-sm text-text-primary">
                Inspeksi 3D · {apparelSlug}
              </span>
              <span className="text-[11px] text-brand-accent font-sans font-medium bg-brand-accent/10 px-2.5 py-0.5 rounded-full">
                360° Interaktif
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsFullscreen(false)}
              className="px-3 py-1.5 rounded-full bg-surface text-text-muted hover:text-text-primary shadow-sm transition-colors flex items-center gap-1.5 text-xs font-sans font-medium cursor-pointer"
              title="Tutup Layar Penuh (Esc)"
            >
              <X size={14} />
              <span>Tutup</span>
            </button>
          </div>

          {/* Expanded 3D Canvas */}
          <div className="flex-1 w-full rounded-2xl overflow-hidden relative">
            {renderCanvas(true)}
          </div>
        </div>
      )}
    </>
  );
};
