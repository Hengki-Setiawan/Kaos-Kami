import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { extractApparelGeometry } from "./extractApparelGeometry";

describe("extractApparelGeometry KHR_mesh_quantization dequantization", () => {
  it("dequantizes Int16BufferAttribute positions to Float32Array before applyMatrix4/scale/center", () => {
    const geo = new THREE.BufferGeometry();
    // Simulate KHR_mesh_quantization Int16 coordinates scaled by 1e-4 on node matrixWorld
    const int16Pos = new Int16Array([
      -3000, -4000, -1000,
       3000, -4000, -1000,
       3000,  4000,  1000,
      -3000,  4000,  1000,
    ]);
    geo.setAttribute("position", new THREE.BufferAttribute(int16Pos, 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);

    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial());
    mesh.scale.set(0.0001, 0.0001, 0.0001);
    const group = new THREE.Group();
    group.add(mesh);

    const extracted = extractApparelGeometry(group, {
      scaleMultiplier: 0.72,
      crownYOffset: -0.12,
    });

    expect(extracted).not.toBeNull();
    const pos = extracted!.getAttribute("position") as THREE.BufferAttribute;
    expect(pos.array).toBeInstanceOf(Float32Array);

    extracted!.computeBoundingBox();
    const size = new THREE.Vector3();
    extracted!.boundingBox!.getSize(size);
    // Width = 0.6m * 0.72 = 0.432m, Height = 0.8m * 0.72 = 0.576m
    expect(size.x).toBeCloseTo(0.432, 3);
    expect(size.y).toBeCloseTo(0.576, 3);
    expect(size.z).toBeCloseTo(0.144, 3);
  });

  it("dequantizes InterleavedBufferAttribute (Int16Array) cleanly", () => {
    const geo = new THREE.BufferGeometry();
    const interleavedRaw = new Int16Array([
      -2000, -2500, 0, 0,
       2000, -2500, 0, 0,
          0,  2500, 0, 0,
    ]);
    const ib = new THREE.InterleavedBuffer(interleavedRaw, 4);
    geo.setAttribute("position", new THREE.InterleavedBufferAttribute(ib, 3, 0, false));

    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial());
    mesh.scale.set(0.0001, 0.0001, 0.0001);
    const group = new THREE.Group();
    group.add(mesh);

    const extracted = extractApparelGeometry(group);
    expect(extracted).not.toBeNull();
    const pos = extracted!.getAttribute("position") as THREE.BufferAttribute;
    expect(pos.array).toBeInstanceOf(Float32Array);

    extracted!.computeBoundingBox();
    const size = new THREE.Vector3();
    extracted!.boundingBox!.getSize(size);
    expect(size.x).toBeCloseTo(0.4, 3);
    expect(size.y).toBeCloseTo(0.5, 3);
  });
});
