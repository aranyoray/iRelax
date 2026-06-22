/**
 * Offscreen document — the only place that ever touches the camera.
 *
 * It holds a single getUserMedia stream, runs MediaPipe blink detection on
 * each frame, computes the rolling blinks-per-minute, decides when to show the
 * soothing blue cue, and drives the 20-20-20 break timer. It reports a compact
 * stats snapshot to the service worker, which fans the visible cues out to the
 * page overlays. No frame is ever stored or transmitted.
 *
 * Why an offscreen document? A camera stream can't live in an MV3 service
 * worker, and a normal tab would lose the camera on every navigation. An
 * offscreen document with an active media stream persists across browsing and
 * is exempt from background timer throttling, so detection stays real-time.
 */

import { BlinkDetector } from "../blinkDetector.js";
import {
  WARMUP_MS,
  ALERT_SUSTAIN_MS,
  CUE_MIN_MS,
  BREAK_SECONDS,
} from "../shared.js";

const video = document.getElementById("cam");
const detector = new BlinkDetector();

const DETECT_INTERVAL_MS = 50; // ~20 fps — plenty to catch 100-400 ms blinks, easy on the CPU

const settings = {
  threshold: 11,
  sensitivity: 3,
  breakIntervalMin: 20,
  cueEnabled: true,
  breaksEnabled: true,
};

const state = {
  running: false,
  stream: null,
  startedAt: 0,
  blinkTimestamps: [],
  totalBlinks: 0,
  alerts: 0,
  lowSince: null,
  cueOn: false,
  cueOnAt: 0,
  lastSample: 0,
  breakDueAt: 0,
  onBreak: false,
  breakSecondsLeft: 0,
  breakEndsAt: 0,
  faceFound: false,
};

let loopTimer = null;

// ---------- detector callbacks ----------
detector.onBlink = (ts) => {
  state.blinkTimestamps.push(ts);
  state.totalBlinks += 1;
};

detector.onFrame = ({ faceFound }) => {
  state.faceFound = faceFound;
};

// ---------- messaging ----------
function send(cmd, extra = {}) {
  chrome.runtime
    .sendMessage({ target: "background", cmd, ...extra })
    .catch(() => {}); // service worker may be momentarily asleep; it will catch up
}

function snapshot(now) {
  const bpm = currentBpm(now);
  const elapsed = now - state.startedAt;
  return {
    monitoring: true,
    bpm,
    totalBlinks: state.totalBlinks,
    sessionSeconds: Math.floor(elapsed / 1000),
    alerts: state.alerts,
    faceFound: state.faceFound,
    warmedUp: elapsed >= WARMUP_MS,
    cueOn: state.cueOn,
    onBreak: state.onBreak,
    breakSecondsLeft: state.breakSecondsLeft,
    nextBreakSeconds: settings.breaksEnabled
      ? Math.max(0, Math.round((state.breakDueAt - now) / 1000))
      : null,
  };
}

function sendStats(now) {
  send("stats", { payload: snapshot(now) });
}

// ---------- blink-rate maths ----------
function currentBpm(now) {
  const cutoff = now - 60_000;
  state.blinkTimestamps = state.blinkTimestamps.filter((t) => t >= cutoff);
  const elapsed = now - state.startedAt;
  if (elapsed < 60_000) {
    // Scale up during the first minute so the number is meaningful early.
    return (state.blinkTimestamps.length * 60_000) / Math.max(elapsed, 5_000);
  }
  return state.blinkTimestamps.length;
}

// ---------- main loop ----------
function loop() {
  if (!state.running) return;
  const now = performance.now();
  try {
    detector.detect(video, now);
  } catch (err) {
    console.warn("iRelax: detect frame error", err);
  }

  if (now - state.lastSample >= 1000) {
    state.lastSample = now;
    tick(now);
  }
}

function tick(now) {
  const bpm = currentBpm(now);
  const elapsed = now - state.startedAt;
  const warmedUp = elapsed >= WARMUP_MS;

  // 20-20-20 break scheduling
  if (settings.breaksEnabled && !state.onBreak && now >= state.breakDueAt) {
    startBreak(now);
  }
  if (state.onBreak) {
    state.breakSecondsLeft = Math.max(0, Math.ceil((state.breakEndsAt - now) / 1000));
    if (now >= state.breakEndsAt) endBreak(now);
  }

  evaluateCue(now, bpm, warmedUp);

  // Push immediately when a visible cue toggles so the page reacts with no lag;
  // otherwise the 1 s cadence is enough.
  sendStats(now);
}

