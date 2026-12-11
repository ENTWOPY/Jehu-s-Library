# Vercel playback deployment verification
Created: 2026-12-11

URL: https://jehu-playback-experiment.vercel.app/
Target: production, separate experimental project (static files only).
Deployment: dpl_3sLAJnUonJC5u5YgmWQt5VyWwy6s
Source commit: 7965fa6e0043a67d862ed0e79c0cc0f6a0759980
Vercel state: READY. Build duration approximately 2.7 seconds.

## Results

- PASSED: Chromium 151.0.7922.34, headless Linux, all seven playback checks against the deployed URL. See `2026-12-11-results.json` and actual exported events in `2026-12-11-chromium-events.json`.
- PASSED: deployed page/app/service worker/manifest match local source SHA-256 hashes. See `2026-12-11-deployed-integrity.json`.
- PASSED: audio range request bytes 0-99 returned HTTP 206 and exactly 100 bytes. Service worker returned HTTP 200 with JavaScript content type.
- FAILED to navigate: Firefox reports SEC_ERROR_UNKNOWN_ISSUER. No Firefox playback checks could run on this deployed site. This run does not establish a Firefox playback defect; certificate trust requires investigation. TLS verification was not disabled.
- BLOCKED: WebKit cannot launch because required system libraries are missing. See the exact error in the report.
- UNTESTED: real-device 33-minute locked playback, airplane-mode reload, headphones and lock-screen controls. Desktop results cannot establish these.

The seven Chromium checks cover screen navigation, two automatic chapter boundaries, seek/pause/resume after reload, verified downloads, offline page reload and playback, rejection of a missing download, and evidence export. The screenshot shows the expected missing-download error from the final negative test.

## Deployment scope

Only index.html, app.js, sw.js, manifest.json, synthetic audio, and the earlier local-test summaries are published. No private books, credentials, backend, account system or paid integration is added. Source was pushed to the prototype branch; main is unchanged. The earlier summaries on the website describe local testing, not this deployed verification; this directory is the deployed evidence.

Project ID: prj_7S8W7JejrPklcpDJy84s2xrYiIAP
Project root: prototypes/2026-12-11-playback
Framework: none. Install command: empty. Output: public.
Build command copies an explicit static-file allowlist into public; the local Node test server is not deployed. The project was deployed by API from the exact Git source revision. Automatic Git deployments were not configured.

Observability: this static experiment has no function runtime logs or monitoring integrations configured. Verification is HTTP checks and browser evidence, not continuous monitoring.
