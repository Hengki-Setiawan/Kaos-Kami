"use client";

import React, { useRef, useMemo, useEffect, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { useConfiguratorStore, type WindDirection, type StretchDirection } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";
import { useDeviceTier } from "@/hooks/useDeviceTier";
import { sharedStretchUniforms } from "@/lib/3d/stretchDeform";
import { U_MAX_ELONG, POISSON_EFF } from "@/lib/3d/stretchPhysics";
import { sharedWindUniforms } from "@/lib/shaders/windDisplacement";
import { windDirectionToVec, WIND_GUST } from "@/lib/3d/windDirection";
import { grazingToOffset, estimateLux, QC_LAMP_CD, type QcSide } from "@/lib/qcLighting";
import { surfaceZForApparel } from "@/lib/scaleCalibration";

/** Hormati prefers-reduced-motion: animasi diganti statis/cepat-settle. */
function useReducedMotion(): boolean {
  return useMemo(() => {
    try {
      return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    } catch {
      return false;
    }
  }, []);
}

/** Hitung offset posisi target inspeksi berdasarkan sisi garmen yang dipilih. */
function targetPointForQcSide(side: QcSide, baseSurfaceZ: number): [number, number, number] {
  switch (side) {
    case "back":
      return [0, 0, -baseSurfaceZ];
    case "left_sleeve":
      return [-0.24, 0.06, 0.04];
    case "right_sleeve":
      return [0.24, 0.06, 0.04];
    case "side_left":
      return [-0.15, -0.05, 0.05];
    case "side_right":
      return [0.15, -0.05, 0.05];
    case "front":
    default:
      return [0, 0, baseSurfaceZ];
  }
}

/**
 * 🌪️ Partikel Garis Arus Terowongan Angin (Aerodynamic Wind Tunnel Streamlines)
 * Mengalirkan partikel aerodinamis bercahaya melintasi pakaian sesuai arah angin.
 */
const WindTunnelStreamlines: React.FC<{ speed: number; direction: WindDirection }> = ({
  speed,
  direction,
}) => {
  const { tier } = useDeviceTier();
  const count = tier === "low" || tier === "no-webgl" ? 24 : 50;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const particles = useMemo(() => {
    return Array.from({ length: count }, () => ({
      x: (Math.random() - 0.5) * 1.8,
      y: (Math.random() - 0.5) * 1.4 - 0.05,
      z: 1.2 + Math.random() * 0.8,
      length: 0.16 + Math.random() * 0.28,
      speedMult: 0.85 + Math.random() * 0.45,
      lateralDrift: (Math.random() - 0.5) * 0.12,
    }));
  }, [count]);

  const streakGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.0035, 0.0035, 1, 8);
    if (direction === "side") {
      g.rotateZ(Math.PI / 2);
    } else if (direction === "up") {
      // Tegak lurus mengalir ke atas sumbu Y
    } else {
      g.rotateX(Math.PI / 2);
    }
    return g;
  }, [direction]);

  const streakColor = useMemo(() => {
    if (speed >= 70) return new THREE.Color("#f59e0b");
    if (speed >= 40) return new THREE.Color("#14b8a6");
    return new THREE.Color("#38bdf8");
  }, [speed]);

  const streakMat = useMemo(() => {
    return new THREE.MeshBasicMaterial({
      color: streakColor,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }, [streakColor]);

  useEffect(() => {
    return () => {
      try {
        streakGeo.dispose();
      } catch {}
    };
  }, [streakGeo]);

  useEffect(() => {
    return () => {
      try {
        streakMat.dispose();
      } catch {}
    };
  }, [streakMat]);

  const reducedMotion = useReducedMotion();

  // Inisialisasi matriks ulang juga saat streakGeo/count berubah agar 0 frame blank.
  useEffect(() => {
    if (!meshRef.current) return;
    particles.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(i, dummy.matrix);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [particles, dummy, streakGeo]);

  useFrame((state, delta) => {
    if (!meshRef.current) return;
    if (reducedMotion) return;
    const gust = WIND_GUST(state.clock.elapsedTime);
    const velocity = (speed / 35) * delta * 2.4 * (0.5 + 0.5 * gust);

    particles.forEach((p, i) => {
      if (direction === "side") {
        p.x -= velocity * p.speedMult;
        p.z += p.lateralDrift * delta;
        if (p.x < -1.3) {
          p.x = 1.3 + Math.random() * 0.4;
          p.y = (Math.random() - 0.5) * 1.3 - 0.05;
          p.z = (Math.random() - 0.5) * 0.8;
        }
        dummy.position.set(p.x, p.y, p.z);
        const stretchX = p.length * (1 + speed * 0.016);
        dummy.scale.set(stretchX, 1, 1);
      } else if (direction === "up") {
        p.y += velocity * p.speedMult;
        p.x += p.lateralDrift * delta;
        if (p.y > 1.2) {
          p.y = -1.2 - Math.random() * 0.4;
          p.x = (Math.random() - 0.5) * 1.4;
          p.z = (Math.random() - 0.5) * 0.8;
        }
        dummy.position.set(p.x, p.y, p.z);
        const stretchY = p.length * (1 + speed * 0.016);
        dummy.scale.set(1, stretchY, 1);
      } else {
        p.z -= velocity * p.speedMult;
        p.x += p.lateralDrift * delta;
        if (p.z < -0.8) {
          p.z = 1.4 + Math.random() * 0.5;
          p.x = (Math.random() - 0.5) * 1.6;
          p.y = (Math.random() - 0.5) * 1.3 - 0.05;
        }
        dummy.position.set(p.x, p.y, p.z);
        const stretchZ = p.length * (1 + speed * 0.016);
        dummy.scale.set(1, 1, stretchZ);
      }

      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(i, dummy.matrix);
    });

    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[streakGeo, streakMat, count]}
      frustumCulled={false}
    />
  );
};

/**
 * 🔦 Senter QC Pro (Interactive Inspection Spotlight v2)
 * - Mengikat `spotLight.target` dengan aman via `useEffect` + `useFrame`
 * - Mengikuti pointer pada bidang garmen + sudut raking 15°–90° (qcGrazingDeg)
 * - Readout lux berbasis waktu (~4Hz) memakai SSOT `QC_LAMP_CD`
 */
const InteractiveFlashlight: React.FC<{
  focusAngle: number;
  grazingDeg: number;
  side: QcSide;
  azimuthDeg: number;
}> = ({ focusAngle, grazingDeg, side, azimuthDeg }) => {
  const spotLightRef = useRef<THREE.SpotLight>(null);
  const targetRef = useRef<THREE.Object3D>(null);
  const reticleRef = useRef<THREE.Group>(null);
  const { viewport } = useThree();
  const activeApparel = useConfiguratorStore((s) => s.activeApparel);
  const setQcLux = useConfiguratorStore((s) => s.setQcLux);

  const baseSurfaceZ = surfaceZForApparel(activeApparel);
  const [sideX, sideY, sideZ] = useMemo(
    () => targetPointForQcSide(side, baseSurfaceZ),
    [side, baseSurfaceZ]
  );

  const currentTargetPos = useRef(new THREE.Vector3(sideX, sideY, sideZ));
  const luxAccumRef = useRef(0.25); // Update segera di tick awal
  const surfacePlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), -sideZ), [sideZ]);
  const hitPoint = useMemo(() => new THREE.Vector3(), []);
  const tmpLightOffset = useMemo(() => new THREE.Vector3(), []);

  // Reset anchor saat sisi inspeksi berpindah
  useEffect(() => {
    currentTargetPos.current.set(sideX, sideY, sideZ);
  }, [sideX, sideY, sideZ]);

  // Ikatan aman spotLight.target (memperbaiki bug R3F render pertama target=undefined)
  useEffect(() => {
    if (spotLightRef.current && targetRef.current) {
      spotLightRef.current.target = targetRef.current;
    }
  }, []);

  const ringGeo = useMemo(() => new THREE.RingGeometry(0.016, 0.022, 32), []);
  const crossGeo = useMemo(() => {
    const pts = [
      new THREE.Vector3(0, 0.012, 0.001), new THREE.Vector3(0, 0.038, 0.001),
      new THREE.Vector3(0, -0.012, 0.001), new THREE.Vector3(0, -0.038, 0.001),
      new THREE.Vector3(0.012, 0, 0.001), new THREE.Vector3(0.038, 0, 0.001),
      new THREE.Vector3(-0.012, 0, 0.001), new THREE.Vector3(-0.038, 0, 0.001),
    ];
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);

  useEffect(() => {
    return () => {
      try {
        ringGeo.dispose();
        crossGeo.dispose();
      } catch {}
    };
  }, [ringGeo, crossGeo]);

  useFrame((state, delta) => {
    if (!spotLightRef.current || !targetRef.current) return;
    if (spotLightRef.current.target !== targetRef.current) {
      spotLightRef.current.target = targetRef.current;
    }

    const normalDir = side === "back" ? -1 : 1;
    surfacePlane.set(new THREE.Vector3(0, 0, normalDir), -normalDir * sideZ);
    state.raycaster.setFromCamera(state.pointer, state.camera);
    const hit = state.raycaster.ray.intersectPlane(surfacePlane, hitPoint);

    const hasPointerMotion = Math.abs(state.pointer.x) > 0.001 || Math.abs(state.pointer.y) > 0.001;
    const rawX = hit ? hitPoint.x : hasPointerMotion ? state.pointer.x * (viewport.width / 2) : sideX;
    const rawY = hit ? hitPoint.y : hasPointerMotion ? state.pointer.y * (viewport.height / 2) : sideY;
    const targetX = THREE.MathUtils.clamp(rawX, -0.55, 0.55);
    const targetY = THREE.MathUtils.clamp(rawY, -0.65, 0.45);

    currentTargetPos.current.x = THREE.MathUtils.damp(currentTargetPos.current.x, targetX, 22, delta);
    currentTargetPos.current.y = THREE.MathUtils.damp(currentTargetPos.current.y, targetY, 22, delta);
    currentTargetPos.current.z = THREE.MathUtils.damp(currentTargetPos.current.z, sideZ, 22, delta);

    targetRef.current.position.copy(currentTargetPos.current);

    if (reticleRef.current) {
      reticleRef.current.position.set(
        currentTargetPos.current.x,
        currentTargetPos.current.y,
        currentTargetPos.current.z + normalDir * 0.006
      );
      reticleRef.current.rotation.y = side === "back" ? Math.PI : 0;
    }

    const camDist = state.camera.position.distanceTo(targetRef.current.position);
    const lightDist = Math.max(0.55, Math.min(2.6, camDist * 0.7));

    // Sudut raking (15°/30°/45°) menampakkan tekstur serat & tepi sablon; 90° difus langsung
    const offset = grazingToOffset(grazingDeg, lightDist, azimuthDeg);
    if (side === "back") {
      offset.z = -offset.z;
    } else if (side === "left_sleeve" || side === "side_left") {
      offset.x -= lightDist * 0.35;
    } else if (side === "right_sleeve" || side === "side_right") {
      offset.x += lightDist * 0.35;
    }
    tmpLightOffset.copy(targetRef.current.position).add(offset);
    spotLightRef.current.position.copy(tmpLightOffset);

    // Throttle lux meter berbasis waktu (~4Hz) memakai QC_LAMP_CD tunggal
    luxAccumRef.current += delta;
    if (luxAccumRef.current >= 0.25) {
      luxAccumRef.current = 0;
      setQcLux(estimateLux(QC_LAMP_CD, lightDist));
    }
  });

  return (
    <>
      <object3D ref={targetRef} position={[sideX, sideY, sideZ]} />
      <group ref={reticleRef} position={[sideX, sideY, sideZ + 0.006]}>
        {/* eslint-disable-next-line react/no-unknown-property */}
        <mesh geometry={ringGeo}>
          {/* eslint-disable-next-line react/no-unknown-property */}
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.65} depthTest={false} />
        </mesh>
        {/* eslint-disable-next-line react/no-unknown-property */}
        <lineSegments geometry={crossGeo}>
          {/* eslint-disable-next-line react/no-unknown-property */}
          <lineBasicMaterial color="#38bdf8" transparent opacity={0.85} depthTest={false} />
        </lineSegments>
      </group>
      <spotLight
        ref={spotLightRef}
        intensity={QC_LAMP_CD}
        angle={focusAngle}
        penumbra={0.45}
        color="#ffffff"
        distance={8}
        decay={1.8}
        castShadow={false}
      />
      <ambientLight color="#080d1a" intensity={0.22} />
    </>
  );
};

