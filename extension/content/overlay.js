/**
 * iRelax page overlay (content script).
 *
 * Renders two things on top of whatever page you're viewing:
 *   1. a soft, breathing blue edge glow — the gentle "blink" cue,
 *   2. a full-screen 20-20-20 break card with a live countdown.
 *
 * Everything lives in a closed shadow root so no website's CSS can leak in or
 * be affected. The cue never captures clicks; only the break card does, and it
 * always offers a Skip button. This script holds no camera access and no
 * personal data — it just reflects the state the service worker sends.
 */

(() => {
  if (window.__iRelaxOverlayLoaded) return;
  window.__iRelaxOverlayLoaded = true;

  const host = document.createElement("div");
  host.id = "irelax-overlay-host";
  // Styled via the CSSOM (not an inline style attribute) so a strict page CSP
  // can't block it.
  host.style.cssText =
    "all:initial;position:fixed;top:0;left:0;width:0;height:0;margin:0;padding:0;border:0;pointer-events:none;z-index:2147483647;";
  const root = host.attachShadow({ mode: "closed" });

  // A constructable stylesheet is created programmatically, so — unlike an
  // inline <style> element — it is never blocked by the page's style-src CSP.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
      .cue {
        position: fixed; inset: 0; pointer-events: none; z-index: 1;
        opacity: 0; transition: opacity 1.1s ease;
        box-shadow: inset 0 0 0 0 transparent;
      }
      .cue.on {
        opacity: 1;
        animation: irelax-breathe 3.2s ease-in-out infinite;
      }
      @keyframes irelax-breathe {
        0%, 100% { box-shadow: inset 0 0 42px 8px rgba(90,169,255,0.55); }
        50%      { box-shadow: inset 0 0 96px 28px rgba(90,169,255,0.6); }
      }
      @media (prefers-reduced-motion: reduce) {
        .cue.on { animation: none; box-shadow: inset 0 0 64px 18px rgba(90,169,255,0.55); }
      }

      .break {
        position: fixed; inset: 0; z-index: 2;
        display: none; align-items: center; justify-content: center;
        pointer-events: auto;
        background: rgba(6,12,24,0.86);
        backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        color: #e7eefb;
      }
      .break.on { display: flex; animation: irelax-fade 0.4s ease; }
      @keyframes irelax-fade { from { opacity: 0; } to { opacity: 1; } }

      .card { text-align: center; max-width: 460px; padding: 36px 28px; }
      .eye { font-size: 3rem; line-height: 1; animation: irelax-float 3s ease-in-out infinite; }
      @media (prefers-reduced-motion: reduce) { .eye { animation: none; } }
      @keyframes irelax-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
      .card h2 { margin: 16px 0 8px; font-size: 1.45rem; font-weight: 700; }
      .card p { color: #b9c6df; line-height: 1.6; margin: 0 0 4px; font-size: 1rem; }
      .timer {
        font-size: 4rem; font-weight: 700; color: #5aa9ff;
        margin: 18px 0; font-variant-numeric: tabular-nums;
      }
      .skip {
        font: inherit; cursor: pointer; color: #93a4c3;
        background: transparent; border: 1px solid #2a3a5c;
        border-radius: 10px; padding: 9px 18px;
      }
      .skip:hover { color: #e7eefb; border-color: #3d8bff; }
      .brand {
        position: fixed; bottom: 18px; left: 0; right: 0; text-align: center;
        color: #6f80a0; font-size: 0.72rem; letter-spacing: 0.3px;
      }
  `);
  root.adoptedStyleSheets = [sheet];

  // Build the DOM with createElement (no innerHTML) so it works even on sites
  // that enforce Trusted Types.
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };

  const cueEl = make("div", "cue");

  const breakEl = make("div", "break");
  breakEl.setAttribute("role", "dialog");
  breakEl.setAttribute("aria-live", "polite");
  breakEl.setAttribute("aria-label", "Eye rest break");

  const card = make("div", "card");
  const p1 = make("p");
  p1.append("Look at something ", make("strong", null, "20 feet away"), " for ", make("strong", null, "20 seconds"), ".");
  const timerEl = make("div", "timer", "20");
  const skipBtn = make("button", "skip", "Skip break");
  skipBtn.type = "button";
  card.append(
    make("div", "eye", "👁️"),
    make("h2", null, "Time for a 20-20-20 break"),
    p1,
    make("p", null, "Let your eyes refocus and blink naturally."),
    timerEl,
    skipBtn
  );
  breakEl.append(card, make("div", "brand", "iRelax · eye-strain monitor"));
  root.append(cueEl, breakEl);

  function mount() {
    if (!host.isConnected) (document.documentElement || document.body).appendChild(host);
  }
  mount();
  // Some pages rebuild <html>/<body>; make sure our host survives.
  document.addEventListener("DOMContentLoaded", mount);

  skipBtn.addEventListener("click", () => {
    breakEl.classList.remove("on");
    chrome.runtime.sendMessage({ target: "background", cmd: "skipBreak" }).catch(() => {});
  });

  function apply(d) {
    mount();
    const monitoring = d.monitoring !== false;
    cueEl.classList.toggle("on", monitoring && !!d.cue && !d.onBreak);
    if (monitoring && d.onBreak) {
      timerEl.textContent = String(d.breakSecondsLeft ?? 0);
      breakEl.classList.add("on");
    } else {
      breakEl.classList.remove("on");
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.cmd === "display") apply(msg);
  });

  // Sync with whatever is happening right now (covers tabs opened mid-session).
  chrome.runtime
    .sendMessage({ target: "background", cmd: "getDisplay" })
    .then((d) => d && apply(d))
    .catch(() => {});
})();
