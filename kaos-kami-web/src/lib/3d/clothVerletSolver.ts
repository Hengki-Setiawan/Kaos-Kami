"use client";

import * as THREE from "three";

const GRID_W = 12;
const GRID_H = 10;
const TEX_SIZE = 16;
const MAX_DISP = 0.085; // +-8.5 cm displacement range encoded cleanly in RGBA8

interface ClothParticle {
  restU: number;
  restV: number;
  dispX: number;
  dispY: number;
  dispZ: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  invMass: number;
}

interface DistanceConstraint {
  i: number;
  j: number;
  restLen: number;
  compliance: number;
}

/**
 * Lightweight client-side XPBD / Verlet cloth proxy solver (`12x10` garment lattice):
 * - Computes distance & bending constraints, wind gusts, and interactive cursor pinch ("Tarik Kain")
 *   without stalling main-thread vertex buffers, packing smooth displacement vectors into a
 *   16x16 UnsignedByte RGBA DataTexture sampled identically by both garment mesh & DTF decals.
 */
export class XpbdClothProxySolver {
  private particles: ClothParticle[] = [];
  private constraints: DistanceConstraint[] = [];
  private texData = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);
  public readonly displacementTexture: THREE.DataTexture;
  public readonly uniforms: {
    uClothDispTex: { value: THREE.DataTexture };
    uClothSimBlend: { value: number };
    uClothDequantMat: { value: THREE.Matrix4 };
    uClothInvDequantMat: { value: THREE.Matrix4 };
    uClothBoundsY: { value: THREE.Vector2 };
  };

  private grabActive = false;
  private grabU = 0.5;
  private grabV = 0.55;
  private grabDelta = new THREE.Vector3(0, 0, 0);
  private simTime = 0;

  constructor() {
    for (let row = 0; row < GRID_H; row++) {
      const v = row / (GRID_H - 1); // 0 = bottom hem -> 1 = shoulder/collar
      for (let col = 0; col < GRID_W; col++) {
        const u = col / (GRID_W - 1); // 0 = left -> 1 = right
        // Collar / shoulder line pinned cleanly so top never drifts off neck
        const pinned = v >= 0.86;
        this.particles.push({
          restU: u,
          restV: v,
          dispX: 0,
          dispY: 0,
          dispZ: 0,
          prevX: 0,
          prevY: 0,
          prevZ: 0,
          invMass: pinned ? 0 : 1.0,
        });
      }
    }

    const addEdge = (a: number, b: number, compliance: number) => {
      const pa = this.particles[a]!;
      const pb = this.particles[b]!;
      const du = (pa.restU - pb.restU) * 0.48;
      const dv = (pa.restV - pb.restV) * 0.62;
      this.constraints.push({
        i: a,
        j: b,
        restLen: Math.hypot(du, dv),
        compliance,
      });
    };

    for (let r = 0; r < GRID_H; r++) {
      for (let c = 0; c < GRID_W; c++) {
        const idx = r * GRID_W + c;
        if (c + 1 < GRID_W) addEdge(idx, idx + 1, 0.0008);
        if (r + 1 < GRID_H) addEdge(idx, idx + GRID_W, 0.0008);
        if (c + 1 < GRID_W && r + 1 < GRID_H) {
          addEdge(idx, idx + GRID_W + 1, 0.0022);
          addEdge(idx + 1, idx + GRID_W, 0.0022);
        }
        if (c + 2 < GRID_W) addEdge(idx, idx + 2, 0.006);
        if (r + 2 < GRID_H) addEdge(idx, idx + GRID_W * 2, 0.006);
      }
    }

    this.texData.fill(128);
    this.displacementTexture = new THREE.DataTexture(
      this.texData,
      TEX_SIZE,
      TEX_SIZE,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.displacementTexture.magFilter = THREE.LinearFilter;
    this.displacementTexture.minFilter = THREE.LinearFilter;
    this.displacementTexture.needsUpdate = true;

    this.uniforms = {
      uClothDispTex: { value: this.displacementTexture },
      uClothSimBlend: { value: 0 },
      uClothDequantMat: { value: new THREE.Matrix4() },
      uClothInvDequantMat: { value: new THREE.Matrix4() },
      uClothBoundsY: { value: new THREE.Vector2(0.88, 0.60) },
    };
  }

  public setGrab(active: boolean, u = 0.5, v = 0.55, pullX = 0, pullY = 0, pullZ = 0.03) {
    this.grabActive = active;
    this.grabU = THREE.MathUtils.clamp(u, 0.05, 0.95);
    this.grabV = THREE.MathUtils.clamp(v, 0.08, 0.85);
    this.grabDelta.set(
      THREE.MathUtils.clamp(pullX, -0.05, 0.05),
      THREE.MathUtils.clamp(pullY, -0.05, 0.05),
      THREE.MathUtils.clamp(pullZ, -0.015, 0.06)
    );
  }

  public reset() {
    for (const p of this.particles) {
      p.dispX = p.dispY = p.dispZ = 0;
      p.prevX = p.prevY = p.prevZ = 0;
    }
    this.uniforms.uClothSimBlend.value = 0;
    this.writeTexture();
  }

  public step(
    delta: number,
    opts: {
      windStrength: number;
      windDirX: number;
      windDirZ: number;
      stiffnessScale: number;
      stretchActive: boolean;
      stretchIntensity?: number;
      stretchDirX?: number;
      stretchDirY?: number;
      speed: number;
    }
  ) {
    const dt = Math.min(Math.max(delta, 1 / 120), 1 / 30);
    const active = opts.windStrength > 0.02 || opts.stretchActive || this.grabActive;
    const targetBlend = active ? 1.0 : 0.0;
    this.uniforms.uClothSimBlend.value = THREE.MathUtils.damp(
      this.uniforms.uClothSimBlend.value,
      targetBlend,
      8,
      dt
    );
    if (this.uniforms.uClothSimBlend.value < 0.005 && !active) {
      return;
    }

    this.simTime += dt * Math.max(0.4, opts.speed);
    const damp = 0.91;
    const subSteps = 2;
    const sdt = dt / subSteps;
    const alphaScale = 1.0 / Math.max(0.35, opts.stiffnessScale);

    for (let stepIdx = 0; stepIdx < subSteps; stepIdx++) {
      // 1. Integrate forces (wind gust + restorative elastic return + cursor pull)
      for (const p of this.particles) {
        if (p.invMass === 0) continue;
        const hemWeight = Math.max(0.05, 1.0 - p.restV);
        const vx = (p.dispX - p.prevX) * damp;
        const vy = (p.dispY - p.prevY) * damp;
        const vz = (p.dispZ - p.prevZ) * damp;
        p.prevX = p.dispX;
        p.prevY = p.dispY;
        p.prevZ = p.dispZ;

        // Curl-like multi-harmonic wind wave strongest near unpinned lower hem
        const waveA = Math.sin(this.simTime * 5.2 + p.restU * 7.5 - p.restV * 4.5);
        const waveB = Math.cos(this.simTime * 3.4 - p.restU * 5.0 + p.restV * 6.0);
        const waveC = Math.sin(this.simTime * 8.1 + p.restU * 11.0) * Math.max(0, 0.35 - p.restV) * 1.4;
        const wMag = opts.windStrength * hemWeight * 0.65;
        const fx = (opts.windDirX * wMag + (waveA + waveC * 0.45) * wMag * 0.65) - p.dispX * (7.0 * opts.stiffnessScale);
        const fy = (waveB * wMag * 0.35 + waveC * wMag * 0.25) - p.dispY * (9.2 * opts.stiffnessScale);
        const fz = (opts.windDirZ * wMag + (waveA * 0.55 + waveB * 0.45 + waveC * 0.4) * wMag * 0.58) - p.dispZ * (7.0 * opts.stiffnessScale);

        p.dispX += vx + fx * sdt * sdt * 25.0;
        p.dispY += vy + fy * sdt * sdt * 25.0;
        p.dispZ += vz + fz * sdt * sdt * 25.0;

        if (this.grabActive) {
          const distG = Math.hypot(p.restU - this.grabU, p.restV - this.grabV);
          if (distG < 0.30) {
            const w = Math.pow(1.0 - distG / 0.30, 1.6);
            p.dispX = THREE.MathUtils.lerp(p.dispX, this.grabDelta.x, w * 0.42);
            p.dispY = THREE.MathUtils.lerp(p.dispY, this.grabDelta.y, w * 0.42);
            p.dispZ = THREE.MathUtils.lerp(p.dispZ, this.grabDelta.z, w * 0.45);
          }
        } else if (opts.stretchActive && (opts.stretchIntensity ?? 0) > 0.01) {
          // Bind UI slider & stretch direction onto central chest grip (u=0.5, v=0.58)
          const si = THREE.MathUtils.clamp(opts.stretchIntensity ?? 0, 0, 1);
          const dxDir = opts.stretchDirX ?? 1;
          const dyDir = opts.stretchDirY ?? 0;
          const du = p.restU - 0.5;
          const dv = p.restV - 0.58;
          const distC = Math.hypot(du, dv);
          if (distC < 0.42) {
            const w = Math.pow(1.0 - distC / 0.42, 1.35);
            const targetX = du * dxDir * 0.22 * si;
            const targetY = dv * dyDir * 0.18 * si;
            const targetZ = -0.060 * si * w;
            p.dispX = THREE.MathUtils.lerp(p.dispX, targetX, w * 0.48);
            p.dispY = THREE.MathUtils.lerp(p.dispY, targetY, w * 0.48);
            p.dispZ = THREE.MathUtils.lerp(p.dispZ, targetZ, w * 0.52);
          }
        }
      }

      // 2. XPBD Distance + Bending constraint projection
      for (const c of this.constraints) {
        const pa = this.particles[c.i]!;
        const pb = this.particles[c.j]!;
        const wSum = pa.invMass + pb.invMass;
        if (wSum === 0) continue;

        const du = (pa.restU - pb.restU) * 0.48 + (pa.dispX - pb.dispX);
        const dv = (pa.restV - pb.restV) * 0.62 + (pa.dispY - pb.dispY);
        const dz = pa.dispZ - pb.dispZ;
        const len = Math.sqrt(du * du + dv * dv + dz * dz);
        if (len < 1e-6) continue;

        const compliance = (c.compliance * alphaScale) / (sdt * sdt);
        const diff = (len - c.restLen) / (len * (wSum + compliance));
        const cx = du * diff;
        const cy = dv * diff;
        const cz = dz * diff;

        if (pa.invMass > 0) {
          pa.dispX -= cx * pa.invMass;
          pa.dispY -= cy * pa.invMass;
          pa.dispZ -= cz * pa.invMass;
        }
        if (pb.invMass > 0) {
          pb.dispX += cx * pb.invMass;
          pb.dispY += cy * pb.invMass;
          pb.dispZ += cz * pb.invMass;
        }
      }

      // 3. Body Capsule Collision guard (-Z = outward toward camera, +Z = inward into chest skin)
      for (const p of this.particles) {
        if (p.invMass === 0) continue;
        if (p.dispZ > 0.006) p.dispZ = 0.006;
        p.dispX = THREE.MathUtils.clamp(p.dispX, -MAX_DISP, MAX_DISP);
        p.dispY = THREE.MathUtils.clamp(p.dispY, -MAX_DISP, MAX_DISP);
        p.dispZ = THREE.MathUtils.clamp(p.dispZ, -MAX_DISP, 0.006);
      }
    }

    this.writeTexture();
  }

  private writeTexture() {
    for (let ty = 0; ty < TEX_SIZE; ty++) {
      const fy = (ty / (TEX_SIZE - 1)) * (GRID_H - 1);
      const r0 = Math.min(GRID_H - 1, Math.floor(fy));
      const r1 = Math.min(GRID_H - 1, r0 + 1);
      const ry = fy - r0;
      for (let tx = 0; tx < TEX_SIZE; tx++) {
        const fx = (tx / (TEX_SIZE - 1)) * (GRID_W - 1);
        const c0 = Math.min(GRID_W - 1, Math.floor(fx));
        const c1 = Math.min(GRID_W - 1, c0 + 1);
        const rx = fx - c0;

        const p00 = this.particles[r0 * GRID_W + c0]!;
        const p10 = this.particles[r0 * GRID_W + c1]!;
        const p01 = this.particles[r1 * GRID_W + c0]!;
        const p11 = this.particles[r1 * GRID_W + c1]!;

        const bilerp = (a00: number, a10: number, a01: number, a11: number) =>
          (a00 * (1 - rx) + a10 * rx) * (1 - ry) + (a01 * (1 - rx) + a11 * rx) * ry;

        const dx = bilerp(p00.dispX, p10.dispX, p01.dispX, p11.dispX);
        const dy = bilerp(p00.dispY, p10.dispY, p01.dispY, p11.dispY);
        const dz = bilerp(p00.dispZ, p10.dispZ, p01.dispZ, p11.dispZ);

        const off = (ty * TEX_SIZE + tx) * 4;
        this.texData[off] = Math.max(0, Math.min(255, Math.round(((dx / MAX_DISP) * 0.5 + 0.5) * 255)));
        this.texData[off + 1] = Math.max(0, Math.min(255, Math.round(((dy / MAX_DISP) * 0.5 + 0.5) * 255)));
        this.texData[off + 2] = Math.max(0, Math.min(255, Math.round(((dz / MAX_DISP) * 0.5 + 0.5) * 255)));
        this.texData[off + 3] = 255;
      }
    }
    this.displacementTexture.needsUpdate = true;
  }

  public dispose() {
    this.displacementTexture.dispose();
  }
}

