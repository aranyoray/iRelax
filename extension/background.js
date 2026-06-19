/**
 * iRelax service worker — the coordinator.
 *
 * It owns the offscreen document (which runs the camera + blink detection),
 * keeps the latest stats, fans the visible cues out to the on-page overlays in
 * every tab, raises OS notifications when Chrome isn't the focused app, and
 * answers state queries from the popup, dashboard and welcome pages.
 */

import { loadSettings, saveSettings, DEFAULTS } from "./shared.js";

const OFFSCREEN_URL = "offscreen/offscreen.html";

function defaultStats() {
  return {
    monitoring: false,
    bpm: 0,
    totalBlinks: 0,
    sessionSeconds: 0,
    alerts: 0,
    faceFound: false,
    warmedUp: false,
    cueOn: false,
    onBreak: false,
    breakSecondsLeft: 0,
    nextBreakSeconds: null,
  };
}

const session = {
  monitoring: false,
  starting: false,
  error: null,
  loadingMessage: null,
  stats: defaultStats(),
  history: [], // { t: seconds, bpm }
  lastHistoryT: -10,
  cameraPermission: "unknown", // unknown | granted | denied | prompt
};

let settings = { ...DEFAULTS };
let chromeFocused = true;
let offscreenReady = false;
let readyWaiters = [];

// ---------- init ----------
loadSettings().then((s) => (settings = s));

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("welcome/welcome.html") });
  }
});

chrome.runtime.onStartup.addListener(async () => {
  settings = await loadSettings();
  if (settings.resumeOnStartup) {
    const { wasMonitoring } = await chrome.storage.local
      .get("wasMonitoring")
      .catch(() => ({}));
    if (wasMonitoring) startMonitoring();
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  chromeFocused = windowId !== chrome.windows.WINDOW_ID_NONE;
});

// ---------- offscreen lifecycle ----------
function whenOffscreenReady() {
  if (offscreenReady) return Promise.resolve();
  return new Promise((resolve) => {
    readyWaiters.push(resolve);
    setTimeout(resolve, 4000); // never hang forever
  });
}

async function ensureOffscreen() {
  const has = await chrome.offscreen.hasDocument();
  if (!has) {
    offscreenReady = false;
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: ["USER_MEDIA"],
      justification:
        "Runs on-device blink detection on the webcam so iRelax can remind you to blink and take eye-rest breaks. No video is recorded or sent anywhere.",
    });
  }
  // Covers the case where the worker restarted while the document still exists.
  toOffscreen("ping");
  await whenOffscreenReady();
}

function toOffscreen(cmd, extra = {}) {
  chrome.runtime
    .sendMessage({ target: "offscreen", cmd, ...extra })
    .catch(() => {});
}

// ---------- monitoring control ----------
async function startMonitoring() {
  if (session.monitoring || session.starting) return;
  session.starting = true;
  session.error = null;
  session.loadingMessage = "Starting…";
  pushView();
  try {
    settings = await loadSettings();
    await ensureOffscreen();
    toOffscreen("start", { settings });
    chrome.storage.local.set({ wasMonitoring: true }).catch(() => {});
    injectExistingTabs(); // so the cue/break also show on already-open tabs
  } catch (err) {
    session.starting = false;
    session.error = { reason: "start-failed", message: String(err) };
    pushView();
  }
}

function stopMonitoring() {
  toOffscreen("stop");
  session.monitoring = false;
  session.starting = false;
  session.stats = defaultStats();
  session.loadingMessage = null;
  chrome.storage.local.set({ wasMonitoring: false }).catch(() => {});
  broadcastDisplay({ monitoring: false, cue: false, onBreak: false, breakSecondsLeft: 0 });
  setBadge(null);
  pushView();
}

// ---------- page overlays ----------
// Statically-declared content scripts only load on future navigations, so when
// monitoring starts we also inject the overlay into tabs that are already open.
// The guard in overlay.js makes re-injection a no-op.
async function injectExistingTabs() {
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch {
    return;
  }
  for (const tab of tabs) {
    if (tab.id == null) continue;
    const url = tab.url || "";
    if (!/^https?:|^file:/.test(url)) continue; // skip chrome://, web store, etc.
    chrome.scripting
      .executeScript({ target: { tabId: tab.id }, files: ["content/overlay.js"] })
      .catch(() => {});
  }
}

function displayFromStats(s) {
  return {
    monitoring: session.monitoring,
    cue: !!s.cueOn,
    onBreak: !!s.onBreak,
    breakSecondsLeft: s.breakSecondsLeft || 0,
  };
}

let lastDisplay = { monitoring: false, cue: false, onBreak: false, breakSecondsLeft: 0 };

async function broadcastDisplay(display) {
  lastDisplay = display;
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch {
    return;
  }
  for (const tab of tabs) {
    if (tab.id == null) continue;
    chrome.tabs.sendMessage(tab.id, { cmd: "display", ...display }).catch(() => {});
  }
}

// ---------- notifications ----------
function notify(id, title, message) {
  chrome.notifications.create(id, {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/icon128.png"),
    title,
    message,
    priority: 1,
    silent: true,
  });
}

