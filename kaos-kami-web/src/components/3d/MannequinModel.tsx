"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useGLTF, useAnimations, useTexture } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { easing } from "maath";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";
import { useResourceTracker } from "@/lib/threeResourceTracker";
import { SilentModelFallback } from "@/components/ui/ModelErrorBoundary";
import { createClothPhysicalMaterial } from "@/lib/materials/clothPhysicalMaterial";
import { applyStretchToMaterial, sharedStretchUniforms } from "@/lib/3d/stretchDeform";
import { applyWindToMaterial, sharedWindUniforms } from "@/lib/shaders/windDisplacement";
import { useDeviceTier } from "@/hooks/useDeviceTier";
import { NpcRagdollSolver } from "@/lib/3d/npcRagdollPhysics";
import { XpbdClothProxySolver, applyXpbdClothToMaterial } from "@/lib/3d/clothVerletSolver";
import { buildSkinnedDecalGeometry } from "@/lib/3d/skinnedDecal";
import { isSafeImageUrl } from "@/lib/safeUrl";
import { getFabricNormalMapForArchetype } from "@/lib/proceduralTextures";
import { syncMorphTargets } from "@/lib/3d/clothMorphDriver";
import { ensureWindWeights } from "@/lib/geometryPrep";
import { ensureStretchWeights } from "@/lib/3d/stretchDeform";
import { VRMSpringBoneManager, VRMSpringBoneJoint } from "@pixiv/three-vrm-springbone";
import type { ApparelType, DecalLayer } from "@/lib/constants";

const BASE_RIG_PATHS: Record<"male" | "female", string> = {
  male: "/models/mannequin-male.glb",
  female: "/models/mannequin-female.glb",
};
const LEGACY_BASE_PATH = "/models/mannequin-base.glb";
const RIGGED_FALLBACK_PATH = "/models/mannequin-rigged.glb";
const LEGACY_MODEL_PATH = "/models/mannequin.glb";

const OUTFIT_SLUGS: Record<ApparelType, string> = {
  tshirt: "outfit-tshirt.glb",
  longsleeve: "outfit-longsleeve.glb",
  crewneck: "outfit-crewneck.glb",
  hoodie: "outfit-hoodie.glb",
  shirt: "outfit-jacket.glb",
  pants: "outfit-pants.glb",
  shorts: "outfit-shorts.glb",
  cap: "outfit-cap.glb",
};

const CROSSFADE_S = 0.2;

const SKIN_FINISH_MAP: Record<string, { body: string; joints: string; roughness: number; metalness: number; normScale: number; envInt: number }> = {
  studio_clay: { body: "#cdc1b0", joints: "#475569", roughness: 0.86, metalness: 0.0, normScale: 0.58, envInt: 0.45 },
  matte_obsidian: { body: "#222732", joints: "#64748b", roughness: 0.72, metalness: 0.04, normScale: 0.52, envInt: 0.52 },
  titanium: { body: "#9aa3b2", joints: "#334155", roughness: 0.30, metalness: 0.72, normScale: 0.28, envInt: 1.05 },
  warm_sand: { body: "#d7b899", joints: "#5c4d3c", roughness: 0.82, metalness: 0.0, normScale: 0.45, envInt: 0.46 },
};

let cachedPlasterNor: THREE.Texture | null = null;
let cachedPlasterRough: THREE.Texture | null = null;
let plasterMapsReady = false;
if (typeof window !== "undefined") {
  try {
    const plLoader = new THREE.TextureLoader();
    let pNorOk = false;
    let pRoughOk = false;
    const styleP = (t: THREE.Texture) => {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(6, 6);
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = 4;
      return t;
    };
    cachedPlasterNor = styleP(plLoader.load("/textures/mannequin-plaster-nor_gl_512.jpg", (t) => { t.needsUpdate = true; pNorOk = true; if (pNorOk && pRoughOk) plasterMapsReady = true; try { window.dispatchEvent(new CustomEvent("kaos-textures-loaded")); } catch {} }, undefined, () => {}));
    cachedPlasterRough = styleP(plLoader.load("/textures/mannequin-plaster-rough_512.jpg", (t) => { t.needsUpdate = true; pRoughOk = true; if (pNorOk && pRoughOk) plasterMapsReady = true; try { window.dispatchEvent(new CustomEvent("kaos-textures-loaded")); } catch {} }, undefined, () => {}));
  } catch {}
}

const APPAREL_TO_OUTFIT_NODE: Partial<Record<ApparelType, string>> = {
  tshirt: "Outfit_tshirt",
  longsleeve: "Outfit_longsleeve",
  crewneck: "Outfit_crewneck",
  hoodie: "Outfit_hoodie",
  shirt: "Outfit_jacket",
  cap: "Outfit_cap",
  pants: "Outfit_pants",
  shorts: "Outfit_shorts",
};

const EMPTY_HIDE_SET: ReadonlySet<string> = new Set();
const HIDE_SUBMESHES_BY_APPAREL: Partial<Record<ApparelType, ReadonlySet<string>>> = {
  tshirt: new Set(["Body_Torso", "Body_UpperArms", "Body_UpperHips"]),
  longsleeve: new Set(["Body_Torso", "Body_UpperArms", "Body_Forearms", "Body_UpperHips"]),
  crewneck: new Set(["Body_Torso", "Body_UpperArms", "Body_Forearms", "Body_UpperHips"]),
  hoodie: new Set(["Body_Torso", "Body_UpperArms", "Body_Forearms", "Body_UpperHips"]),
  shirt: new Set(["Body_Torso", "Body_UpperArms", "Body_Forearms"]),
  pants: new Set(["Body_UpperHips", "Body_PelvisThighs", "Body_Calves"]),
  shorts: new Set(["Body_UpperHips", "Body_PelvisThighs"]),
  cap: EMPTY_HIDE_SET,
};

function bodyMaskZoneForApparel(
  apparel: ApparelType,
  showUnderlayTop: boolean,
  _showUnderlayBottom: boolean,
  isOutfitMounted: boolean
): [number, number, number, number] {
  // Wait until outfit GLB is mounted so chest never flashes hollow X-ray during async loading.
  // Underlay_shorts already has +1.9cm anatomical shell offset (no thigh shrink needed, keeping knees 100% smooth).
  if (!isOutfitMounted) return [0, 0, 0, 0];
  const topMask = showUnderlayTop ? 1 : 0;
  switch (apparel) {
    case "tshirt":
      return [1, 0, 0, 0];
    case "longsleeve":
    case "crewneck":
    case "hoodie":
      return [1, 1, 1, 0];
    case "shirt":
      return [1, 1, 1, 0];
    case "shorts":
      return [topMask, 0, 0, 1];
    case "pants":
      return [topMask, 0, 0, 2];
    case "cap":
    default:
      return [topMask, 0, 0, 0];
  }
}

/**
 * Compensates glTF V-flip on BodyZone UV1:
 * - Unmasked Head/Neck/Torso/Arms/Hands/Feet have vBodyZone.y = 0.05 (SAFE from >=0.32 leg discard!)
 * - Thighs/Hips have vBodyZone.y = 0.50; Knees/Shins have vBodyZone.y = 0.82.
 */
