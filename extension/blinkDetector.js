/**
 * BlinkDetector — wraps MediaPipe Face Landmarker and turns per-frame
 * eye state into discrete blink events with timestamps.
 *
 * In the Chrome extension everything is bundled locally (no remote code):
 *  - the MediaPipe vision bundle and WASM ship inside the extension,
 *  - the face_landmarker.task model ships inside the extension,
 *  - all camera frames are analysed in memory and never stored or sent anywhere.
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
} from "./vendor/mediapipe/vision_bundle.mjs";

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
    // Bundled WASM — resolved to a chrome-extension:// URL, never the network.
    const wasmBase = chrome.runtime.getURL("vendor/mediapipe/wasm");
    const fileset = await FilesetResolver.forVisionTasks(wasmBase);
    const modelAssetPath = chrome.runtime.getURL(
      "vendor/mediapipe/face_landmarker.task"
    );
    onProgress?.("Loading face model…");

    const make = (delegate) =>
      FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath, delegate },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: true,
      });

    try {
      this.landmarker = await make("GPU");
    } catch (err) {
      // Some GPUs / headless contexts can't create a WebGL delegate — fall
      // back to the CPU build so detection still works everywhere.
      console.warn("iRelax: GPU delegate failed, falling back to CPU", err);
      this.landmarker = await make("CPU");
    }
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

    this.onFrame?.({
      faceFound: true,
      eyesClosed: this.eyesClosed,
      blinkScore: score,
    });
    return face;
  }
}
