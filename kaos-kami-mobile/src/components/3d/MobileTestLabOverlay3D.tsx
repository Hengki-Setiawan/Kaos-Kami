"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import {
  useMobileStudioStore,
  type MobileDecalSide,
  type StretchDirection,
  type WindDirection,
} from '@/store/useMobileStudioStore';
import { useMobileDeviceTier } from '@/hooks/useMobileDeviceTier';
import { U_MAX_ELONG, POISSON_EFF } from '@/lib/3d/stretchPhysics';
import { sharedMobileStretchUniforms } from '@/lib/3d/mobileStretchDeform';
import {
  grazingToOffset,
  estimateLux,
  QC_LAMP_CD,
  MOBILE_WIND_GUST,
} from '@/lib/3d/mobileQcLighting';
import { surfaceZForMobileApparel } from '@/lib/3d/mobileScaleCalibration';

function windCountForTier(tier: string): number {
  return tier === 'low' || tier === 'no-webgl' ? 30 : 50;
}

function targetPointForSide(side: MobileDecalSide, surfaceZ: number): [number, number, number] {
  switch (side) {
    case 'back':
      return [0, 0, -surfaceZ];
    case 'left_sleeve':
      return [-0.24, 0.06, 0.04];
    case 'right_sleeve':
      return [0.24, 0.06, 0.04];
    case 'side_left':
      return [-0.15, -0.05, 0.05];
    case 'side_right':
      return [0.15, -0.05, 0.05];
    case 'front':
    default:
      return [0, 0, surfaceZ];
  }
}

/**
 * F1 Test Lab — WindTunnelStreamlines mobile tersinkronisasi dengan MOBILE_WIND_GUST.
 */
export const MobileWindStreamlines: React.FC<{
  speed: number;
  direction: WindDirection;
  count: number;
}> = ({ speed, direction, count }) => {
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
    if (direction === 'side') {
      g.rotateZ(Math.PI / 2);
    } else if (direction === 'up') {
      // Tegak lurus mengalir ke atas sumbu Y
    } else {
      g.rotateX(Math.PI / 2);
    }
    return g;
  }, [direction]);

  const streakColor = useMemo(() => {
    if (speed >= 70) return new THREE.Color('#f59e0b');
    if (speed >= 40) return new THREE.Color('#14b8a6');
    return new THREE.Color('#38bdf8');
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
    const mesh = meshRef.current;
    if (!mesh) return;
    const gust = MOBILE_WIND_GUST(state.clock.elapsedTime);
    const velocity = (speed / 35) * delta * 2.4 * (0.5 + 0.5 * gust);

    particles.forEach((p, i) => {
      if (direction === 'side') {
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
      } else if (direction === 'up') {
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
      mesh.setMatrixAt(i, dummy.matrix);
    });

    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[streakGeo, streakMat, count]} frustumCulled={false} />
  );
};

/**
 * F2 Test Lab — Senter QC Pro Mobile dengan raking angle, sisi, & readout lux.
 */
