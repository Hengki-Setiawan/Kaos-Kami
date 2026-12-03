"use client";

/**
 * Stretch deform (uji tarik kain) — injeksi vertex-shader via onBeforeCompile.
 *
 * BUKTI POLA (wajib tiru):
 * - `src/lib/shaders/windDisplacement.ts` → pola onBeforeCompile: tambah
 *   uniforms + deklarasi di `#include <common>`, deformasi SETELAH
 *   `#include <begin_vertex>`, simpan shader ke `material.userData`.
 * - `src/components/3d/DecalLayerRenderer.tsx:213-224` → pola alpha-feather
 *   + `customProgramCacheKey`. `applyStretchToMaterial` di sini SENGAJA
 *   merantai (chain) `onBeforeCompile` & `customProgramCacheKey` yang sudah
 *   ada agar nantinya bisa digabung dengan alpha-feather decal tanpa
 *   saling menimpa (satu menimpa = feather hilang / deform hilang).
 *
 * BUKTI FISIKA (SSOT tidak langsung — CATATAN AUDIT):
 * - `src/lib/3d/stretchPhysics.ts` TIDAK mengekspor `U_MAX_ELONG` /
 *   `POISSON_EFF` (hanya `getStretchFactors`, diverifikasi Sep 2026).
 *   Default di sini DITURUNKAN dari angka fungsi tersebut:
 *   - regangan aksial maks horizontal = 0.38 → STRETCH_MAX_ELONG_DEFAULT.
 *   - kontraksi lateral 0.12 / aksial 0.38 ≈ 0.316 → POISSON_EFF_DEFAULT.
 *   Bila SSOT diekspor kelak, ganti kedua konstanta dengan import.
 *
 * BUKTI AMBANG MASK (unit 3D ruang mesh ternormalisasi):
 * - kerah/bahu y > 0.12 → dijepit (collarBaselineY apparel 0.155–0.31 di
 *   `scaleCalibration.ts`; 0.12 konservatif = di bawah kerah semua apparel).
 * - lengan |x| > 0.165 → 0 pada mode dada (≈ jahitan bahu `sleeveAnchorX`
 *   0.17 tshirt / 0.175 hoodie di `APPAREL_PHYSICAL_SPECS` — bukti ukur).
 */

import * as THREE from "three";
import { U_MAX_ELONG, POISSON_EFF } from "./stretchPhysics";

/** Uniforms deformasi stretch — objek `{ value }` dibagi by-reference. */
export interface StretchUniforms {
  /** 0..1 intensitas tarikan (0 = tak ada deformasi). */
  uStretch: { value: number };
  /** Arah tarikan di bidang kain (XY lokal). */
  uStretchDir: { value: THREE.Vector2 };
  /** Pusat genggaman tarikan (XY lokal). */
  uStretchCenter: { value: THREE.Vector2 };
  /** Radius genggaman (normalisasi grip falloff). */
  uStretchRadius: { value: number };
  /** Regangan aksial maks (default turunan SSOT). */
  uMaxElong: { value: number };
  /** Rasio Poisson efektif (default turunan SSOT). */
  uPoisson: { value: number };
  /** Dekuantisasi koordinat Meshopt lokal ke meter dunia (identitas pada mesh non-terkuantisasi). */
  uDequantizeMat: { value: THREE.Matrix4 };
  /** Invers matriks dekuantisasi untuk mengembalikan delta meter ke ruang atribut buffer. */
  uInvDequantMat: { value: THREE.Matrix4 };
}

