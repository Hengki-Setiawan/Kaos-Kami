"use client";

import * as THREE from 'three';
import { U_MAX_ELONG, POISSON_EFF } from './stretchPhysics';

export interface StretchUniforms {
  uStretch: { value: number };
  uStretchDir: { value: THREE.Vector2 };
  uStretchCenter: { value: THREE.Vector2 };
  uStretchRadius: { value: number };
  uMaxElong: { value: number };
  uPoisson: { value: number };
}

export interface StretchWeightOpts {
  mode?: 'chest' | 'full';
  collarY?: number;
  sleeveX?: number;
  feather?: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function ensureStretchWeights(
  geo: THREE.BufferGeometry,
  opts: StretchWeightOpts = {}
): THREE.BufferGeometry {
  if (geo.getAttribute('aStretchW')) return geo;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!pos) return geo;
  const { mode = 'chest', collarY = 0.12, sleeveX = 0.165, feather = 0.02 } = opts;
  const weights = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const collarFree = 1 - smoothstep(collarY, collarY + feather, pos.getY(i));
    const sleeveFree =
      mode === 'full' ? 1 : 1 - smoothstep(sleeveX, sleeveX + feather, Math.abs(pos.getX(i)));
    weights[i] = collarFree * sleeveFree;
  }
  geo.setAttribute('aStretchW', new THREE.BufferAttribute(weights, 1));
  return geo;
}

type ShaderLike = any;

export function applyStretchToMaterial(
  mat: THREE.Material,
  uniforms: StretchUniforms,
  geo?: THREE.BufferGeometry
): THREE.Material {
  if ((mat.userData as Record<string, unknown>).stretchInjected) return mat;
  (mat.userData as Record<string, unknown>).stretchInjected = true;
  if (geo && !geo.getAttribute('aStretchW')) ensureStretchWeights(geo);
  const prevOnBeforeCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = function (shader: ShaderLike, renderer: ShaderLike) {
    if (typeof prevOnBeforeCompile === 'function') {
      prevOnBeforeCompile.call(mat, shader, renderer);
    }
    shader.uniforms.uStretch = uniforms.uStretch;
    shader.uniforms.uStretchDir = uniforms.uStretchDir;
    shader.uniforms.uStretchCenter = uniforms.uStretchCenter;
    shader.uniforms.uStretchRadius = uniforms.uStretchRadius;
    shader.uniforms.uMaxElong = uniforms.uMaxElong;
    shader.uniforms.uPoisson = uniforms.uPoisson;
    shader.vertexShader = String(shader.vertexShader).replace(
      '#include <common>',
      `#include <common>
uniform float uStretch;
uniform vec2 uStretchDir;
uniform vec2 uStretchCenter;
uniform float uStretchRadius;
uniform float uMaxElong;
uniform float uPoisson;
attribute float aStretchW;
varying float vStretchStrain;`
    );
    shader.vertexShader = String(shader.vertexShader).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vStretchStrain = 0.0;
{
  vec2 sDir = uStretchDir / max(length(uStretchDir), 1e-4);
  vec2 sRel = position.xy - uStretchCenter;
  float sDist = length(sRel);
  float sR = max(uStretchRadius, 1e-4);
  float sGrip = exp(-pow(sDist / sR, 2.0) * 1.5);
  float sW = aStretchW;
  float sAmp = uStretch * uMaxElong * sGrip * sW;
  float sAxial = dot(sRel, sDir);
  vec2 sPerp = vec2(-sDir.y, sDir.x);
  float sPerpCoord = dot(sRel, sPerp);
  transformed.xy += sDir * (sAxial * sAmp);
  transformed.xy -= sPerp * (sPerpCoord * sAmp * uPoisson);
  transformed.z *= (1.0 - sAmp * uPoisson * 0.25);
  vStretchStrain = sAmp * (0.5 + 0.5 * sin(sPerpCoord * 65.0 + sAxial * 12.0));
}`
    );
    shader.fragmentShader = String(shader.fragmentShader).replace(
      '#include <common>',
      `#include <common>\nvarying float vStretchStrain;`
    );
    shader.fragmentShader = String(shader.fragmentShader).replace(
      '#include <color_fragment>',
      `#include <color_fragment>\ndiffuseColor.rgb *= (1.0 - clamp(vStretchStrain, 0.0, 0.45) * 0.24);`
    );
    (mat.userData as Record<string, unknown>).stretchShader = shader;
  };
  const prevCacheKey = mat.customProgramCacheKey;
  mat.customProgramCacheKey = function (this: THREE.Material) {
    const base = typeof prevCacheKey === 'function' ? prevCacheKey.call(this) : 'default';
    return `${base}-stretch-v1`;
  };
  mat.needsUpdate = true;
  return mat;
}

export const sharedMobileStretchUniforms: StretchUniforms = {
  uStretch: { value: 0 },
  uStretchDir: { value: new THREE.Vector2(1, 0) },
  uStretchCenter: { value: new THREE.Vector2(0, 0) },
  uStretchRadius: { value: 0.25 },
  uMaxElong: { value: U_MAX_ELONG.horizontal },
  uPoisson: { value: POISSON_EFF },
};
