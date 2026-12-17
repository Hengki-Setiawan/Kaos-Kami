import * as THREE from "three";
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from "three-mesh-bvh";

let bvhPatched = false;

export function patchThreeMeshBvh(): void {
  if (bvhPatched) return;
  try {
    (THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree;
    (THREE.BufferGeometry.prototype as any).disposeBoundsTree = disposeBoundsTree;
    THREE.Mesh.prototype.raycast = acceleratedRaycast;
    bvhPatched = true;
  } catch {}
}

export function ensureGeometryBvh(geo: THREE.BufferGeometry | null | undefined): void {
  if (!geo) return;
  patchThreeMeshBvh();
  if ((geo as any).boundsTree) return;
  const pos = geo.getAttribute("position");
  if (!pos || pos.count < 3) return;
  try {
    (geo as any).computeBoundsTree?.();
  } catch {}
}
