"use client";

import { useEffect, useRef, useState } from "react";
import type { ApparelType } from "@/lib/constants";

export type ArPoseTrackingStatus = "idle" | "loading" | "searching" | "locked" | "error";

export interface ArPoseTransform {
  x: number;
  y: number;
  scale: number;
  rotY: number;
  rotZ: number;
  confidence: number;
}

export interface UseArPoseTrackingOptions {
  enabled: boolean;
  cameraActive: boolean;
  facingMode: "user" | "environment";
  apparel: ApparelType;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  occlusionCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
}

const DEFAULT_POSE: ArPoseTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotY: 0,
  rotZ: 0,
  confidence: 0,
};

const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Adaptive 1€ (One-Euro) low-pass filter for zero-jitter static posture + zero-lag dynamic body motion.
 */
class OneEuroScalarFilter {
  private prevX: number | null = null;
  private prevDx = 0;
  private prevTimeMs: number | null = null;

  constructor(
    private minCutOff = 1.15,
    private beta = 0.012,
    private dCutOff = 1.0
  ) {}

  private alpha(cutoff: number, dtSec: number): number {
    const tau = 1.0 / (2.0 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / Math.max(1e-4, dtSec));
  }

  public filter(val: number, timeMs: number): number {
    if (this.prevX === null || this.prevTimeMs === null) {
      this.prevX = val;
      this.prevTimeMs = timeMs;
      return val;
    }
    const dt = Math.max(1 / 120, Math.min(0.2, (timeMs - this.prevTimeMs) / 1000));
    this.prevTimeMs = timeMs;

    const dx = (val - this.prevX) / dt;
    const edAlpha = this.alpha(this.dCutOff, dt);
    const edx = this.prevDx + edAlpha * (dx - this.prevDx);
    this.prevDx = edx;

    const cutoff = this.minCutOff + this.beta * Math.abs(edx);
    const a = this.alpha(cutoff, dt);
    const next = this.prevX + a * (val - this.prevX);
    this.prevX = next;
    return next;
  }

  public reset() {
    this.prevX = null;
    this.prevTimeMs = null;
    this.prevDx = 0;
  }
}

