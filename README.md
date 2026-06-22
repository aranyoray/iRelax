# iRelax 👁️ — Digital Eye-Strain & Blink-Rate Monitor

> **A privacy-first Chrome extension that watches your blink rate while you work — and gently reminds you to blink, on every page, before the headache hits.**

---

## The problem

We spend hours every day reading digital text, studying online, and coding.
When you stare at a screen, your natural blink rate **drops by more than 50%** —
from a healthy 15–20 blinks per minute down to as few as 5–7. You don't notice
it happening.

This unconscious behavior dries out the tear film on your eyes and leads to
**Computer Vision Syndrome (CVS)**: dry eyes, corneal fatigue, blurred vision,
and tension headaches. The American Optometric Association reports that most
people who work on screens experience some form of CVS — and most have no idea
they aren't blinking enough until the symptoms hit.

## The solution

**iRelax** is a Chrome extension that runs quietly in the background of your
whole browsing session. Using the front-facing camera and an on-device
facial-landmark model, it:

1. **Tracks eye state (open vs. closed) in real time** and counts complete
   blinks — one full *open → closed → open* transition, with hysteresis and
   duration filtering so noise and long eye closures never miscount.
2. **Calculates your rolling blinks-per-minute** over the last 60 seconds.
3. **When your blink rate stays too low**, it fades a **soothing, semi-transparent
   blue glow around the edges of whatever page you're viewing** — a subconscious
   cue to blink. No jarring popups while you're focused.
4. **Schedules 20-20-20 breaks**: every 20 minutes, a gentle full-screen reminder
   to look at something 20 feet away for 20 seconds — plus an optional OS
   notification so it reaches you even when you've switched to another app.
5. **Charts your blink rate** on a live dashboard so you can see exactly when your
   eyes start to struggle.

> **Why a Chrome extension and not an iOS app?** Reminding you to rest your eyes
> only works if it can reach you *across whatever you're doing*. A browser
> extension can overlay a calm cue on top of every page you visit; iOS does not
> let third-party apps draw over other apps, so it can't deliver this experience.

### Privacy by design 🔒

**No video ever leaves your device.** There are no accounts, no servers, no
analytics, and no recordings:

- Detection runs on Google **MediaPipe's Face Landmarker**, **bundled inside the
  extension** and executed entirely in your browser via WebAssembly — there is
  **no remotely-hosted code** and the extension works fully offline.
- Camera frames are analyzed in memory and **immediately discarded**.
- Settings are stored locally with the browser's extension storage.
- The only thing iRelax ever adds to a web page is the gentle reminder overlay —
  it never reads or changes page content.

See [`PRIVACY.md`](PRIVACY.md) for the full policy.

---

## The Chrome extension (`extension/`)

### Install it locally (developer mode)

1. Open `chrome://extensions` and turn on **Developer mode** (top-right).
2. Click **Load unpacked** and select the [`extension/`](extension/) folder.
3. A welcome tab opens — click **Enable camera & start**.
4. Pin the iRelax icon, then work as usual. The first ~75 seconds calibrate your
   baseline; after that the cue, breaks, dashboard and toolbar badge go live.

> Turn monitoring off anytime from the toolbar popup; the camera light only stays
> on while monitoring is active.

### How it's built (Manifest V3)

```
toolbar popup ─┐                         ┌─ blue cue glow  (content script overlay)
 dashboard  ───┼─ service worker ────────┼─ 20-20-20 break card (content overlay)
 welcome    ───┘   (coordinator)         └─ OS notifications
                        │
                        └─ offscreen document ── camera + MediaPipe + blink state machine
```

| Piece | Role |
|---|---|
| **Offscreen document** | The only place that touches the camera. Holds one `getUserMedia` stream, runs MediaPipe per frame, computes blinks/min, and drives the cue + break logic. An offscreen document with an active media stream persists across navigation and isn't throttled, so detection stays real-time. |
| **Service worker** | Owns the offscreen document's lifecycle, keeps the latest stats, fans cue/break state out to every tab's overlay, fires notifications when Chrome isn't focused, and serves state to the UI. |
| **Content script** | Renders the breathing blue cue and the break card in a closed Shadow DOM, so no website's CSS can interfere and it never reads page data. |
| **Popup / Dashboard / Welcome** | Quick controls, the full live dashboard + settings, and first-run onboarding with the camera grant. |

Everything that matters for the store is covered: MV3, **zero remote code**
(MediaPipe WASM + model are vendored under `extension/vendor/`), a tight CSP
(`script-src 'self' 'wasm-unsafe-eval'`), minimal justified permissions, an
in-product privacy policy, and a "not a medical device" disclaimer.
See [`extension/STORE_LISTING.md`](extension/STORE_LISTING.md) to package and
publish.

### Package for the Chrome Web Store

```bash
cd extension
zip -r ../irelax-extension.zip . -x "*.DS_Store" "STORE_LISTING.md"
```

---

## Bonus: standalone web app (`webapp/`)

The [`webapp/`](webapp/) folder is a self-contained PWA version of the same
monitor (single-tab, shows a live camera preview). Handy as a demo or on a
Chromebook:

```bash
cd webapp
python3 -m http.server 8000   # then open http://localhost:8000
```

---

## How the blink detection works

```
camera frame ──▶ face-landmark model ──▶ eye-openness signal ──▶ blink state machine ──▶ blinks/min ──▶ cues
```

MediaPipe Face Landmarker outputs *blendshapes* — including `eyeBlinkLeft` /
`eyeBlinkRight` scores from 0 (open) to 1 (closed). iRelax averages both eyes and
runs them through a small state machine:

- **Hysteresis** — separate "close" and "open" thresholds, so a score flickering
  at the boundary can never double-count one blink.
- **Duration filter** — closures longer than 600 ms are deliberate (resting,
  looking down), not blinks.
- **Face-loss reset** — if the face leaves the frame mid-blink, the half-finished
  blink is discarded.
- **Rolling window** — blinks/min is the count of blink timestamps in the last
  60 s (scaled estimate during the first minute).
- **Calm cue logic** — the blue glow appears only after the rate stays low for 20
  sustained seconds, and fades only after clear recovery (+2 blinks/min above
  threshold), so it breathes calmly instead of flickering on and off.
- **Adjustable sensitivity** (5 levels) for glasses, hooded eyes, or dim lighting.

## The science

- Normal spontaneous blink rate: **15–20 blinks/min**; during screen use it falls
  to **5–7 blinks/min** (Tsubota & Nakamori, *NEJM*, 1993; Patel et al., 1991).
- Reduced blinking → tear-film evaporation → dry eye, blurred vision, headaches:
  the cluster known as **Computer Vision Syndrome / Digital Eye Strain**
  (American Optometric Association).
- The **20-20-20 rule** (every 20 minutes, look 20 feet away for 20 seconds) is
  the standard clinical advice for relieving digital eye strain.

> _iRelax is a wellness aid, not a medical device. If you have persistent eye pain
> or vision problems, see an eye-care professional._

## Roadmap

- [ ] Weekly eye-health report with trends across sessions
- [ ] Ambient-light awareness (warn when working in the dark)
- [ ] Screen-distance estimation from face size
- [ ] Firefox (WebExtensions) port
- [ ] Localization (Spanish first)

## License

MIT — free for any student, school, or researcher to use and build on.