function evaluateCue(now, bpm, warmedUp) {
  if (!warmedUp || !state.faceFound || state.onBreak || !settings.cueEnabled) {
    if (state.cueOn) hideCue();
    state.lowSince = null;
    return;
  }
  const low = bpm < settings.threshold;
  if (low) {
    state.lowSince ??= now;
    if (now - state.lowSince >= ALERT_SUSTAIN_MS && !state.cueOn) showCue(now);
  } else {
    state.lowSince = null;
    // Hysteresis: only drop the cue once clearly recovered.
    if (state.cueOn && bpm >= settings.threshold + 2 && now - state.cueOnAt >= CUE_MIN_MS) {
      hideCue();
    }
  }
}

function showCue(now) {
  state.cueOn = true;
  state.cueOnAt = now;
  state.alerts += 1;
}
function hideCue() {
  state.cueOn = false;
}

// ---------- breaks ----------
function startBreak(now) {
  state.onBreak = true;
  state.cueOn = false;
  state.breakEndsAt = now + BREAK_SECONDS * 1000;
  state.breakSecondsLeft = BREAK_SECONDS;
}
function endBreak(now) {
  state.onBreak = false;
  state.breakSecondsLeft = 0;
  state.breakDueAt = now + settings.breakIntervalMin * 60_000;
}

// ---------- lifecycle ----------
async function start(incoming) {
  if (state.running) return;
  Object.assign(settings, incoming ?? {});
  try {
    if (!detector.landmarker) {
      await detector.load((msg) => send("loading", { message: msg }));
    }
    detector.setSensitivity(settings.sensitivity);

    state.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    video.srcObject = state.stream;
    await video.play();

    const now = performance.now();
    Object.assign(state, {
      running: true,
      startedAt: now,
      blinkTimestamps: [],
      totalBlinks: 0,
      alerts: 0,
      lowSince: null,
      cueOn: false,
      lastSample: 0,
      breakDueAt: now + settings.breakIntervalMin * 60_000,
      onBreak: false,
      breakSecondsLeft: 0,
      faceFound: false,
    });
    detector.eyesClosed = false;
    detector.lastVideoTime = -1;

    loopTimer = setInterval(loop, DETECT_INTERVAL_MS);
    send("started");
    sendStats(now);
  } catch (err) {
    console.error("iRelax: failed to start monitoring", err);
    const reason =
      err && (err.name === "NotAllowedError" || err.name === "SecurityError")
        ? "camera-denied"
        : err && err.name === "NotFoundError"
        ? "no-camera"
        : "start-failed";
    send("error", { reason, message: String(err && err.message) });
    stop();
  }
}

function stop() {
  state.running = false;
  if (loopTimer) clearInterval(loopTimer);
  loopTimer = null;
  state.cueOn = false;
  state.onBreak = false;
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }
  video.srcObject = null;
  send("stopped");
}

function skipBreak() {
  if (state.onBreak) endBreak(performance.now());
}

function resetStats() {
  const now = performance.now();
  state.blinkTimestamps = [];
  state.totalBlinks = 0;
  state.alerts = 0;
  state.startedAt = now;
  state.lowSince = null;
  state.cueOn = false;
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.target !== "offscreen") return;
  switch (msg.cmd) {
    case "ping":
      send("offscreen-ready");
      break;
    case "start":
      start(msg.settings);
      break;
    case "stop":
      stop();
      break;
    case "updateSettings":
      Object.assign(settings, msg.settings ?? {});
      detector.setSensitivity(settings.sensitivity);
      if (state.running && !state.onBreak) {
        state.breakDueAt = Math.min(
          state.breakDueAt,
          performance.now() + settings.breakIntervalMin * 60_000
        );
      }
      break;
    case "skipBreak":
      skipBreak();
      break;
    case "resetStats":
      resetStats();
      break;
  }
});

// Let the service worker know the offscreen document is up and ready for a start.
send("offscreen-ready");
