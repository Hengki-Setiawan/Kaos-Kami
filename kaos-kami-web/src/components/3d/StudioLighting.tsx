"use client";

import React, { Suspense, useEffect, useMemo } from "react";
import { Color } from "three";
import { ContactShadows, MeshReflectorMaterial } from "@react-three/drei";
import { StudioEnvironment } from "./StudioEnvironment";
import { useThree } from "@react-three/fiber";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";
import { useDeviceTier } from "@/hooks/useDeviceTier";

// B2: exposure reaktif terhadap store. Sejak M2.9 exposure DIKUNCI 1.0 semua
// tema (akurat cetak) — komponen ini mempertahankannya bila ada kode lain
// yang mengubah exposure di tengah jalan.
const ReactiveExposure: React.FC<{ value: number }> = ({ value }) => {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    try {
      gl.toneMappingExposure = value;
      invalidate();
    } catch {}
  }, [gl, value, invalidate]);
  return null;
};

// M2.6: lantai studio — lingkaran matte receiveShadow + refleksi TIPIS khusus
// high-tier (mixStrength 0.08 dalam rentang 0.05–0.12). Tier mid/low = matte
// polos (nol biaya shader reflektor di HP).
const StudioFloor: React.FC<{ color: string; reflective: boolean; isLight: boolean }> = ({ color, reflective, isLight }) => {
  const reflectorArgs = useMemo(
    () => ({
      blur: [280, 60] as [number, number],
      resolution: 1024,
      mixBlur: 1,
      mixStrength: 0.08,
      roughness: 0.9,
      depthScale: 1,
      minDepthThreshold: 0.4,
      maxDepthThreshold: 1.4,
      color,
      metalness: 0,
      mirror: 0.5,
    }),
    [color]
  );
  return (
    <group name="studio-floor">
      {/* Podium/lantai studio tepat di bawah hem baju & ContactShadows (-0.82) */}
      <mesh name="studio-floor" rotation-x={-Math.PI / 2} position={[0, -0.84, 0]} receiveShadow>
        <circleGeometry args={[isLight ? 1.55 : 2.8, 64]} />
        {reflective && !isLight ? (
          <MeshReflectorMaterial {...reflectorArgs} />
        ) : (
          <meshStandardMaterial
            color={color}
            roughness={0.96}
            metalness={0}
            envMapIntensity={isLight ? 0.25 : 0.5}
          />
        )}
      </mesh>
      {/* Ring tepi tipis panggung studio agar batas lantai tegas namun tetap bersih */}
      <mesh name="studio-floor" rotation-x={-Math.PI / 2} position={[0, -0.838, 0]}>
        <ringGeometry args={[isLight ? 1.535 : 2.78, isLight ? 1.55 : 2.8, 64]} />
        <meshBasicMaterial color={isLight ? "#94a3b8" : "#1e293b"} transparent opacity={isLight ? 0.35 : 0.35} />
      </mesh>
    </group>
  );
};

