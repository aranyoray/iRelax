# iRelax 👁️ — Digital Eye-Strain & Blink-Rate Monitor

> **A privacy-first app that watches your blink rate while you study — and gently reminds you to blink before the headache hits.**
>
> Built for the **Congressional App Challenge** · Theme: Public Health

---

## The problem

Students spend hours every day reading digital text, studying online, and coding. When you stare at a screen, your natural blink rate **drops by more than 50%** — from a healthy 15–20 blinks per minute down to as few as 5–7. You don't notice it happening.

This unconscious behavior dries out the tear film on your eyes and leads to **Computer Vision Syndrome (CVS)**: severe dry eyes, corneal fatigue, blurred vision, and tension headaches. The American Optometric Association reports that a majority of people who work on screens experience some form of CVS — and most have no idea they aren't blinking enough until the symptoms hit.

## The solution

**iRelax** runs quietly in the corner of a study session. Using the front-facing camera and an on-device facial-landmark model, it:

1. **Tracks eye state (open vs. closed) in real time** and counts complete blinks — one full *open → closed → open* transition, with hysteresis and duration filtering so noise and long eye closures never miscount.
2. **Calculates your rolling blinks-per-minute** over the last 60 seconds.
3. **When your blink rate stays below a healthy threshold** (default 11/min, configurable 6–16), it fades in a **soothing, semi-transparent blue glow around the screen edge** — a subconscious cue to blink. No jarring popups while you're focused.
4. **Schedules 20-20-20 breaks**: every 20 minutes, a gentle full-screen reminder to look at something 20 feet away for 20 seconds.
5. **Charts your blink rate over the session** so you can see exactly when your eyes start to struggle.

### Privacy by design 🔒

**No video ever leaves your device.** There are no accounts, no servers, no analytics, and no recordings:

- The **web app** runs Google MediaPipe's Face Landmarker entirely in your browser via WebAssembly.
- The **iOS app** uses Apple's on-device Vision framework; camera frames are analyzed in memory and immediately discarded.
- Settings and statistics are stored locally (`localStorage` / `UserDefaults`).

---

## What's in this repo

| Directory | Platform | Tech |
|---|---|---|
| [`webapp/`](webapp/) | Any modern browser (desktop, Chromebook, tablet) | Vanilla JS + [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) (WebAssembly, GPU-accelerated) |
| [`ios/`](ios/) | iPhone & iPad (iOS 17+) | SwiftUI + AVFoundation + Apple [Vision](https://developer.apple.com/documentation/vision) framework + Swift Charts |

Both apps share the same detection logic, thresholds, and calm blue design language.

---

## Running the web app

The web app is fully static — no build step, no dependencies to install.

```bash
cd webapp
python3 -m http.server 8000
# open http://localhost:8000
```

(Any static server works. Camera access requires `localhost` or HTTPS.)

Click **Start monitoring**, allow camera access, and study as usual. The first ~75 seconds calibrate your baseline; after that the gauge, alerts, and chart go live.

> It also installs as a PWA ("Add to Home Screen / Install app") thanks to the included web manifest.

## Running the iOS app

1. Open `ios/iRelax/iRelax.xcodeproj` in Xcode 15 or newer.
2. Select your team under *Signing & Capabilities* (any free Apple ID works).
3. Build and run on a real device (the simulator has no camera).

---

## How the blink detection works

```
camera frame ──▶ face-landmark model ──▶ eye-openness signal ──▶ blink state machine ──▶ blinks/min ──▶ cues
```

**Web:** MediaPipe Face Landmarker outputs *blendshapes* — including `eyeBlinkLeft` / `eyeBlinkRight` scores from 0 (open) to 1 (closed). We average both eyes.

**iOS:** Apple Vision returns the 6-point contour of each eye, from which we compute the classic **Eye Aspect Ratio**:

```
EAR = (‖p1−p5‖ + ‖p2−p4‖) / (2 · ‖p0−p3‖)
```

EAR sits around 0.25–0.35 while the eye is open and collapses toward 0 when it closes.

**The state machine (shared design):**

- **Hysteresis** — separate "close" and "open" thresholds, so a score flickering at the boundary can never double-count one blink.
- **Duration filter** — closures longer than 600 ms are deliberate (resting, looking down), not blinks.
- **Face-loss reset** — if the face leaves the frame mid-blink, the half-finished blink is discarded.
- **Rolling window** — blinks/min is the count of blink timestamps in the last 60 s (scaled estimate during the first minute).
- **Cue logic** — the blue border appears only after the rate stays below threshold for 20 sustained seconds, and fades only after clear recovery (+2 blinks/min above threshold), so it breathes calmly instead of flickering on and off.
- **Adjustable sensitivity** (5 levels) for glasses, hooded eyes, or dim lighting.

## Why a student can build (and trust) this

Open-source frameworks like MediaPipe and Apple Vision ship pre-trained, highly accurate face-landmark models that run locally with a few lines of code. iRelax doesn't reinvent eye-tracking math — it contributes the part that matters for public health: the **blink state machine, the rolling-rate statistics, and the calm, non-intrusive cue design** that turns raw landmarks into a healthier study session.

## The science

- Normal spontaneous blink rate: **15–20 blinks/min**; during screen use it falls to **5–7 blinks/min** (Tsubota & Nakamori, *NEJM*, 1993; Patel et al., 1991).
- Reduced blinking → tear-film evaporation → dry eye, blurred vision, headaches: the cluster known as **Computer Vision Syndrome / Digital Eye Strain** (American Optometric Association).
- The **20-20-20 rule** (every 20 minutes, look 20 feet away for 20 seconds) is the standard clinical advice for relieving digital eye strain.

*iRelax is a wellness aid, not a medical device. If you have persistent eye pain or vision problems, see an eye-care professional.*

## Roadmap

- [ ] Weekly eye-health report with trends across sessions
- [ ] Ambient-light awareness (warn when studying in the dark)
- [ ] Screen-distance estimation from face size
- [ ] macOS menu-bar companion
- [ ] Localization (Spanish first)

## License

MIT — free for any student, school, or researcher to use and build on.