export interface StretchWeightOpts {
  /** 'chest' (default): mask lengan |x|>sleeveX → 0. 'full': seluruh mesh. */
  mode?: "chest" | "full";
  /** Batas jepit kerah/bahu (default 0.12 — bukti di header). */
  collarY?: number;
  /** Batas mask lengan (default 0.165 ≈ sleeveAnchorX — bukti di header). */
  sleeveX?: number;
  /** Lebar feather smoothstep di tiap batas (default 0.02). */
  feather?: number;
  /** Opsional: transformasi kuantisasi Meshopt buffer -> meter asli. */
  dequantizeMatrix?: THREE.Matrix4;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Hitung bobot stretch tunggal untuk satu vertex (0 di kerah/bahu/lengan, 1 di torso).
 */
export function computeStretchWeightAt(
  x: number,
  y: number,
  opts: StretchWeightOpts = {}
): number {
  const { mode = "chest", collarY = 0.12, sleeveX = 0.165, feather = 0.02 } = opts;
  const collarFree = 1 - smoothstep(collarY, collarY + feather, y);
  const sleeveFree =
    mode === "full" ? 1 : 1 - smoothstep(sleeveX, sleeveX + feather, Math.abs(x));
  return collarFree * sleeveFree;
}

/**
 * Tulis atribut float `aStretchW` per-vertex: 0 di kerah/bahu (y>collarY)
 * dan (mode dada) di lengan (|x|>sleeveX), 1 di area tarik, smoothstep
 * feather di perbatasan. Idempoten (bila atribut sudah ada → kembalikan).
 */
export function ensureStretchWeights(
  geo: THREE.BufferGeometry,
  opts: StretchWeightOpts = {}
): THREE.BufferGeometry {
  if (geo.getAttribute("aStretchW") && !opts.dequantizeMatrix) return geo;
  const pos = geo.getAttribute("position") as THREE.BufferAttribute | undefined;
  if (!pos) return geo;

  const dq = opts.dequantizeMatrix;
  const pTmp = new THREE.Vector3();
  let effectiveOpts = opts;
  if (opts.collarY === undefined) {
    let minX = Infinity, maxX = -Infinity, maxY = -Infinity;
    if (dq) {
      for (let i = 0; i < pos.count; i++) {
        pTmp.fromBufferAttribute(pos, i).applyMatrix4(dq);
        if (pTmp.x < minX) minX = pTmp.x;
        if (pTmp.x > maxX) maxX = pTmp.x;
        if (pTmp.y > maxY) maxY = pTmp.y;
      }
    } else {
      if (!geo.boundingBox) geo.computeBoundingBox();
      const bb = geo.boundingBox;
      if (bb) {
        minX = bb.min.x;
        maxX = bb.max.x;
        maxY = bb.max.y;
      }
    }
    if (Number.isFinite(maxY) && maxY > 0.75) {
      effectiveOpts = {
        ...opts,
        collarY: maxY - 0.13,
        sleeveX: opts.sleeveX ?? Math.max(0.18, (maxX - minX) * 0.28),
        feather: opts.feather ?? 0.035,
      };
    }
  }

  const weights = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    if (dq) {
      pTmp.fromBufferAttribute(pos, i).applyMatrix4(dq);
      weights[i] = computeStretchWeightAt(pTmp.x, pTmp.y, effectiveOpts);
    } else {
      weights[i] = computeStretchWeightAt(pos.getX(i), pos.getY(i), effectiveOpts);
    }
  }
  geo.setAttribute("aStretchW", new THREE.BufferAttribute(weights, 1));
  return geo;
}

/**
 * Injeksi deformasi stretch ke material standar/fisik via onBeforeCompile
 * SETELAH `#include <begin_vertex>` (pola `windDisplacement.ts`):
 * grip falloff `exp(-r²·1.5)` dari `uStretchCenter` (r ternormalisasi
 * `uStretchRadius`), elongasi aksial sepanjang `uStretchDir`, kontraksi
 * Poisson tegak lurus, dan penipisan Z (aproksimasi linier orde-1).
 *
 * Integrasi (pola `DecalLayerRenderer.tsx:213-224`): handler
 * `onBeforeCompile` / `customProgramCacheKey` yang sudah ada DIRANTAI
 * (bukan ditimpa) — suffix cache key: `stretch-v1`.
 * Uniforms dibagi by-reference sehingga update per-frame tanpa recompile.
 * Shader disimpan ke `mat.userData.stretchShader` (cermin
 * `userData.shader` pola wind).
 *
 * DEFENSIF: bila geometri TANPA atribut `aStretchW` (pemanggil lupa
 * `ensureStretchWeights`), WebGL membaca atribut tak-terikat sebagai 0 =
 * terjepit total (deform hilang diam-diam). Cegah dengan meneruskan `geo`
 * (opsional): otomatis di-ensure di sini. Tanpa `geo`, shader memakai
 * `aStretchW` apa adanya — selalu panggil `ensureStretchWeights` dulu
 * (atau `ensureWindAndStretchWeights` di `geometryPrep.ts`).
 */
// Tipe longgar disengaja: properti shader Three.js bervariasi antar-material.
type ShaderLike = any;