export const StudioLighting: React.FC = () => {
  const { studioTheme, lightingPreset, selectedColor, testLabMode, inspectMode, viewMode, activePhase, isMobile, isArModalOpen } = useConfiguratorStore(
    useShallow((s) => ({
      studioTheme: s.studioTheme,
      lightingPreset: s.lightingPreset,
      selectedColor: s.selectedColor,
      testLabMode: s.testLabMode,
      inspectMode: s.inspectMode,
      viewMode: s.viewMode,
      activePhase: s.activePhase,
      isMobile: s.isMobile,
      isArModalOpen: s.isArModalOpen,
    }))
  );
  // Tiering HP: tier-low = rig ramping (hemi+key+fill+rear), TANPA spot /
  // IBL / reflektor / shadow-map agar HP kentang tetap ringan.
  const { tier } = useDeviceTier();
  const isLow = tier === "low" || tier === "no-webgl";
  const isHigh = tier === "high";

  // Redupkan pencahayaan ruangan saat mode Senter 3D aktif (kecuali di dalam modal AR)
  const isFlashlight = testLabMode === "flashlight" && !isArModalOpen;
  const testLabDim = isFlashlight ? 0.04 : 1.0;

  const isLightMode = !isFlashlight && studioTheme === "gallery";
  const shadowColor = isLightMode ? "#707080" : "#050508";
  const floorColor =
    isFlashlight
      ? "#030304"
      : studioTheme === "gallery"
        ? "#BCC7D6"
        : studioTheme === "concrete"
          ? "#141518"
          : "#0A0B10";

  // A1: lampu ADAPTIF warna kain — jaga minimum 0.82 agar kain gelap (Navy/Hitam) tetap punya kontras lipatan & sheen benang!
  const lum = (() => {
    try {
      const c = new Color(selectedColor as any);
      return c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
    } catch {
      return 0.5;
    }
  })();
  const darkFactor = Math.min(1, Math.max(0.82, 0.82 + lum * 0.8));
  const k = (v: number) => v * (isLightMode ? 1 : darkFactor);

  // Kalibrasi suhu warna lampu berdasarkan SUASANA CAHAYA (Golden, Sunset, Galeri)
  const isGolden = lightingPreset === "golden";
  const isSunset = lightingPreset === "sunset";

  const keyColor = isGolden ? "#fff4e5" : isSunset ? "#ffab7c" : "#ffffff";
  const fillColor = isGolden ? "#ffe8cc" : isSunset ? "#ffccbc" : lightingPreset === "cyber" ? "#38bdf8" : isLightMode ? "#e2e8f0" : "#dbeafe";
  const rimColor = isGolden ? "#ffd54f" : isSunset ? "#ff7043" : lightingPreset === "cyber" ? "#ff6a00" : isLightMode ? "#bfdbfe" : "#93c5fd";

  const hemiSky = isGolden
    ? "#fff8f0"
    : isSunset
    ? "#ffedd5"
    : lightingPreset === "cyber"
    ? "#1e293b"
    : isLightMode
    ? "#F8FAFC"
    : "#f1f3f9";

  const hemiGround = isGolden
    ? "#3a2b1c"
    : isSunset
    ? "#3a1d12"
    : isLightMode
    ? "#64748B"
    : "#2a2b30";

  const hemiIntensity = (isLightMode ? (lum > 0.65 ? 0.58 : 0.72) : 0.4) * testLabDim;

  const keyIntensity = (lightingPreset === "cyber" ? k(2.2) : isLightMode ? (lum > 0.65 ? 1.68 : 1.9) : k(2.3)) * testLabDim;
  const fillIntensity = (isLightMode ? (lum > 0.65 ? 0.58 : 0.62) : k(0.55)) * testLabDim;
  const spotIntensity = (isLightMode ? (lum > 0.65 ? 0.42 : 0.45) : k(0.6)) * testLabDim;
  const rimIntensity = (lightingPreset === "cyber" ? k(0.8) : isLightMode ? (lum > 0.65 ? 1.05 : 0.55) : k(0.8)) * testLabDim;

  return (
    <>
      {/* M2.9: exposure KUNCI 1.0 semua tema (gallery/obsidian/concrete). */}
      <ReactiveExposure value={1.0} />

      {/* M2.1 IBL prosedural TANPA unduhan (ganti preset CDN "city" yang
          gagal ERR_CONNECTION_RESET di jaringan terbatas — bukti QA headless).
          Nol byte, jalan offline, semua tier (PMREM sekali jalan, murah).
          background=false = hanya pantulan, backdrop studio tak berubah. */}
      <StudioEnvironment />

      {/* M2.4: ambient → hemisphere (langit vs tanah dibedakan agar lipatan
          terbaca, bukan flat seperti ambientLight tunggal). */}
      <hemisphereLight args={[hemiSky, hemiGround, hemiIntensity]} />

      {/* 2. Key depan-kanan — shadow 2048px + radius 2.5 di high-tier agar lipatan kain tajam */}
      <directionalLight
        position={[2.8, 5.0, 4.0]}
        intensity={keyIntensity}
        color={keyColor}
        castShadow={!isLow}
        shadow-mapSize={[isHigh ? 2048 : 1024, isHigh ? 2048 : 1024]}
        shadow-bias={-0.0002}
        shadow-normalBias={0.025}
        shadow-radius={2.5}
        shadow-camera-near={0.5}
        shadow-camera-far={15}
        shadow-camera-left={-1.5}
        shadow-camera-right={1.5}
        shadow-camera-top={1.5}
        shadow-camera-bottom={-1.5}
      />

      {/* 3. Fill depan-kiri */}
      <directionalLight
        position={[-3.5, 3, 3]}
        intensity={fillIntensity}
        color={fillColor}
      />

      {/* 4. Rim belakang (lembut di mode terang agar kain putih terangkat tegas) */}
      <directionalLight
        position={[0, 4, -5]}
        intensity={rimIntensity}
        color={rimColor}
      />

      {/* 6. Cahaya pemahat kerah/lipatan dari atas-depan */}
      {!isLow && (
        <spotLight position={[0.5, 5.0, 2.5]} intensity={spotIntensity * 1.4} angle={0.55} penumbra={0.75} color="#ffffff" />
      )}

      {/* 7. PERF #5: point bawah 0.25 HANYA mid — high DIHAPUS (−1 evaluasi
          cahaya per fragmen; siluet high dipegang rear 0.8 + spot kerah,
          beda visual ≈nol di mockup). */}
      {!isLow && !isHigh && (
        <pointLight
          position={[0, -2.5, 1.5]}
          intensity={0.25}
          color={lightingPreset === "cyber" ? "#ff4500" : isLightMode ? "#ffffff" : "#ffe8d6"}
        />
      )}

      {/* Panggung 3D: podium studio matte + ContactShadows tepat di bawah kaos */}
      {viewMode === "story" ? (
        <group
          name="story-stage-shadow"
          position={[
            isMobile ? 0 : activePhase === 1 ? 0.88 : activePhase === 2 ? 0.72 : activePhase === 3 ? -0.68 : 0,
            -0.78,
            0,
          ]}
        >
          <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
            <circleGeometry args={[0.62, 64]} />
            <meshStandardMaterial
              color={isLightMode ? "#BAC6D6" : "#13151B"}
              roughness={0.94}
              metalness={0}
              envMapIntensity={0.25}
            />
          </mesh>
          <mesh rotation-x={-Math.PI / 2} position={[0, -0.018, 0]}>
            <ringGeometry args={[0.608, 0.62, 64]} />
            <meshBasicMaterial color={isLightMode ? "#94A3B8" : "#334155"} transparent opacity={0.42} />
          </mesh>
          <ContactShadows
            position={[0, 0, 0]}
            opacity={isLightMode ? 0.36 : 0.44}
            scale={1.35}
            blur={2.4}
            far={2.4}
            frames={1}
            resolution={isLow ? 256 : 512}
            color={shadowColor}
          />
        </group>
      ) : !isArModalOpen ? (
        <>
          <StudioFloor color={floorColor} reflective={isHigh} isLight={isLightMode} />
          <group name="studio-floor">
            <ContactShadows
              position={[0, -0.82, 0]}
              opacity={isLightMode ? 0.34 : 0.35}
              scale={3.0}
              blur={2.4}
              far={3.5}
              frames={1}
              resolution={isLow ? 256 : 512}
              color={shadowColor}
            />
          </group>
        </>
      ) : null}
    </>
  );
};
