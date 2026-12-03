"use client";

import * as THREE from "three";

interface JointSpringState {
  angle: THREE.Vector3;
  vel: THREE.Vector3;
  stiffness: number;
  damping: number;
  maxRad: number;
  gravityTarget: THREE.Vector3;
}

const RAGDOLL_BONE_CONFIGS: Array<{
  name: string;
  stiffness: number;
  damping: number;
  maxRad: number;
  gravityTarget: [number, number, number];
}> = [
  { name: "DEF-hips", stiffness: 20, damping: 5.0, maxRad: 1.45, gravityTarget: [1.18, 0.12, 0.18] },
  { name: "DEF-spine.001", stiffness: 22, damping: 5.4, maxRad: 0.72, gravityTarget: [0.32, 0.08, -0.10] },
  { name: "DEF-spine.002", stiffness: 24, damping: 5.6, maxRad: 0.65, gravityTarget: [0.25, -0.06, 0.08] },
  { name: "DEF-spine.003", stiffness: 26, damping: 5.8, maxRad: 0.62, gravityTarget: [0.20, 0.08, 0.06] },
  { name: "DEF-neck", stiffness: 28, damping: 5.4, maxRad: 0.58, gravityTarget: [-0.30, 0.10, 0.12] },
  { name: "DEF-head", stiffness: 22, damping: 4.8, maxRad: 0.78, gravityTarget: [0.38, -0.18, 0.22] },
  { name: "DEF-upper_arm.L", stiffness: 18, damping: 4.5, maxRad: 1.15, gravityTarget: [0.65, 0.25, 0.68] },
  { name: "DEF-upper_arm.R", stiffness: 18, damping: 4.5, maxRad: 1.15, gravityTarget: [0.72, -0.25, -0.65] },
  { name: "DEF-forearm.L", stiffness: 22, damping: 4.8, maxRad: 1.35, gravityTarget: [-1.15, 0.0, 0.05] },
  { name: "DEF-forearm.R", stiffness: 22, damping: 4.8, maxRad: 1.35, gravityTarget: [-1.05, 0.0, -0.05] },
  { name: "DEF-thigh.L", stiffness: 22, damping: 5.0, maxRad: 1.45, gravityTarget: [-1.18, 0.14, 0.16] },
  { name: "DEF-thigh.R", stiffness: 22, damping: 5.0, maxRad: 1.45, gravityTarget: [-0.95, -0.14, -0.18] },
  { name: "DEF-shin.L", stiffness: 22, damping: 4.8, maxRad: 1.85, gravityTarget: [1.65, 0.0, 0.0] },
  { name: "DEF-shin.R", stiffness: 22, damping: 4.8, maxRad: 1.85, gravityTarget: [1.45, 0.0, 0.0] },
];

// Anatomical rotational envelopes [minX, maxX, minY, maxY, minZ, maxZ] in clone-root space (front = -Z)
const BONE_EULER_LIMITS: Record<string, [number, number, number, number, number, number]> = {
  "DEF-hips": [-1.35, 1.35, -0.65, 0.65, -0.95, 0.95],
  "DEF-spine.001": [-0.30, 0.70, -0.35, 0.35, -0.35, 0.35],
  "DEF-spine.002": [-0.28, 0.65, -0.35, 0.35, -0.35, 0.35],
  "DEF-spine.003": [-0.25, 0.55, -0.32, 0.32, -0.28, 0.28],
  "DEF-neck": [-0.32, 0.42, -0.45, 0.45, -0.28, 0.28],
  "DEF-head": [-0.38, 0.45, -0.55, 0.55, -0.30, 0.30],
  "DEF-upper_arm.L": [-1.15, 0.85, -0.55, 0.55, -0.35, 1.25],
  "DEF-upper_arm.R": [-1.15, 0.85, -0.55, 0.55, -1.25, 0.35],
  "DEF-forearm.L": [-1.85, -0.05, -0.20, 0.20, -0.20, 0.20], // Hinge: elbows flex forward (-Z) ONLY
  "DEF-forearm.R": [-1.85, -0.05, -0.20, 0.20, -0.20, 0.20],
  "DEF-thigh.L": [-1.45, 0.42, -0.28, 0.28, -0.25, 0.45],
  "DEF-thigh.R": [-1.45, 0.42, -0.28, 0.28, -0.45, 0.25],
  "DEF-shin.L": [0.05, 2.05, -0.10, 0.10, -0.10, 0.10], // Hinge: knees flex backward (+Z) ONLY
  "DEF-shin.R": [0.05, 2.05, -0.10, 0.10, -0.10, 0.10],
};