// ---------- badge ----------
function setBadge(stats) {
  if (!stats || !session.monitoring) {
    chrome.action.setBadgeText({ text: "" });
    return;
  }
  if (!stats.warmedUp) {
    chrome.action.setBadgeBackgroundColor({ color: "#3d8bff" });
    chrome.action.setBadgeText({ text: "…" });
    return;
  }
  const bpm = Math.round(stats.bpm);
  const healthy = bpm >= settings.threshold;
  chrome.action.setBadgeBackgroundColor({ color: healthy ? "#2f9e76" : "#3d8bff" });
  chrome.action.setBadgeText({ text: String(bpm) });
}

// ---------- stats handling ----------
function onStats(payload) {
  const prev = session.stats;
  session.stats = payload;
  session.monitoring = true;
  session.starting = false;
  session.error = null;
  session.loadingMessage = null;

  // history (one sample every ~5 s once warmed up)
  if (payload.warmedUp && payload.sessionSeconds - session.lastHistoryT >= 5) {
    session.lastHistoryT = payload.sessionSeconds;
    session.history.push({ t: payload.sessionSeconds, bpm: payload.bpm });
    if (session.history.length > 1500) session.history.shift();
  }

  // visible cue / break transitions
  const cueChanged = !!payload.cueOn !== !!prev.cueOn;
  const breakChanged =
    !!payload.onBreak !== !!prev.onBreak ||
    payload.breakSecondsLeft !== prev.breakSecondsLeft;

  if (cueChanged || breakChanged || lastDisplay.monitoring !== true) {
    broadcastDisplay(displayFromStats(payload));
  }

  // OS-level reminders when the user is in another app
  if (settings.notifyEnabled && !chromeFocused) {
    if (payload.onBreak && !prev.onBreak) {
      notify("irelax-break", "Time for a 20-20-20 break 🌿", "Look at something 20 feet away for 20 seconds.");
    } else if (payload.cueOn && !prev.cueOn) {
      notify("irelax-blink", "Remember to blink 👁️", "Your blink rate dropped. Blink fully a few times to refresh your eyes.");
    }
  }

  setBadge(payload);
  pushView();
}

// ---------- views (popup / dashboard) ----------
function pushView() {
  chrome.runtime
    .sendMessage({ target: "view", cmd: "state", state: viewState() })
    .catch(() => {});
}

function viewState() {
  return {
    monitoring: session.monitoring,
    starting: session.starting,
    error: session.error,
    loadingMessage: session.loadingMessage,
    stats: session.stats,
    history: session.history,
    settings,
    cameraPermission: session.cameraPermission,
  };
}

// ---------- message routing ----------
// Routing is by command name. Commands sent by the offscreen document
// (stats/started/stopped/loading/error/offscreen-ready) never collide with
// the commands sent by the popup, dashboard, welcome page or content scripts.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.cmd) return;

  switch (msg.cmd) {
    // ----- from the offscreen document -----
    case "offscreen-ready":
      offscreenReady = true;
      readyWaiters.forEach((r) => r());
      readyWaiters = [];
      return;
    case "stats":
      onStats(msg.payload);
      return;
    case "started":
      session.monitoring = true;
      session.starting = false;
      session.error = null;
      return;
    case "stopped":
      session.monitoring = false;
      setBadge(null);
      return;
    case "loading":
      session.loadingMessage = msg.message ?? null;
      pushView();
      return;
    case "error":
      session.starting = false;
      session.monitoring = false;
      session.error = { reason: msg.reason, message: msg.message };
      if (msg.reason === "camera-denied") session.cameraPermission = "denied";
      chrome.storage.local.set({ wasMonitoring: false }).catch(() => {});
      broadcastDisplay({ monitoring: false, cue: false, onBreak: false, breakSecondsLeft: 0 });
      setBadge(null);
      pushView();
      return;

    // ----- from popup / dashboard / welcome / content scripts -----
    case "getState":
      // Reload settings so a freshly-woken worker never reports stale defaults.
      loadSettings().then((s) => {
        settings = s;
        sendResponse(viewState());
      });
      return true; // async response
    case "getDisplay":
      sendResponse(lastDisplay);
      return;
    case "start":
      startMonitoring();
      sendResponse({ ok: true });
      return;
    case "stop":
      stopMonitoring();
      sendResponse({ ok: true });
      return;
    case "setSettings":
      (async () => {
        settings = { ...settings, ...(msg.settings ?? {}) };
        await saveSettings(settings);
        toOffscreen("updateSettings", { settings });
        sendResponse({ ok: true, settings });
        pushView();
      })();
      return true; // async response
    case "resetStats":
      session.history = [];
      session.lastHistoryT = -10;
      toOffscreen("resetStats");
      sendResponse({ ok: true });
      return;
    case "skipBreak":
      toOffscreen("skipBreak");
      sendResponse({ ok: true });
      return;
    case "cameraPermission":
      if (msg.state) session.cameraPermission = msg.state;
      sendResponse({ ok: true });
      return;
  }
});