export const MobileFlashlight: React.FC<{
  focusAngle: number;
  grazingDeg: number;
  side: MobileDecalSide;
  azimuthDeg: number;
}> = ({ focusAngle, grazingDeg, side, azimuthDeg }) => {
  const spotLightRef = useRef<THREE.SpotLight>(null);
  const targetRef = useRef<THREE.Object3D>(null);
  const { viewport } = useThree();
  const apparelType = useMobileStudioStore((s) => s.apparelType);
  const setQcLux = useMobileStudioStore((s) => s.setQcLux);

  const surfaceZ = surfaceZForMobileApparel(apparelType) * 1.4;
  const [sideX, sideY, sideZ] = useMemo(() => targetPointForSide(side, surfaceZ), [side, surfaceZ]);
  const currentTargetPos = useRef(new THREE.Vector3(sideX, sideY, sideZ));
  const luxAccumRef = useRef(0.25);
  const tmpLightOffset = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    currentTargetPos.current.set(sideX, sideY, sideZ);
  }, [sideX, sideY, sideZ]);

  useEffect(() => {
    if (spotLightRef.current && targetRef.current) {
      spotLightRef.current.target = targetRef.current;
    }
  }, []);

  useFrame((state, delta) => {
    if (!spotLightRef.current || !targetRef.current) return;
    if (spotLightRef.current.target !== targetRef.current) {
      spotLightRef.current.target = targetRef.current;
    }

    const hasPointer = Math.abs(state.pointer.x) > 0.001 || Math.abs(state.pointer.y) > 0.001;
    const destX = hasPointer ? THREE.MathUtils.clamp(state.pointer.x * viewport.width * 0.36, -0.5, 0.5) : sideX;
    const destY = hasPointer ? THREE.MathUtils.clamp(state.pointer.y * viewport.height * 0.36 - 0.05, -0.6, 0.45) : sideY;

    currentTargetPos.current.x = THREE.MathUtils.damp(currentTargetPos.current.x, destX, 14, delta);
    currentTargetPos.current.y = THREE.MathUtils.damp(currentTargetPos.current.y, destY, 14, delta);
    currentTargetPos.current.z = THREE.MathUtils.damp(currentTargetPos.current.z, sideZ, 14, delta);

    targetRef.current.position.copy(currentTargetPos.current);

    const camDist = state.camera.position.distanceTo(targetRef.current.position);
    const lightDist = Math.max(0.65, Math.min(2.6, camDist * 0.7));
    const offset = grazingToOffset(grazingDeg, lightDist, azimuthDeg);
    if (side === 'back') offset.z = -offset.z;
    else if (side === 'left_sleeve' || side === 'side_left') offset.x -= lightDist * 0.35;
    else if (side === 'right_sleeve' || side === 'side_right') offset.x += lightDist * 0.35;

    tmpLightOffset.copy(targetRef.current.position).add(offset);
    spotLightRef.current.position.copy(tmpLightOffset);

    luxAccumRef.current += delta;
    if (luxAccumRef.current >= 0.25) {
      luxAccumRef.current = 0;
      setQcLux(estimateLux(QC_LAMP_CD, lightDist));
    }
  });

  return (
    <>
      <object3D ref={targetRef} position={[sideX, sideY, sideZ]} />
      <spotLight
        ref={spotLightRef}
        intensity={QC_LAMP_CD}
        angle={focusAngle}
        penumbra={0.55}
        color="#ffffff"
        distance={6.5}
        decay={1.2}
      />
      <ambientLight color="#080d1a" intensity={0.3} />
    </>
  );
};