/**
 * 🧲 Indikator Visual Vektor Tegangan Tarik Kain 3D
 */
const StretchForceIndicator3D: React.FC<{
  intensity: number;
  direction: StretchDirection;
}> = ({ intensity, direction }) => {
  if (intensity < 0.03) return null;

  const clampDist = 0.52 + intensity * 0.22;
  const opacity = Math.min(0.85, 0.25 + intensity * 0.6);

  return (
    <group position={[0, -0.05, 0.25]}>
      {direction === "horizontal" && (
        <>
          <mesh position={[-clampDist, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <coneGeometry args={[0.035, 0.09, 12]} />
            <meshBasicMaterial color="#f97316" transparent opacity={opacity} />
          </mesh>
          <mesh position={[clampDist, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.035, 0.09, 12]} />
            <meshBasicMaterial color="#f97316" transparent opacity={opacity} />
          </mesh>
        </>
      )}

      {direction === "vertical" && (
        <>
          <mesh position={[0, clampDist * 0.9, 0]} rotation={[0, 0, 0]}>
            <coneGeometry args={[0.035, 0.09, 12]} />
            <meshBasicMaterial color="#f97316" transparent opacity={opacity} />
          </mesh>
          <mesh position={[0, -clampDist * 0.9, 0]} rotation={[0, 0, Math.PI]}>
            <coneGeometry args={[0.035, 0.09, 12]} />
            <meshBasicMaterial color="#f97316" transparent opacity={opacity} />
          </mesh>
        </>
      )}

      {direction === "biaxial" && (
        <>
          {[
            { pos: [-clampDist * 0.7, clampDist * 0.7, 0], rot: Math.PI * 0.75 },
            { pos: [clampDist * 0.7, clampDist * 0.7, 0], rot: -Math.PI * 0.75 },
            { pos: [-clampDist * 0.7, -clampDist * 0.7, 0], rot: Math.PI * 0.25 },
            { pos: [clampDist * 0.7, -clampDist * 0.7, 0], rot: -Math.PI * 0.25 },
          ].map((arrow, idx) => (
            <mesh key={idx} position={arrow.pos as [number, number, number]} rotation={[0, 0, arrow.rot]}>
              <coneGeometry args={[0.03, 0.08, 12]} />
              <meshBasicMaterial color="#f97316" transparent opacity={opacity} />
            </mesh>
          ))}
        </>
      )}
    </group>
  );
};

/**
 * 🧲 Pengendali Fisika Elastisitas & Tarik Kain (Pull & Stretch Physics Controller)
 * - Shader uniforms ditulis per-frame lewat ref (60fps tanpa re-render React).
 * - Komit ke store hanya saat pointerup, settle (0), atau throttle ~10Hz untuk UI.
 */
const StretchPhysicsController: React.FC = () => {
  const { storeIntensity, stretchDirection, activeApparel, setStretchIntensity, setStretchCenterXY } =
    useConfiguratorStore(
      useShallow((s) => ({
        storeIntensity: s.stretchIntensity,
        stretchDirection: s.stretchDirection,
        activeApparel: s.activeApparel,
        setStretchIntensity: s.setStretchIntensity,
        setStretchCenterXY: s.setStretchCenterXY,
      }))
    );
  const { gl, camera, scene } = useThree();
  const reducedMotion = useReducedMotion();

  const [displayIntensity, setDisplayIntensity] = useState(storeIntensity);
  const isDraggingRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const springVelRef = useRef(0);
  const liveIntensityRef = useRef(storeIntensity);
  const springActiveRef = useRef(false);
  const uiThrottleAccumRef = useRef(0);
  const raycasterRef = useRef(new THREE.Raycaster());
  const cachedMeshesRef = useRef<THREE.Object3D[]>([]);

  // Sinkron ref saat slider/preset diubah langsung dari panel UI
  useEffect(() => {
    if (!isDraggingRef.current && !springActiveRef.current) {
      liveIntensityRef.current = storeIntensity;
      setDisplayIntensity(storeIntensity);
    }
  }, [storeIntensity]);

  // Cache daftar mesh garmen tiap apparel berubah (hindari scene.traverse di setiap pointerdown)
  useEffect(() => {
    const meshes: THREE.Object3D[] = [];
    scene.traverse((o: THREE.Object3D) => {
      const anyO = o as unknown as { isMesh?: boolean; isInstancedMesh?: boolean };
      if (
        anyO.isMesh &&
        !anyO.isInstancedMesh &&
        !o.name?.includes("floor") &&
        !o.name?.includes("ground") &&
        !o.name?.includes("shadow")
      ) {
        meshes.push(o);
      }
    });
    cachedMeshesRef.current = meshes;
  }, [scene, activeApparel]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (target && target.tagName !== "CANVAS") return;

      try {
        const rect = gl.domElement.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        const ny = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
        raycasterRef.current.setFromCamera(new THREE.Vector2(nx, ny), camera);
        const hits =
          cachedMeshesRef.current.length > 0
            ? raycasterRef.current.intersectObjects(cachedMeshesRef.current, false)
            : raycasterRef.current.intersectObject(scene, true);

        isDraggingRef.current = true;
        springActiveRef.current = false;
        springVelRef.current = 0;
        liveIntensityRef.current = useConfiguratorStore.getState().stretchIntensity;
        useConfiguratorStore.getState().setIsStretchDragging(true);
        pointerStartRef.current = { x: e.clientX, y: e.clientY };

        if (hits.length > 0) {
          const p = hits[0]!.point;
          const st = useConfiguratorStore.getState();
          const gx = st.viewMode === "story" ? 0 : st.modelPosX;
          const gy = st.showMannequin
            ? st.viewMode === "story"
              ? -0.84
              : st.modelPosY - 0.84
            : st.viewMode === "story"
              ? -0.05
              : st.modelPosY - 0.05;
          const gs = (st.viewMode === "story" ? 1.0 : st.modelScale || 1) * (st.showMannequin ? 0.62 : 1.0);
          const lx = Math.max(-0.5, Math.min(0.5, (p.x - gx) / gs));
          const ly = st.showMannequin
            ? Math.max(0.2, Math.min(1.85, (p.y - gy) / gs))
            : Math.max(-0.5, Math.min(0.5, (p.y - gy) / gs));
          setStretchCenterXY([lx, ly]);
        } else {
          const st = useConfiguratorStore.getState();
          setStretchCenterXY(st.showMannequin ? [0, st.mannequinGender === "female" ? 1.18 : 1.24] : [0, 0]);
        }
      } catch {
        isDraggingRef.current = true;
        springActiveRef.current = false;
        useConfiguratorStore.getState().setIsStretchDragging(true);
        pointerStartRef.current = { x: e.clientX, y: e.clientY };
        setStretchCenterXY([0, 0]);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!isDraggingRef.current) return;
      const dx = Math.abs(e.clientX - pointerStartRef.current.x);
      const dy = Math.abs(e.clientY - pointerStartRef.current.y);

      const dirNow = useConfiguratorStore.getState().stretchDirection;
      let dist = dx;
      if (dirNow === "vertical") dist = dy;
      else if (dirNow === "biaxial") dist = Math.sqrt(dx * dx + dy * dy);

      liveIntensityRef.current = Math.min(1.0, dist / 85);
    };

    const handlePointerUp = () => {
      if (isDraggingRef.current) {
        isDraggingRef.current = false;
        useConfiguratorStore.getState().setIsStretchDragging(false);
        const released = Number(liveIntensityRef.current.toFixed(3));
        springActiveRef.current = released > 0.001;
        setDisplayIntensity(released);
        setStretchIntensity(released);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      useConfiguratorStore.getState().setIsStretchDragging(false);
    };
  }, [setStretchIntensity, setStretchCenterXY, gl, camera, scene]);

  useFrame((_, delta) => {
    const st = useConfiguratorStore.getState();
    const dir = st.stretchDirection;
    const dt = Math.min(0.1, delta);
    const tension = reducedMotion ? 60.0 : 34.0;
    const damping = reducedMotion ? 15.5 : 7.8;

    if (!isDraggingRef.current && springActiveRef.current) {
      const cur = liveIntensityRef.current;
      if (cur > 0.002 || Math.abs(springVelRef.current) > 0.002) {
        const force = -tension * cur;
        springVelRef.current += (force - damping * springVelRef.current) * dt;
        const nextVal = Math.max(0, cur + springVelRef.current * dt);
        liveIntensityRef.current = nextVal;
      } else {
        liveIntensityRef.current = 0;
        springVelRef.current = 0;
        springActiveRef.current = false;
        setDisplayIntensity(0);
        if (st.stretchIntensity !== 0) st.setStretchIntensity(0);
      }
    }

    // Throttle display panah & telemetry ~10Hz agar bebas badai re-render 60fps
    if (isDraggingRef.current || springActiveRef.current) {
      uiThrottleAccumRef.current += dt;
      if (uiThrottleAccumRef.current >= 0.1) {
        uiThrottleAccumRef.current = 0;
        const snapped = Number(liveIntensityRef.current.toFixed(2));
        setDisplayIntensity(snapped);
        if (Math.abs(st.stretchIntensity - snapped) >= 0.04) {
          st.setStretchIntensity(snapped);
        }
      }
    }

    sharedStretchUniforms.uStretch.value =
      st.testLabMode === "stretch" ? liveIntensityRef.current : 0;
    sharedStretchUniforms.uStretchDir.value.set(
      dir === "vertical" ? 0 : dir === "biaxial" ? Math.SQRT1_2 : 1,
      dir === "vertical" ? 1 : dir === "biaxial" ? Math.SQRT1_2 : 0
    );
    if (st.showMannequin && !st.isStretchDragging) {
      sharedStretchUniforms.uStretchCenter.value.set(0, st.mannequinGender === "female" ? 1.18 : 1.24);
    } else {
      sharedStretchUniforms.uStretchCenter.value.set(st.stretchCenterXY[0], st.stretchCenterXY[1]);
    }
    const finishStiffness =
      st.materialFinish === "poplin" ? 0.42 : st.materialFinish === "french-terry" ? 0.72 : 1.0;
    sharedStretchUniforms.uMaxElong.value = (U_MAX_ELONG[dir] ?? 0.3) * finishStiffness;
    sharedStretchUniforms.uPoisson.value = POISSON_EFF;
  });

  return (
    <StretchForceIndicator3D
      intensity={displayIntensity}
      direction={stretchDirection}
    />
  );
};

/** Penulis uniforms angin & reset stretch saat keluar mode. */
const WindUniformWriter: React.FC = () => {
  useFrame((state) => {
    const st = useConfiguratorStore.getState();
    sharedWindUniforms.uGust.value =
      st.testLabMode === "windtunnel" && st.windTunnelSpeed > 0
        ? WIND_GUST(state.clock.elapsedTime)
        : 0;
    sharedWindUniforms.uWindDir.value = windDirectionToVec(
      st.testLabMode === "windtunnel" ? st.windDirection : "front"
    );
    if (st.testLabMode !== "stretch" && sharedStretchUniforms.uStretch.value !== 0) {
      sharedStretchUniforms.uStretch.value = 0;
    }
  });
  return null;
};

/**
 * 🧪 TestLabOverlay3D — Root Overlay untuk Semua Fitur Test Lab 3D
 */
export const TestLabOverlay3D: React.FC = () => {
  const {
    testLabMode,
    windTunnelSpeed,
    windDirection,
    flashlightFocus,
    qcGrazingDeg,
    qcSide,
    qcAzimuth,
  } = useConfiguratorStore(
    useShallow((s) => ({
      testLabMode: s.testLabMode,
      windTunnelSpeed: s.windTunnelSpeed,
      windDirection: s.windDirection,
      flashlightFocus: s.flashlightFocus,
      qcGrazingDeg: s.qcGrazingDeg,
      qcSide: s.qcSide,
      qcAzimuth: s.qcAzimuth,
    }))
  );

  // Pastikan uniform kembali nol seketika saat keluar ke mode standar
  useEffect(() => {
    if (testLabMode !== "stretch") {
      sharedStretchUniforms.uStretch.value = 0;
    }
    if (testLabMode !== "windtunnel") {
      sharedWindUniforms.uGust.value = 0;
    }
  }, [testLabMode]);

  if (testLabMode === "none") return null;

  return (
    <>
      <WindUniformWriter />
      {testLabMode === "flashlight" && (
        <InteractiveFlashlight
          focusAngle={flashlightFocus}
          grazingDeg={qcGrazingDeg}
          side={qcSide}
          azimuthDeg={qcAzimuth}
        />
      )}
      {testLabMode === "windtunnel" && (
        <WindTunnelStreamlines speed={windTunnelSpeed} direction={windDirection} />
      )}
      {testLabMode === "stretch" && <StretchPhysicsController />}
    </>
  );
};