export function applyStretchToMaterial(
  mat: THREE.Material,
  uniforms: StretchUniforms,
  geo?: THREE.BufferGeometry
): THREE.Material {
  // Guard StrictMode/dev: effect setup ganda pada material yg sama = inject
  // ganda = deformasi 2×. Material baru (useMemo recreate) = objek baru Tanpa flag.
  if ((mat.userData as Record<string, unknown>).stretchInjected) return mat;
  (mat.userData as Record<string, unknown>).stretchInjected = true;
  if (geo && !geo.getAttribute("aStretchW")) ensureStretchWeights(geo);
  const prevOnBeforeCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = function (shader: ShaderLike, renderer: ShaderLike) {
    if (typeof prevOnBeforeCompile === "function") {
      prevOnBeforeCompile.call(mat, shader, renderer);
    }
    shader.uniforms.uStretch = uniforms.uStretch;
    shader.uniforms.uStretchDir = uniforms.uStretchDir;
    shader.uniforms.uStretchCenter = uniforms.uStretchCenter;
    shader.uniforms.uStretchRadius = uniforms.uStretchRadius;
    shader.uniforms.uMaxElong = uniforms.uMaxElong;
    shader.uniforms.uPoisson = uniforms.uPoisson;
    shader.uniforms.uDequantizeMat = uniforms.uDequantizeMat;
    shader.uniforms.uInvDequantMat = uniforms.uInvDequantMat;
    shader.vertexShader = String(shader.vertexShader).replace(
      "#include <common>",
      `#include <common>
uniform float uStretch;
uniform vec2 uStretchDir;
uniform vec2 uStretchCenter;
uniform float uStretchRadius;
uniform float uMaxElong;
uniform float uPoisson;
uniform mat4 uDequantizeMat;
uniform mat4 uInvDequantMat;
attribute float aStretchW;
varying float vStretchStrain;`
    );
    shader.vertexShader = String(shader.vertexShader).replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
vStretchStrain = 0.0;
{
  vec3 meterPos = (uDequantizeMat * vec4(transformed, 1.0)).xyz;
  vec2 sDir = uStretchDir / max(length(uStretchDir), 1e-4);
  vec2 sRel = meterPos.xy - uStretchCenter;
  float sDist = length(sRel);
  float sR = max(uStretchRadius, 1e-4);
  float sGrip = exp(-pow(sDist / sR, 2.0) * 1.35);
  float sW = aStretchW;
  float sAmp = uStretch * uMaxElong * sGrip * sW;
  float sAxial = dot(sRel, sDir);
  vec2 sPerp = vec2(-sDir.y, sDir.x);
  float sPerpCoord = dot(sRel, sPerp);
  vec3 deltaM = vec3(
    sDir * (sAxial * sAmp) - sPerp * (sPerpCoord * sAmp * uPoisson),
    -uStretch * sGrip * sW * 0.078
  );
  transformed += (uInvDequantMat * vec4(deltaM, 0.0)).xyz;
  vStretchStrain = sAmp * (0.5 + 0.5 * sin(sPerpCoord * 65.0 + sAxial * 12.0));
}`
    );
    shader.fragmentShader = String(shader.fragmentShader).replace(
      "#include <common>",
      `#include <common>\nvarying float vStretchStrain;`
    );
    shader.fragmentShader = String(shader.fragmentShader).replace(
      "#include <color_fragment>",
      `#include <color_fragment>\ndiffuseColor.rgb *= (1.0 - clamp(vStretchStrain, 0.0, 0.45) * 0.24);`
    );
    (mat.userData as Record<string, unknown>).stretchShader = shader;
  };
  const prevCacheKey = mat.customProgramCacheKey;
  mat.customProgramCacheKey = function (this: THREE.Material) {
    const base =
      typeof prevCacheKey === "function" ? prevCacheKey.call(this) : "default";
    return `${base}-stretch-v1`;
  };
  mat.needsUpdate = true;
  return mat;
}

/**
 * Singleton uniforms BERSAMA kain+decal (satu objek untuk seluruh garmen aktif).
 * Kain dan decal WAJIB memakai objek ini (bukan hook per-komponen) agar deformasi
 * sinkron per-frame tanpa re-render: penulis tunggal = StretchPhysicsController.
 */
export const sharedStretchUniforms: StretchUniforms = {
  uStretch: { value: 0 },
  uStretchDir: { value: new THREE.Vector2(1, 0) },
  uStretchCenter: { value: new THREE.Vector2(0, 0) },
  uStretchRadius: { value: 0.25 },
  uMaxElong: { value: U_MAX_ELONG.horizontal },
  uPoisson: { value: POISSON_EFF },
  uDequantizeMat: { value: new THREE.Matrix4() },
  uInvDequantMat: { value: new THREE.Matrix4() },
};