export const MobileStretchForceIndicator: React.FC<{
  intensity: number;
  direction: StretchDirection;
}> = ({ intensity, direction }) => {
  if (intensity < 0.03) return null;

  const clampDist = 0.52 + intensity * 0.22;
  const opacity = Math.min(0.85, 0.25 + intensity * 0.6);

  return (
    <group scale={[1.4, 1.4, 1.4]}>
      <group position={[0, -0.05, 0.25]}>
        {direction === 'horizontal' && (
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

        {direction === 'vertical' && (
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

        {direction === 'biaxial' && (
          <>
            {[
              { pos: [-clampDist * 0.7, clampDist * 0.7, 0], rot: Math.PI * 0.75 },
              { pos: [clampDist * 0.7, clampDist * 0.7, 0], rot: -Math.PI * 0.75 },
              { pos: [-clampDist * 0.7, -clampDist * 0.7, 0], rot: Math.PI * 0.25 },
              { pos: [clampDist * 0.7, -clampDist * 0.7, 0], rot: -Math.PI * 0.25 },
            ].map((arrow, idx) => (
              <mesh
                key={idx}
                position={arrow.pos as [number, number, number]}
                rotation={[0, 0, arrow.rot]}
              >
                <coneGeometry args={[0.03, 0.08, 12]} />
                <meshBasicMaterial color="#f97316" transparent opacity={opacity} />
              </mesh>
            ))}
          </>
        )}
      </group>
    </group>
  );
};

/**
 * F3 Test Lab — Pengendali Tarik Kain via shader uniforms (60fps mulus, paritas web).
 * Menulis langsung ke sharedMobileStretchUniforms + mask kerah/lengan; commit store
 * hanya saat lepas/settle untuk menghemat baterai HP.
 */
export const MobileStretchController: React.FC = () => {
  const testLabMode = useMobileStudioStore((s) => s.testLabMode);
  const storeIntensity = useMobileStudioStore((s) => s.stretchIntensity);
  const stretchDirection = useMobileStudioStore((s) => s.stretchDirection);
  const apparelType = useMobileStudioStore((s) => s.apparelType);
  const { gl, camera, scene } = useThree();
  const [dragIntensity, setDragIntensity] = useState<number | null>(null);

  const isDraggingRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const springVelRef = useRef(0);
  const liveIntensityRef = useRef(0);
  const springActiveRef = useRef(false);
  const frameTickRef = useRef(0);
  const raycasterRef = useRef(new THREE.Raycaster());
  const cachedMeshesRef = useRef<THREE.Object3D[]>([]);

  useEffect(() => {
    const meshes: THREE.Object3D[] = [];
    scene.traverse((o: THREE.Object3D) => {
      const anyO = o as unknown as { isMesh?: boolean; isInstancedMesh?: boolean };
      if (anyO.isMesh && !anyO.isInstancedMesh) meshes.push(o);
    });
    cachedMeshesRef.current = meshes;
  }, [scene, apparelType]);

  useEffect(() => {
    if (!isDraggingRef.current && !springActiveRef.current) {
      liveIntensityRef.current = storeIntensity;
    }
  }, [storeIntensity]);

  useEffect(() => {
    if (testLabMode !== 'stretch') {
      isDraggingRef.current = false;
      springActiveRef.current = false;
      springVelRef.current = 0;
      liveIntensityRef.current = 0;
      sharedMobileStretchUniforms.uStretch.value = 0;
      setDragIntensity(null);
      try {
        useMobileStudioStore.getState().setStretchDragging(false);
      } catch {}
    } else {
      try {
        liveIntensityRef.current = useMobileStudioStore.getState().stretchIntensity;
      } catch {}
    }
  }, [testLabMode]);

  useEffect(() => {
    return () => {
      sharedMobileStretchUniforms.uStretch.value = 0;
      isDraggingRef.current = false;
      springActiveRef.current = false;
      try {
        useMobileStudioStore.getState().setStretchDragging(false);
      } catch {}
    };
  }, []);

  useEffect(() => {
    if (testLabMode !== 'stretch') return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.tagName !== 'CANVAS') return;
      isDraggingRef.current = true;
      springActiveRef.current = false;
      springVelRef.current = 0;
      pointerStartRef.current = { x: e.clientX, y: e.clientY };

      try {
        const rect = gl.domElement.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        const ny = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
        raycasterRef.current.setFromCamera(new THREE.Vector2(nx, ny), camera);
        const hits =
          cachedMeshesRef.current.length > 0
            ? raycasterRef.current.intersectObjects(cachedMeshesRef.current, false)
            : raycasterRef.current.intersectObject(scene, true);
        if (hits.length > 0) {
          const p = hits[0]!.point;
          const lx = Math.max(-0.5, Math.min(0.5, p.x / 1.4));
          const ly = Math.max(-0.5, Math.min(0.5, (p.y + 0.15) / 1.4));
          useMobileStudioStore.getState().setStretchCenterXY([lx, ly]);
        } else {
          useMobileStudioStore.getState().setStretchCenterXY([0, 0]);
        }
        liveIntensityRef.current = useMobileStudioStore.getState().stretchIntensity;
        useMobileStudioStore.getState().setStretchDragging(true);
      } catch {}
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!isDraggingRef.current) return;
      let dir: StretchDirection = 'horizontal';
      try {
        dir = useMobileStudioStore.getState().stretchDirection;
      } catch {}
      const dx = Math.abs(e.clientX - pointerStartRef.current.x);
      const dy = Math.abs(e.clientY - pointerStartRef.current.y);
      let dist = dx;
      if (dir === 'vertical') dist = dy;
      else if (dir === 'biaxial') dist = Math.sqrt(dx * dx + dy * dy);
      const targetIntensity = Math.min(1.0, dist / 180);
      liveIntensityRef.current = targetIntensity;
      frameTickRef.current += 1;
      if (frameTickRef.current % 4 === 0) setDragIntensity(targetIntensity);
    };

    const handlePointerUp = () => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      const final = liveIntensityRef.current;
      try {
        useMobileStudioStore.getState().setStretchDragging(false);
        useMobileStudioStore.getState().setStretchIntensity(final);
      } catch {}
      springVelRef.current = 0;
      springActiveRef.current = true;
      frameTickRef.current = 0;
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [testLabMode, gl, camera, scene]);

  useFrame((_, delta) => {
    const st = useMobileStudioStore.getState();
    const dir: StretchDirection = st.stretchDirection;

    if (!isDraggingRef.current && springActiveRef.current) {
      if (st.testLabMode !== 'stretch') {
        springActiveRef.current = false;
        sharedMobileStretchUniforms.uStretch.value = 0;
        return;
      }
      const cur = liveIntensityRef.current;
      if (cur > 0.002 || Math.abs(springVelRef.current) > 0.002) {
        const dt = Math.min(0.1, delta);
        const force = -34.0 * cur;
        springVelRef.current += (force - 7.8 * springVelRef.current) * dt;
        const next = Math.max(0, cur + springVelRef.current * dt);
        liveIntensityRef.current = next;
        frameTickRef.current += 1;
        if (frameTickRef.current % 6 === 0) setDragIntensity(next);
      } else {
        springActiveRef.current = false;
        springVelRef.current = 0;
        liveIntensityRef.current = 0;
        setDragIntensity(null);
        try {
          st.setStretchIntensity(0);
        } catch {}
      }
    }

    sharedMobileStretchUniforms.uStretch.value =
      st.testLabMode === 'stretch' ? liveIntensityRef.current : 0;
    sharedMobileStretchUniforms.uStretchDir.value.set(
      dir === 'vertical' ? 0 : dir === 'biaxial' ? Math.SQRT1_2 : 1,
      dir === 'vertical' ? 1 : dir === 'biaxial' ? Math.SQRT1_2 : 0
    );
    sharedMobileStretchUniforms.uStretchCenter.value.set(
      st.stretchCenterXY[0],
      st.stretchCenterXY[1]
    );
    sharedMobileStretchUniforms.uMaxElong.value = U_MAX_ELONG[dir] ?? 0.3;
    sharedMobileStretchUniforms.uPoisson.value = POISSON_EFF;
  });

  return (
    <MobileStretchForceIndicator
      intensity={dragIntensity ?? storeIntensity}
      direction={stretchDirection}
    />
  );
};

export const MobileTestLabOverlay3D: React.FC = () => {
  const testLabMode = useMobileStudioStore((s) => s.testLabMode);
  const windTunnelSpeed = useMobileStudioStore((s) => s.windTunnelSpeed);
  const windDirection = useMobileStudioStore((s) => s.windDirection);
  const flashlightFocus = useMobileStudioStore((s) => s.flashlightFocus);
  const qcGrazingDeg = useMobileStudioStore((s) => s.qcGrazingDeg);
  const qcSide = useMobileStudioStore((s) => s.qcSide);
  const qcAzimuth = useMobileStudioStore((s) => s.qcAzimuth);
  const { tier } = useMobileDeviceTier();

  useEffect(() => {
    try {
      const st = useMobileStudioStore.getState();
      if (testLabMode === 'windtunnel') {
        if (st.activeAnimation !== 'waving') st.setActiveAnimation('waving');
      } else if (st.activeAnimation === 'waving') {
        st.setActiveAnimation('none');
      }
    } catch {}
  }, [testLabMode]);

  useEffect(() => {
    if (testLabMode !== 'stretch') {
      sharedMobileStretchUniforms.uStretch.value = 0;
    }
  }, [testLabMode]);

  if (testLabMode === 'none') return null;

  return (
    <>
      {testLabMode === 'flashlight' && (
        <MobileFlashlight
          focusAngle={flashlightFocus}
          grazingDeg={qcGrazingDeg}
          side={qcSide}
          azimuthDeg={qcAzimuth}
        />
      )}
      {testLabMode === 'windtunnel' && (
        <MobileWindStreamlines
          speed={windTunnelSpeed}
          direction={windDirection}
          count={windCountForTier(tier)}
        />
      )}
      {testLabMode === 'stretch' && <MobileStretchController />}
    </>
  );
};
