# Chrome Web Store submission guide — iRelax

This file contains everything needed to publish iRelax to the Chrome Web Store
and to pass review on the first try. Nothing here ships to users.

## 1. Package

From the repo root:

```bash
cd extension
zip -r ../irelax-extension.zip . -x "*.DS_Store" "STORE_LISTING.md"
```

Upload `irelax-extension.zip` in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole).

> The package is ~13 MB — almost entirely the bundled MediaPipe WASM runtime and
> face-landmark model. They are included **on purpose** so the extension runs
> fully offline and ships **no remotely-hosted code** (a Manifest V3
> requirement).

## 2. Listing copy

**Name:** iRelax — Blink & Eye-Strain Monitor

**Summary (132 chars max):**
> Privacy-first eye-strain monitor: watches your blink rate on-device and reminds you to blink and take 20-20-20 breaks.

**Category:** Productivity (or Health/Wellness)

**Description:**
> Staring at a screen quietly cuts your blink rate by more than half — drying
> out your eyes and causing the headaches, blurriness and dry-eye of Computer
> Vision Syndrome. You never notice it happening.
>
> iRelax watches your blink rate using your webcam — entirely on your device —
> and gives you two gentle nudges:
>
> • A soft blue glow breathes around the screen edges when your blink rate drops,
>   a subconscious cue to blink. It appears over whatever page you're reading.
> • Every 20 minutes, a calm 20-20-20 reminder to look 20 feet away for 20
>   seconds.
>
> A live dashboard shows your blinks-per-minute, a session chart, and fully
> adjustable thresholds, sensitivity and break timing.
>
> 100% private: your camera feed never leaves your computer. No video is
> recorded, no account is needed, no data is ever uploaded, and there is no
> tracking or analytics of any kind. All detection runs offline inside the
> extension.
>
> iRelax is a wellness aid, not a medical device.

## 3. Privacy practices form (answers)

- **Single purpose:** Reduce digital eye strain by monitoring the user's blink
  rate on-device and reminding them to blink and take eye-rest breaks.
- **Does the item collect user data?** No data is collected, stored off-device,
  or transmitted.
- **Camera justification:** The webcam is used locally to detect eye open/closed
  state and count blinks. Frames are processed in memory and immediately
  discarded; no images or video are stored or sent anywhere.
- **`offscreen` justification:** Hosts the camera + detection in a single hidden
  background document so monitoring persists across tab navigation without
  re-prompting or attaching the camera to a web page.
- **`scripting` + host permission (`<all_urls>`) justification:** Used only to
  render the blink-cue glow and the 20-20-20 break overlay on top of the page
  the user is currently viewing. The extension does not read, collect, or modify
  any page content or user data.
- **`notifications` justification:** Optional OS reminders for eye-rest breaks
  when Chrome is not the focused application.
- **`storage` justification:** Persists the user's own settings locally.
- **Remote code:** None. All scripts, WASM and the ML model are packaged in the
  extension.
- **Privacy policy URL:** host `PRIVACY.md` (e.g. via GitHub Pages or the raw
  GitHub URL) and paste the link here.

## 4. Assets to prepare

- Store icon: `icons/icon128.png` (also a 512px master at `icons/icon512.png`).
- At least one 1280×800 or 640×400 screenshot — suggested: the dashboard with a
  live session, and a normal web page showing the blue blink-cue glow.

## 5. Pre-submission checklist

- [x] Manifest V3
- [x] No remotely-hosted code (MediaPipe WASM + model bundled locally)
- [x] CSP allows only `'self'` + `'wasm-unsafe-eval'` (needed for the vision WASM)
- [x] Minimal permissions, each justified above
- [x] Camera is opt-in, clearly explained, and easy to turn off
- [x] In-product privacy policy (`privacy/privacy.html`) + medical disclaimer
- [x] Works offline
- [x] Icons at 16/32/48/128
