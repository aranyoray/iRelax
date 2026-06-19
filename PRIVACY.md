# iRelax — Privacy Policy

_Last updated: June 2026_

iRelax is a privacy-first browser extension that helps prevent digital eye
strain by monitoring your blink rate with your webcam. This policy explains
exactly what it does and does not do with your data. In short: **everything
happens on your device, and nothing is ever collected, recorded or
transmitted.**

## What iRelax accesses

- **Your webcam** — only while you have monitoring switched on. Camera frames
  are analysed in memory by an on-device machine-learning model (Google
  MediaPipe, bundled inside the extension) to estimate whether your eyes are
  open or closed. Frames are discarded immediately and are never saved,
  screenshotted, or sent anywhere.
- **Local storage** — your settings (such as your blink threshold and break
  interval) are stored on your device using the browser's extension storage.
  They never leave your device.

## What iRelax does NOT do

- It does **not** record, store, upload or stream any video, image or audio.
- It does **not** collect personal information, accounts, or contact details.
- It does **not** use analytics, advertising, tracking or fingerprinting.
- It does **not** send any data to the developer or to any third party.
- It does **not** read, modify or transmit the content of the web pages you
  visit. The only thing it adds to a page is a gentle on-screen reminder overlay.
- It contains **no** remote code — the vision model and all logic ship inside
  the extension and run entirely offline.

## Permissions and why they're needed

| Permission | Why |
|---|---|
| Camera (requested at runtime) | To count your blinks on-device — the core function. |
| `offscreen` | To run blink detection in a hidden background page so monitoring continues as you move between tabs. |
| `storage` | To remember your preferences on your device. |
| `notifications` | To remind you to take an eye-rest break when Chrome isn't the focused app. Optional. |
| `scripting` + host access (all sites) | Solely to display the blink-cue glow and 20-20-20 break overlay on top of whatever page you're viewing. iRelax never reads or changes page content or data. |

## Data retention & deletion

Because no data ever leaves your device, there is nothing for the developer to
retain or delete. Your settings live only in your browser; removing the
extension deletes them. You can clear your in-session statistics anytime from
the dashboard.

## Children

iRelax does not knowingly collect any data from anyone, including children.

## Medical disclaimer

iRelax is a wellness aid, **not a medical device**. It does not diagnose, treat,
cure or prevent any condition, and its blink measurements are estimates that
vary with lighting, camera quality and posture. If you have persistent eye
discomfort or vision problems, please consult an eye-care professional.

## Changes

If this policy changes, the updated version will ship with a new version of the
extension and the date above will be revised.

## Contact

Questions about privacy? Reach the developer through the extension's Chrome Web
Store listing support page.
