# Browser-neutral playback experiment
Created: 2026-12-11
Status: throwaway feasibility experiment, not production application.

Question: Can a standard persistent browser audio player survive screen navigation, chapter transitions, download/reload and resume, across browser engines? Physical locked-device behavior is a separate required check.

Run: `node server.cjs` from this directory, then visit the server on port 3000. Secure HTTPS or localhost is required for offline storage and the service worker. No paid providers, accounts or private recordings are involved. The selected cloud environment provides the private HTTPS preview; do not depend on that temporary environment for long-term hosting.

The quick run contains three four-second original synthetic tones. The long run contains three eleven-minute tones (33 minutes, two real file transitions). Tones are low-volume and test media transport, not voice quality. Audio fixtures were generated on 2026-12-11 with FFmpeg; `build-fixtures.py` reproduces them and writes SHA-256/size metadata. Stop if the tones are uncomfortable.

## What is deliberately being tested

- One HTML audio element persists while the sample reader/discussion panels change.
- Ended events advance to the next file. This is a hypothesis to test on locked devices, not a guarantee.
- Standard Media Session controls are registered where supported. Unsupported controls do not prevent basic playback.
- Progress is saved locally on playback events and periodically; Resume uses it after reload. No cross-device sync is implemented.
- Explicit downloads are validated against manifest sizes/hashes, and checked again on reopening. Offline playback uses verified cached blobs, with no streaming fallback when a file is missing. Repair skips valid files; interrupted individual files restart from the beginning.
- The page shell is cached by a service worker. Device offline readiness still requires a disconnected reload test. Browser eviction is possible.
- Event logs survive reload locally; Export produces dated JSON including browser identity and human observations. Logs alone cannot prove that sound was audible or uninterrupted.

## Evidence

`test-2026-12-11.cjs` runs Playwright smoke checks against Chromium, Firefox and WebKit on Linux. Install Playwright/browser binaries in a separate development environment, not in the app. Run `node test-2026-12-11.cjs` with the server active. The report is `2026-12-11-results.json`; successful browser runs also export events and a screenshot. These tests use real HTML audio playback, but do not listen to the output.

Desktop WebKit is NOT iPhone Safari. Chromium is NOT certification of Chrome, Brave or Edge on every device. Physical Safari/iOS, Brave/iOS, Chrome/Android and any other owner-selected targets need device checks.

For each physical target record device, OS, browser/version, date, mode and source. Run the 33-minute test locked, repeat offline with a reload, test app switching, headphone interruptions and lock-screen controls. Record failures as failures and unrun checks as UNTESTED. Compare timestamps with what was actually heard. Do not conclude that native playback is necessary or that web playback is reliable until these results exist.

## Sources informing the experiment

- Jellyfin reusable HTML audio player: https://github.com/jellyfin/jellyfin-web/blob/master/src/plugins/htmlAudioPlayer/plugin.js
- Jellyfin Media Session controls: https://github.com/jellyfin/jellyfin-web/blob/master/src/apps/legacy/features/playback/utils/mediaSessionSubscriber.ts
- Navidrome progress events/queue: https://github.com/navidrome/navidrome/blob/master/ui/src/audioplayer/Player.jsx
- Readest separate download/cache lifecycle: https://github.com/readest/readest/blob/main/apps/readest-app/docs/architecture.md

Original implementation informed by these patterns; no source code copied. HLS and browser-specific audio workarounds are intentionally not required by this baseline. Add them only to investigate a measured failure.
