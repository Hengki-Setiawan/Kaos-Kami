"use client";

import * as THREE from "three";
import { DecalGeometry } from "three-stdlib";
import type { ApparelType, DecalLayer, DecalTargetSide } from "@/lib/constants";
import {
  APPAREL_PHYSICAL_SPECS,
  REAL_WORLD_PRINT_LIMITS,
  fitScaleToSideBox,
  imageAspectCache,
  maxDecalScaleUnits,
} from "@/lib/scaleCalibration";

/**
 * Filter segitiga decal yang membelakangi proyektor atau bocor ke sisi berlawanan,
 * disesuaikan dengan ruang koordinat lokal pakaian pada Manekin (tinggi Y ~ 0.90 - 1.60m).
 */
function filterSkinnedDecalBackfaces(
  geometry: THREE.BufferGeometry,
  position: THREE.Vector3,
  rotation: THREE.Euler,
  minDot: number,
  targetSide: DecalTargetSide,
  dequantizeMatrix?: THREE.Matrix4 | null
): THREE.BufferGeometry {
  const pAttr = geometry.attributes.position;
  const nAttr = geometry.attributes.normal;
  const uvAttr = geometry.attributes.uv;
  if (!pAttr || !nAttr || !uvAttr || pAttr.count === 0) return geometry;

  const projMatrix = new THREE.Matrix4().makeRotationFromEuler(rotation).setPosition(position);
  const projInv = projMatrix.clone().invert();
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(projInv);

  const keptPos: number[] = [];
  const keptNorm: number[] = [];
  const keptUv: number[] = [];
  const _avg = new THREE.Vector3();

  for (let i = 0; i < pAttr.count; i += 3) {
    _avg.set(
      (pAttr.getX(i) + pAttr.getX(i + 1) + pAttr.getX(i + 2)) / 3,
      (pAttr.getY(i) + pAttr.getY(i + 1) + pAttr.getY(i + 2)) / 3,
      (pAttr.getZ(i) + pAttr.getZ(i + 1) + pAttr.getZ(i + 2)) / 3
    );
    if (dequantizeMatrix) _avg.applyMatrix4(dequantizeMatrix);

    // Front Mannequin faces -Z, Back faces +Z in local rest meter coordinates
    if (targetSide === "front" && _avg.z > 0.04) continue;
    if (targetSide === "back" && _avg.z < -0.04) continue;
    if (targetSide === "left_sleeve" && _avg.x < 0.16) continue;
    if (targetSide === "right_sleeve" && _avg.x > -0.16) continue;
    if (targetSide === "side_left" && _avg.x < 0.06) continue;
    if (targetSide === "side_right" && _avg.x > -0.06) continue;

    const n0 = new THREE.Vector3(nAttr.getX(i), nAttr.getY(i), nAttr.getZ(i)).applyMatrix3(normalMatrix).normalize();
    const n1 = new THREE.Vector3(nAttr.getX(i + 1), nAttr.getY(i + 1), nAttr.getZ(i + 1)).applyMatrix3(normalMatrix).normalize();
    const n2 = new THREE.Vector3(nAttr.getX(i + 2), nAttr.getY(i + 2), nAttr.getZ(i + 2)).applyMatrix3(normalMatrix).normalize();
    const dotAvg = (n0.z + n1.z + n2.z) / 3;

    if (dotAvg > minDot) {
      for (let j = 0; j < 3; j++) {
        const idx = i + j;
        keptPos.push(pAttr.getX(idx), pAttr.getY(idx), pAttr.getZ(idx));
        keptNorm.push(nAttr.getX(idx), nAttr.getY(idx), nAttr.getZ(idx));
        keptUv.push(uvAttr.getX(idx), uvAttr.getY(idx));
      }
    }
  }

  geometry.dispose();
  const clean = new THREE.BufferGeometry();
  clean.setAttribute("position", new THREE.Float32BufferAttribute(keptPos, 3));
  clean.setAttribute("normal", new THREE.Float32BufferAttribute(keptNorm, 3));
  clean.setAttribute("uv", new THREE.Float32BufferAttribute(keptUv, 2));
  return clean;
}

