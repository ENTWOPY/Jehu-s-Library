# Unconfigured reader regression — 2027-01-01 UTC

User-reported actual iOS 27 preview: reader had worked before, but cloud preview
showed **Cloud library not configured. Set the Supabase URL and publishable key
before adding books.** User also found Vercel dashboard links difficult to map
to app versions. This receipt covers the reader defect; dashboard links are not
direct app URLs. Do not guess a deployment hostname.

## AI Hero + Pstack debugging workflow

Repository AI Hero/Matt Pocock skills `diagnosing-bugs`, `tdd` and associated
test guidance (source commit `de544d8daf3a6da0c6e55fee8b0c136bef0b1b8e`)
were read and followed. The approved Pstack upstream at
`b5c32a3cc6cf2cefbaf1e5c35b933d614635ad5f` was installed in workspace-local
test skill storage by an independent agent: eight reviewed text-only skills,
18 exact upstream Git blob matches; no executable/postinstall scripts or
global/local-user Codex configuration changes. Used bug-fix/TDD and
behavior-first verification guidance. One integration owner; independent
WebKit comparison was read-only. No app repo skill vendor changes.

## Red reproduction and root cause

Exact prior cloud-first commit `b1c280d256e70ef62a7e42811a5ac9f1f9f6046f`,
fresh production build with **no** VITE_SUPABASE_URL, publishable key or
library-mode override. Tap the first built-in sample in the actual browser.
Chromium mobile 390×844 regression failed before code changes:

```
✖ unconfigured cloud deployment can open built-in sample and turn pages
AssertionError [ERR_ASSERTION]: Observed reported Supabase error instead of reader
true !== false
```

Independent actual Playwright WebKit 26.5 (Linux WPE headless, iPhone-sized
touch viewport) reproduced the exact same modal. The older locally saved
prototype `932325550eccd9baad44b9050e674f7948f07e00` and unchanged local
experimental branch `13605b8f5e52e22abefa460c2db3ec6463d09605` both passed
the same sample open/reader/next/back flow. Source inspection confirms
`openSample → addBook → requireCloud` was introduced by the cloud facade:
the sample was incorrectly treated as a new cloud library addition. This
is a release blocker ([#8](https://github.com/ENTWOPY/Jehu-s-Library/issues/8)).
The evidence ruled out a general browser reader defect on the tested paths.

## Scoped fix

- Cloud-mode built-in samples parse and open without a cloud add or a local
  original save. Sample-only position/bookmark metadata stays in this tab's
  session storage and is clearly labeled. Reload restores a built-in sample
  in the same tab. The local-only branch behavior remains unchanged.
- Cloud writes (Add books, Add downloaded file, Restore from backup and
  migration) are visibly disabled when no usable authenticated cloud account
  exists. Existing local device books can still read and save their local
  progress. No silent fallback to saving new cloud book bytes on the device.
- A second focused red test found a reviewed official PDF had no read-only
  entry point without cloud setup. Now the existing verified edition result
  provides **Read sample** when cloud writes are unavailable. Only after the
  user taps, the same digest/size/page-verified official file is read in
  temporary browser memory. Sample metadata can resume in that tab; original
  book bytes are not saved locally or to cloud. The sample may need a download
  again on reload. This is **not** an offline pin or cloud save. The normal
  configured cloud Add & read remains unchanged. Unknown or unreviewed sources
  do not become downloadable.
- No changes to the original experimental branch, old released reader, live
  database or production deployment.

## Green verification

Default production build, absent cloud variables:
- Chromium 390×844: first two focused browser cases passed, including
  sample page/bookmark and cold reload, no saved book bytes, cloud Add disabled;
  actual 372-page Think Java reviewed PDF read-only preview, canvas render,
  return to shelf without saved book.
- Actual WPE WebKit 26.5, 390×844 mobile touch: same 2/2 cases passed.
- Legacy local fixture: Chromium and WebKit each passed opening an existing device-only book, paging, bookmark, cold reload and returning to shelf without cloud setup (third focused case, total 3/3 per engine).
- Configured cloud production build: complete official SDK localhost HTTP mock acceptance passed (all four formats, actual approved source, no default device book bytes, second profile continuity, explicit pin/unpin, offline metadata replay, owner isolation, quota and unavailable-cloud recovery). This is not a real hosted Supabase test.
- Focused Node regression suite 33/33 passed, including cloud adapter, source integrity, parser, metadata overlay and speech behavior.
- Independent baseline/experimental WebKit comparison: actual approved
  Think Java PDF in both versions extracted text, displayed nonwhite
  original canvas, next/previous, bookmarked and reopened after reload;
  EPUB Frankenstein in 13605 imported and read, page navigation/bookmark/
  reload passed. No uncaught page or console errors.
- Physical Safari iOS 27 device, audible text-to-speech voices or locked
  screen behavior are not verified by Linux WebKit. No evidence of a
  local PDF/EPUB reader regression in the tested paths. If actual phone
  still fails, collect the exact failing app URL/commit, format, and
  whether the reader is blank, page controls fail, or Read aloud has
  no sound. Do not speculate or change working speech code.
- Actual hosted Supabase remains unconfigured/unverified. A successful
  no-key demo is not evidence of a functioning cloud account or migration.

Reproduce without cloud configuration:
```sh
npm ci --ignore-scripts
npm run build
npm run preview -- --host 127.0.0.1 --port 4211 --strictPort
```
From another terminal (installed Chromium):
```sh
UNCONFIGURED_READER_E2E=1 LIBRARY_URL=http://127.0.0.1:4211 node --test tests/unconfigured-reader.e2e.js
```
Use `UNCONFIGURED_WEBKIT=1` for a WebKit run, and specify
`DISCOVERY_WEBKIT_EXECUTABLE` only when a test environment needs a known
working WPE launcher.

## Go/no-go

- **Go for private demo testing only** after the exact repaired commit is
  hosted and its owner-only direct app URL/access is confirmed. Choose a
  built-in sample, or search Think Java then choose **Read sample**. Cloud
  account is unnecessary for these read-only demos.
- **No-go for cloud release** until explicitly authorized real Supabase setup,
  migration/RLS/Auth/Storage acceptance and user's real iPhone test. See
  [private-release checklist](2027-01-01-reading-continuity.md).
- Existing local experimental app can be tested using prior exact deployment;
  no proven reason to change that branch. For user's native backup preload,
  that experimental local PDF/EPUB/TXT/Markdown build is required, not the
  earlier PDF/Markdown-only prototype.