const _tmpEuler = new THREE.Euler();
const _tmpQuat = new THREE.Quaternion();
const _parentQuat = new THREE.Quaternion();
const _childQuat = new THREE.Quaternion();
const _relQuat = new THREE.Quaternion();
const _eulerFromRapier = new THREE.Euler();
const _rootInvQuat = new THREE.Quaternion();
const _boneWorldQuat = new THREE.Quaternion();
const _restConjugated = new THREE.Quaternion();

type LimbKey =
  | "hips"
  | "torso"
  | "head"
  | "upper_arm.L"
  | "forearm.L"
  | "upper_arm.R"
  | "forearm.R"
  | "thigh.L"
  | "shin.L"
  | "thigh.R"
  | "shin.R";

interface RapierRuntime {
  world: any;
  bodies: Record<LimbKey, any>;
  floorY: number;
}

const LIMB_TO_BONE: Record<LimbKey, string> = {
  hips: "DEF-hips",
  torso: "DEF-spine.002",
  head: "DEF-head",
  "upper_arm.L": "DEF-upper_arm.L",
  "forearm.L": "DEF-forearm.L",
  "upper_arm.R": "DEF-upper_arm.R",
  "forearm.R": "DEF-forearm.R",
  "thigh.L": "DEF-thigh.L",
  "shin.L": "DEF-shin.L",
  "thigh.R": "DEF-thigh.R",
  "shin.R": "DEF-shin.R",
};

const LIMB_PARENT: Partial<Record<LimbKey, LimbKey>> = {
  torso: "hips",
  head: "torso",
  "upper_arm.L": "torso",
  "forearm.L": "upper_arm.L",
  "upper_arm.R": "torso",
  "forearm.R": "upper_arm.R",
  "thigh.L": "hips",
  "shin.L": "thigh.L",
  "thigh.R": "hips",
  "shin.R": "thigh.R",
};

const LIMB_REST_POS: Record<LimbKey, [number, number, number]> = {
  hips: [0, 0.92, 0],
  torso: [0, 1.24, 0],
  head: [0, 1.61, 0],
  "upper_arm.L": [-0.25, 1.32, 0],
  "forearm.L": [-0.40, 1.18, 0.08],
  "upper_arm.R": [0.25, 1.32, 0],
  "forearm.R": [0.40, 1.18, 0.08],
  "thigh.L": [-0.14, 0.70, 0],
  "shin.L": [-0.20, 0.28, 0],
  "thigh.R": [0.14, 0.70, 0],
  "shin.R": [0.20, 0.28, 0],
};

/**
 * Multi-Limb Articulated Ragdoll + Elastic Spring Impulse Solver (`@dimforge/rapier3d-compat` WASM):
 * - Builds 11 dynamic capsule bodies (`hips`, `torso`, `head`, `upper_arm.L/R`, `forearm.L/R`,
 *   `thigh.L/R`, `shin.L/R`) connected via 10 spherical ImpulseJoints + studio floor collider.
 * - Falls back seamlessly to damped angular springs when WASM is loading or unavailable.
 * - 100% client-only (`0` bytes in SSR / Cloudflare Worker).
 */
export class NpcRagdollSolver {
  private states = new Map<string, JointSpringState>();
  private hipDropOffset = 0;
  private hipDropVel = 0;
  private isCollapsed = false;
  private collapseBlend = 0;
  private rapier: RapierRuntime | null = null;
  private rapierLoading = false;
  private restQuatByBone = new Map<string, THREE.Quaternion>();

  constructor() {
    for (const cfg of RAGDOLL_BONE_CONFIGS) {
      this.states.set(cfg.name, {
        angle: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        stiffness: cfg.stiffness,
        damping: cfg.damping,
        maxRad: cfg.maxRad,
        gravityTarget: new THREE.Vector3(...cfg.gravityTarget),
      });
    }
  }

