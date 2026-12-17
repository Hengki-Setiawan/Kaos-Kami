import * as THREE from "three";
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from "three-mesh-bvh";

let bvhPatched = false;

/**
 * Patch Three.js prototype sekali untuk mempercepat raycasting (DecalGizmo, pointer drag)
 * dari O(n) per segitiga menjadi O(log n) memakai Bounding Volume Hierarchy.
 */
export function patchThreeMeshBvh(): void {
  if (bvhPatched) return;
  try {
    (THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree;
    (THREE.BufferGeometry.prototype as any).disposeBoundsTree = disposeBoundsTree;
    THREE.Mesh.prototype.raycast = acceleratedRaycast;
    bvhPatched = true;
  } catch {
    // Abaikan jika environment headless tanpa prototype mutable
  }
}

/**
 * Bangun BVH pada BufferGeometry pakaian jika belum ada & aman (skip interleaved/kosong).
 */
export function ensureGeometryBvh(geo: THREE.BufferGeometry | null | undefined): void {
  if (!geo) return;
  patchThreeMeshBvh();
  if ((geo as any).boundsTree) return;
  const pos = geo.getAttribute("position");
  if (!pos || pos.count < 3) return;
  try {
    (geo as any).computeBoundsTree?.();
  } catch {
    // Fallback aman ke raycast standar jika geometri tak kompatibel
  }
}