export function applyXpbdClothToMaterial(
  mat: THREE.Material,
  uniforms: XpbdClothProxySolver["uniforms"]
) {
  if ((mat.userData as Record<string, unknown>).xpbdClothInjected) return;
  (mat.userData as Record<string, unknown>).xpbdClothInjected = true;

  const prevCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;

  mat.onBeforeCompile = function (shader, renderer) {
    if (typeof prevCompile === "function") {
      prevCompile.call(mat, shader, renderer);
    }
    shader.uniforms.uClothDispTex = uniforms.uClothDispTex;
    shader.uniforms.uClothSimBlend = uniforms.uClothSimBlend;
    shader.uniforms.uClothDequantMat = uniforms.uClothDequantMat;
    shader.uniforms.uClothInvDequantMat = uniforms.uClothInvDequantMat;
    shader.uniforms.uClothBoundsY = uniforms.uClothBoundsY;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uClothDispTex;
uniform float uClothSimBlend;
uniform mat4 uClothDequantMat;
uniform mat4 uClothInvDequantMat;
uniform vec2 uClothBoundsY;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
if (uClothSimBlend > 0.005) {
  vec3 xpbdMeter = (uClothDequantMat * vec4(transformed, 1.0)).xyz;
  float cU = clamp((xpbdMeter.x + 0.28) / 0.56, 0.0, 1.0);
  float cV = clamp((xpbdMeter.y - uClothBoundsY.x) / max(uClothBoundsY.y, 0.15), 0.0, 1.0);
  vec3 rawD = texture2D(uClothDispTex, vec2(cU, cV)).xyz * 2.0 - 1.0;
  float torsoMask = smoothstep(0.02, 0.14, cV) * (1.0 - smoothstep(0.84, 0.98, cV));
  vec3 xpbdDeltaM = rawD * (${MAX_DISP.toFixed(4)} * torsoMask * uClothSimBlend);
  transformed += (uClothInvDequantMat * vec4(xpbdDeltaM, 0.0)).xyz;
}`
      );
  };

  mat.customProgramCacheKey = () =>
    `${typeof prevCacheKey === "function" ? prevCacheKey.call(mat) : ""}-xpbd-cloth-v2`;
  mat.needsUpdate = true;
}