function injectSafeBodyOcclusionShader(
  mat: THREE.MeshStandardMaterial,
  uBodyHideZone: { value: THREE.Vector4 }
) {
  if ((mat.userData as Record<string, unknown>).bodyZoneMaskInjectedV2) return;
  (mat.userData as Record<string, unknown>).bodyZoneMaskInjectedV2 = true;

  const prevCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;

  mat.onBeforeCompile = function (shader, renderer) {
    if (typeof prevCompile === "function") {
      prevCompile.call(mat, shader, renderer);
    }
    shader.uniforms.uBodyHideZone = uBodyHideZone;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec4 uBodyHideZone;
#ifndef USE_UV1
attribute vec2 uv1;
#endif
varying vec2 vBodyZone;`
      )
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
vBodyZone = uv1;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
// Deep inward push inside covered chest/back/arms/legs + inner-core alpha discard -> 0% skin clip in Sprint/Ragdoll while collar & cuffs remain solid!
if (uBodyHideZone.x > 0.5 && uBodyHideZone.x < 1.5 && uv1.x > 0.08 && uv1.x < 0.36) {
  transformed -= normalize(normal) * 0.048;
}
if (uBodyHideZone.x > 1.5 && uv1.x > 0.21 && uv1.x < 0.36) {
  transformed -= normalize(normal) * 0.036;
}
if (uBodyHideZone.y > 0.5 && uv1.x >= 0.41 && uv1.x < 0.59) {
  transformed -= normalize(normal) * 0.036;
}
if (uBodyHideZone.z > 0.5 && uv1.x >= 0.68) {
  transformed -= normalize(normal) * 0.030;
}
if (uBodyHideZone.w > 0.5 && uv1.y > 0.36 && uv1.y < 0.64) {
  transformed -= normalize(normal) * 0.042;
}
if (uBodyHideZone.w > 1.5 && uv1.y >= 0.64) {
  transformed -= normalize(normal) * 0.036;
}`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec4 uBodyHideZone;
varying vec2 vBodyZone;`
      )
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
// Torso already retracts -4.8cm inward via vertex shader; keep mesh continuous without fragment hole-discard so seam/stitch transitions never expose hollow belly cutouts.`
      );
  };

  mat.customProgramCacheKey = () =>
    `${typeof prevCacheKey === "function" ? prevCacheKey.call(mat) : ""}-bodyzone-v4`;
  mat.needsUpdate = true;
}

function applyStartupSimToMaterial(
  mat: THREE.Material,
  uniforms: {
    uSimMode: { value: number };
    uSimTime: { value: number };
  }
) {
  if ((mat.userData as Record<string, unknown>).startupSimInjected) return;
  (mat.userData as Record<string, unknown>).startupSimInjected = true;

  const prevCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;

  mat.onBeforeCompile = function (shader, renderer) {
    if (typeof prevCompile === "function") {
      prevCompile.call(mat, shader, renderer);
    }
    shader.uniforms.uSimMode = uniforms.uSimMode;
    shader.uniforms.uSimTime = uniforms.uSimTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
#ifndef USE_UV2
attribute vec2 uv2;
#endif
varying vec2 vSeamFitUv;
varying vec3 vObjPos;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vSeamFitUv = uv2;
vObjPos = position;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uSimMode;
uniform float uSimTime;
varying vec2 vSeamFitUv;
varying vec3 vObjPos;`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
if (uSimMode > 0.5 && uSimMode < 1.5) {
  // Mode 1: Animasi Jahitan (Stitch trace racing along seams encoded in vSeamFitUv.x)
  float seamMask = smoothstep(0.45, 0.85, vSeamFitUv.x);
  float stitchPhase = fract((vObjPos.x + vObjPos.y * 1.4 + vObjPos.z) * 28.0 - uSimTime * 2.4);
  float dash = step(0.42, stitchPhase);
  float wave = 0.55 + 0.45 * sin(uSimTime * 4.5 + vObjPos.y * 10.0);
  totalEmissiveRadiance += vec3(1.0, 0.72, 0.18) * seamMask * dash * wave * 1.65;
} else if (uSimMode > 1.5 && uSimMode < 2.5) {
  // Mode 2: Heatmap Fit & Ease Tension (vSeamFitUv.y: 0=tight red, 0.4=amber, 0.7=emerald, 1=loose sky)
  float ease = clamp(vSeamFitUv.y, 0.0, 1.0);
  vec3 cTight = vec3(0.95, 0.18, 0.25);
  vec3 cSnug  = vec3(0.96, 0.68, 0.12);
  vec3 cIdeal = vec3(0.12, 0.82, 0.46);
  vec3 cLoose = vec3(0.16, 0.62, 0.96);
  vec3 hm = mix(cTight, cSnug, smoothstep(0.0, 0.35, ease));
  hm = mix(hm, cIdeal, smoothstep(0.35, 0.70, ease));
  hm = mix(hm, cLoose, smoothstep(0.70, 1.0, ease));
  diffuseColor.rgb = mix(diffuseColor.rgb, hm, 0.78);
  totalEmissiveRadiance += hm * 0.14;
}`
      );
  };

  mat.customProgramCacheKey = () =>
    `${typeof prevCacheKey === "function" ? prevCacheKey.call(mat) : ""}-startup-sim-v1`;
  mat.needsUpdate = true;
}

function clipKeywordForNpc(npcClip: string, animationPreset: string, testLabMode?: string): string {
  if (testLabMode === "ghost_walk") return "Walk_Formal_Loop";
  if (testLabMode === "ghost_run") return "Jog_Fwd_Loop";
  if (testLabMode === "fold") return "Studio_Stand_Rig";
  switch (npcClip) {
    case "walk":
      return "Walk_Lookbook_Rig";
    case "inspect":
      return "Inspect_Fit_Rig";
    case "backrest":
      return "Back_Rested_Rig";
    case "sit":
      return "Studio_Seated_Rig";
    case "relaxed":
      return "Relaxed_Pose_Rig";
    case "idle":
    default:
      if (animationPreset === "walking") return "Walk_Lookbook_Rig";
      if (animationPreset === "knit") return "Inspect_Fit_Rig";
      return "Studio_Stand_Rig";
  }
}

function pickAction(
  actions: Record<string, THREE.AnimationAction | null | undefined>,
  keyword: string
): THREE.AnimationAction | null {
  const lower = keyword.toLowerCase();
  const exact = Object.keys(actions).find((k) => k.toLowerCase().startsWith(`rig|${lower}`) || k.toLowerCase() === lower);
  const foundKey = exact || Object.keys(actions).find((k) => k.toLowerCase().includes(lower));
  if (foundKey && actions[foundKey]) return actions[foundKey] ?? null;
  const fallback = Object.keys(actions).find((k) => k.toLowerCase().includes("idle_loop") || k.toLowerCase().includes("studio_stand"));
  return (fallback ? actions[fallback] : null) ?? null;
}

function apparelArchetype(apparel: ApparelType): "tshirt" | "longsleeve" | "hoodie" | "jacket" | "bottoms" {
  if (apparel === "longsleeve") return "longsleeve";
  if (apparel === "hoodie" || apparel === "crewneck") return "hoodie";
  if (apparel === "shirt") return "jacket";
  if (apparel === "pants" || apparel === "shorts") return "bottoms";
  return "tshirt";
}