/**
 * Mentransfer `skinIndex` dan `skinWeight` dari vertex terdekat pada mesh pakaian
 * ke setiap vertex DecalGeometry agar sablon DTF ikut melengkung, meregang, dan mengikuti
 * animasi lari/lompat/ragdoll manekin secara real-time di GPU.
 */
function transferSkinAttributesFromGarment(
  decalGeo: THREE.BufferGeometry,
  garmentGeo: THREE.BufferGeometry
): THREE.BufferGeometry {
  const dPos = decalGeo.attributes.position;
  const gPos = garmentGeo.attributes.position;
  const gSkinIdx = garmentGeo.attributes.skinIndex;
  const gSkinWt = garmentGeo.attributes.skinWeight;

  if (!dPos || !gPos || !gSkinIdx || !gSkinWt || dPos.count === 0) {
    return decalGeo;
  }

  const outIdx = new Uint16Array(dPos.count * 4);
  const outWt = new Float32Array(dPos.count * 4);
  const nearestJ = new Uint32Array(dPos.count);

  // Pre-unpack garment positions ONCE (eliminates 6x repeated O(N*M) Attribute decoding -> >100x faster!)
  const gFlat = new Float32Array(gPos.count * 3);
  const _gv = new THREE.Vector3();
  for (let j = 0; j < gPos.count; j++) {
    _gv.fromBufferAttribute(gPos, j);
    const j3 = j * 3;
    gFlat[j3] = _gv.x;
    gFlat[j3 + 1] = _gv.y;
    gFlat[j3 + 2] = _gv.z;
  }

  for (let i = 0; i < dPos.count; i++) {
    const dx = dPos.getX(i);
    const dy = dPos.getY(i);
    const dz = dPos.getZ(i);

    let bestJ = 0;
    let bestD2 = Infinity;
    for (let j = 0, j3 = 0; j < gPos.count; j++, j3 += 3) {
      const rx = (gFlat[j3] ?? 0) - dx;
      const ry = (gFlat[j3 + 1] ?? 0) - dy;
      const rz = (gFlat[j3 + 2] ?? 0) - dz;
      const d2 = rx * rx + ry * ry + rz * rz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestJ = j;
      }
    }
    nearestJ[i] = bestJ;

    const base = i * 4;
    outIdx[base] = gSkinIdx.getX(bestJ);
    outIdx[base + 1] = gSkinIdx.getY(bestJ);
    outIdx[base + 2] = gSkinIdx.getZ(bestJ);
    outIdx[base + 3] = gSkinIdx.getW(bestJ);

    outWt[base] = gSkinWt.getX(bestJ);
    outWt[base + 1] = gSkinWt.getY(bestJ);
    outWt[base + 2] = gSkinWt.getZ(bestJ);
    outWt[base + 3] = gSkinWt.getW(bestJ);
  }

  decalGeo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(outIdx, 4));
  decalGeo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(outWt, 4));

  // Transfer matching Morph Targets (Body Sliders) using cached O(1) nearestJ lookup!
  const gMorphPos = garmentGeo.morphAttributes?.position;
  if (Array.isArray(gMorphPos) && gMorphPos.length > 0) {
    const _mv = new THREE.Vector3();
    decalGeo.morphAttributes.position = gMorphPos.map((srcAttr) => {
      const mArr = new Float32Array(dPos.count * 3);
      for (let i = 0; i < dPos.count; i++) {
        _mv.fromBufferAttribute(srcAttr, nearestJ[i] ?? 0);
        const b3 = i * 3;
        mArr[b3] = _mv.x;
        mArr[b3 + 1] = _mv.y;
        mArr[b3 + 2] = _mv.z;
      }
      return new THREE.Float32BufferAttribute(mArr, 3);
    });
    decalGeo.morphTargetsRelative = Boolean(garmentGeo.morphTargetsRelative);
  }
  return decalGeo;
}

/**
 * Menghitung posisi & rotasi proyektor Decal dalam ruang rest-pose pakaian manekin,
 * memproyeksikan DecalGeometry, lalu menyalin skin weights untuk GPU skinning.
 */
