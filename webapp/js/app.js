/**
 * iRelax web app — main controller.
 * Wires the camera, BlinkDetector, statistics, the soothing blue cue,
 * and the 20-20-20 break system together.
 */

import { BlinkDetector, LEFT_EYE, RIGHT_EYE } from "./blinkDetector.js";
import { RateChart } from "./chart.js";

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const video = $("webcam");
const overlay = $("overlay");
const overlayCtx = overlay.getContext("2d");

const els = {
  placeholder: $("video-placeholder"),
  loadingStatus: $("loading-status"),
  startBtn: $("start-btn"),
  stopBtn: $("stop-btn"),
  cameraControls: $("camera-controls"),
  faceBadge: $("face-badge"),
  eyeBadge: $("eye-badge"),
  bpmValue: $("bpm-value"),
  bpmStatus: $("bpm-status"),
  bpmHero: $("bpm-hero"),
  gaugeFill: $("gauge-fill"),
  totalBlinks: $("total-blinks"),
  sessionTime: $("session-time"),
  alertsCount: $("alerts-count"),
  nextBreak: $("next-break"),
  blinkCue: $("blink-cue"),
  breakOverlay: $("break-overlay"),
  breakTimer: $("break-timer"),
  breakSkip: $("break-skip"),
  videoWrap: $("video-wrap"),
};

// ---------- settings (persisted) ----------
const DEFAULTS = {
  threshold: 11,       // blinks/min considered healthy
  sensitivity: 3,
  breakIntervalMin: 20,
  cueEnabled: true,
  breaksEnabled: true,
  soundEnabled: false,
  notifyEnabled: false,
};

const settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem("irelax-settings") ?? "{}") };
const saveSettings = () => localStorage.setItem("irelax-settings", JSON.stringify(settings));

// ---------- state ----------
const WARMUP_MS = 75_000;       // don't judge blink rate until we have ~1 min of data
const ALERT_SUSTAIN_MS = 20_000; // rate must stay low this long before cueing
const CUE_MIN_MS = 8_000;        // keep the cue visible at least this long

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
  faceFound: false,
};

const detector = new BlinkDetector();
const chart = new RateChart($("chart"));
chart.threshold = settings.threshold;

// ---------- blink handling ----------
detector.onBlink = (ts) => {
  state.blinkTimestamps.push(ts);
  state.totalBlinks += 1;
  els.totalBlinks.textContent = state.totalBlinks;
  // A real blink while the cue is showing means it worked — let it fade
  // once the rate recovers; handled in evaluate().
};

detector.onFrame = ({ faceFound, eyesClosed }) => {
  state.faceFound = faceFound;
  els.faceBadge.hidden = false;
  els.eyeBadge.hidden = !faceFound;
  if (faceFound) {
    els.faceBadge.textContent = "Face tracked";
    els.faceBadge.className = "badge badge-ok";
    els.eyeBadge.textContent = eyesClosed ? "Eyes closed" : "Eyes open";
  } else {
    els.faceBadge.textContent = "No face detected";
    els.faceBadge.className = "badge badge-warn";
  }
};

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
function frameLoop() {
  if (!state.running) return;
  const now = performance.now();
  const face = detector.detect(video, now);
  drawOverlay(face);

  if (now - state.lastSample >= 1000) {
    state.lastSample = now;
    tick(now);
  }
  requestAnimationFrame(frameLoop);
}

