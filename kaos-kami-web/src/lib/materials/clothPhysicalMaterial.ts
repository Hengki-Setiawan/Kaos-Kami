"use client";

import * as THREE from "three";
import { getSharedFabricNormalMap, getFabricNormalMapForArchetype, getSharedFabricRoughnessMap } from "@/lib/proceduralTextures";
import { applyWindToMaterial } from "@/lib/shaders/windDisplacement";

export type FabricArchetype = "tshirt" | "longsleeve" | "hoodie" | "jacket" | "bottoms";

export interface ClothMaterialOptions {
  archetype: FabricArchetype;
  color: string;
  isWireframe?: boolean;
  isMultiPart?: boolean;
  materialFinish?: string;
  windStrength?: number;
  // Tier-low HP: MeshStandardMaterial tanpa sheen/clearcoat (audit #25 —
  // physical penuh + sheen>1 bikin HP kentang ngos-ngosan).
  lowTier?: boolean;
  /** Peta Ambient Occlusion + Seam Stitch yang di-bake dari Blender Cycles */
  bakedAoMap?: THREE.Texture | null;
  /** Peta Normal Tangent-Space lipatan kain hasil High->Low Cycles Bake */
  bakedNormalMap?: THREE.Texture | null;
}

let cachedNormalMap: THREE.CanvasTexture | null = null;

function getNormalMap(): THREE.CanvasTexture {
  // Singleton bersama (satu upload GPU untuk decal + tier-low hemat sampler).
  if (!cachedNormalMap && typeof window !== "undefined") {
    cachedNormalMap = getSharedFabricNormalMap();
  }
  return cachedNormalMap as THREE.CanvasTexture;
}

function getNormalMapForArchetype(archetype: FabricArchetype): THREE.CanvasTexture {
  // M-fabric: peta lipatan per-arketipe (kaos halus-rapat / hoodie besar-
  // lembut / jaket tegas-jarang — lihat FOLD_SPECS di proceduralTextures).
  // Cache per-profil (maks 3 upload, lazy). Tier-low SENGAJA tak lewat sini
  // (pakai singleton tshirt — hemat VRAM/sampler HP kentang).
  if (typeof window === "undefined") return getNormalMap();
  return getFabricNormalMapForArchetype(archetype);
}

// M2.7: mean peta noise ≈0.92 (lihat proceduralTextures) — bagi target agar
// nilai TENGAH efektif tetap = target meski roughnessMap terpasang.
const ROUGH_MAP_MEAN = 0.92;

// M-sisa (11 Sep 2026): lapisan FOTO cotton-jersey CC0 (Poly Haven,
// cotton_jersey — Rico Cilliers/colormass, CC0; 1K→512px q85-90, ±62KB)
// DI ATAS prosedural, bukan ganti total: foto menyumbang normal makro-knit +
// roughness; weave/bump mikro prosedural TETAP (bumpMap) + tetap jadi fallback
// bila foto belum terkonfirmasi/gagal + satu-satunya peta di tier-low (hemat
// sampler/VRAM HP). Repeat foto 3 (makro) vs weave 9 (mikro) agar tak moire
// ganda. Mean roughness foto TERUKUR 0.80 (sharp stats) → kompensasi
// PHOTO_ROUGH_MEAN agar tengah efektif ≈ target (clamp 1).
// Poly Haven CC0 Fabric PBR Maps (Cotton Jersey, Heavy Caban Fleece, Denim Twill, Woven Crepe)
const PHOTO_SETS = {
  cotton: {
    nor: "/textures/cotton-jersey-nor_gl_512.jpg",
    rough: "/textures/cotton-jersey-rough_512.jpg",
    repeat: 9,
    mean: 0.80,
  },
  fleece: {
    nor: "/textures/fleece-caban-nor_gl_512.jpg",
    rough: "/textures/fleece-caban-rough_512.jpg",
    repeat: 7,
    mean: 0.82,
  },
  denim: {
    nor: "/textures/denim-twill-nor_gl_512.jpg",
    rough: "/textures/denim-twill-rough_512.jpg",
    repeat: 8,
    mean: 0.78,
  },
  woven: {
    nor: "/textures/woven-crepe-nor_gl_512.jpg",
    rough: "/textures/woven-crepe-rough_512.jpg",
    repeat: 10,
    mean: 0.74,
  },
} as const;

