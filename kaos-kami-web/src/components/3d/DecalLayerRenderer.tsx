"use client";

import React, { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useTexture } from "@react-three/drei";
import { CleanDecal } from "@/components/3d/CleanDecal";
import { useFrame, useThree } from "@react-three/fiber";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useDeviceTier } from "@/hooks/useDeviceTier";
import { useShallow } from "zustand/shallow";
import {
  APPAREL_PHYSICAL_SPECS,
  maxDecalScaleUnits,
  fitScaleToSideBox,
  REAL_WORLD_PRINT_LIMITS,
  surfaceZForApparel,
  getDecal3DPlacement,
  imageAspectCache,
} from "@/lib/scaleCalibration";
import { getApparelSizeScaleFactors } from "@/lib/apparelSizing";
import { isSafeImageUrl } from "@/lib/safeUrl";
import { getFabricNormalMapForArchetype } from "@/lib/proceduralTextures";
import { applyStretchToMaterial, sharedStretchUniforms } from "@/lib/3d/stretchDeform";
import { windDirectionToVec } from "@/lib/3d/windDirection";
import type { DecalLayer } from "@/lib/constants";

const SingleDecalItem: React.FC<{
  decal: DecalLayer;
  surfaceZ: number;
  order: number;
}> = ({ decal, surfaceZ, order }) => {
  const rawDecalUrl = isSafeImageUrl(decal.url) ? decal.url : "/textures/fallback-transparent.png";
  const proxiedDecalUrl =
    rawDecalUrl.startsWith("http://") || rawDecalUrl.startsWith("https://")
      ? `/api/proxy-image?url=${encodeURIComponent(rawDecalUrl)}`
      : rawDecalUrl;
  const uploaded = useTexture(proxiedDecalUrl);

  // JANGAN dispose: drei useTexture cache per-URL dipakai bersama —
  // dispose di sini = flicker/use-after-dispose di decal lain (audit #5c).
  // Cache drei + unmount GC sudah cukup untuk sesi studio.

  const apparel = useConfiguratorStore.getState().activeApparel;
  const { animationPreset, animationSpeed, specialInkEffect, testLabMode, windTunnelSpeed, windDirection, selectedSize } =
    useConfiguratorStore(
      useShallow((s) => ({
        animationPreset: s.animationPreset,
        animationSpeed: s.animationSpeed,
        specialInkEffect: s.specialInkEffect,
        testLabMode: s.testLabMode,
        windTunnelSpeed: s.windTunnelSpeed,
        windDirection: s.windDirection,
        selectedSize: s.selectedSize,
      }))
    );

  // Parameter penempatan 3D terkalibrasi presisi (anti-tembus torso, anti-shearing samping)
  const placement = getDecal3DPlacement(apparel, decal.targetSide, decal.x, decal.y, surfaceZ);
  const posX = placement.position[0];
  const posY = placement.position[1];
  const posZ = placement.position[2];
  // Depth terkalibrasi: CleanDecal secara geometris memfilter segitiga yang tidak menghadap proyektor
  const depthZ = placement.projectionDepth;

  // Komputasi rotasi terpadu: basis orientasi permukaan 3D (kemiringan lengan/rusuk) dikombinasikan dengan rotasi pengguna
  const finalRotation = useMemo(() => {
    const baseEuler = new THREE.Euler(placement.rotation[0], placement.rotation[1], placement.rotation[2], "XYZ");
    const qBase = new THREE.Quaternion().setFromEuler(baseEuler);
    const qUser = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (-decal.rotation * Math.PI) / 180);
    const qFinal = qBase.multiply(qUser);
    const e = new THREE.Euler().setFromQuaternion(qFinal, "XYZ");
    return [e.x, e.y, e.z] as [number, number, number];
  }, [placement.rotation, decal.rotation]);

  // Gunakan anisotropy maksimal GPU (hingga 16x) agar sablon tetap tajam pada sudut miring.
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const { tier } = useDeviceTier();
  const maxAniso = Math.min(16, Math.max(4, gl.capabilities.getMaxAnisotropy?.() || 8));
  if ((uploaded as any).anisotropy !== undefined && (uploaded as any).anisotropy !== maxAniso) {
    (uploaded as any).anisotropy = maxAniso;
    uploaded.needsUpdate = true;
  }
  // M2.8: decal = gambar warna → SRGB eksplisit agar warna layar = file
  // (uji: chart abu + merah/oranye vs file asli). Guard set-sekali seperti
  // anisotropy di atas agar tak re-upload GPU tiap frame.
  if (
    (uploaded as any).colorSpace !== undefined &&
    (uploaded as any).colorSpace !== THREE.SRGBColorSpace
  ) {
    (uploaded as any).colorSpace = THREE.SRGBColorSpace;
    uploaded.needsUpdate = true;
  }

  // Presisi Rasio Aspek Alami & Normalisasi Skala Fisik Nyata (Maksimal 35.0 cm DTF)
  const imgWidth = (uploaded.image as any)?.width || 1;
  const imgHeight = (uploaded.image as any)?.height || 1;
  const aspect = imgWidth > 0 && imgHeight > 0 ? imgWidth / imgHeight : 1;
  if (decal.url && aspect > 0) {
    imageAspectCache.set(decal.url, aspect);
  }

  let normalizedScale = decal.scale;
  // Kunci keras pada batas fisik printhead roll DTF workshop Makassar —
  // batas UNIT dihitung dari multiplier terukur agar 35cm benar-benar tercapai.
  const maxScale = maxDecalScaleUnits(
    useConfiguratorStore.getState().activeApparel,
    decal.targetSide
  );
  normalizedScale = Math.max(
    REAL_WORLD_PRINT_LIMITS.minDecalScaleUnits,
    Math.min(maxScale, normalizedScale)
  );
  // Fit proporsional ke box sisi (SAMA dengan produksi — audit: tampil beda
  // dengan yang dicetak untuk artwork portrait oversize).
  normalizedScale = normalizedScale * fitScaleToSideBox(
    useConfiguratorStore.getState().activeApparel,
    decal.targetSide,
    normalizedScale,
    aspect
  );

  let scaleX = normalizedScale;
  let scaleY = normalizedScale;
  if (aspect >= 1) {
    // Landscape atau Square: lebar dasar, tinggi proporsional
    scaleY = normalizedScale / aspect;
  } else {
    // Portrait: tinggi dasar, lebar proporsional
    scaleX = normalizedScale * aspect;
  }

  // Kompensasi skala S-XXL dari parent apparelMotionGroupRef:
  // Ukuran sablon DTF fisik (cm) HARUS KONSTAN di dunia nyata — pada XXL sablon
  // tampak lebih kecil relatif terhadap lebar kaos, pada S tampak lebih besar.
  const sizeFactors = getApparelSizeScaleFactors(apparel, selectedSize);
  const isSideTarget = decal.targetSide === "side_left" || decal.targetSide === "side_right";
  const renderScaleX = scaleX / (isSideTarget ? sizeFactors.scaleZ : sizeFactors.scaleX);
  const renderScaleY = scaleY / sizeFactors.scaleY;
  const renderDepthZ = depthZ / (isSideTarget ? sizeFactors.scaleX : sizeFactors.scaleZ);

  // 🧲 FISIKA ELASTISITAS DTF (Pull & Stretch Test REAL):
  // Sablon ikut deformasi via SHADER yg sama dengan kain (uniforms bersama di
  // bawah) — bukan lagi diskala terpisah (= double-transform dengan group-scale).
  // scaleX/scaleY di sini murni skala desain (1:1 produksi).

  // Gunakan resolusi pratinjau hingga 2048px untuk desktop & HP modern agar teks/garis kecil tajam;
  // hanya perangkat low-tier yang dibatasi 1024px untuk efisiensi VRAM.
  const previewMaxDim = tier === "low" ? 1024 : 2048;
  const displayMap = useMemo(() => {
    try {
      const img = (uploaded.image as unknown as { width?: number; height?: number }) || {};
      const w = Number((img as { width?: number }).width) || 0;
      const h = Number((img as { height?: number }).height) || 0;
      if (!w || !h || (w <= previewMaxDim && h <= previewMaxDim)) return uploaded;
      if (typeof document === "undefined") return uploaded;
      const s = Math.min(previewMaxDim / w, previewMaxDim / h);
      const cw = Math.max(1, Math.round(w * s));
      const ch = Math.max(1, Math.round(h * s));
      const canvas = document.createElement("canvas");
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext("2d");
      if (!ctx) return uploaded;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(uploaded.image as unknown as CanvasImageSource, 0, 0, cw, ch);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAniso;
      tex.needsUpdate = true;
      return tex;
    } catch {
      return uploaded;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploaded, previewMaxDim, maxAniso]);

  useEffect(() => {
    return () => {
      try {
        if (displayMap !== uploaded) (displayMap as unknown as { dispose?: () => void }).dispose?.();
      } catch { }
    };
  }, [displayMap, uploaded]);

  // 🔦 & 🖨️ TINTA SPESIAL DTF & MATERIAL ANTI-CLIPPING:
  // - 3M Reflective: metalness tinggi, clearcoat glossy tajam, specular perak memantul saat kena senter
  // - Glow-in-the-Dark: fosfor neon hijau/cyan berpendar mandiri di ruang gelap
  // - Gold Foil: kilau logam emas metalik mewah
  // - Holographic: pelangi tipis thin-film iridescence
  // - Standard DTF: matte halus bersatu dengan serat kain
  const is3M = specialInkEffect === "reflective3m";
  const isGlow = specialInkEffect === "glow";
  const isGold = specialInkEffect === "goldfoil";
  const isHolo = specialInkEffect === "holographic";

  const decalMaterial = useMemo(() => {
    const m = new THREE.MeshPhysicalMaterial({
      map: displayMap,
      transparent: true,
      opacity: decal.opacity,
      roughness: is3M ? 0.15 : isGold ? 0.22 : isHolo ? 0.12 : 0.72,
      metalness: is3M ? 0.88 : isGold ? 0.95 : isHolo ? 0.82 : 0,
      sheen: is3M ? 1.0 : isHolo ? 1.0 : 0.0,
      sheenRoughness: is3M ? 0.1 : isHolo ? 0.2 : 0.85,
      sheenColor: is3M
        ? new THREE.Color("#ffffff")
        : isGold
          ? new THREE.Color("#ffe099")
          : isHolo
            ? new THREE.Color("#93c5fd")
            : new THREE.Color("#ffffff"),
      clearcoat: is3M ? 1.0 : isGold ? 0.85 : isHolo ? 1.0 : 0.0,
      clearcoatRoughness: 0.1,
      iridescence: isHolo ? 1.0 : 0.0,
      iridescenceIOR: isHolo ? 1.35 : 1.0,
      iridescenceThicknessRange: isHolo ? [120, 420] : [100, 400],
      emissive: isGlow ? new THREE.Color("#10e870") : new THREE.Color(0x000000),
      emissiveIntensity: isGlow ? 1.0 : 0.0,
      normalMap: typeof window !== "undefined" ? getFabricNormalMapForArchetype(apparel) : null,
      normalScale: new THREE.Vector2(0.08, 0.08),
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6 - order,
      polygonOffsetUnits: -6,
      alphaTest: 0.01,
    });
    // M2.3: alpha-feather tepi ±1–2px via shader — HARUS sebelum applyStretchToMaterial
    // agar applyStretchToMaterial merantai onBeforeCompile & customProgramCacheKey tanpa saling menimpa.
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        "#include <map_fragment>\n\tdiffuseColor.a = smoothstep(0.0, 0.08, diffuseColor.a);"
      );
    };
    m.customProgramCacheKey = () =>
      `kaos-kami-decal-v2-${specialInkEffect}-${order}`;
    // Stretch shader BERSAMA kain (merantai prevOnBeforeCompile di atas).
    applyStretchToMaterial(m, sharedStretchUniforms);
    m.envMapIntensity = is3M ? 2.5 : isGold ? 2.2 : isHolo ? 2.8 : 0.12;
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayMap, order, decal.opacity, apparel, specialInkEffect]);

  // Material milik sendiri → buang saat ganti (tekstur uploaded + weave milik
  // cache bersama — material.dispose() tak menyentuh tekstur, aman).
  useEffect(() => {
    invalidate();
    return () => {
      try {
        decalMaterial.dispose();
      } catch { }
      invalidate();
    };
  }, [decalMaterial, displayMap, invalidate]);



  const decalMeshRef = useRef<THREE.Mesh>(null!);

  useFrame((state) => {
    if (!decalMeshRef.current) return;
    const isWindActive =
      (testLabMode === "windtunnel" || animationPreset === "wind") && windTunnelSpeed > 0;
    if (isWindActive) {
      const time = state.clock.getElapsedTime();
      const wdir = windDirectionToVec(windDirection);
      const speedFactor = windTunnelSpeed / 35;
      const g = (windTunnelSpeed / 100) * 0.45;
      // Gelombang sefase dengan vertex shader kain (dot pos.xy [4.0, 5.0])
      const w1 = Math.sin(time * 2.2 * speedFactor + (posX * 4.0 + posY * 5.0));
      const w2 = Math.sin(time * 4.1 * speedFactor + posY * 9.0 + posX * 6.0) * 0.35;
      const flutter = (w1 + w2) * 0.55 * 0.045 * g;
      const flutterY = wdir.y * flutter + w2 * 0.55 * 0.012 * g;
      decalMeshRef.current.position.set(
        wdir.x * flutter,
        flutterY,
        wdir.z * flutter
      );
      decalMeshRef.current.rotation.set(
        w2 * 0.035 * g,
        w1 * 0.03 * g,
        0
      );
    } else {
      decalMeshRef.current.position.set(0, 0, 0);
      decalMeshRef.current.rotation.set(0, 0, 0);
    }
  });

  const setSelectedDecalId = useConfiguratorStore((s) => s.setSelectedDecalId);

  return (
    <CleanDecal
      ref={decalMeshRef}
      targetSide={decal.targetSide}
      position={[posX, posY, posZ]}
      rotation={finalRotation}
      scale={[renderScaleX, renderScaleY, renderDepthZ]}
      onPointerDown={(e) => {
        e.stopPropagation();
        setSelectedDecalId(decal.id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "auto";
      }}
    >
      <primitive object={decalMaterial} attach="material" />
    </CleanDecal>
  );
};

export const DecalLayerRenderer: React.FC<{
  surfaceZFront?: number;
  surfaceZBack?: number;
}> = ({
  surfaceZFront,
  surfaceZBack,
}) => {
    const { decals, activeApparel } = useConfiguratorStore(
      useShallow((s) => ({ decals: s.decals, activeApparel: s.activeApparel }))
    );
    // surfaceZ SSOT per apparel (audit #6 — fallback literal lama 0.176 salah
    // untuk shirt 0.24). Model selalu kirim prop SSOT; fallback ini pengaman
    // bila dipakai tanpa prop. Blok skala/cm di bawah TIDAK diubah (SUCI).
    const zFront = surfaceZFront ?? surfaceZForApparel(activeApparel);
    const zBack = surfaceZBack ?? surfaceZForApparel(activeApparel);

    if (!decals || decals.length === 0) {
      return null;
    }

    return (
      <>
        {decals.map((decal, i) => (
          <Suspense key={decal.id} fallback={null}>
            <SingleDecalItem
              decal={decal}
              order={i}
              surfaceZ={decal.targetSide === "back" ? zBack : zFront}
            />
          </Suspense>
        ))}
      </>
    );
  };