function tick(now) {
  const bpm = currentBpm(now);
  const elapsed = now - state.startedAt;
  const warmedUp = elapsed >= WARMUP_MS;

  // hero number + gauge
  els.bpmValue.textContent = warmedUp || elapsed > 15_000 ? Math.round(bpm) : "–";
  const frac = Math.max(0, Math.min(1, bpm / 20));
  els.gaugeFill.style.strokeDashoffset = String(163 * (1 - frac));
  els.gaugeFill.style.stroke = bpm >= settings.threshold ? "#4cd6a4" : "#5aa9ff";

  // status text
  if (!state.faceFound) {
    setStatus("Position your face in view of the camera", "warn");
  } else if (!warmedUp) {
    setStatus("Calibrating — keep studying as usual…", "");
  } else if (bpm >= settings.threshold) {
    setStatus("Healthy blink rate — nice!", "ok");
  } else {
    setStatus(`Below your ${settings.threshold}/min target — remember to blink`, "low");
  }

  // session clock + break countdown
  els.sessionTime.textContent = fmtClock(elapsed / 1000);
  if (settings.breaksEnabled && !state.onBreak) {
    const remain = Math.max(0, state.breakDueAt - now);
    els.nextBreak.textContent = fmtClock(remain / 1000);
    if (remain <= 0) startBreak();
  }

  // low-blink-rate cue logic (only when face is visible and warmed up)
  evaluateCue(now, bpm, warmedUp);

  // chart sample every 5 s
  if (warmedUp && Math.floor(elapsed / 1000) % 5 === 0) {
    chart.add(elapsed / 1000, bpm);
  }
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
    const sustained = now - state.lowSince >= ALERT_SUSTAIN_MS;
    if (sustained && !state.cueOn) showCue(now);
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
  els.alertsCount.textContent = state.alerts;
  els.blinkCue.classList.add("active");
  els.bpmHero.classList.add("alert");
  if (settings.soundEnabled) chime();
  if (settings.notifyEnabled && document.hidden) {
    notify("Time to blink 👁️", "Your blink rate has dropped. Blink fully a few times.");
  }
}

function hideCue() {
  state.cueOn = false;
  els.blinkCue.classList.remove("active");
  els.bpmHero.classList.remove("alert");
}

function setStatus(text, cls) {
  els.bpmStatus.textContent = text;
  els.bpmStatus.className = `stat-hero-label ${cls}`;
}

// ---------- 20-20-20 breaks ----------
let breakInterval = null;

function startBreak() {
  state.onBreak = true;
  hideCue();
  let remaining = 20;
  els.breakTimer.textContent = remaining;
  els.breakOverlay.hidden = false;
  if (settings.soundEnabled) chime();
  if (settings.notifyEnabled && document.hidden) {
    notify("20-20-20 break 🌿", "Look at something 20 feet away for 20 seconds.");
  }
  breakInterval = setInterval(() => {
    remaining -= 1;
    els.breakTimer.textContent = Math.max(remaining, 0);
    if (remaining <= 0) endBreak();
  }, 1000);
}

function endBreak() {
  clearInterval(breakInterval);
  state.onBreak = false;
  els.breakOverlay.hidden = true;
  state.breakDueAt = performance.now() + settings.breakIntervalMin * 60_000;
}

els.breakSkip.addEventListener("click", endBreak);

// ---------- overlay drawing ----------
function drawOverlay(face) {
  const w = (overlay.width = video.videoWidth || overlay.clientWidth);
  const h = (overlay.height = video.videoHeight || overlay.clientHeight);
  overlayCtx.clearRect(0, 0, w, h);
  if (!face || !$("mesh-toggle").checked) return;

  overlayCtx.strokeStyle = "rgba(90, 169, 255, 0.9)";
  overlayCtx.lineWidth = Math.max(1.5, w / 500);
  for (const eye of [LEFT_EYE, RIGHT_EYE]) {
    overlayCtx.beginPath();
    eye.forEach((idx, i) => {
      const p = face[idx];
      i === 0 ? overlayCtx.moveTo(p.x * w, p.y * h) : overlayCtx.lineTo(p.x * w, p.y * h);
    });
    overlayCtx.closePath();
    overlayCtx.stroke();
  }
}

// ---------- session control ----------
async function startSession() {
  els.startBtn.disabled = true;
  try {
    if (!detector.landmarker) {
      await detector.load((msg) => {
        if (msg) els.loadingStatus.textContent = msg;
      });
    }
    els.loadingStatus.textContent = "Requesting camera…";
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 960 }, height: { ideal: 720 } },
      audio: false,
    });
    video.srcObject = state.stream;
    await video.play();

    detector.setSensitivity(settings.sensitivity);
    const now = performance.now();
    Object.assign(state, {
      running: true,
      startedAt: now,
      blinkTimestamps: [],
      totalBlinks: 0,
      alerts: 0,
      lowSince: null,
      lastSample: 0,
      breakDueAt: now + settings.breakIntervalMin * 60_000,
      onBreak: false,
    });
    els.totalBlinks.textContent = "0";
    els.alertsCount.textContent = "0";
    chart.clear();

    els.placeholder.hidden = true;
    els.cameraControls.hidden = false;
    setStatus("Calibrating — keep studying as usual…", "");
    requestAnimationFrame(frameLoop);
  } catch (err) {
    els.loadingStatus.textContent =
      err.name === "NotAllowedError"
        ? "Camera access was denied. iRelax needs your camera (locally only) to count blinks."
        : `Could not start: ${err.message}`;
    els.startBtn.disabled = false;
  }
}

