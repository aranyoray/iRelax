/* iRelax welcome / onboarding — grants the camera and kicks off monitoring. */

const $ = (id) => document.getElementById(id);
const enableBtn = $("enable");
const statusEl = $("status");
const successEl = $("success");

const send = (cmd, extra = {}) =>
  chrome.runtime.sendMessage({ target: "background", cmd, ...extra });

function setStatus(text, isError) {
  statusEl.textContent = text;
  statusEl.className = isError ? "status err" : "status";
}

async function enable() {
  enableBtn.disabled = true;
  setStatus("Requesting camera access…", false);
  try {
    // A visible prompt here grants the camera to the whole extension origin so
    // the background offscreen document can use it without prompting again.
    const stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false,
    });
    stream.getTracks().forEach((t) => t.stop());

    await send("cameraPermission", { state: "granted" });
    await send("start");

    successEl.hidden = false;
    statusEl.hidden = true;
    enableBtn.hidden = true;
  } catch (err) {
    await send("cameraPermission", { state: "denied" });
    enableBtn.disabled = false;
    const denied = err && (err.name === "NotAllowedError" || err.name === "SecurityError");
    setStatus(
      denied
        ? "Camera access was blocked. Click the camera icon in the address bar to allow it, then try again."
        : "No camera was found. Connect a webcam and try again.",
      true
    );
  }
}

enableBtn.addEventListener("click", enable);

$("open-dashboard").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("dashboard/dashboard.html") });
});
$("open-privacy").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL("privacy/privacy.html") });
});

// If the popup sent us here to start, gently focus the button.
if (new URLSearchParams(location.search).get("start") === "1") {
  enableBtn.focus();
}
