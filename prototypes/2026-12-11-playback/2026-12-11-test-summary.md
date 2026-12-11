# Playback experiment test results
Created: 2026-12-11

- Chromium 151.0.7922.34 on headless Linux: 7 checks PASSED.
- Firefox 153.0 on headless Linux: 7 checks PASSED.
- WebKit: BLOCKED before launch by missing GTK4, Graphene, Harfbuzz ICU, Manette, Hyphen and GLES system libraries. Browser binaries were downloaded; the approved system-package helper is unavailable.
- Page serving: PASSED (HTTP 200).
- Seeking delivery: PASSED (HTTP 206 with exactly 100 requested bytes).
- JavaScript syntax: PASSED (`node --check app.js`).

Passing browser checks: screen navigation preserves playback; three chapters finish across two automatic boundaries; seek/pause position survives reload and resumes; six downloads pass size/hash verification; offline reload and three downloaded chapters finish; missing download clears readiness and blocks playback without streaming fallback; evidence export succeeds.

Physical-device 33-minute locked playback, airplane-mode device reload, headphone interruptions and OS controls: UNTESTED. Desktop automation is not certification of any phone/browser combination. No conclusion about native-app necessity is supported yet.

Evidence: `2026-12-11-results.json` includes browser versions and tested source hashes; `2026-12-11-chromium-events.json` and `2026-12-11-firefox-events.json` contain actual playback events; matching PNGs show the intentional missing-download failure at the end of each passing negative test.
