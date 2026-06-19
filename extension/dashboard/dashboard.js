/* iRelax dashboard — full read-only view of the live session plus all settings.
   It holds no camera itself except a one-time permission prompt when you press
   Start; ongoing detection runs in the background offscreen document. */

import { RateChart } from "./chart.js";
import { SENS_LABELS } from "../shared.js";

const $ = (id) => document.getElementById(id);
const chart = new RateChart($("chart"));

const els = {
  toggle: $("toggle"),
  hero: $("hero"),
  bpm: $("bpm"),
  status: $("status"),
  gauge: $("gauge-fill"),
  blinks: $("blinks"),
  time: $("time"),
  alerts: $("alerts"),
  brk: $("break"),
  threshold: $("threshold"),
  thresholdV: $("threshold-v"),
  sensitivity: $("sensitivity"),
  sensitivityV: $("sensitivity-v"),
  breakInput: $("break-input"),
  breakV: $("break-v"),
  cue: $("cue"),
  breaks: $("breaks"),
  notify: $("notify"),
  sound: $("sound"),
  resume: $("resume"),
  reset: $("reset"),
};

let current = null;

const send = (cmd, extra = {}) =>
  chrome.runtime.sendMessage({ target: "background", cmd, ...extra });

function fmtClock(total) {
  const s = Math.max(0, Math.floor(total));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Don't stomp a control the user is actively dragging/typing in.
const idle = (el) => el !== document.activeElement;

function render(state) {
  current = state;
  const { monitoring, starting, stats, settings, error, loadingMessage } = state;

  // settings → controls
  if (idle(els.threshold)) els.threshold.value = settings.threshold;
  els.thresholdV.textContent = settings.threshold;
  if (idle(els.sensitivity)) els.sensitivity.value = settings.sensitivity;
  els.sensitivityV.textContent = SENS_LABELS[settings.sensitivity];
  if (idle(els.breakInput)) els.breakInput.value = settings.breakIntervalMin;
  els.breakV.textContent = settings.breakIntervalMin;
  els.cue.checked = settings.cueEnabled;
  els.breaks.checked = settings.breaksEnabled;
  els.notify.checked = settings.notifyEnabled;
  els.sound.checked = settings.soundEnabled;
  els.resume.checked = settings.resumeOnStartup;
  chart.threshold = settings.threshold;

  // chart from history
  chart.points = (state.history || []).map((p) => ({
    t: p.t,
    bpm: Math.min(p.bpm, chart.maxBpm),
  }));
  chart.draw();

  // button
  if (monitoring || starting) {
    els.toggle.textContent = starting ? "Starting…" : "■ Stop monitoring";
    els.toggle.className = "btn btn-danger";
    els.toggle.disabled = starting;
  } else {
    els.toggle.textContent = "▶ Start monitoring";
    els.toggle.className = "btn btn-primary";
    els.toggle.disabled = false;
  }

  // hero + stats
  els.blinks.textContent = stats.totalBlinks ?? 0;
  els.time.textContent = fmtClock(stats.sessionSeconds ?? 0);
  els.alerts.textContent = stats.alerts ?? 0;
  els.brk.textContent =
    !monitoring || stats.nextBreakSeconds == null ? "–" : fmtClock(stats.nextBreakSeconds);
  els.hero.classList.toggle("alert", !!stats.cueOn);

  const bpm = stats.bpm ?? 0;
  const frac = Math.max(0, Math.min(1, bpm / 20));
  els.gauge.style.strokeDashoffset = String(163 * (1 - frac));
  els.gauge.style.stroke = bpm >= settings.threshold ? "#4cd6a4" : "#5aa9ff";

  if (error && !monitoring && !starting) {
    els.bpm.textContent = "–";
    setStatus(errorText(error), "err");
  } else if (starting) {
    els.bpm.textContent = "–";
    setStatus(loadingMessage || "Starting…", "");
  } else if (!monitoring) {
    els.bpm.textContent = "–";
    els.gauge.style.strokeDashoffset = "163";
    setStatus("Paused — press “Start monitoring”.", "");
  } else if (!stats.faceFound) {
    els.bpm.textContent = "–";
    setStatus("Position your face in view of the camera", "warn");
  } else if (!stats.warmedUp) {
    els.bpm.textContent = "–";
    setStatus("Calibrating — keep working as usual…", "");
  } else {
    els.bpm.textContent = Math.round(bpm);
    if (stats.onBreak) setStatus("Eye-rest break in progress 🌿", "ok");
    else if (bpm >= settings.threshold) setStatus("Healthy blink rate — nice!", "ok");
    else setStatus(`Below your ${settings.threshold}/min target — remember to blink`, "low");
  }
}

function errorText(error) {
  switch (error.reason) {
    case "camera-denied":
      return "Camera access was denied. Allow the camera and try again.";
    case "no-camera":
      return "No camera was found on this device.";
    default:
      return "Couldn't start monitoring. Please try again.";
  }
}

function setStatus(text, cls) {
  els.status.textContent = text;
  els.status.className = `hero-status ${cls}`;
}

// ---------- controls ----------
async function onToggle() {
  if (current && (current.monitoring || current.starting)) {
    await send("stop");
    return;
  }
  try {
    const perm = await navigator.permissions
      .query({ name: "camera" })
      .catch(() => null);
    if (!perm || perm.state !== "granted") {
      // Visible prompt on this page grants the camera to the whole extension,
      // so the background document can then use it without a prompt.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
      stream.getTracks().forEach((t) => t.stop());
    }
    await send("cameraPermission", { state: "granted" });
    await send("start");
  } catch (err) {
    await send("cameraPermission", { state: "denied" });
    setStatus("Camera access is needed to count blinks. Please allow it.", "err");
  }
}
els.toggle.addEventListener("click", onToggle);

function pushSetting(key, value) {
  send("setSettings", { settings: { [key]: value } });
}

// ranges: update label live, persist on input
function bindRange(el, labelEl, key, fmt) {
  el.addEventListener("input", () => {
    const v = Number(el.value);
    labelEl.textContent = fmt ? fmt(v) : v;
    if (key === "threshold") {
      chart.threshold = v;
      chart.draw();
    }
    pushSetting(key, v);
  });
}
bindRange(els.threshold, els.thresholdV, "threshold");
bindRange(els.sensitivity, els.sensitivityV, "sensitivity", (v) => SENS_LABELS[v]);
bindRange(els.breakInput, els.breakV, "breakIntervalMin");

for (const [el, key] of [
  [els.cue, "cueEnabled"],
  [els.breaks, "breaksEnabled"],
  [els.notify, "notifyEnabled"],
  [els.sound, "soundEnabled"],
  [els.resume, "resumeOnStartup"],
]) {
  el.addEventListener("change", () => pushSetting(key, el.checked));
}

els.reset.addEventListener("click", () => send("resetStats"));
$("open-privacy").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL("privacy/privacy.html") });
});

// ---------- live updates ----------
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.target === "view" && msg.cmd === "state") render(msg.state);
});
window.addEventListener("resize", () => chart.draw());

send("getState").then((s) => s && render(s)).catch(() => {});
