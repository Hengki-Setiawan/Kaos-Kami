"use client";

import * as THREE from "three";

/**
 * R3F tidak memanggil `mesh.updateMorphTargets()` otomatis saat prop `geometry`
 * di-assign setelah konstruksi `new THREE.Mesh()`. Sinkronkan array `morphTargetInfluences`
 * agar WebGLRenderer tidak crash (`undefined.length`) pada frame render pertama.
 */
export function syncMorphTargets(group: THREE.Group | null) {
  if (!group) return;
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const posMorphs = mesh.geometry.morphAttributes?.position;
    const targetLen = Array.isArray(posMorphs) ? posMorphs.length : 0;
    const currentLen = Array.isArray(mesh.morphTargetInfluences) ? mesh.morphTargetInfluences.length : -1;
    if (targetLen > 0 && currentLen !== targetLen) {
      mesh.updateMorphTargets();
    } else if (targetLen === 0 && currentLen > 0) {
      mesh.updateMorphTargets();
    }
  });
}

/**
 * Menggerakkan morph targets hasil simulasi kain Blender (`ClothBreeze`)
 * secara halus sesuai preset animasi studio, tanpa membuat sablon di dada terlepas.
 */
export function updateGarmentMorphTargets(
  group: THREE.Group | null,
  animationPreset: string,
  animationSpeed: number,
  elapsedTime: number,
  windStrength: number
) {
  if (!group) return;
  syncMorphTargets(group);
  let targetInfluence = 0;
  const spd = Math.max(0.2, animationSpeed || 1);
  if (animationPreset === "wind") {
    const gust = 0.5 + 0.5 * Math.sin(elapsedTime * spd * 2.1);
    targetInfluence = Math.min(1, (0.28 + 0.72 * gust) * Math.min(1.15, Math.max(0.4, windStrength)));
  } else if (animationPreset === "walking") {
    targetInfluence = 0.20 + 0.25 * (0.5 + 0.5 * Math.sin(elapsedTime * spd * 2.4));
  } else if (animationPreset === "knit") {
    targetInfluence = 0.14 + 0.16 * (0.5 + 0.5 * Math.sin(elapsedTime * 1.6));
  } else {
    // Micro resting drape breathing agar kain terasa hidup walau preset statis
    targetInfluence = 0.05 + 0.03 * Math.sin(elapsedTime * 0.85);
  }

  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && Array.isArray(mesh.morphTargetInfluences) && mesh.morphTargetInfluences.length > 0) {
      const prev = mesh.morphTargetInfluences[0] ?? 0;
      mesh.morphTargetInfluences[0] = THREE.MathUtils.lerp(prev, targetInfluence, 0.14);
    }
  });
}