function computeApparelTargetFromLandmarks(
  landmarks: Array<{ x: number; y: number; z: number; visibility?: number }>,
  worldLandmarks: Array<{ x: number; y: number; z: number; visibility?: number }> | undefined,
  apparel: ApparelType,
  mirrored: boolean,
  aspect: number
): ArPoseTransform | null {
  const nose = landmarks[0];
  const earL = landmarks[7];
  const earR = landmarks[8];
  const shL = landmarks[11];
  const shR = landmarks[12];
  const hipL = landmarks[23];
  const hipR = landmarks[24];
  const wShL = worldLandmarks?.[11];
  const wShR = worldLandmarks?.[12];
  const wHipL = worldLandmarks?.[23];
  const wHipR = worldLandmarks?.[24];

  if (!shL || !shR) return null;

  const mx = (x: number) => (mirrored ? 1 - x : x);
  const frustumHalfH = Math.tan((42 * Math.PI) / 360) * 1.75; // camera z=1.75, fov=42
  const frustumHalfW = frustumHalfH * clamp(aspect, 0.45, 2.2);

  if (apparel === "cap") {
    if (!nose && (!earL || !earR)) return null;
    const headX = earL && earR ? 0.5 * (mx(earL.x) + mx(earR.x)) : mx(nose!.x);
    const headY = earL && earR ? 0.5 * (earL.y + earR.y) : nose!.y;
    const earDx = earL && earR ? Math.abs(mx(earL.x) - mx(earR.x)) * (frustumHalfW * 2) : 0;
    const shDx = Math.abs(mx(shL.x) - mx(shR.x)) * (frustumHalfW * 2);
    const headSpan = earDx > 0.04 ? earDx : shDx * 0.42;
    const wx = (headX * 2 - 1) * frustumHalfW;
    const wy = (1 - headY * 2) * frustumHalfH + 0.05 + clamp(headSpan * 0.38, 0.04, 0.16);
    const scale = clamp(headSpan / 0.24, 0.45, 2.2);
    const dy = earL && earR ? earR.y - earL.y : 0;
    const dx = earL && earR ? mx(earR.x) - mx(earL.x) : 1;
    const rotZ = earL && earR ? clamp(-Math.atan2(dy, Math.abs(dx) < 0.02 ? 0.02 : dx) * 0.7, -0.45, 0.45) : 0;
    const rotY = earL && earR ? clamp((earL.z - earR.z) * (mirrored ? -1.4 : 1.4), -0.6, 0.6) : 0;
    return {
      x: clamp(wx, -0.95, 0.95),
      y: clamp(wy, -0.75, 0.75),
      scale,
      rotY,
      rotZ,
      confidence: nose?.visibility ?? 0.85,
    };
  }

  if (apparel === "pants" || apparel === "shorts") {
    if (!hipL || !hipR) return null;
    const cx = 0.5 * (mx(hipL.x) + mx(hipR.x));
    const cy = 0.5 * (hipL.y + hipR.y);
    const hipSpanM = Math.hypot((mx(hipL.x) - mx(hipR.x)) * frustumHalfW * 2, (hipL.y - hipR.y) * frustumHalfH * 2);
    const kneeL = landmarks[25];
    const kneeR = landmarks[26];
    const centerYNorm = kneeL && kneeR ? lerp(cy, 0.5 * (kneeL.y + kneeR.y), apparel === "pants" ? 0.52 : 0.28) : cy + 0.14;
    const wx = (cx * 2 - 1) * frustumHalfW;
    const wy = (1 - centerYNorm * 2) * frustumHalfH + 0.05;
    const scale = clamp(hipSpanM / 0.28, 0.45, 2.35);
    const dx = mx(hipR.x) - mx(hipL.x);
    const dy = hipR.y - hipL.y;
    const rawTilt = Math.atan2(dy, Math.abs(dx) < 0.03 ? (dx >= 0 ? 0.03 : -0.03) : dx);
    const rotZ = clamp(-rawTilt * 0.65, -0.45, 0.45);
    const yawRaw =
      wHipL && wHipR
        ? Math.atan2(wHipL.z - wHipR.z, Math.max(0.08, Math.abs(wHipR.x - wHipL.x)))
        : (hipL.z - hipR.z) * 1.45;
    const rotY = clamp(yawRaw * (mirrored ? -1 : 1), -0.62, 0.62);
    return {
      x: clamp(wx, -0.95, 0.95),
      y: clamp(wy, -0.8, 0.8),
      scale,
      rotY,
      rotZ,
      confidence: Math.min(hipL.visibility ?? 0.8, hipR.visibility ?? 0.8),
    };
  }

  // Tops (tshirt, longsleeve, crewneck, hoodie, shirt/jacket)
  const vis = Math.min(shL.visibility ?? 0.85, shR.visibility ?? 0.85);
  if (vis < 0.25) return null;

  const sxL = mx(shL.x);
  const sxR = mx(shR.x);
  const shMidX = 0.5 * (sxL + sxR);
  const shMidY = 0.5 * (shL.y + shR.y);

  const hipMidX = hipL && hipR ? 0.5 * (mx(hipL.x) + mx(hipR.x)) : shMidX;
  const hipMidY = hipL && hipR ? 0.5 * (hipL.y + hipR.y) : shMidY + 0.32;

  const shoulderSpanM = Math.hypot((sxL - sxR) * frustumHalfW * 2, (shL.y - shR.y) * frustumHalfH * 2);
  if (shoulderSpanM < 0.08) return null;

  const chestX = lerp(shMidX, hipMidX, 0.34);
  const chestY = lerp(shMidY, hipMidY, 0.38);

  const wx = (chestX * 2 - 1) * frustumHalfW;
  const wy = (1 - chestY * 2) * frustumHalfH + 0.05;
  const scale = clamp(shoulderSpanM / 0.43, 0.48, 2.35);

  const dx = sxR - sxL;
  const dy = shR.y - shL.y;
  const rawRoll = Math.atan2(dy, Math.abs(dx) < 0.03 ? (dx >= 0 ? 0.03 : -0.03) : dx);
  const rotZ = clamp(-rawRoll * 0.72, -0.45, 0.45);
  const yawRaw =
    wShL && wShR
      ? Math.atan2(wShL.z - wShR.z, Math.max(0.10, Math.abs(wShR.x - wShL.x)))
      : (shL.z - shR.z) * 1.4;
  const rotY = clamp(yawRaw * (mirrored ? -1 : 1), -0.65, 0.65);

  return {
    x: clamp(wx, -0.95, 0.95),
    y: clamp(wy, -0.8, 0.8),
    scale,
    rotY,
    rotZ,
    confidence: vis,
  };
}

