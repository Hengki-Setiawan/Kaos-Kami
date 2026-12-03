"use client";

import * as THREE from "three";

/**
 * Mengekspor grup objek Three.js (garmen + sablon DTF aktif atau manekin)
 * menjadi biner `.glb` memakai `GLTFExporter` secara dinamis di sisi klien.
 */
export async function exportObjectToGlbBlob(source: THREE.Object3D): Promise<Blob> {
  const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
  const exporter = new GLTFExporter();
  const clone = prepareExportClone(source);
  try {
    const buffer = await exporter.parseAsync(clone, { binary: true });
    if (buffer instanceof ArrayBuffer) {
      return new Blob([buffer], { type: "model/gltf-binary" });
    }
    const json = JSON.stringify(buffer);
    return new Blob([json], { type: "model/gltf+json" });
  } finally {
    disposeExportClone(clone);
  }
}

/**
 * Mengekspor grup objek Three.js menjadi berkas `.usdz` untuk AR Quick Look (iOS/macOS)
 * memakai `USDZExporter` secara dinamis di sisi klien.
 */
export async function exportObjectToUsdzBlob(source: THREE.Object3D): Promise<Blob> {
  const { USDZExporter } = await import("three/examples/jsm/exporters/USDZExporter.js");
  const exporter = new USDZExporter();
  const clone = prepareExportClone(source);
  try {
    const arraybuffer = await exporter.parseAsync(clone);
    return new Blob([arraybuffer], { type: "model/vnd.usdz+zip" });
  } finally {
    disposeExportClone(clone);
  }
}

function bakeDeformedPoseGeometry(mesh: THREE.Mesh, geo: THREE.BufferGeometry): void {
  const posAttr = geo.attributes.position;
  if (!posAttr || posAttr.count === 0) return;

  const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;
  const hasSkinnedBones = Boolean(
    skinned && skinned.skeleton && geo.attributes.skinIndex && geo.attributes.skinWeight
  );
  const hasMorphs = Boolean(
    mesh.morphTargetInfluences?.some((w) => w !== 0) && geo.morphAttributes?.position?.length
  );

  if (!hasSkinnedBones && !hasMorphs) return;

  if (hasSkinnedBones && skinned) {
    skinned.skeleton.update();
  }

  const tmpPos = new THREE.Vector3();
  const outPos = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    mesh.getVertexPosition(i, tmpPos);
    const i3 = i * 3;
    outPos[i3] = tmpPos.x;
    outPos[i3 + 1] = tmpPos.y;
    outPos[i3 + 2] = tmpPos.z;
  }
  // Always replace with unquantized Float32BufferAttribute (prevents Int16 quantization clamping exported meters!)
  geo.setAttribute("position", new THREE.Float32BufferAttribute(outPos, 3));

  // Preserve smooth shading normals by rotating each normal via the vertex's weighted bone transform
  const normAttr = geo.attributes.normal;
  if (hasSkinnedBones && skinned && normAttr && normAttr.count === posAttr.count) {
    const { skeleton, bindMatrix, bindMatrixInverse } = skinned;
    const boneMats = skeleton.bones.map((bone, bi) => {
      const m = new THREE.Matrix4().multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[bi]!);
      m.multiply(bindMatrix);
      m.premultiply(bindMatrixInverse);
      return m.elements;
    });

    const skinIdxAttr = geo.attributes.skinIndex;
    const skinWtAttr = geo.attributes.skinWeight;
    if (skinIdxAttr && skinWtAttr) {
      const norm = new THREE.Vector3();
      const rawNorm = new THREE.Vector3();
      const outNorm = new Float32Array(posAttr.count * 3);
      for (let i = 0; i < posAttr.count; i++) {
        const idx4 = [
          skinIdxAttr.getX(i),
          skinIdxAttr.getY(i),
          skinIdxAttr.getZ(i),
          skinIdxAttr.getW(i),
        ];
        const wt4 = [
          skinWtAttr.getX(i),
          skinWtAttr.getY(i),
          skinWtAttr.getZ(i),
          skinWtAttr.getW(i),
        ];

        let e0 = 0, e1 = 0, e2 = 0, e4 = 0, e5 = 0, e6 = 0, e8 = 0, e9 = 0, e10 = 0;
        for (let k = 0; k < 4; k++) {
          const w = wt4[k]!;
          if (w === 0) continue;
          const m = boneMats[idx4[k]!];
          if (!m) continue;
          e0 += m[0]! * w; e1 += m[1]! * w; e2 += m[2]! * w;
          e4 += m[4]! * w; e5 += m[5]! * w; e6 += m[6]! * w;
          e8 += m[8]! * w; e9 += m[9]! * w; e10 += m[10]! * w;
        }

        rawNorm.fromBufferAttribute(normAttr, i);
        norm.set(
          e0 * rawNorm.x + e4 * rawNorm.y + e8 * rawNorm.z,
          e1 * rawNorm.x + e5 * rawNorm.y + e9 * rawNorm.z,
          e2 * rawNorm.x + e6 * rawNorm.y + e10 * rawNorm.z
        );
        if (norm.lengthSq() > 1e-10) norm.normalize();
        const i3 = i * 3;
        outNorm[i3] = norm.x;
        outNorm[i3 + 1] = norm.y;
        outNorm[i3 + 2] = norm.z;
      }
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(outNorm, 3));
    }
  } else if (hasMorphs && geo.index) {
    geo.computeVertexNormals();
  }
}

/**
 * Menyiapkan salinan ringan bebas MeshPhysical sheen/iridescence custom shader agar
 * GLTFExporter & USDZExporter mengekspor material + tekstur sablon dengan kompatibilitas penuh.
 */
function prepareExportClone(source: THREE.Object3D): THREE.Group {
  const root = new THREE.Group();
  source.updateMatrixWorld(true);

  source.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible || !mesh.geometry) return;
    if (mesh.name === "studio-floor" || obj.userData?.excludeFromArExport) return;

    const geo = mesh.geometry.clone();
    // Bake active NPC skeletal/ragdoll animation pose & cloth wind morphs before flattening transform
    bakeDeformedPoseGeometry(mesh, geo);
    geo.applyMatrix4(mesh.matrixWorld);
    // Strip morphAttributes & skinning only after baking snapshot pose for USDZ/GLB compatibility
    if (geo.morphAttributes) geo.morphAttributes = {};
    geo.deleteAttribute("skinIndex");
    geo.deleteAttribute("skinWeight");
    geo.deleteAttribute("aWindWeight");
    geo.deleteAttribute("aStretchWeight");

    const srcMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const std = srcMat as THREE.MeshStandardMaterial | undefined;
    const cleanMat = new THREE.MeshStandardMaterial({
      color: std?.color ? std.color.clone() : new THREE.Color("#ffffff"),
      map: std?.map ?? null,
      roughness: typeof std?.roughness === "number" ? std.roughness : 0.78,
      metalness: typeof std?.metalness === "number" ? std.metalness : 0.04,
      transparent: Boolean(std?.transparent),
      opacity: typeof std?.opacity === "number" ? std.opacity : 1,
      side: THREE.DoubleSide,
    });

    const outMesh = new THREE.Mesh(geo, cleanMat);
    outMesh.name = mesh.name || "KaosKamiMesh";
    root.add(outMesh);
  });

  return root;
}

function disposeExportClone(root: THREE.Group) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      try {
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) m?.dispose();
      } catch {}
    }
  });
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
