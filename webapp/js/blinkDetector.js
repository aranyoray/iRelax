/**
 * BlinkDetector — wraps MediaPipe Face Landmarker and turns per-frame
 * eye state into discrete blink events with timestamps.
 *
 * Detection strategy:
 *  - Primary signal: MediaPipe face blendshapes `eyeBlinkLeft` / `eyeBlinkRight`
 *    (0 = fully open, 1 = fully closed).
 *  - A blink is one full open -> closed -> open transition, detected with
 *    hysteresis (separate close/open thresholds) so flickering scores near
 *    the boundary never double-count.
 *  - Blinks longer than MAX_BLINK_MS are treated as deliberate eye closure
 *    (resting, looking away) rather than a blink.
 */

import {
  FaceLandmarker,
  FilesetResolver,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const WASM_BASE =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

const MAX_BLINK_MS = 600; // anything longer counts as eye closure, not a blink

// Sensitivity presets: index 1..5 → [closeThreshold, openThreshold]
const SENSITIVITY = {
  1: [0.62, 0.42],
  2: [0.55, 0.35],
  3: [0.48, 0.28], // normal
  4: [0.40, 0.22],
  5: [0.32, 0.16],
};

export class BlinkDetector {
  constructor() {
    this.landmarker = null;
    this.setSensitivity(3);

    this.eyesClosed = false;
    this.closedAt = 0;
    this.lastVideoTime = -1;

    /** @type {(timestampMs: number) => void} */
    this.onBlink = null;
    /** @type {(state: {faceFound: boolean, eyesClosed: boolean, blinkScore: number}) => void} */
    this.onFrame = null;
  }

  setSensitivity(level) {
    const [close, open] = SENSITIVITY[level] ?? SENSITIVITY[3];
    this.closeThreshold = close;
    this.openThreshold = open;
  }

  async load(onProgress) {
    onProgress?.("Loading vision engine…");
    const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
    onProgress?.("Loading face model…");
    this.landmarker = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
    });
    onProgress?.(null);
  }

  /**
   * Process one video frame. Call from a requestAnimationFrame loop.
   * @returns landmarks of the detected face (or null), for optional drawing.
   */
  detect(video, nowMs) {
    if (!this.landmarker || video.currentTime === this.lastVideoTime) {
      return null;
    }
    this.lastVideoTime = video.currentTime;

    const result = this.landmarker.detectForVideo(video, nowMs);
    const face = result.faceLandmarks?.[0] ?? null;
    const shapes = result.faceBlendshapes?.[0]?.categories;

    if (!face || !shapes) {
      // Face lost: abandon any half-finished blink so we don't count
      // a phantom blink when the face reappears.
      this.eyesClosed = false;
      this.onFrame?.({ faceFound: false, eyesClosed: false, blinkScore: 0 });
      return null;
    }

    const left = shapes.find((c) => c.categoryName === "eyeBlinkLeft");
    const right = shapes.find((c) => c.categoryName === "eyeBlinkRight");
    const score = ((left?.score ?? 0) + (right?.score ?? 0)) / 2;

    if (!this.eyesClosed && score >= this.closeThreshold) {
      this.eyesClosed = true;
      this.closedAt = nowMs;
    } else if (this.eyesClosed && score <= this.openThreshold) {
      this.eyesClosed = false;
      if (nowMs - this.closedAt <= MAX_BLINK_MS) {
        this.onBlink?.(nowMs);
      }
    }

    this.onFrame?.({ faceFound: true, eyesClosed: this.eyesClosed, blinkScore: score });
    return face;
  }
}

/**
 * Landmark indices for the eye contours in MediaPipe's 478-point face mesh —
 * used only for the optional tracking overlay.
 */
export const LEFT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
export const RIGHT_EYE = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