function drawForegroundLimbOcclusion(
  canvas: HTMLCanvasElement | null | undefined,
  video: HTMLVideoElement,
  mask: any,
  landmarks: Array<{ x: number; y: number; z: number; visibility?: number }>,
  mirrored: boolean
) {
  if (!canvas) return;
  const w = video.clientWidth || video.videoWidth || 640;
  const h = video.clientHeight || video.videoHeight || 480;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);
  if (!mask || !landmarks || landmarks.length < 21) return;

  const shL = landmarks[11];
  const shR = landmarks[12];
  if (!shL || !shR) return;
  const chestZ = 0.5 * (shL.z + shR.z);
  const mx = (nx: number) => (mirrored ? 1 - nx : nx) * w;
  const my = (ny: number) => ny * h;

  // Determine foreground hands/forearms physically closer to camera than chest plane
  const limbs: Array<[number, number, number]> = [];
  if ((landmarks[15]?.visibility ?? 0) > 0.35 && (landmarks[15]?.z ?? 0) < chestZ - 0.05) {
    limbs.push([13, 15, Math.max(22, w * 0.055)]);
    limbs.push([15, 19, Math.max(26, w * 0.068)]);
  }
  if ((landmarks[16]?.visibility ?? 0) > 0.35 && (landmarks[16]?.z ?? 0) < chestZ - 0.05) {
    limbs.push([14, 16, Math.max(22, w * 0.055)]);
    limbs.push([16, 20, Math.max(26, w * 0.068)]);
  }
  if (limbs.length === 0) return;

  // Clip strictly to foreground hand/forearm capsules, then punch out background via segmentationMask if present
  ctx.save();
  ctx.beginPath();
  for (const [ia, ib, rad] of limbs) {
    const a = landmarks[ia];
    const b = landmarks[ib];
    if (!a || !b) continue;
    ctx.moveTo(mx(a.x), my(a.y));
    ctx.lineTo(mx(b.x), my(b.y));
    ctx.lineWidth = rad * 2;
    ctx.lineCap = "round";
  }
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  if (typeof mask?.getAsFloat32Array === "function") {
    try {
      const mw = mask.width as number;
      const mh = mask.height as number;
      const buf = mask.getAsFloat32Array() as Float32Array;
      const imgData = ctx.createImageData(mw, mh);
      for (let i = 0; i < mw * mh; i++) {
        const aVal = (buf[i] ?? 0) > 0.45 ? 255 : 0;
        imgData.data[i * 4 + 3] = aVal;
      }
      const tmpC = document.createElement("canvas");
      tmpC.width = mw;
      tmpC.height = mh;
      tmpC.getContext("2d")?.putImageData(imgData, 0, 0);
      ctx.globalCompositeOperation = "source-in";
      ctx.save();
      if (mirrored) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(tmpC, 0, 0, w, h);
      ctx.restore();
    } catch {}
  }

  ctx.globalCompositeOperation = "source-in";
  if (mirrored) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, w, h);
  ctx.restore();
}

/**
 * Real-time client-only MediaPipe PoseLandmarker tracker for live Webcam Body Virtual Try-On.
 * Uses adaptive 1€ (One-Euro) filtering on all 5 spatial axes + worldLandmarks yaw precision
 * + MediaPipe foreground hand/forearm occlusion compositing.
 */