function stopSession() {
  state.running = false;
  hideCue();
  if (state.onBreak) endBreak();
  state.stream?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
  els.placeholder.hidden = false;
  els.cameraControls.hidden = true;
  els.faceBadge.hidden = true;
  els.eyeBadge.hidden = true;
  els.startBtn.disabled = false;
  els.loadingStatus.textContent = "Session ended. Your stats stay on this device.";
  setStatus("Session ended", "");
}

els.startBtn.addEventListener("click", startSession);
els.stopBtn.addEventListener("click", stopSession);
$("privacy-toggle").addEventListener("change", (e) =>
  els.videoWrap.classList.toggle("privacy", e.target.checked)
);

// ---------- settings UI ----------
const drawer = $("settings-drawer");
const backdrop = $("settings-backdrop");
const openSettings = (open) => {
  drawer.hidden = !open;
  backdrop.hidden = !open;
};
$("settings-btn").addEventListener("click", () => openSettings(true));
$("settings-close").addEventListener("click", () => openSettings(false));
backdrop.addEventListener("click", () => openSettings(false));

const SENS_LABELS = { 1: "Very low", 2: "Low", 3: "Normal", 4: "High", 5: "Very high" };

function bindSetting(inputId, key, displayFn) {
  const input = $(inputId);
  input.value = settings[key];
  displayFn?.(settings[key]);
  input.addEventListener("input", () => {
    settings[key] = input.type === "checkbox" ? input.checked : Number(input.value);
    displayFn?.(settings[key]);
    saveSettings();
  });
}

bindSetting("threshold-input", "threshold", (v) => {
  $("threshold-value").textContent = v;
  chart.threshold = v;
  chart.draw();
});
bindSetting("sensitivity-input", "sensitivity", (v) => {
  $("sensitivity-value").textContent = SENS_LABELS[v];
  detector.setSensitivity(v);
});
bindSetting("break-input", "breakIntervalMin", (v) => {
  $("break-value").textContent = v;
  if (state.running && !state.onBreak) {
    state.breakDueAt = performance.now() + v * 60_000;
  }
});

for (const [id, key] of [
  ["cue-toggle", "cueEnabled"],
  ["break-toggle", "breaksEnabled"],
  ["sound-toggle", "soundEnabled"],
  ["notify-toggle", "notifyEnabled"],
]) {
  const input = $(id);
  input.checked = settings[key];
  input.addEventListener("change", () => {
    settings[key] = input.checked;
    saveSettings();
    if (key === "notifyEnabled" && input.checked && "Notification" in window &&
        Notification.permission === "default") {
      Notification.requestPermission();
    }
  });
}

$("reset-stats").addEventListener("click", () => {
  state.blinkTimestamps = [];
  state.totalBlinks = 0;
  state.alerts = 0;
  state.startedAt = performance.now();
  els.totalBlinks.textContent = "0";
  els.alertsCount.textContent = "0";
  chart.clear();
});

// ---------- helpers ----------
function fmtClock(totalSeconds) {
  const s = Math.floor(totalSeconds);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

function notify(title, body) {
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(title, { body, icon: "assets/icon.svg", silent: true });
  }
}

let audioCtx = null;
function chime() {
  // Gentle two-note chime synthesized locally — no audio assets needed.
  audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
  const t = audioCtx.currentTime;
  for (const [freq, start] of [[523.25, 0], [659.25, 0.18]]) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = freq;
    osc.type = "sine";
    gain.gain.setValueAtTime(0, t + start);
    gain.gain.linearRampToValueAtTime(0.08, t + start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + start + 0.9);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t + start);
    osc.stop(t + start + 1);
  }
}

window.addEventListener("resize", () => chart.draw());
chart.draw();