function dampBodyMorphs(
  mesh: THREE.Mesh | null | undefined,
  morphs: { tall: number; broadChest: number; bellyWeight: number; muscular: number; slim: number },
  delta: number,
  foldTarget = 0,
  activePoseId = "idle",
  ghostDragTarget = 0
) {
  if (!mesh || !mesh.geometry) return;
  const posAttr = mesh.geometry.morphAttributes?.position;
  if (!Array.isArray(posAttr) || posAttr.length === 0) return;
  if (!Array.isArray(mesh.morphTargetInfluences) || mesh.morphTargetInfluences.length !== posAttr.length) {
    mesh.updateMorphTargets();
  }
  const dict = mesh.morphTargetDictionary;
  const inf = mesh.morphTargetInfluences;
  if (!dict || !inf) return;

  // 2-Stage Sequential Retail Fold: 0..0.5 folds sleeves behind back -> 0.5..1.0 folds bottom hem up compact
  const clampedFold = THREE.MathUtils.clamp(foldTarget, 0, 1);
  const foldSleevesTarget =
    clampedFold <= 0.5 ? clampedFold * 2.0 : Math.max(0, 1.0 - (clampedFold - 0.5) * 2.0);
  const foldFlatTarget = clampedFold <= 0.5 ? 0 : (clampedFold - 0.5) * 2.0;
  const useCorrectivePose = clampedFold <= 0.01 && ghostDragTarget <= 0.01;

  const mapping: Array<[string, number, number]> = [
    ["Body_Tall", morphs.tall, 10],
    ["Body_BroadChest", morphs.broadChest, 10],
    ["Body_BellyWeight", morphs.bellyWeight, 10],
    ["Body_Muscular", morphs.muscular, 10],
    ["Body_Slim", morphs.slim, 10],
    ["Pose_idle", useCorrectivePose && activePoseId === "idle" ? 1 : 0, 16],
    ["Pose_relaxed", useCorrectivePose && activePoseId === "relaxed" ? 1 : 0, 16],
    ["Pose_walk", useCorrectivePose && activePoseId === "walk" ? 1 : 0, 16],
    ["Pose_backrest", useCorrectivePose && activePoseId === "backrest" ? 1 : 0, 16],
    ["Pose_inspect", useCorrectivePose && activePoseId === "inspect" ? 1 : 0, 16],
    ["Pose_sit", useCorrectivePose && activePoseId === "sit" ? 1 : 0, 16],
    ["Fold_Sleeves", foldSleevesTarget, 18],
    ["Fold_Flat", foldFlatTarget, 18],
    ["Ghost_Drag", ghostDragTarget, 10],
  ];
  for (const [k, targetVal, rate] of mapping) {
    let idx = dict[k];
    if (idx === undefined && k === "Fold_Flat" && dict["Fold_Sleeves"] === undefined && inf.length === 1 && targetVal > 0) {
      idx = 0;
    }
    if (idx !== undefined && idx < inf.length) {
      if ((k === "Fold_Flat" || k === "Fold_Sleeves") && clampedFold <= 0.001) {
        inf[idx] = 0;
      } else {
        inf[idx] = THREE.MathUtils.damp(inf[idx] ?? 0, targetVal, rate, delta);
      }
    }
  }
}

const SkinnedDecalItem: React.FC<{
  garmentMesh: THREE.SkinnedMesh;
  decal: DecalLayer;
  apparel: ApparelType;
  order: number;
  xpbdUniforms?: XpbdClothProxySolver["uniforms"];
  foldTarget?: number;
  poseId?: string;
  ghostDragTarget?: number;
}> = ({ garmentMesh, decal, apparel, order, xpbdUniforms, foldTarget = 0, poseId = "idle", ghostDragTarget = 0 }) => {
  const { specialInkEffect, tier, npcBodyMorphs } = useConfiguratorStore(
    useShallow((s) => ({
      specialInkEffect: s.specialInkEffect,
      tier: s.isMobile ? "low" : "high",
      npcBodyMorphs: s.npcBodyMorphs,
    }))
  );
  const decalMeshRef = useRef<THREE.SkinnedMesh>(null);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const rawUrl = isSafeImageUrl(decal.url) ? decal.url : "/textures/fallback-transparent.png";
  const proxiedUrl =
    rawUrl.startsWith("http://") || rawUrl.startsWith("https://")
      ? `/api/proxy-image?url=${encodeURIComponent(rawUrl)}`
      : rawUrl;
  const uploaded = useTexture(proxiedUrl);

  const maxAniso = Math.min(16, Math.max(4, gl.capabilities.getMaxAnisotropy?.() || 8));
  if ((uploaded as any).anisotropy !== undefined && (uploaded as any).anisotropy !== maxAniso) {
    (uploaded as any).anisotropy = maxAniso;
    uploaded.needsUpdate = true;
  }
  if ((uploaded as any).colorSpace !== undefined && (uploaded as any).colorSpace !== THREE.SRGBColorSpace) {
    (uploaded as any).colorSpace = THREE.SRGBColorSpace;
    uploaded.needsUpdate = true;
  }

  const skinnedGeo = useMemo(() => {
    const geo = buildSkinnedDecalGeometry(
      garmentMesh,
      decal,
      apparel,
      (uploaded.image as { width?: number; height?: number } | undefined) ?? null
    );
    if (geo) {
      const dq = garmentMesh.userData?.dequantizeMatrix as THREE.Matrix4 | undefined;
      ensureStretchWeights(geo, { mode: "chest", dequantizeMatrix: dq });
    }
    return geo;
  }, [
    garmentMesh,
    apparel,
    decal.id,
    decal.x,
    decal.y,
    decal.scale,
    decal.rotation,
    decal.targetSide,
    decal.url,
    uploaded.image,
  ]);

  // Provide morphTargetDictionary + morphTargetInfluences synchronously on Frame 0 so WebGLMorphtargets never reads undefined.length!
  const morphInit = useMemo(() => {
    const len = skinnedGeo?.morphAttributes?.position?.length ?? 0;
    return {
      dictionary: garmentMesh.morphTargetDictionary ? { ...garmentMesh.morphTargetDictionary } : undefined,
      influences: len > 0 ? new Array<number>(len).fill(0) : undefined,
    };
  }, [skinnedGeo, garmentMesh.morphTargetDictionary]);

  // Synchronize matching Morph Targets when geometry updates
  useEffect(() => {
    const dm = decalMeshRef.current;
    if (!dm || !skinnedGeo) return;
    if (morphInit.dictionary) dm.morphTargetDictionary = morphInit.dictionary;
    if (morphInit.influences) dm.morphTargetInfluences = morphInit.influences;
    invalidate();
  }, [skinnedGeo, morphInit, invalidate]);

  useFrame((_, delta) => {
    const dm = decalMeshRef.current;
    if (!dm || !dm.morphTargetInfluences) return;
    dampBodyMorphs(dm, npcBodyMorphs, Math.min(delta, 0.05), foldTarget, poseId, ghostDragTarget);
  });

  const is3M = specialInkEffect === "reflective3m";
  const isGlow = specialInkEffect === "glow";
  const isGold = specialInkEffect === "goldfoil";
  const isHolo = specialInkEffect === "holographic";

  const material = useMemo(() => {
    const m = new THREE.MeshPhysicalMaterial({
      map: uploaded,
      transparent: true,
      opacity: decal.opacity,
      roughness: is3M ? 0.15 : isGold ? 0.22 : isHolo ? 0.12 : 0.72,
      metalness: is3M ? 0.88 : isGold ? 0.95 : isHolo ? 0.82 : 0,
      clearcoat: is3M ? 1.0 : isGold ? 0.85 : isHolo ? 1.0 : 0.0,
      iridescence: isHolo ? 1.0 : 0.0,
      emissive: isGlow ? new THREE.Color("#10e870") : new THREE.Color(0x000000),
      emissiveIntensity: isGlow ? 1.0 : 0.0,
      normalMap: typeof window !== "undefined" ? getFabricNormalMapForArchetype(apparel) : null,
      normalScale: new THREE.Vector2(0.08, 0.08),
      aoMap: (garmentMesh.userData?.bakedAoMap as THREE.Texture | undefined) ?? null,
      aoMapIntensity: 0.45,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -7 - order,
      polygonOffsetUnits: -7,
      alphaTest: 0.01,
    });
    applyWindToMaterial(m, 0.0);
    applyStretchToMaterial(m, sharedStretchUniforms);
    if (tier !== "low" && xpbdUniforms) {
      applyXpbdClothToMaterial(m, xpbdUniforms);
    }
    return m;
  }, [uploaded, decal.opacity, apparel, garmentMesh, specialInkEffect, is3M, isGlow, isGold, isHolo, order, tier, xpbdUniforms]);

  useEffect(() => {
    invalidate();
    return () => {
      try {
        skinnedGeo?.dispose();
      } catch {}
      invalidate();
    };
  }, [skinnedGeo, invalidate]);

  useEffect(() => {
    invalidate();
    return () => {
      try {
        material.dispose();
      } catch {}
      invalidate();
    };
  }, [material, invalidate]);

  if (!skinnedGeo) return null;

  return (
    <skinnedMesh
      ref={decalMeshRef}
      geometry={skinnedGeo}
      material={material}
      skeleton={garmentMesh.skeleton}
      bindMatrix={garmentMesh.bindMatrix}
      bindMatrixInverse={garmentMesh.bindMatrixInverse}
      morphTargetDictionary={morphInit.dictionary}
      morphTargetInfluences={morphInit.influences}
      frustumCulled={false}
    />
  );
};

