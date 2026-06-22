/**
 * Shared constants, default settings and small storage helpers used by the
 * service worker, the offscreen document, the popup and the dashboard.
 * (The content script can't import modules, so it receives everything it
 * needs over runtime messaging instead.)
 */

export const DEFAULTS = {
  threshold: 11, // blinks/min considered healthy
  sensitivity: 3, // 1..5
  breakIntervalMin: 20, // 20-20-20 cadence
  cueEnabled: true, // soothing blue edge glow on the page
  breaksEnabled: true, // 20-20-20 break overlay
  soundEnabled: false, // soft chime with cues
  notifyEnabled: true, // OS notifications when Chrome isn't focused
  resumeOnStartup: false, // re-arm monitoring when Chrome launches
};

// Detection / cue timing (ms)
export const WARMUP_MS = 75_000; // don't judge blink rate until ~1 min of data
export const ALERT_SUSTAIN_MS = 20_000; // rate must stay low this long before cueing
export const CUE_MIN_MS = 8_000; // keep the cue visible at least this long
export const BREAK_SECONDS = 20; // length of a 20-20-20 break

const SETTINGS_KEY = "irelax-settings";

export async function loadSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return { ...DEFAULTS, ...(stored[SETTINGS_KEY] ?? {}) };
}

export async function saveSettings(settings) {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

export const SENS_LABELS = {
  1: "Very low",
  2: "Low",
  3: "Normal",
  4: "High",
  5: "Very high",
};