export function useArPoseTracking({
  enabled,
  cameraActive,
  facingMode,
  apparel,
  videoRef,
  occlusionCanvasRef,
}: UseArPoseTrackingOptions): {
  poseRef: React.MutableRefObject<ArPoseTransform>;
  status: ArPoseTrackingStatus;
  errorMessage: string | null;
} {
  const poseRef = useRef<ArPoseTransform>({ ...DEFAULT_POSE });
  const [status, setStatus] = useState<ArPoseTrackingStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const landmarkerRef = useRef<any>(null);
  const apparelRef = useRef(apparel);
  const facingRef = useRef(facingMode);
  apparelRef.current = apparel;
  facingRef.current = facingMode;

  useEffect(() => {
    if (!enabled) {
      setStatus("idle");
      setErrorMessage(null);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let lastInferMs = 0;
    const filters = {
      x: new OneEuroScalarFilter(1.2, 0.015),
      y: new OneEuroScalarFilter(1.2, 0.015),
      scale: new OneEuroScalarFilter(0.95, 0.01),
      rotY: new OneEuroScalarFilter(0.9, 0.008),
      rotZ: new OneEuroScalarFilter(1.0, 0.01),
    };

    async function initAndRun() {
      if (!landmarkerRef.current) {
        setStatus("loading");
        setErrorMessage(null);
        try {
          const mp = await import("@mediapipe/tasks-vision");
          if (cancelled) return;
          const vision = await mp.FilesetResolver.forVisionTasks("/mediapipe/wasm");
          if (cancelled) return;
          try {
            landmarkerRef.current = await mp.PoseLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: "GPU" },
              runningMode: "VIDEO",
              numPoses: 1,
              outputSegmentationMasks: true,
            });
          } catch {
            landmarkerRef.current = await mp.PoseLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: "CPU" },
              runningMode: "VIDEO",
              numPoses: 1,
              outputSegmentationMasks: true,
            });
          }
        } catch (err: any) {
          if (!cancelled) {
            setStatus("error");
            setErrorMessage(err?.message || "Gagal memuat pelacak tubuh AI");
          }
          return;
        }
      }

      if (cancelled) return;
      setStatus(cameraActive ? "searching" : "loading");

      const tick = (now: number) => {
        if (cancelled) return;
        const video = videoRef.current;
        const lm = landmarkerRef.current;
        if (lm && video && video.readyState >= 2 && video.videoWidth > 0 && now - lastInferMs >= 32) {
          lastInferMs = now;
          try {
            const res = lm.detectForVideo(video, now);
            const firstPose = res?.landmarks?.[0];
            const firstWorld = res?.worldLandmarks?.[0];
            if (firstPose && firstPose.length >= 25) {
              const aspect = video.clientWidth && video.clientHeight
                ? video.clientWidth / video.clientHeight
                : video.videoWidth / video.videoHeight;
              const target = computeApparelTargetFromLandmarks(
                firstPose,
                firstWorld,
                apparelRef.current,
                facingRef.current === "user",
                aspect
              );
              const firstMask = res?.segmentationMasks?.[0];
              drawForegroundLimbOcclusion(
                occlusionCanvasRef?.current,
                video,
                firstMask,
                firstPose,
                facingRef.current === "user"
              );
              try { firstMask?.close?.(); } catch {}
              if (target) {
                poseRef.current = {
                  x: filters.x.filter(target.x, now),
                  y: filters.y.filter(target.y, now),
                  scale: filters.scale.filter(target.scale, now),
                  rotY: filters.rotY.filter(target.rotY, now),
                  rotZ: filters.rotZ.filter(target.rotZ, now),
                  confidence: target.confidence,
                };
                setStatus((prev) => (prev === "locked" ? prev : "locked"));
              } else {
                setStatus((prev) => (prev === "searching" ? prev : "searching"));
              }
            } else {
              poseRef.current.confidence = lerp(poseRef.current.confidence, 0, 0.15);
              setStatus((prev) => (prev === "searching" ? prev : "searching"));
            }
          } catch {
            // Skip dropped frame cleanly
          }
        }
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
    }

    initAndRun();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      filters.x.reset();
      filters.y.reset();
      filters.scale.reset();
      filters.rotY.reset();
      filters.rotZ.reset();
    };
  }, [enabled, cameraActive, videoRef]);

  useEffect(() => {
    return () => {
      try {
        landmarkerRef.current?.close?.();
      } catch {}
      landmarkerRef.current = null;
    };
  }, []);

  return { poseRef, status, errorMessage };
}