/**
 * Loads only the active modular garment GLB (~200-450 KB Meshopt compressed) and dynamically
 * binds it onto the parent Base Rig's animated DEF-* skeleton!
 */
const ModularGarmentMount: React.FC<{
  outfitUrl: string;
  baseRoot: THREE.Group;
  boneByName: Map<string, THREE.Bone>;
  clothMaterial: THREE.Material;
  activeApparel: ApparelType;
  decals: DecalLayer[];
  morphs: { tall: number; broadChest: number; bellyWeight: number; muscular: number; slim: number };
  foldTarget: number;
  poseId: string;
  ghostDragTarget: number;
  xpbdSolver: XpbdClothProxySolver;
  stretchMode: boolean;
  onBakedMapsReady?: (maps: { ao: THREE.Texture | null; normal: THREE.Texture | null }) => void;
  onOutfitReady?: (readyUrl: string) => void;
}> = ({ outfitUrl, baseRoot, boneByName, clothMaterial, activeApparel, decals, morphs, foldTarget, poseId, ghostDragTarget, xpbdSolver, stretchMode, onBakedMapsReady, onOutfitReady }) => {
  const { scene: outfitScene } = useGLTF(outfitUrl, false, true) as unknown as { scene: THREE.Group };
  const invalidate = useThree((s) => s.invalidate);

  const boundOutfit = useMemo(() => {
    let srcSkinned: THREE.SkinnedMesh | null = null;
    outfitScene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh && !srcSkinned) {
        srcSkinned = o as THREE.SkinnedMesh;
      }
    });
    if (!srcSkinned) return null;

    const src = srcSkinned as THREE.SkinnedMesh;
    const clonedGeo = src.geometry.clone();
    if (!clonedGeo.attributes.uv1 && clonedGeo.attributes.uv) {
      clonedGeo.setAttribute("uv1", clonedGeo.attributes.uv);
    }
    if (!clonedGeo.attributes.uv2) {
      const pCount = clonedGeo.attributes.position?.count ?? 0;
      const fallbackUv2 = new Float32Array(pCount * 2);
      for (let i = 0; i < pCount; i++) {
        fallbackUv2[i * 2] = 0.0;
        fallbackUv2[i * 2 + 1] = 0.65;
      }
      clonedGeo.setAttribute("uv2", new THREE.BufferAttribute(fallbackUv2, 2));
    }

    // Compute exact Meshopt KHR_mesh_quantization rest-pose transform (raw quantized coords -> 1:1 meters) BEFORE building stretch weights!
    let dequantM = new THREE.Matrix4();
    let dequantInvM = new THREE.Matrix4();
    try {
      outfitScene.updateMatrixWorld(true);
      src.skeleton.bones.forEach((b) => b.updateMatrixWorld(true));
      const b0 = src.skeleton.bones[0];
      const ibm0 = src.skeleton.boneInverses[0];
      if (b0 && ibm0) {
        dequantM = new THREE.Matrix4().multiplyMatrices(b0.matrixWorld, ibm0);
        dequantInvM = dequantM.clone().invert();
      }
    } catch {}

    ensureWindWeights(clonedGeo, undefined, undefined, true);
    ensureStretchWeights(clonedGeo, { mode: "chest", dequantizeMatrix: dequantM });
    const clonedMesh = new THREE.SkinnedMesh(clonedGeo, clothMaterial);
    clonedMesh.name = src.name || `Modular_${activeApparel}`;
    clonedMesh.castShadow = true;
    clonedMesh.receiveShadow = false; // Avoid skeletal self-shadow acne stripes on animated cloth
    clonedMesh.frustumCulled = false;

    // Must call updateMorphTargets() BEFORE restoring morphTargetDictionary because
    // updateMorphTargets() resets morphTargetDictionary when geometry.userData.targetNames is absent.
    clonedMesh.updateMorphTargets();
    if (src.morphTargetDictionary) {
      clonedMesh.morphTargetDictionary = { ...src.morphTargetDictionary };
    }

    const mappedBones = src.skeleton.bones.map((b) => boneByName.get(b.name) ?? b);
    const sharedSkel = new THREE.Skeleton(mappedBones, src.skeleton.boneInverses);
    clonedMesh.bind(sharedSkel, src.bindMatrix);
    clonedMesh.userData.dequantizeMatrix = dequantM;
    clonedMesh.userData.dequantizeInvMatrix = dequantInvM;
    const srcMat = (Array.isArray(src.material) ? src.material[0] : src.material) as THREE.MeshStandardMaterial | undefined;
    const ao = srcMat?.aoMap ?? null;
    const norm = srcMat?.normalMap ?? null;
    if (ao) {
      ao.colorSpace = THREE.NoColorSpace;
      ao.needsUpdate = true;
    }
    if (norm) {
      norm.colorSpace = THREE.NoColorSpace;
      norm.needsUpdate = true;
    }
    clonedMesh.userData.bakedAoMap = ao;
    clonedMesh.userData.bakedNormalMap = norm;
    return clonedMesh;
  }, [outfitScene, boneByName, activeApparel]);

  useEffect(() => {
    if (!onBakedMapsReady) return;
    onBakedMapsReady({
      ao: (boundOutfit?.userData?.bakedAoMap as THREE.Texture | null) ?? null,
      normal: (boundOutfit?.userData?.bakedNormalMap as THREE.Texture | null) ?? null,
    });
  }, [boundOutfit, onBakedMapsReady]);

  useEffect(() => {
    if (!boundOutfit) return;
    boundOutfit.material = clothMaterial;
    const dq = boundOutfit.userData?.dequantizeMatrix as THREE.Matrix4 | undefined;
    const dqInv = boundOutfit.userData?.dequantizeInvMatrix as THREE.Matrix4 | undefined;
    if (dq && dqInv) {
      sharedStretchUniforms.uDequantizeMat.value.copy(dq);
      sharedStretchUniforms.uInvDequantMat.value.copy(dqInv);
      xpbdSolver.uniforms.uClothDequantMat.value.copy(dq);
      xpbdSolver.uniforms.uClothInvDequantMat.value.copy(dqInv);
    }
    if (!boundOutfit.geometry.boundingBox) boundOutfit.geometry.computeBoundingBox();
    if (boundOutfit.geometry.boundingBox) {
      const bb = boundOutfit.geometry.boundingBox.clone();
      if (dq) bb.applyMatrix4(dq);
      xpbdSolver.uniforms.uClothBoundsY.value.set(bb.min.y, Math.max(0.18, bb.max.y - bb.min.y));
    }
    onOutfitReady?.(outfitUrl);
    invalidate();
    return () => {
      sharedStretchUniforms.uDequantizeMat.value.identity();
      sharedStretchUniforms.uInvDequantMat.value.identity();
      xpbdSolver.uniforms.uClothDequantMat.value.identity();
      xpbdSolver.uniforms.uClothInvDequantMat.value.identity();
    };
  }, [boundOutfit, clothMaterial, xpbdSolver, outfitUrl, onOutfitReady, invalidate]);

  useEffect(() => {
    return () => {
      try {
        boundOutfit?.geometry?.dispose();
      } catch {}
    };
  }, [boundOutfit]);

  useFrame((_, delta) => {
    if (boundOutfit) {
      dampBodyMorphs(boundOutfit, morphs, Math.min(delta, 0.05), foldTarget, poseId, ghostDragTarget);
    }
  });

  if (!boundOutfit) return null;

  const updateGrab = (e: ThreeEvent<PointerEvent>, active: boolean) => {
    if (!stretchMode) return;
    e.stopPropagation();
    if (!active) {
      xpbdSolver.setGrab(false);
      return;
    }
    const localPt = boundOutfit.worldToLocal(e.point.clone());
    const dq = boundOutfit.userData?.dequantizeMatrix as THREE.Matrix4 | undefined;
    if (dq) localPt.applyMatrix4(dq);
    const minY = xpbdSolver.uniforms.uClothBoundsY.value.x;
    const spanY = Math.max(0.18, xpbdSolver.uniforms.uClothBoundsY.value.y);
    const u = (localPt.x + 0.28) / 0.56;
    const v = (localPt.y - minY) / spanY;
    const pullZ = e.buttons > 0 ? 0.048 : 0.022;
    xpbdSolver.setGrab(true, u, v, localPt.x * 0.14, (localPt.y - (minY + spanY * 0.5)) * 0.10, pullZ);
  };

  return (
    <group>
      <primitive
        object={boundOutfit}
        dispose={null}
        onPointerDown={(e: ThreeEvent<PointerEvent>) => updateGrab(e, true)}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => updateGrab(e, true)}
        onPointerUp={(e: ThreeEvent<PointerEvent>) => updateGrab(e, false)}
        onPointerLeave={(e: ThreeEvent<PointerEvent>) => updateGrab(e, false)}
      />
      {decals.length > 0 &&
        decals.map((d, idx) => (
          <Suspense key={`npc-decal-${d.id}-${activeApparel}`} fallback={null}>
            <SkinnedDecalItem
              garmentMesh={boundOutfit}
              decal={d}
              apparel={activeApparel}
              order={idx}
              xpbdUniforms={xpbdSolver.uniforms}
              foldTarget={foldTarget}
              poseId={poseId}
              ghostDragTarget={ghostDragTarget}
            />
          </Suspense>
        ))}
    </group>
  );
};