export function buildSkinnedDecalGeometry(
  garmentMesh: THREE.SkinnedMesh,
  decal: DecalLayer,
  apparel: ApparelType,
  textureImage?: { width?: number; height?: number } | null
): THREE.BufferGeometry | null {
  const srcGeo = garmentMesh.geometry;
  if (!srcGeo?.attributes?.position) return null;

  const dqMat = garmentMesh.userData?.dequantizeMatrix as THREE.Matrix4 | undefined;
  const dqInv = garmentMesh.userData?.dequantizeInvMatrix as THREE.Matrix4 | undefined;
  let qScale = 1.0;
  if (dqMat) {
    const e = dqMat.elements;
    qScale = Math.max(0.05, Math.hypot(e[0], e[1], e[2]));
  }

  if (!srcGeo.boundingBox) srcGeo.computeBoundingBox();
  const bb = srcGeo.boundingBox!.clone();
  if (dqMat) bb.applyMatrix4(dqMat);

  const isCap = apparel === "cap";
  const isLower = apparel === "pants" || apparel === "shorts";
  // Proportional chest center derived from actual garment bounds (adapts cleanly to both Male 1.77m & Female 1.655m!)
  const chestY = isCap
    ? bb.min.y + (bb.max.y - bb.min.y) * 0.55 + decal.y * 0.16
    : isLower
      ? bb.min.y + (bb.max.y - bb.min.y) * 0.72 + decal.y * 0.35
      : bb.min.y + (bb.max.y - bb.min.y) * 0.60 + decal.y * 0.62;

  // Aspect & real-world meter normalization: 100cm = 1.0m on 1:1 Mannequin
  const imgW = Number(textureImage?.width) || 1;
  const imgH = Number(textureImage?.height) || 1;
  const aspect = imgW > 0 && imgH > 0 ? imgW / imgH : 1;
  if (decal.url && aspect > 0) imageAspectCache.set(decal.url, aspect);

  let normScale = Math.max(
    REAL_WORLD_PRINT_LIMITS.minDecalScaleUnits,
    Math.min(maxDecalScaleUnits(apparel, decal.targetSide), decal.scale)
  );
  normScale *= fitScaleToSideBox(apparel, decal.targetSide, normScale, aspect);
  const mult = APPAREL_PHYSICAL_SPECS[apparel]?.meshMultiplier ?? 160;
  const rawMeters = Math.max(0.05, (normScale * mult) / 100);
  const worldSpanMeters = isCap ? Math.min(0.11, rawMeters) : isLower ? Math.min(0.14, rawMeters) : rawMeters;
  const scaleX = aspect >= 1 ? worldSpanMeters : worldSpanMeters * aspect;
  const scaleY = aspect >= 1 ? worldSpanMeters / aspect : worldSpanMeters;

  const pos = new THREE.Vector3();
  const baseEuler = new THREE.Euler(0, 0, 0, "XYZ");

  // Note: Mannequin front faces -Z in local space; Studio front x>0 = viewer right = Mannequin left (+X in -Z view)
  let useDirectQuat = false;
  const qBase = new THREE.Quaternion();

  if (isCap) {
    if (decal.targetSide === "back") {
      pos.set(decal.x * 0.35, chestY - 0.02, 0.11);
      baseEuler.set(0, 0, 0);
    } else if (decal.targetSide === "side_left") {
      pos.set(0.105, chestY - 0.01, -decal.x * 0.2);
      baseEuler.set(0, Math.PI / 2, 0);
    } else if (decal.targetSide === "side_right") {
      pos.set(-0.105, chestY - 0.01, decal.x * 0.2);
      baseEuler.set(0, -Math.PI / 2, 0);
    } else {
      pos.set(-decal.x * 0.35, chestY, -0.105);
      baseEuler.set(0, Math.PI, 0);
    }
  } else if (isLower) {
    if (decal.targetSide === "back") {
      pos.set(0.095 + decal.x * 0.5, chestY + 0.03, bb.max.z * 0.85);
      baseEuler.set(0, 0, 0);
    } else if (decal.targetSide === "side_left") {
      pos.set(0.165, chestY, decal.x * 0.2);
      baseEuler.set(0, Math.PI / 2, 0);
    } else if (decal.targetSide === "side_right") {
      pos.set(-0.165, chestY, -decal.x * 0.2);
      baseEuler.set(0, -Math.PI / 2, 0);
    } else {
      // Front upper thigh/pocket on Mannequin (+0.095 left leg or user offset)
      pos.set(-0.095 - decal.x * 0.45, chestY, bb.min.z * 0.82);
      baseEuler.set(0, Math.PI, 0);
    }
  } else if (decal.targetSide === "back") {
    pos.set(decal.x * 0.9, chestY, bb.max.z * 0.82);
    baseEuler.set(0, 0, 0);
  } else if (decal.targetSide === "left_sleeve") {
    // 41 deg A-Pose arm centerline: shoulder (0.19, 1.43) -> wrist (0.59, 1.05)
    pos.set(0.32 + Math.abs(decal.y) * 0.08, 1.30 - Math.abs(decal.y) * 0.07, 0.065 + decal.x * 0.12);
    qBase.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.68, 0.73, 0).normalize());
    useDirectQuat = true;
  } else if (decal.targetSide === "right_sleeve") {
    pos.set(-0.32 - Math.abs(decal.y) * 0.08, 1.30 - Math.abs(decal.y) * 0.07, 0.065 - decal.x * 0.12);
    qBase.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-0.68, 0.73, 0).normalize());
    useDirectQuat = true;
  } else if (decal.targetSide === "side_left") {
    pos.set(0.18, chestY, decal.x * 0.25);
    baseEuler.set(0, Math.PI / 2, 0);
  } else if (decal.targetSide === "side_right") {
    pos.set(-0.18, chestY, -decal.x * 0.25);
    baseEuler.set(0, -Math.PI / 2, 0);
  } else {
    // Front chest (-Z facing)
    pos.set(-decal.x * 0.9, chestY, bb.min.z * 0.86);
    baseEuler.set(0, Math.PI, 0);
  }

  if (!useDirectQuat) {
    qBase.setFromEuler(baseEuler);
  }
  const qUser = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (-decal.rotation * Math.PI) / 180);
  const finalEuler = new THREE.Euler().setFromQuaternion(qBase.multiply(qUser), "XYZ");

  // Build temporary unskinned proxy geometry with clean position+normal so DecalGeometry projects in rest pose
  const proxyGeo = new THREE.BufferGeometry();
  proxyGeo.setAttribute("position", srcGeo.attributes.position);
  if (srcGeo.attributes.normal) {
    proxyGeo.setAttribute("normal", srcGeo.attributes.normal);
  } else {
    proxyGeo.computeVertexNormals();
  }
  if (srcGeo.index) proxyGeo.setIndex(srcGeo.index);

  const proxyMesh = new THREE.Mesh(proxyGeo);
  proxyMesh.updateMatrixWorld(true);

  const projPos = dqInv ? pos.clone().applyMatrix4(dqInv) : pos;
  const projScale = new THREE.Vector3(
    Math.max(0.04, scaleX) / qScale,
    Math.max(0.04, scaleY) / qScale,
    0.24 / qScale
  );
  try {
    const raw = new DecalGeometry(proxyMesh, projPos, finalEuler, projScale);
    const minDot = decal.targetSide.includes("sleeve") ? -0.15 : 0.02;
    const filtered = filterSkinnedDecalBackfaces(raw, projPos, finalEuler, minDot, decal.targetSide, dqMat);
    if (!filtered.attributes.position || filtered.attributes.position.count === 0) {
      filtered.dispose();
      proxyGeo.dispose();
      return null;
    }
    // Offset DTF film +2.2mm along projector forward vector (in raw space units) to eliminate any z-fighting on animated folds
    const pOut = filtered.attributes.position;
    const projFwd = new THREE.Vector3(0, 0, 1).applyEuler(finalEuler).multiplyScalar(0.0022 / qScale);
    for (let k = 0; k < pOut.count; k++) {
      pOut.setXYZ(k, pOut.getX(k) + projFwd.x, pOut.getY(k) + projFwd.y, pOut.getZ(k) + projFwd.z);
    }
    pOut.needsUpdate = true;
    const skinned = transferSkinAttributesFromGarment(filtered, srcGeo);
    proxyGeo.dispose();
    return skinned;
  } catch {
    proxyGeo.dispose();
    return null;
  }
}
