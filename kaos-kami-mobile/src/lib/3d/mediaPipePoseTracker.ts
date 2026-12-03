/**
 * ==============================================================================
 * MEDIAPIPE POSE LANDMARK TRACKER FOR VIRTUAL TRY-ON
 * ==============================================================================
 * PoseLandmarker (@mediapipe/tasks-vision, model lite) — lazy-load via
 * dynamic import agar tidak membebani bundle awal.
 * Menggunakan 4 landmark utama torso:
 * - Bahu kiri (11) & bahu kanan (12) -> lebar bahu, kemiringan (roll), yaw (z)
 * - Pinggul kiri (23) & pinggul kanan (24) -> pusat torso & tinggi badan (opsional fallback)
 */

export interface PoseTransform3D {
  detected: boolean;
  position: [number, number, number];
  rotation: [number, number, number]; // [pitch, yaw, roll]
  scale: number;
}

export type PoseTrackerStatus = 'idle' | 'loading' | 'ready' | 'fallback';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';

type Landmark = { x: number; y: number; z?: number; visibility?: number };
type Landmarker = {
  detectForVideo(video: HTMLVideoElement, nowMs: number): { landmarks?: Landmark[][] };
  close(): void;
};

export class MediaPipePoseTracker {
  private lastInferenceTime = 0;
  private lastVideoTime = -1;
  private inferenceIntervalMs = 66; // ~15 FPS default; tier-low -> 133ms
  private landmarker: Landmarker | null = null;
  private loading: Promise<void> | null = null;
  private status: PoseTrackerStatus = 'idle';

  private currentTransform: PoseTransform3D = {
    detected: false,
    position: [0, -0.1, 0],
    rotation: [0, 0, 0],
    scale: 1.0,
  };
  private targetTransform: PoseTransform3D = {
    detected: false,
    position: [0, -0.1, 0],
    rotation: [0, 0, 0],
    scale: 1.0,
  };

  public getStatus(): PoseTrackerStatus {
    return this.status;
  }

  public isDetected(): boolean {
    return this.targetTransform.detected;
  }

  private ensureLoaded(): void {
    if (
      this.landmarker ||
      this.loading ||
      this.status === 'fallback' ||
      typeof window === 'undefined'
    ) {
      return;
    }
    this.status = 'loading';
    this.loading = (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const wasmFileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
        const landmarker = await vision.PoseLandmarker.createFromOptions(wasmFileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        this.landmarker = landmarker as unknown as Landmarker;
        this.status = 'ready';
      } catch {
        this.status = 'fallback';
      } finally {
        this.loading = null;
      }
    })();
  }

  public retryLoad(): void {
    if (this.status === 'fallback') {
      this.status = 'idle';
      this.ensureLoaded();
    }
  }

  public setInferenceIntervalMs(ms: number): void {
    if (Number.isFinite(ms) && ms >= 16 && ms <= 1000) this.inferenceIntervalMs = ms;
  }

  /**
   * Inferensi bahu (11,12) & pinggul (23,24) dari frame video.
   * Mendukung mode mirror kamera depan (`mirrored: true`) maupun kamera belakang.
   */
  public processVideoFrame(
    video: HTMLVideoElement,
    now: number,
    opts?: { mirrored?: boolean }
  ): boolean {
    this.ensureLoaded();
    if (now - this.lastInferenceTime < this.inferenceIntervalMs) return false;
    if (!this.landmarker || !video || video.readyState < 2) return false;
    if (video.currentTime === this.lastVideoTime) return false;

    this.lastInferenceTime = now;
    this.lastVideoTime = video.currentTime;
    const mirrored = opts?.mirrored ?? true;

    try {
      const res = this.landmarker.detectForVideo(video, now);
      const lm = res.landmarks?.[0];
      const L = lm?.[11];
      const R = lm?.[12];
      if (!L || !R || (L.visibility ?? 1) < 0.4 || (R.visibility ?? 1) < 0.4) {
        this.targetTransform.detected = false;
        return true;
      }

      const LH = lm?.[23];
      const RH = lm?.[24];
      const hasHips =
        !!LH &&
        !!RH &&
        (LH.visibility ?? 1) >= 0.35 &&
        (RH.visibility ?? 1) >= 0.35;

      const xSign = mirrored ? -1 : 1;
      const lx = mirrored ? 1 - L.x : L.x;
      const rx = mirrored ? 1 - R.x : R.x;
      const dx = rx - lx;
      const dy = R.y - L.y;
      const shoulderSpan = Math.max(0.06, Math.hypot(dx, dy));

      const shoulderMidX = (lx + rx) * 0.5;
      const shoulderMidY = (L.y + R.y) * 0.5;

      let anchorX = shoulderMidX;
      let anchorY = shoulderMidY + 0.14;
      let scale = 0.34 / shoulderSpan;

      if (hasHips && LH && RH) {
        const lhx = mirrored ? 1 - LH.x : LH.x;
        const rhx = mirrored ? 1 - RH.x : RH.x;
        const hipMidX = (lhx + rhx) * 0.5;
        const hipMidY = (LH.y + RH.y) * 0.5;
        // Jangkar dada ~34% dari garis bahu menuju garis pinggul
        anchorX = shoulderMidX * 0.72 + hipMidX * 0.28;
        anchorY = shoulderMidY * 0.66 + hipMidY * 0.34;
        const torsoHeight = Math.max(0.1, Math.hypot(hipMidX - shoulderMidX, hipMidY - shoulderMidY));
        const heightScale = 0.48 / torsoHeight;
        scale = scale * 0.65 + heightScale * 0.35;
      }

      const clampedScale = Math.max(0.65, Math.min(1.75, scale));
      const roll = Math.max(-0.42, Math.min(0.42, Math.atan2(dy, dx)));
      const dz = (L.z ?? 0) - (R.z ?? 0);
      const yaw = Math.max(-0.45, Math.min(0.45, Math.atan2(dz, shoulderSpan) * xSign * 0.65));

      const worldX = (anchorX - 0.5) * 1.45;
      const worldY = (0.5 - anchorY) * 1.45;

      this.targetTransform = {
        detected: true,
        position: [worldX, worldY, 0],
        rotation: [0, yaw, -roll],
        scale: clampedScale,
      };
      return true;
    } catch {
      this.targetTransform.detected = false;
      return true;
    }
  }

  /** Interpolasi 60 FPS langsung di dalam loop Three.js tanpa React setState. */
  public updateSmooth(dt: number): PoseTransform3D {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0.016;
    const lerpFactor = Math.min(1.0, safeDt * 12);
    const c = this.currentTransform;
    const t = this.targetTransform;
    c.position[0] += (t.position[0] - c.position[0]) * lerpFactor;
    c.position[1] += (t.position[1] - c.position[1]) * lerpFactor;
    c.position[2] += (t.position[2] - c.position[2]) * lerpFactor;
    c.rotation[0] += (t.rotation[0] - c.rotation[0]) * lerpFactor;
    c.rotation[1] += (t.rotation[1] - c.rotation[1]) * lerpFactor;
    c.rotation[2] += (t.rotation[2] - c.rotation[2]) * lerpFactor;
    c.scale += (t.scale - c.scale) * lerpFactor;
    c.detected = t.detected;
    return c;
  }

  public dispose(): void {
    try {
      this.landmarker?.close();
    } catch {}
    this.landmarker = null;
    this.loading = null;
    this.lastVideoTime = -1;
    this.status = 'idle';
  }
}