const MannequinInner: React.FC<{ modelPath: string; isModularBase?: boolean }> = ({
  modelPath,
  isModularBase = true,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const { tier } = useDeviceTier();
  const invalidate = useThree((s) => s.invalidate);
  const { scene, animations } = useGLTF(modelPath, false, true) as unknown as {
    scene: THREE.Group;
    animations: THREE.AnimationClip[];
  };

  const {
    activeApparel,
    selectedColor,
    isRotating,
    isWireframe,
    materialFinish,
    modelPosX,
    modelPosY,
    modelScale,
    viewMode,
    animationPreset,
    animationSpeed,
    testLabMode,
    windDirection,
    windTunnelSpeed,
    stretchIntensity,
    stretchDirection,
    foldProgress,
    mannequinGender,
    npcClip,
    mannequinSkin,
    mannequinColorHex,
    npcLayeringEnabled,
    npcBodyMorphs,
    ragdollImpulseNonce,
    decals,
    triggerRagdollPoke,
  } = useConfiguratorStore(
    useShallow((s) => ({
      activeApparel: s.activeApparel,
      selectedColor: s.selectedColor,
      isRotating: s.isRotating,
      isWireframe: s.isWireframe,
      materialFinish: s.materialFinish,
      modelPosX: s.modelPosX,
      modelPosY: s.modelPosY,
      modelScale: s.modelScale,
      viewMode: s.viewMode,
      animationPreset: s.animationPreset,
      animationSpeed: s.animationSpeed,
      testLabMode: s.testLabMode,
      windDirection: s.windDirection,
      windTunnelSpeed: s.windTunnelSpeed,
      stretchIntensity: s.stretchIntensity,
      stretchDirection: s.stretchDirection,
      foldProgress: s.foldProgress,
      mannequinGender: s.mannequinGender,
      npcClip: s.npcClip,
      mannequinSkin: s.mannequinSkin,
      mannequinColorHex: s.mannequinColorHex,
      npcLayeringEnabled: s.npcLayeringEnabled,
      npcBodyMorphs: s.npcBodyMorphs,
      ragdollImpulseNonce: s.ragdollImpulseNonce,
      decals: s.decals,
      triggerRagdollPoke: s.triggerRagdollPoke,
    }))
  );

  const clone = useMemo(() => SkeletonUtils.clone(scene) as THREE.Group, [scene]);
  const ragdollSolver = useMemo(() => new NpcRagdollSolver(), []);
  const xpbdSolver = useMemo(() => new XpbdClothProxySolver(), []);
  useEffect(() => () => xpbdSolver.dispose(), [xpbdSolver]);
  const { actions, mixer } = useAnimations(animations, groupRef);
  const bodyHideUniform = useMemo(() => ({ value: new THREE.Vector4(1, 0, 0, 0) }), []);
  const startupSimUniforms = useMemo(
    () => ({ uSimMode: { value: 0 }, uSimTime: { value: 0 } }),
    []
  );

  const geoTracker = useResourceTracker();
  const matTracker = useResourceTracker();

  const { outfitMap, bodyMeshes, underlayTee, underlayShorts, bodyMats, jointMats, boneByName, restQuatByBone } = useMemo(() => {
    const outfits: Record<string, THREE.SkinnedMesh> = {};
    const bMeshes: THREE.Mesh[] = [];
    const bMats: THREE.MeshStandardMaterial[] = [];
    const jMats: THREE.MeshStandardMaterial[] = [];
    const bones = new Map<string, THREE.Bone>();
    const restQuats = new Map<string, THREE.Quaternion>();
    let uTee: THREE.SkinnedMesh | null = null;
    let uShorts: THREE.SkinnedMesh | null = null;
    const seenGeo = new Set<THREE.BufferGeometry>();
    const seenMat = new Set<THREE.Material>();

    clone.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        bones.set(o.name, o as THREE.Bone);
        restQuats.set(o.name, o.quaternion.clone());
      }
      const mesh = o as THREE.Mesh;
      if (!(mesh as any).isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      if (o.name === "Underlay_tee") {
        uTee = o as THREE.SkinnedMesh;
      } else if (o.name === "Underlay_shorts") {
        uShorts = o as THREE.SkinnedMesh;
      } else if (o.name.startsWith("Outfit_")) {
        const stdMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial | undefined;
        if (stdMat?.aoMap) {
          stdMat.aoMap.channel = 1;
          stdMat.aoMap.colorSpace = THREE.NoColorSpace;
          stdMat.aoMap.needsUpdate = true;
          o.userData.bakedAoMap = stdMat.aoMap;
        }
        outfits[o.name] = o as THREE.SkinnedMesh;
      } else {
        bMeshes.push(mesh);
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!m) continue;
          const std = m as THREE.MeshStandardMaterial;
          if (std.name?.includes("Joints")) {
            if (!jMats.includes(std)) jMats.push(std);
          } else {
            if (!bMats.includes(std)) bMats.push(std);
          }
          if (!seenMat.has(m)) {
            seenMat.add(m);
            matTracker.track(m);
          }
        }
      }
      if (mesh.geometry && !seenGeo.has(mesh.geometry)) {
        seenGeo.add(mesh.geometry);
        geoTracker.track(mesh.geometry);
      }
    });

    return {
      outfitMap: outfits,
      bodyMeshes: bMeshes,
      underlayTee: uTee as THREE.SkinnedMesh | null,
      underlayShorts: uShorts as THREE.SkinnedMesh | null,
      bodyMats: bMats,
      jointMats: jMats,
      boneByName: bones,
      restQuatByBone: restQuats,
    };
  }, [clone, geoTracker, matTracker]);

  const showMannequin = useConfiguratorStore((s) => s.showMannequin);
  const targetOutfitName = APPAREL_TO_OUTFIT_NODE[activeApparel] ?? "Outfit_tshirt";
  const hasEmbeddedOutfits = Object.keys(outfitMap).length > 0;
  const fallbackWornMesh = outfitMap[targetOutfitName] ?? outfitMap["Outfit_tshirt"] ?? null;
  const isSubMeshMannequin = useMemo(
    () => bodyMeshes.some((m) => m.name.startsWith("Body_")),
    [bodyMeshes]
  );
  const isSolidMannequin = useMemo(
    () => bodyMeshes.some((m) => m.name === "MannequinSolid") || (!isSubMeshMannequin && bodyMeshes.length > 0),
    [bodyMeshes, isSubMeshMannequin]
  );

  const activePoseId =
    testLabMode === "ghost_walk" || testLabMode === "ghost_run"
      ? "walk"
      : npcClip === "walk"
        ? "walk"
        : npcClip === "inspect"
          ? "inspect"
          : npcClip === "backrest"
            ? "backrest"
            : npcClip === "sit"
              ? "sit"
              : npcClip === "relaxed"
                ? "relaxed"
                : animationPreset === "walking"
                  ? "walk"
                  : animationPreset === "knit"
                    ? "inspect"
                    : "idle";
  const ghostDragTarget = testLabMode === "ghost_run" ? 1.0 : testLabMode === "ghost_walk" ? 0.65 : 0.0;

  const isGhostOnlyMode =
    !showMannequin ||
    testLabMode === "fold" ||
    testLabMode === "ghost_walk" ||
    testLabMode === "ghost_run" ||
    testLabMode === "windtunnel";
  const isBottomOrCap = activeApparel === "pants" || activeApparel === "shorts" || activeApparel === "cap";
  const showUnderlayTee = !isGhostOnlyMode && npcLayeringEnabled && Boolean(underlayTee) && isBottomOrCap;
  const showUnderlayShorts =
    !isGhostOnlyMode && npcLayeringEnabled && Boolean(underlayShorts) && activeApparel !== "pants" && activeApparel !== "shorts";
  const showModularUnderlayShorts =
    !isGhostOnlyMode && isModularBase && npcLayeringEnabled && !underlayShorts && activeApparel !== "pants" && activeApparel !== "shorts";

  // Preload outfit aktif segera paralel bersama mannequin base agar tidak tampil telanjang menunggu download
  const slugFile = OUTFIT_SLUGS[activeApparel] ?? OUTFIT_SLUGS.tshirt;
  const modularOutfitUrl = `/models/outfits/${mannequinGender}/${slugFile}?v=20`;
  const modularShortsUrl = `/models/outfits/${mannequinGender}/${OUTFIT_SLUGS.shorts}?v=20`;
  useEffect(() => {
    if (!isModularBase) return;
    try {
      useGLTF.preload(modularOutfitUrl, false, true);
      if (showModularUnderlayShorts) {
        useGLTF.preload(modularShortsUrl, false, true);
      }
    } catch {}
  }, [isModularBase, modularOutfitUrl, modularShortsUrl, showModularUnderlayShorts]);

  // Preload only neighboring modular outfits quietly at idle (saves ~22 MB initial bandwidth)
  useEffect(() => {
    if (!isModularBase) return;
    const t = setTimeout(() => {
      const order: ApparelType[] = ["tshirt", "longsleeve", "crewneck", "hoodie", "shirt", "cap", "pants", "shorts"];
      const idx = order.indexOf(activeApparel);
      const neighbors = [order[idx - 1], order[idx + 1]].filter((a): a is ApparelType => Boolean(a));
      for (const a of neighbors) {
        const file = OUTFIT_SLUGS[a];
        if (!file) continue;
        try {
          useGLTF.preload(`/models/outfits/${mannequinGender}/${file}?v=20`, false, true);
        } catch {}
      }
    }, 600);
    return () => clearTimeout(t);
  }, [isModularBase, mannequinGender, activeApparel]);

  const [modularMaps, setModularMaps] = useState<{ ao: THREE.Texture | null; normal: THREE.Texture | null }>({
    ao: null,
    normal: null,
  });
  const [readyOutfitUrl, setReadyOutfitUrl] = useState<string>("");
  const isOutfitMounted = !isModularBase || readyOutfitUrl === modularOutfitUrl;

  // Secondary Verlet SpringBone chain (`@pixiv/three-vrm-springbone`) attached to chest/collar spine
  // to feed authentic inertia lag into cloth flutter + subtle dynamic follow-through
  const springHarness = useMemo(() => {
    const chestBone = boneByName.get("DEF-spine.003");
    if (!chestBone) return null;
    const springRoot = new THREE.Object3D();
    springRoot.name = "ClothInertiaSpringRoot";
    const springTail = new THREE.Object3D();
    springTail.name = "ClothInertiaSpringTail";
    springTail.position.set(0, -0.05, -0.18);
    springRoot.add(springTail);
    chestBone.add(springRoot);
    const manager = new VRMSpringBoneManager();
    const joint = new VRMSpringBoneJoint(springRoot, springTail, {
      stiffness: 2.6,
      dragForce: 0.58,
      gravityPower: 0.35,
      gravityDir: new THREE.Vector3(0, -1, 0),
      hitRadius: 0.03,
    });
    manager.addJoint(joint);
    manager.setInitState();
    return { manager, springRoot, springTail, chestBone };
  }, [boneByName]);

  useEffect(() => {
    return () => {
      if (springHarness) {
        springHarness.chestBone.remove(springHarness.springRoot);
      }
    };
  }, [springHarness]);

  // Cloth PBR material shared with modular/embedded garment (including Cycles Normal + AO maps!)
  const clothMaterial = useMemo(() => {
    const mat = createClothPhysicalMaterial({
      archetype: apparelArchetype(activeApparel),
      color: selectedColor,
      isWireframe,
      isMultiPart: false,
      materialFinish,
      windStrength: animationPreset === "wind" ? 0.72 : 0.0,
      lowTier: tier === "low",
      bakedAoMap:
        (isModularBase ? modularMaps.ao : (fallbackWornMesh?.userData?.bakedAoMap as THREE.Texture | undefined)) ?? null,
      bakedNormalMap:
        (isModularBase ? modularMaps.normal : (fallbackWornMesh?.userData?.bakedNormalMap as THREE.Texture | undefined)) ?? null,
    });
    // FrontSide prevents Z-fighting jagged artifacts along thin folded hem/cuff edges
    mat.side = THREE.FrontSide;
    applyWindToMaterial(mat, 0.0);
    applyStretchToMaterial(mat, sharedStretchUniforms);
    applyStartupSimToMaterial(mat, startupSimUniforms);
    if (tier !== "low") {
      applyXpbdClothToMaterial(mat, xpbdSolver.uniforms);
    }
    return mat;
  }, [activeApparel, selectedColor, isWireframe, materialFinish, animationPreset, tier, isModularBase, modularMaps, fallbackWornMesh, xpbdSolver, startupSimUniforms]);

  const bleedCheck = useConfiguratorStore((s) => s.inspectMode === "bleed");

  useEffect(() => {
    clothMaterial.transparent = bleedCheck;
    clothMaterial.opacity = bleedCheck ? 0.15 : 1;
    clothMaterial.depthWrite = !bleedCheck;
    clothMaterial.needsUpdate = true;
  }, [clothMaterial, bleedCheck]);

  const underlayShortsMaterial = useMemo(
    () =>
      createClothPhysicalMaterial({
        archetype: "bottoms",
        color: "#27272a",
        lowTier: tier === "low",
      }),
    [tier]
  );

  useEffect(() => {
    return () => {
      try {
        underlayShortsMaterial.dispose();
      } catch {}
    };
  }, [underlayShortsMaterial]);

  useEffect(() => {
    return () => {
      const matToDispose = clothMaterial;
      setTimeout(() => {
        try {
          matToDispose.dispose();
        } catch {}
      }, 250);
    };
  }, [clothMaterial]);

  // Toggle embedded outfits, V12 modular Body_* (never cull Solid Mannequin!), and Ghost Cloth visibility cleanly
  useEffect(() => {
    for (const [name, mesh] of Object.entries(outfitMap)) {
      const isActive = !isModularBase && (name === targetOutfitName || (!outfitMap[targetOutfitName] && name === "Outfit_tshirt"));
      mesh.visible = isActive;
      if (isActive) mesh.material = clothMaterial;
    }
    const hiddenParts = HIDE_SUBMESHES_BY_APPAREL[activeApparel] ?? EMPTY_HIDE_SET;
    for (const bm of bodyMeshes) {
      bm.visible = !isGhostOnlyMode && (isSolidMannequin || !isSubMeshMannequin || !isOutfitMounted || !hiddenParts.has(bm.name));
    }
    if (underlayTee) underlayTee.visible = showUnderlayTee;
    if (underlayShorts) underlayShorts.visible = showUnderlayShorts;
    invalidate();
  }, [outfitMap, bodyMeshes, isGhostOnlyMode, isModularBase, isSolidMannequin, isSubMeshMannequin, isOutfitMounted, activeApparel, targetOutfitName, clothMaterial, underlayTee, underlayShorts, showUnderlayTee, showUnderlayShorts, invalidate]);

  // Apply Atelier Plaster / Boutique Fiberglass Mannequin finish (skip BodyZone shader on Solid & modular submesh mannequins!)
  useEffect(() => {
    const finish = SKIN_FINISH_MAP[mannequinSkin] ?? SKIN_FINISH_MAP.studio_clay!;
    const targetHex = mannequinColorHex || finish.body;
    const targetJointHex = mannequinColorHex || finish.joints;
    const pNor = cachedPlasterNor;
    const pRough = cachedPlasterRough;
    for (const m of bodyMats) {
      m.color.set(targetHex);
      m.roughness = finish.roughness;
      m.metalness = !mannequinColorHex ? finish.metalness : 0.04;
      m.envMapIntensity = finish.envInt;
      if (pNor) {
        m.normalMap = pNor;
        m.normalScale.set(finish.normScale, finish.normScale);
      }
      if (pRough) m.roughnessMap = pRough;
      if (!isSubMeshMannequin && !isSolidMannequin) {
        injectSafeBodyOcclusionShader(m, bodyHideUniform);
      }
      m.needsUpdate = true;
    }
    for (const m of jointMats) {
      m.color.set(targetJointHex);
      m.roughness = finish.roughness;
      m.metalness = !mannequinColorHex ? finish.metalness : 0.04;
      m.envMapIntensity = finish.envInt;
      if (pNor) {
        m.normalMap = pNor;
        m.normalScale.set(finish.normScale, finish.normScale);
      }
      if (pRough) m.roughnessMap = pRough;
      if (!isSubMeshMannequin && !isSolidMannequin) {
        injectSafeBodyOcclusionShader(m, bodyHideUniform);
      }
      m.needsUpdate = true;
    }
    invalidate();
  }, [mannequinSkin, mannequinColorHex, bodyMats, jointMats, bodyHideUniform, isSubMeshMannequin, isSolidMannequin, invalidate]);

  useEffect(() => {
    const onTexReady = () => invalidate();
    window.addEventListener("kaos-textures-loaded", onTexReady);
    return () => window.removeEventListener("kaos-textures-loaded", onTexReady);
  }, [invalidate]);

  useEffect(() => {
    const [hx, hy, hz, hw] = bodyMaskZoneForApparel(
      activeApparel,
      showUnderlayTee,
      showUnderlayShorts,
      isOutfitMounted
    );
    bodyHideUniform.value.set(hx, hy, hz, hw);
    invalidate();
  }, [activeApparel, showUnderlayTee, showUnderlayShorts, isOutfitMounted, bodyHideUniform, invalidate]);

  const activeRef = useRef<THREE.AnimationAction | null>(null);
  useEffect(() => {
    if (!actions) return;
    const kw = clipKeywordForNpc(npcClip, animationPreset, testLabMode);
    const next = pickAction(actions, kw);
    if (!next) return;

    const isGhostMoving = testLabMode === "ghost_walk" || testLabMode === "ghost_run";
    const clipDuration = next.getClip()?.duration || 1.0;
    const staticPoseTime =
      npcClip === "walk"
        ? Math.min(clipDuration * 0.25, 0.35)
        : npcClip === "inspect"
          ? clipDuration * 0.48
          : 0.0;

    const prev = activeRef.current;
    if (prev && prev !== next) {
      prev.stop();
    }
    next.enabled = true;
    next.reset();
    next.setEffectiveWeight(1.0);
    if (isGhostMoving) {
      next.timeScale = testLabMode === "ghost_run" ? Math.max(1.05, animationSpeed) : Math.max(0.85, animationSpeed);
      next.play();
    } else {
      // Static Curated Pose (or Fold base): freeze pose cleanly with zero skeletal jitter!
      next.play();
      next.time = testLabMode === "fold" ? 0.0 : staticPoseTime;
      next.timeScale = 0.0;
      mixer?.update(0);
    }
    activeRef.current = next;
    invalidate();
  }, [actions, mixer, npcClip, animationPreset, animationSpeed, testLabMode, invalidate]);

  useEffect(() => {
    return () => {
      try {
        mixer?.stopAllAction();
      } catch {}
      activeRef.current = null;
    };
  }, [mixer]);

  useEffect(() => {
    try {
      const isIdle = npcClip === "idle" && animationPreset === "static";
      window.dispatchEvent(new CustomEvent("kaos-mannequin-idle", { detail: isIdle }));
    } catch {}
  }, [npcClip, animationPreset]);

  const targetClothColor = useMemo(() => new THREE.Color(selectedColor), [selectedColor]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    easing.dampC(clothMaterial.color, targetClothColor, 0.25, delta);
    startupSimUniforms.uSimMode.value =
      testLabMode === "stitch" ? 1.0 : testLabMode === "heatmap" ? 2.0 : 0.0;
    startupSimUniforms.uSimTime.value += dt;

    const windShader = (clothMaterial as any).userData?.shader;
    if (windShader?.uniforms?.uTime) {
      const motionBoost =
        testLabMode === "ghost_run" ? 1.85 : testLabMode === "ghost_walk" ? 1.2 : testLabMode === "windtunnel" ? 1.55 : 1.0;
      windShader.uniforms.uTime.value += delta * animationSpeed * motionBoost;
      if (windShader.uniforms.uWindStrength) {
        const wantWind =
          testLabMode === "windtunnel" || animationPreset === "wind"
            ? 0.92
            : testLabMode === "ghost_run"
              ? 0.65
              : testLabMode === "ghost_walk"
                ? 0.34
                : 0.0;
        windShader.uniforms.uWindStrength.value = THREE.MathUtils.damp(
          windShader.uniforms.uWindStrength.value ?? 0.0,
          wantWind,
          10,
          dt
        );
      }
      if (testLabMode === "ghost_walk" || testLabMode === "ghost_run") {
        sharedWindUniforms.uGust.value = 0.72 + 0.28 * Math.sin(startupSimUniforms.uSimTime.value * 2.2);
      } else if (testLabMode === "windtunnel" && sharedWindUniforms.uGust.value < 0.25) {
        sharedWindUniforms.uGust.value = 0.85;
      }
    }
    const basePosY = viewMode === "story" ? -0.84 : modelPosY - 0.84;
    if (groupRef.current) {
      if (isRotating) groupRef.current.rotation.y += delta * 0.75;
      if (testLabMode === "ghost_walk" || testLabMode === "ghost_run") {
        const strideFreq = (testLabMode === "ghost_run" ? 9.2 : 5.6) * animationSpeed;
        const bobAmp = testLabMode === "ghost_run" ? 0.016 : 0.009;
        groupRef.current.position.y = basePosY + 0.5 * (1 - Math.cos(startupSimUniforms.uSimTime.value * strideFreq)) * bobAmp;
      } else {
        groupRef.current.position.y = THREE.MathUtils.damp(groupRef.current.position.y, basePosY, 12, dt);
      }
    }

    // Drive synchronized Morph Targets across Solid/Modular Mannequin + Garment + Decals
    const activeFold = testLabMode === "fold" ? foldProgress : 0;
    for (const bm of bodyMeshes) {
      dampBodyMorphs(bm, npcBodyMorphs, dt, 0, activePoseId, 0);
    }
    if (showUnderlayTee && underlayTee) dampBodyMorphs(underlayTee, npcBodyMorphs, dt, 0, activePoseId, 0);
    if (showUnderlayShorts && underlayShorts) dampBodyMorphs(underlayShorts, npcBodyMorphs, dt, 0, activePoseId, 0);
    if (!isModularBase && fallbackWornMesh) {
      syncMorphTargets(clone);
      dampBodyMorphs(fallbackWornMesh, npcBodyMorphs, dt, activeFold, activePoseId, ghostDragTarget);
    }

    // Slerp skeletal rotations smoothly toward glTF REST bind quaternions (not identity!) during Lipat Kemas so arms fold cleanly across chest/back without shooting upward, and restore static clip when exiting Fold.
    if (testLabMode === "fold" && activeFold > 0.01) {
      const foldBlend = THREE.MathUtils.clamp(activeFold * 1.35, 0, 1);
      boneByName.forEach((b) => {
        const restQ = restQuatByBone.get(b.name);
        if (restQ && (b.name.startsWith("DEF-upper_arm") || b.name.startsWith("DEF-forearm") || b.name.startsWith("DEF-shoulder") || b.name.startsWith("DEF-spine"))) {
          b.quaternion.slerp(restQ, foldBlend);
        }
      });
    } else if (testLabMode !== "ghost_walk" && testLabMode !== "ghost_run" && activeRef.current) {
      mixer?.update(0);
    }

    const windVal =
      testLabMode === "windtunnel" || animationPreset === "wind"
        ? Math.max(0.45, Math.min(1.0, (windTunnelSpeed || 35) / 50))
        : testLabMode === "ghost_run"
          ? 0.45
          : testLabMode === "ghost_walk"
            ? 0.22
            : 0.0;
    const wdX = windDirection === "side" ? 1.0 : 0.0;
    const wdZ = windDirection === "front" ? -1.0 : windDirection === "up" ? 0.35 : 0.20;
    const stiff = materialFinish === "french-terry" ? 1.55 : materialFinish === "poplin" ? 1.25 : 0.95;
    const sDirX = stretchDirection === "vertical" ? 0 : stretchDirection === "biaxial" ? Math.SQRT1_2 : 1;
    const sDirY = stretchDirection === "vertical" ? 1 : stretchDirection === "biaxial" ? Math.SQRT1_2 : 0;
    xpbdSolver.step(dt, {
      windStrength: windVal,
      windDirX: wdX,
      windDirZ: wdZ,
      stiffnessScale: stiff,
      stretchActive: testLabMode === "stretch" && stretchIntensity > 0.01,
      stretchIntensity,
      stretchDirX: sDirX,
      stretchDirY: sDirY,
      speed: animationSpeed,
    });
    if (springHarness && (testLabMode === "ghost_walk" || testLabMode === "ghost_run" || testLabMode === "windtunnel")) {
      springHarness.manager.update(dt);
      const qSwing = 2.0 * Math.acos(THREE.MathUtils.clamp(Math.abs(springHarness.springRoot.quaternion.w), 0, 1));
      if (windShader?.uniforms?.uWindStrength && qSwing > 0.005) {
        windShader.uniforms.uWindStrength.value = Math.min(
          0.95,
          (windShader.uniforms.uWindStrength.value ?? 0.0) + qSwing * 0.45
        );
      }
    }
    if (testLabMode === "ghost_walk" || testLabMode === "ghost_run" || xpbdSolver.uniforms.uClothSimBlend.value > 0.01 || testLabMode === "stitch") invalidate();
  });

  const handlePointerDown = (_e: ThreeEvent<PointerEvent>) => {
    // Curated static mannequin poses never crumble on click (cloth stretch drag handles pointer events)
  };

  const posX = viewMode === "story" ? 0 : modelPosX;
  const posY = viewMode === "story" ? -0.84 : modelPosY - 0.84;
  const scale = (viewMode === "story" ? 1.0 : modelScale) * 0.62;

  return (
    <group
      ref={groupRef}
      position={[posX, posY, 0]}
      rotation={[0, Math.PI, 0]}
      scale={[scale, scale, scale]}
      dispose={null}
      onPointerDown={handlePointerDown}
    >
      <primitive object={clone} dispose={null} />

      {!isGhostOnlyMode && activePoseId === "sit" && (
        <group position={[0, 0.29, -0.06]}>
          <mesh position={[0, 0.27, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.175, 0.165, 0.048, 32]} />
            <meshStandardMaterial color="#1f2532" roughness={0.55} metalness={0.12} />
          </mesh>
          <mesh position={[0, 0.0, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.022, 0.026, 0.54, 16]} />
            <meshStandardMaterial color="#374151" roughness={0.32} metalness={0.78} />
          </mesh>
          <mesh position={[0, -0.275, 0]} receiveShadow>
            <cylinderGeometry args={[0.15, 0.16, 0.024, 32]} />
            <meshStandardMaterial color="#272e3d" roughness={0.4} metalness={0.72} />
          </mesh>
        </group>
      )}

      {isModularBase && (
        <Suspense fallback={null}>
          <SilentModelFallback fallback={null}>
            <ModularGarmentMount
              outfitUrl={modularOutfitUrl}
              baseRoot={clone}
              boneByName={boneByName}
              clothMaterial={clothMaterial}
              activeApparel={activeApparel}
              decals={decals}
              morphs={npcBodyMorphs}
              foldTarget={testLabMode === "fold" ? foldProgress : 0}
              poseId={activePoseId}
              ghostDragTarget={ghostDragTarget}
              xpbdSolver={xpbdSolver}
              stretchMode={testLabMode === "stretch"}
              onBakedMapsReady={setModularMaps}
              onOutfitReady={setReadyOutfitUrl}
            />
          </SilentModelFallback>
        </Suspense>
      )}

      {showModularUnderlayShorts && (
        <Suspense fallback={null}>
          <SilentModelFallback fallback={null}>
            <ModularGarmentMount
              outfitUrl={modularShortsUrl}
              baseRoot={clone}
              boneByName={boneByName}
              clothMaterial={underlayShortsMaterial}
              activeApparel="shorts"
              decals={[]}
              morphs={npcBodyMorphs}
              foldTarget={0}
              poseId={activePoseId}
              ghostDragTarget={0}
              xpbdSolver={xpbdSolver}
              stretchMode={false}
            />
          </SilentModelFallback>
        </Suspense>
      )}

      {(!isModularBase || !hasEmbeddedOutfits ? null : null)}
      {!isModularBase && fallbackWornMesh && decals.length > 0 && (
        <group>
          {decals.map((d, idx) => (
            <Suspense key={`npc-decal-${d.id}-${targetOutfitName}`} fallback={null}>
              <SkinnedDecalItem
                garmentMesh={fallbackWornMesh}
                decal={d}
                apparel={activeApparel}
                order={idx}
                xpbdUniforms={xpbdSolver.uniforms}
                foldTarget={testLabMode === "fold" ? foldProgress : 0}
              />
            </Suspense>
          ))}
        </group>
      )}
    </group>
  );
};

export const MannequinModel: React.FC = () => {
  const mannequinGender = useConfiguratorStore((s) => s.mannequinGender);
  const primaryPath = BASE_RIG_PATHS[mannequinGender] ?? LEGACY_BASE_PATH;
  return (
    <Suspense fallback={null}>
      <SilentModelFallback
        fallback={
          <SilentModelFallback
            fallback={
              <SilentModelFallback
                fallback={
                  <SilentModelFallback fallback={null}>
                    <MannequinInner modelPath={LEGACY_MODEL_PATH} isModularBase={false} />
                  </SilentModelFallback>
                }
              >
                <MannequinInner modelPath={RIGGED_FALLBACK_PATH} isModularBase={false} />
              </SilentModelFallback>
            }
          >
            <MannequinInner modelPath={LEGACY_BASE_PATH} isModularBase={true} />
          </SilentModelFallback>
        }
      >
        <MannequinInner key={primaryPath} modelPath={primaryPath} isModularBase={true} />
      </SilentModelFallback>
    </Suspense>
  );
};