type PhotoSetKey = keyof typeof PHOTO_SETS;

const loadedPhotoSets: Partial<Record<PhotoSetKey, { normal: THREE.Texture; rough: THREE.Texture; ready: boolean; repeat: number; mean: number }>> = {};

function stylePhotoTexture(tex: THREE.Texture, repeat: number): THREE.Texture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  return tex;
}

if (typeof window !== "undefined") {
  try {
    const loader = new THREE.TextureLoader();
    (Object.keys(PHOTO_SETS) as PhotoSetKey[]).forEach((key) => {
      const cfg = PHOTO_SETS[key];
      let norOk = false;
      let roughOk = false;
      const entry = {
        normal: null as unknown as THREE.Texture,
        rough: null as unknown as THREE.Texture,
        ready: false,
        repeat: cfg.repeat,
        mean: cfg.mean,
      };
      const checkReady = () => {
        if (norOk && roughOk) entry.ready = true;
      };
      entry.normal = stylePhotoTexture(
        loader.load(
          cfg.nor,
          (t) => {
            t.needsUpdate = true;
            norOk = true;
            checkReady();
            try { window.dispatchEvent(new CustomEvent("kaos-textures-loaded")); } catch {}
          },
          undefined,
          () => {}
        ),
        cfg.repeat
      );
      entry.rough = stylePhotoTexture(
        loader.load(
          cfg.rough,
          (t) => {
            t.needsUpdate = true;
            roughOk = true;
            checkReady();
            try { window.dispatchEvent(new CustomEvent("kaos-textures-loaded")); } catch {}
          },
          undefined,
          () => {}
        ),
        cfg.repeat
      );
      loadedPhotoSets[key] = entry;
    });
  } catch {}
}

function getPhotoMaps(archetype: FabricArchetype, materialFinish: string): { normal: THREE.Texture | null; rough: THREE.Texture | null; mean: number } {
  const key: PhotoSetKey =
    materialFinish === "french-terry" || archetype === "hoodie"
      ? "fleece"
      : materialFinish === "poplin" || archetype === "jacket"
        ? "woven"
        : archetype === "bottoms"
          ? "denim"
          : "cotton";
  const set = loadedPhotoSets[key] ?? loadedPhotoSets.cotton;
  if (!set || !set.normal || !set.rough) return { normal: null, rough: null, mean: ROUGH_MAP_MEAN };
  return { normal: set.normal, rough: set.rough, mean: set.mean };
}

/**
 * Factory untuk menghasilkan MeshPhysicalMaterial yang meniru fisika serat kain asli:
 * - Menghilangkan efek plastik/karet kaku
 * - Menggunakan Sheen (pantulan bulu mikro peach fuzz di grazing angles)
 * - Menerapkan micro-weave normal bump map
 * - Mengatur roughness difus khas katun tebal 240/280 GSM, fleece 380 GSM, dan ripstop jacket
 */
