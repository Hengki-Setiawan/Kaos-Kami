import * as THREE from "three";
import * as BufferGeometryUtils from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ensureWindAndStretchWeights, ensureBoxUV } from "./geometryPrep";
import { ensureGeometryBvh } from "./3d/bvhMesh";

export interface ExtractGeometryOptions {
  scaleMultiplier?: number;
  crownYOffset?: number;
}

function dequantizeAttribute(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute
): THREE.BufferAttribute {
  const isInterleaved = (attr as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute;
  if (!isInterleaved && (attr as THREE.BufferAttribute).array instanceof Float32Array) {
    return attr as THREE.BufferAttribute;
  }
  const count = attr.count;
  const itemSize = attr.itemSize;
  const out = new Float32Array(count * itemSize);
  for (let i = 0; i < count; i++) {
    const base = i * itemSize;
    if (itemSize >= 1) out[base] = attr.getX(i);
    if (itemSize >= 2) out[base + 1] = attr.getY(i);
    if (itemSize >= 3) out[base + 2] = attr.getZ(i);
    if (itemSize >= 4) out[base + 3] = attr.getW(i);
  }
  return new THREE.BufferAttribute(out, itemSize);
}

/**
 * KHR_mesh_quantization (Meshopt) stores POSITION/NORMAL/UV as Int16/Uint16 or
 * InterleavedBufferAttribute. Three.js applyMatrix4/scale/center/translate write floats
 * back into the underlying TypedArray — truncating Int16 coordinates to integers (-1,0,1).
 * Dequantize to Float32BufferAttribute BEFORE any matrix/scale/center mutation.
 */
function dequantizeGeometry(geo: THREE.BufferGeometry): void {
  for (const name of Object.keys(geo.attributes)) {
    const attr = geo.attributes[name];
    if (attr) {
      geo.setAttribute(name, dequantizeAttribute(attr));
    }
  }
  for (const morphKey of Object.keys(geo.morphAttributes) as Array<keyof typeof geo.morphAttributes>) {
    const list = geo.morphAttributes[morphKey];
    if (Array.isArray(list)) {
      geo.morphAttributes[morphKey] = list.map((m) => dequantizeAttribute(m));
    }
  }
}

function findBakedAoMap(mat: THREE.Material | THREE.Material[] | null | undefined): THREE.Texture | null {
  if (!mat) return null;
  const arr = Array.isArray(mat) ? mat : [mat];
  for (const m of arr) {
    const std = m as THREE.MeshStandardMaterial;
    if (std?.aoMap) {
      std.aoMap.channel = 1;
      std.aoMap.colorSpace = THREE.NoColorSpace;
      std.aoMap.needsUpdate = true;
      return std.aoMap;
    }
  }
  return null;
}

/**
 * Standardized Apparel Geometry Extractor for Kaos Kami:
 * 1. Traverses scene to collect all meshes & any GLB baked occlusionTexture (aoMap).
 * 2. Applies child.matrixWorld to each geometry clone so rotations and scales are baked in.
 * 3. Preserves `uv1` (TEXCOORD_1) & `morphAttributes.position` (Blender Cloth Sim morphs).
 * 4. Merges multi-part meshes cleanly into a single buffer geometry.
 * 5. Centers the geometry at origin, applies calibrated world scale, normals, box UVs, and wind/stretch weights.
 */
export function extractApparelGeometry(
  scene: THREE.Group | THREE.Object3D,
  options?: ExtractGeometryOptions
): THREE.BufferGeometry | null {
  if (!scene) return null;
  scene.updateMatrixWorld(true);

  const geoms: THREE.BufferGeometry[] = [];
  let bakedAoMap: THREE.Texture | null = null;

  scene.traverse((child: any) => {
    if (child.isMesh && child.geometry) {
      if (!bakedAoMap) {
        bakedAoMap = findBakedAoMap(child.material);
      }
      const cloned = child.geometry.clone();
      dequantizeGeometry(cloned);
      cloned.applyMatrix4(child.matrixWorld);
      const tang = cloned.getAttribute("tangent");
      const posAttr = cloned.getAttribute("position");
      if (tang && posAttr && tang.count !== posAttr.count) {
        cloned.deleteAttribute("tangent");
      }
      // Pastikan uv1 tersedia bila mesh punya uv (dibutuhkan aoMap channel=1)
      if (!cloned.getAttribute("uv1") && cloned.getAttribute("uv")) {
        cloned.setAttribute("uv1", cloned.getAttribute("uv").clone());
      }
      geoms.push(cloned);
    }
  });

  if (geoms.length === 0) return null;

  try {
    let merged: THREE.BufferGeometry | null = null;
    if (geoms.length === 1) {
      merged = geoms[0] ?? null;
    } else {
      // Harmonize attributes across all geometries so mergeGeometries never fails
      const attrCounts: Record<string, number> = {};
      for (const g of geoms) {
        for (const name of Object.keys(g.attributes)) {
          attrCounts[name] = (attrCounts[name] || 0) + 1;
        }
      }
      for (const g of geoms) {
        for (const name of Object.keys(g.attributes)) {
          if (attrCounts[name] !== geoms.length || name === "tangent") {
            g.deleteAttribute(name);
          }
        }
        // Sinkronkan morphAttributes jika hanya sebagian submesh punya morph
        if (g.morphAttributes?.position && geoms.some((o) => !o.morphAttributes?.position?.length)) {
          g.morphAttributes = {};
        }
      }

      merged = BufferGeometryUtils.mergeGeometries(geoms, false) ?? null;
      for (const g of geoms) {
        try {
          g.dispose();
        } catch {}
      }
    }

    if (!merged) return null;

    if (options?.scaleMultiplier && options.scaleMultiplier !== 1.0) {
      const s = options.scaleMultiplier;
      merged.scale(s, s, s);
      // Skala delta morph target (ClothBreeze) ikut scaleMultiplier agar perpindahan konsisten di meter
      const morphPos = merged.morphAttributes?.position;
      if (Array.isArray(morphPos)) {
        for (const mAttr of morphPos) {
          const arr = mAttr.array as Float32Array;
          for (let i = 0; i < arr.length; i++) {
            arr[i]! *= s;
          }
          mAttr.needsUpdate = true;
        }
      }
    }

    merged.center();

    if (options?.crownYOffset) {
      merged.translate(0, options.crownYOffset, 0);
    }

    if (!merged.getAttribute("normal")) {
      merged.computeVertexNormals();
    }
    ensureWindAndStretchWeights(merged);
    if (!merged.getAttribute("uv1") && merged.getAttribute("uv")) {
      merged.setAttribute("uv1", merged.getAttribute("uv").clone());
    }
    // Regenerate continuous world-scale Box UV on UV0 for normalMap/roughnessMap
    // (eliminates Sketchfab flipped/degenerate UV0 seams on sleeves while preserving UV1 for bakedAoMap).
    ensureBoxUV(merged, true);
    if (bakedAoMap) {
      merged.userData.bakedAoMap = bakedAoMap;
    }
    ensureGeometryBvh(merged);

    return merged;
  } catch (err) {
    console.error("[kaos-kami] Failed to extract apparel geometry:", err);
    return null;
  }
}
