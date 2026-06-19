/* iRelax popup — quick start/stop with live stats and quick toggles. */

const $ = (id) => document.getElementById(id);
const els = {
  hero: $("hero"),
  bpm: $("bpm"),
  status: $("status"),
  blinks: $("blinks"),
  time: $("time"),
  brk: $("break"),
  toggle: $("toggle"),
  hint: $("hint"),
  toggles: $("toggles"),
  cue: $("cue"),
  breaks: $("breaks"),
  notify: $("notify"),
  sound: $("sound"),
};

let current = null; // last view state

function fmtClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function send(cmd, extra = {}) {
  return chrome.runtime.sendMessage({ target: "background", cmd, ...extra });
}

async function cameraState() {
  try {
    const res = await navigator.permissions.query({ name: "camera" });
    return res.state; // granted | denied | prompt
  } catch {
    return "prompt";
  }
}

function render(state) {
  current = state;
  const { monitoring, starting, stats, error, settings, loadingMessage } = state;

  // quick toggles reflect saved settings
  els.cue.checked = settings.cueEnabled;
  els.breaks.checked = settings.breaksEnabled;
  els.notify.checked = settings.notifyEnabled;
  els.sound.checked = settings.soundEnabled;
  els.toggles.hidden = false;

  if (error && !monitoring && !starting) {
    els.bpm.textContent = "–";
    setStatus(errorText(error), "err");
    els.toggle.textContent = "▶ Start monitoring";
    els.toggle.className = "btn btn-primary";
    els.toggle.disabled = false;
    els.hero.classList.remove("alert");
    return;
  }

  if (starting) {
    els.bpm.textContent = "–";
    setStatus(loadingMessage || "Starting…", "");
    els.toggle.textContent = "Starting…";
    els.toggle.disabled = true;
    els.hero.classList.remove("alert");
    return;
  }

  els.toggle.disabled = false;

  if (monitoring) {
    els.toggle.textContent = "■ Stop monitoring";
    els.toggle.className = "btn btn-danger";
    els.blinks.textContent = stats.totalBlinks;
    els.time.textContent = fmtClock(stats.sessionSeconds);
    els.brk.textContent =
      stats.nextBreakSeconds == null ? "off" : fmtClock(stats.nextBreakSeconds);
    els.hero.classList.toggle("alert", stats.cueOn);

    if (!stats.faceFound) {
      els.bpm.textContent = "–";
      setStatus("Position your face in view of the camera", "warn");
    } else if (!stats.warmedUp) {
      els.bpm.textContent = "–";
      setStatus("Calibrating — keep working as usual…", "");
    } else {
      els.bpm.textContent = Math.round(stats.bpm);
      if (stats.onBreak) setStatus("Eye-rest break in progress 🌿", "ok");
      else if (stats.bpm >= settings.threshold) setStatus("Healthy blink rate — nice!", "ok");
      else setStatus(`Below your ${settings.threshold}/min target — blink`, "low");
    }
  } else {
    els.toggle.textContent = "▶ Start monitoring";
    els.toggle.className = "btn btn-primary";
    els.bpm.textContent = "–";
    els.blinks.textContent = "0";
    els.time.textContent = "0:00";
    els.brk.textContent = "–";
    els.hero.classList.remove("alert");
    setStatus("Paused", "");
  }
}

function errorText(error) {
  switch (error.reason) {
    case "camera-denied":
      return "Camera access denied. Enable it in the dashboard.";
    case "no-camera":
      return "No camera found.";
    default:
      return "Couldn't start. Try again.";
  }
}

function setStatus(text, cls) {
  els.status.textContent = text;
  els.status.className = `status ${cls}`;
}

async function onToggle() {
  if (current && (current.monitoring || current.starting)) {
    await send("stop");
    return;
  }
  // Need camera permission before the (invisible) offscreen document can use it.
  const cam = await cameraState();
  if (cam !== "granted") {
    chrome.tabs.create({
      url: chrome.runtime.getURL("welcome/welcome.html?start=1"),
    });
    window.close();
    return;
  }
  await send("start");
}

function bindToggle(el, key) {
  el.addEventListener("change", () => {
    send("setSettings", { settings: { [key]: el.checked } });
  });
}

els.toggle.addEventListener("click", onToggle);
bindToggle(els.cue, "cueEnabled");
bindToggle(els.breaks, "breaksEnabled");
bindToggle(els.notify, "notifyEnabled");
bindToggle(els.sound, "soundEnabled");

$("open-dashboard").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL("dashboard/dashboard.html") });
});
$("open-privacy").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL("privacy/privacy.html") });
});

// live updates pushed by the service worker
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.target === "view" && msg.cmd === "state") render(msg.state);
});

// initial state
send("getState").then((s) => s && render(s)).catch(() => {});