export function createClothPhysicalMaterial(options: ClothMaterialOptions): THREE.MeshStandardMaterial {
  const {
    archetype,
    color,
    isWireframe = false,
    isMultiPart = false,
    materialFinish = "standard",
    windStrength = 0,
    lowTier = false,
    bakedAoMap = null,
    bakedNormalMap = null,
  } = options;

  const baseColor = isMultiPart ? new THREE.Color(0xffffff) : new THREE.Color(color);
  // Hitung luminance warna dasar untuk menentukan perilaku pantulan optik
  const luminance = baseColor.r * 0.299 + baseColor.g * 0.587 + baseColor.b * 0.114;
  const isDarkColor = luminance < 0.16;

  let roughness = 0.90;
  let metalness = 0.0;
  let sheen = 0.85;
  let sheenRoughness = 0.65;
  // Grazing-angle Charlie microfiber halo (keeps dark navy/black from looking dead like clay!)
  let sheenColor = isDarkColor
    ? baseColor.clone().lerp(new THREE.Color("#dbeafe"), 0.45)
    : luminance > 0.72
      ? new THREE.Color(0xffffff)
      : new THREE.Color(0xf1f5f9);
  let clearcoat = 0.0;
  let clearcoatRoughness = 0.0;
  let normalScaleValue = 0.78;
  let bumpScaleValue = 0.0024;
  let envMapIntensityValue = 0.48;

  switch (archetype) {
    case "tshirt":
    case "longsleeve":
      roughness = isDarkColor ? 0.88 : 0.86;
      sheen = isDarkColor ? 0.50 : 0.36;
      sheenRoughness = 0.68;
      sheenColor = isDarkColor ? baseColor.clone().lerp(new THREE.Color("#e2e8f0"), 0.44) : new THREE.Color("#f8fafc");
      normalScaleValue = isDarkColor ? 1.15 : 1.08;
      bumpScaleValue = 0.0028;
      envMapIntensityValue = isDarkColor ? 0.32 : 0.38;
      break;

    case "hoodie":
      roughness = isDarkColor ? 0.91 : 0.89;
      sheen = isDarkColor ? 0.62 : 0.48;
      sheenRoughness = 0.74;
      sheenColor = isDarkColor ? baseColor.clone().lerp(new THREE.Color("#e2e8f0"), 0.48) : new THREE.Color("#f8fafc");
      normalScaleValue = isDarkColor ? 1.24 : 1.16;
      bumpScaleValue = 0.0036;
      envMapIntensityValue = isDarkColor ? 0.34 : 0.40;
      break;

    case "bottoms":
      // Heavy Denim / Cargo Twill
      roughness = isDarkColor ? 0.84 : 0.82;
      sheen = isDarkColor ? 0.38 : 0.30;
      sheenRoughness = 0.64;
      sheenColor = isDarkColor ? baseColor.clone().lerp(new THREE.Color("#cbd5e1"), 0.42) : new THREE.Color("#f1f5f9");
      normalScaleValue = 1.12;
      bumpScaleValue = 0.0032;
      envMapIntensityValue = 0.36;
      break;

    case "jacket":
      roughness = isDarkColor ? 0.64 : 0.58;
      metalness = 0.06;
      sheen = isDarkColor ? 0.28 : 0.32;
      sheenRoughness = 0.44;
      sheenColor = isDarkColor ? baseColor.clone().lerp(new THREE.Color("#cbd5e1"), 0.52) : new THREE.Color("#cbd5e1");
      clearcoat = 0.16;
      clearcoatRoughness = 0.32;
      normalScaleValue = 0.90;
      bumpScaleValue = 0.0020;
      envMapIntensityValue = 0.62;
  }

  // Overrides berdasarkan Tekstur Bahan yang dipilih pengguna (Cotton 24s, Heavy Fleece, Poplin):
  if (materialFinish === "french-terry") {
    roughness = Math.max(roughness, 0.94);
    sheen = 0.78;
    sheenRoughness = 0.75;
    bumpScaleValue = Math.max(bumpScaleValue, 0.0035);
    normalScaleValue = 0.98;
  } else if (materialFinish === "poplin") {
    roughness = Math.min(roughness, 0.70);
    clearcoat = 0.08;
    clearcoatRoughness = 0.36;
    bumpScaleValue = 0.0016;
    normalScaleValue = 0.74;
    envMapIntensityValue = Math.max(envMapIntensityValue, 0.50);
  }

  const normalMap = getNormalMap();
  const foldNormalMap =
    !lowTier && typeof window !== "undefined"
      ? getNormalMapForArchetype(archetype === "bottoms" ? "jacket" : archetype)
      : normalMap;
  const microDetail = !lowTier && typeof window !== "undefined" ? getSharedFabricRoughnessMap() : null;
  const photo = !lowTier ? getPhotoMaps(archetype, materialFinish) : { normal: null, rough: null, mean: ROUGH_MAP_MEAN };
  const usePhoto = !!(photo.normal && photo.rough);
  // CRITICAL: NEVER let bakedNormalMap overwrite Poly Haven repeating fiber normalMap!
  // Photo woven thread normal stays on UV0 while Blender Cycles AO + folds anchor on UV1!
  const activeNormalMap = usePhoto ? photo.normal : (bakedNormalMap || foldNormalMap);
  const activeRoughMap = usePhoto ? photo.rough : microDetail;

  if (bakedNormalMap) {
    bakedNormalMap.colorSpace = THREE.NoColorSpace;
  }
  if (bakedAoMap) {
    bakedAoMap.colorSpace = THREE.NoColorSpace;
    bakedAoMap.channel = 1;
  }

  // Tier-low: standard material (sheen/clearcoat dimatikan total).
  if (lowTier) {
    const mat = new THREE.MeshStandardMaterial({
      color: baseColor,
      roughness: Math.min(1, roughness),
      metalness,
      wireframe: isWireframe,
      // FrontSide prevents Z-fighting jagged artifacts along thin folded hem/cuff edges (matches MannequinModel)
      side: THREE.FrontSide,
      vertexColors: isMultiPart,
      normalMap: bakedNormalMap || normalMap || null,
      normalScale: new THREE.Vector2(normalScaleValue, normalScaleValue),
      ...(bakedAoMap ? { aoMap: bakedAoMap, aoMapIntensity: isDarkColor ? 0.65 : 0.75 } : {}),
    });
    mat.envMapIntensity = envMapIntensityValue;
    mat.customProgramCacheKey = () => "kaos-kami-cloth-v7-" + archetype + (windStrength > 0 ? "-windv2" : "");
    if (windStrength > 0) {
      try {
        applyWindToMaterial(mat as any, windStrength);
      } catch {}
    }
    return mat;
  }

  // Sheen microfiber cotton/fleece Charlie BRDF (Three.js MeshPhysicalMaterial)
  const safeSheen = Math.min(1, Math.max(sheen, isDarkColor ? 0.48 : 0.42));
  const roughMean = usePhoto ? photo.mean : ROUGH_MAP_MEAN;
  const mat = new THREE.MeshPhysicalMaterial({
    color: baseColor,
    roughness: activeRoughMap ? Math.min(1, roughness / roughMean) : roughness,
    roughnessMap: activeRoughMap,
    bumpMap: microDetail,
    bumpScale: microDetail ? bumpScaleValue : 0,
    metalness,
    sheen: safeSheen,
    sheenRoughness,
    sheenColor,
    clearcoat,
    clearcoatRoughness,
    wireframe: isWireframe,
    // FrontSide prevents Z-fighting jagged artifacts along thin folded hem/cuff edges (matches MannequinModel)
    side: THREE.FrontSide,
    vertexColors: isMultiPart,
    normalMap: activeNormalMap || null,
    normalScale: new THREE.Vector2(normalScaleValue, normalScaleValue),
    ...(bakedAoMap ? { aoMap: bakedAoMap, aoMapIntensity: isDarkColor ? 0.76 : 0.88 } : {}),
  });
  mat.envMapIntensity = envMapIntensityValue;
  mat.customProgramCacheKey = () => "kaos-kami-cloth-v7-" + archetype + (windStrength > 0 ? "-windv2" : "");

  if (windStrength > 0) {
    try {
      applyWindToMaterial(mat, windStrength);
    } catch {}
  }

  return mat;
}