  private ensureRapierLazy() {
    if (typeof window === "undefined" || this.rapier || this.rapierLoading) return;
    this.rapierLoading = true;
    import("@dimforge/rapier3d-compat")
      .then(async (RAPIER) => {
        await RAPIER.init();
        const world = new RAPIER.World({ x: 0.0, y: -11.5, z: 0.0 });
        // Static Studio Floor matching mannequin feet y=0 -> top at y=-0.02
        const floorDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.20, 0);
        const floorBody = world.createRigidBody(floorDesc);
        world.createCollider(RAPIER.ColliderDesc.cuboid(3.0, 0.18, 3.0).setRestitution(0.18).setFriction(0.85), floorBody);

        const mkCapsule = (
          pos: [number, number, number],
          halfH: number,
          radius: number,
          linDamp = 1.6,
          angDamp = 2.8
        ) => {
          const desc = RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(pos[0], pos[1], pos[2])
            .setLinearDamping(linDamp)
            .setAngularDamping(angDamp);
          const rb = world.createRigidBody(desc);
          world.createCollider(
            RAPIER.ColliderDesc.capsule(halfH, radius).setRestitution(0.22).setFriction(0.72).setDensity(1.1),
            rb
          );
          return rb;
        };

        const bodies: Record<LimbKey, any> = {
          hips: mkCapsule(LIMB_REST_POS.hips, 0.12, 0.14),
          torso: mkCapsule(LIMB_REST_POS.torso, 0.16, 0.15),
          head: mkCapsule(LIMB_REST_POS.head, 0.09, 0.095),
          "upper_arm.L": mkCapsule(LIMB_REST_POS["upper_arm.L"], 0.11, 0.055),
          "forearm.L": mkCapsule(LIMB_REST_POS["forearm.L"], 0.10, 0.045),
          "upper_arm.R": mkCapsule(LIMB_REST_POS["upper_arm.R"], 0.11, 0.055),
          "forearm.R": mkCapsule(LIMB_REST_POS["forearm.R"], 0.10, 0.045),
          "thigh.L": mkCapsule(LIMB_REST_POS["thigh.L"], 0.16, 0.078),
          "shin.L": mkCapsule(LIMB_REST_POS["shin.L"], 0.16, 0.058),
          "thigh.R": mkCapsule(LIMB_REST_POS["thigh.R"], 0.16, 0.078),
          "shin.R": mkCapsule(LIMB_REST_POS["shin.R"], 0.16, 0.058),
        };

        const linkSpherical = (pKey: LimbKey, cKey: LimbKey, worldJoint: [number, number, number]) => {
          const pp = LIMB_REST_POS[pKey];
          const cp = LIMB_REST_POS[cKey];
          const a1 = { x: worldJoint[0] - pp[0], y: worldJoint[1] - pp[1], z: worldJoint[2] - pp[2] };
          const a2 = { x: worldJoint[0] - cp[0], y: worldJoint[1] - cp[1], z: worldJoint[2] - cp[2] };
          world.createImpulseJoint(RAPIER.JointData.spherical(a1, a2), bodies[pKey], bodies[cKey], true);
        };
        const linkHinge = (
          pKey: LimbKey,
          cKey: LimbKey,
          worldJoint: [number, number, number],
          minAng: number,
          maxAng: number
        ) => {
          const pp = LIMB_REST_POS[pKey];
          const cp = LIMB_REST_POS[cKey];
          const a1 = { x: worldJoint[0] - pp[0], y: worldJoint[1] - pp[1], z: worldJoint[2] - pp[2] };
          const a2 = { x: worldJoint[0] - cp[0], y: worldJoint[1] - cp[1], z: worldJoint[2] - cp[2] };
          const jData = RAPIER.JointData.revolute(a1, a2, { x: 1, y: 0, z: 0 });
          const joint = world.createImpulseJoint(jData, bodies[pKey], bodies[cKey], true);
          try {
            (joint as any).setLimits?.(minAng, maxAng);
          } catch {}
        };

        linkSpherical("hips", "torso", [0, 1.04, 0]);
        linkSpherical("torso", "head", [0, 1.49, 0]);
        linkSpherical("torso", "upper_arm.L", [-0.18, 1.42, 0]);
        linkHinge("upper_arm.L", "forearm.L", [-0.33, 1.24, 0.02], -2.1, -0.05);
        linkSpherical("torso", "upper_arm.R", [0.18, 1.42, 0]);
        linkHinge("upper_arm.R", "forearm.R", [0.33, 1.24, 0.02], -2.1, -0.05);
        linkSpherical("hips", "thigh.L", [-0.12, 0.90, 0]);
        linkHinge("thigh.L", "shin.L", [-0.17, 0.48, 0.02], 0.05, 2.15);
        linkSpherical("hips", "thigh.R", [0.12, 0.90, 0]);
        linkHinge("thigh.R", "shin.R", [0.17, 0.48, 0.02], 0.05, 2.15);

        this.rapier = { world, bodies, floorY: -0.02 };
        if (this.isCollapsed) {
          try {
            bodies.hips.applyImpulse({ x: 0.35, y: -4.4, z: -2.2 }, true);
            bodies.torso.applyImpulse({ x: -0.45, y: -1.6, z: -2.8 }, true);
            bodies["thigh.L"].applyImpulse({ x: -0.35, y: -0.8, z: 2.0 }, true);
            bodies["thigh.R"].applyImpulse({ x: 0.35, y: -0.8, z: 1.8 }, true);
            bodies["shin.L"].applyImpulse({ x: 0, y: 0.25, z: -1.8 }, true);
            bodies["shin.R"].applyImpulse({ x: 0, y: 0.25, z: -1.6 }, true);
          } catch {}
        }
      })
      .catch(() => {
        // Fallback smoothly to analytical damped springs
      });
  }

  private resetRapierPose() {
    if (!this.rapier) return;
    try {
      for (const [key, rb] of Object.entries(this.rapier.bodies) as Array<[LimbKey, any]>) {
        const pos = LIMB_REST_POS[key];
        rb.setTranslation({ x: pos[0], y: pos[1], z: pos[2] }, true);
        rb.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
        rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
    } catch {}
  }

  public setCollapsed(collapsed: boolean) {
    if (this.isCollapsed === collapsed) return;
    this.isCollapsed = collapsed;
    if (collapsed) {
      this.ensureRapierLazy();
      this.resetRapierPose();
      this.hipDropVel = -1.6;
      if (this.rapier) {
        try {
          // Buckle knees & drop pelvis so upright capsule legs collapse naturally onto the studio floor
          this.rapier.bodies.hips.applyImpulse({ x: 0.35, y: -3.8, z: -1.8 }, true);
          this.rapier.bodies.torso.applyImpulse({ x: -0.4, y: -1.2, z: -2.4 }, true);
          this.rapier.bodies["thigh.L"].applyImpulse({ x: -0.3, y: -0.6, z: 1.6 }, true);
          this.rapier.bodies["thigh.R"].applyImpulse({ x: 0.3, y: -0.6, z: 1.4 }, true);
          this.rapier.bodies["shin.L"].applyImpulse({ x: 0, y: 0.2, z: -1.5 }, true);
          this.rapier.bodies["shin.R"].applyImpulse({ x: 0, y: 0.2, z: -1.3 }, true);
        } catch {}
      }
      this.injectPoke(1.35, "front");
    }
  }

  public injectPoke(strength = 1.0, direction: "front" | "left" | "right" | "random" = "random") {
    if (typeof window !== "undefined") this.ensureRapierLazy();
    const dirSign =
      direction === "left"
        ? -1
        : direction === "right"
          ? 1
          : Math.random() > 0.5
            ? 1
            : -1;
    const frontSign = direction === "front" ? -1 : Math.random() > 0.35 ? -1 : 1;

    for (const [name, st] of this.states.entries()) {
      const jitter = () => (Math.random() - 0.5) * 0.7;
      if (name === "DEF-hips") {
        st.vel.add(new THREE.Vector3(frontSign * 3.2 * strength, jitter() * 2.5, dirSign * 2.4 * strength));
      } else if (name.includes("spine")) {
        st.vel.add(new THREE.Vector3(frontSign * 4.5 * strength, dirSign * 2.2 * strength, dirSign * 2.6 * strength));
      } else if (name === "DEF-neck" || name === "DEF-head") {
        st.vel.add(new THREE.Vector3(-frontSign * 2.8 * strength, jitter() * 1.4, dirSign * 1.6 * strength));
      } else if (name.includes("upper_arm") || name.includes("forearm")) {
        st.vel.add(new THREE.Vector3(jitter() * 8.0 * strength, jitter() * 6.0, dirSign * 6.5 * strength));
      } else {
        st.vel.add(new THREE.Vector3(frontSign * 2.5 * strength, jitter() * 1.5, dirSign * 1.8 * strength));
      }
    }
    if (this.isCollapsed) {
      this.hipDropVel += 1.2 * strength;
      if (this.rapier) {
        try {
          this.rapier.bodies.torso.applyImpulse(
            { x: dirSign * 0.65 * strength, y: 0.9 * strength, z: frontSign * 0.75 * strength },
            true
          );
          this.rapier.bodies.head.applyImpulse(
            { x: dirSign * 0.3 * strength, y: 0.35 * strength, z: -frontSign * 0.3 * strength },
            true
          );
        } catch {}
      }
    }
  }

  public stepAndApply(root: THREE.Object3D | null, delta: number): boolean {
    if (!root) return false;
    const dt = Math.min(delta, 0.033);
    let anyActive = this.isCollapsed;

    if (this.restQuatByBone.size === 0) {
      root.updateMatrixWorld(true);
      root.getWorldQuaternion(_rootInvQuat).invert();
      root.traverse((obj) => {
        if (this.states.has(obj.name)) {
          obj.getWorldQuaternion(_boneWorldQuat);
          this.restQuatByBone.set(obj.name, _rootInvQuat.clone().multiply(_boneWorldQuat).normalize());
        }
      });
    }

    this.collapseBlend = THREE.MathUtils.damp(this.collapseBlend, this.isCollapsed ? 1 : 0, 8, dt);

    const targetDrop = -0.74;
    if (this.isCollapsed) {
      if (this.rapier) {
        try {
          this.rapier.world.timestep = dt;
          this.rapier.world.step();
          const hPos = this.rapier.bodies.hips.translation();
          // Keep collapsed body centered on stage viewport while dropping naturally onto floor
          this.hipDropOffset = THREE.MathUtils.clamp(hPos.y - LIMB_REST_POS.hips[1], targetDrop, 0.14);
        } catch {
          this.rapier = null;
        }
      } else {
        this.hipDropVel += -15.5 * dt;
        this.hipDropOffset += this.hipDropVel * dt;
        if (this.hipDropOffset < targetDrop) {
          this.hipDropOffset = targetDrop;
          if (Math.abs(this.hipDropVel) > 0.45) {
            this.hipDropVel = -this.hipDropVel * 0.32;
            this.injectPoke(0.45, "random");
          } else {
            this.hipDropVel = 0;
          }
        }
      }
    } else {
      const force = (0 - this.hipDropOffset) * 32 - this.hipDropVel * 8.5;
      this.hipDropVel += force * dt;
      this.hipDropOffset += this.hipDropVel * dt;
      if (Math.abs(this.hipDropOffset) < 0.001 && Math.abs(this.hipDropVel) < 0.005) {
        this.hipDropOffset = 0;
        this.hipDropVel = 0;
      } else {
        anyActive = true;
      }
      if (this.rapier && this.collapseBlend < 0.02) {
        this.resetRapierPose();
      }
    }

    root.position.y = this.hipDropOffset;

    // Derive target relative rotations from Rapier's multi-limb bodies when collapsed
    const rapierTargetByBone = new Map<string, THREE.Quaternion>();
    if (this.isCollapsed && this.rapier) {
      try {
        for (const [limbKey, boneName] of Object.entries(LIMB_TO_BONE) as Array<[LimbKey, string]>) {
          const rb = this.rapier.bodies[limbKey];
          const rot = rb.rotation();
          _childQuat.set(rot.x, rot.y, rot.z, rot.w);
          const pKey = LIMB_PARENT[limbKey];
          if (pKey) {
            const pRot = this.rapier.bodies[pKey].rotation();
            _parentQuat.set(pRot.x, pRot.y, pRot.z, pRot.w).invert();
            _relQuat.multiplyQuaternions(_parentQuat, _childQuat);
          } else {
            _relQuat.copy(_childQuat);
          }
          // Enforce strict anatomical hinge & ball-socket Euler envelopes (zero backward knees/elbows!)
          const lim = BONE_EULER_LIMITS[boneName];
          _eulerFromRapier.setFromQuaternion(_relQuat, "XYZ");
          if (lim) {
            _eulerFromRapier.x = THREE.MathUtils.clamp(_eulerFromRapier.x, lim[0], lim[1]);
            _eulerFromRapier.y = THREE.MathUtils.clamp(_eulerFromRapier.y, lim[2], lim[3]);
            _eulerFromRapier.z = THREE.MathUtils.clamp(_eulerFromRapier.z, lim[4], lim[5]);
          } else {
            _eulerFromRapier.x = THREE.MathUtils.clamp(_eulerFromRapier.x, -1.25, 1.25);
            _eulerFromRapier.y = THREE.MathUtils.clamp(_eulerFromRapier.y, -0.75, 0.75);
            _eulerFromRapier.z = THREE.MathUtils.clamp(_eulerFromRapier.z, -1.15, 1.15);
          }
          rapierTargetByBone.set(boneName, new THREE.Quaternion().setFromEuler(_eulerFromRapier));
        }
      } catch {}
    }

    // Step damped angular springs & blend Rapier multi-limb rotations onto DEF-* bones
    root.traverse((obj) => {
      const st = this.states.get(obj.name);
      if (!st) return;

      const restTarget = this.isCollapsed ? st.gravityTarget : new THREE.Vector3(0, 0, 0);
      const ax = (restTarget.x - st.angle.x) * st.stiffness - st.vel.x * st.damping;
      const ay = (restTarget.y - st.angle.y) * st.stiffness - st.vel.y * st.damping;
      const az = (restTarget.z - st.angle.z) * st.stiffness - st.vel.z * st.damping;

      st.vel.x += ax * dt;
      st.vel.y += ay * dt;
      st.vel.z += az * dt;

      st.angle.x = THREE.MathUtils.clamp(st.angle.x + st.vel.x * dt, -st.maxRad, st.maxRad);
      st.angle.y = THREE.MathUtils.clamp(st.angle.y + st.vel.y * dt, -st.maxRad, st.maxRad);
      st.angle.z = THREE.MathUtils.clamp(st.angle.z + st.vel.z * dt, -st.maxRad, st.maxRad);

      const rapierQ = rapierTargetByBone.get(obj.name);
      const restQ = this.restQuatByBone.get(obj.name);
      if (rapierQ && this.collapseBlend > 0.01) {
        anyActive = true;
        _tmpEuler.set(st.angle.x, st.angle.y, st.angle.z, "XYZ");
        _tmpQuat.setFromEuler(_tmpEuler).slerp(rapierQ, this.collapseBlend * 0.78);
        if (restQ) {
          // Convert clone-root-space relative rotation into bone's local coordinate axes: restQ^-1 * R_root * restQ
          _restConjugated.copy(restQ).invert().multiply(_tmpQuat).multiply(restQ).normalize();
          obj.quaternion.multiply(_restConjugated);
        } else {
          obj.quaternion.multiply(_tmpQuat);
        }
      } else if (st.angle.lengthSq() > 1e-5 || st.vel.lengthSq() > 1e-4) {
        anyActive = true;
        _tmpEuler.set(st.angle.x, st.angle.y, st.angle.z, "XYZ");
        _tmpQuat.setFromEuler(_tmpEuler);
        if (restQ) {
          _restConjugated.copy(restQ).invert().multiply(_tmpQuat).multiply(restQ).normalize();
          obj.quaternion.multiply(_restConjugated);
        } else {
          obj.quaternion.multiply(_tmpQuat);
        }
      }
    });

    return anyActive;
  }
}
