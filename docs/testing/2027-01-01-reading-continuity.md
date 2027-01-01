# Reading continuity and private-release gate — 2027-01-01 UTC

Branch `codex/library-cloud-first-storage`, continuation of `0103ca556584c2a470c09d1ffb3bf177953f6ada`.
The original direct-import experiment and audited branch are unchanged. No
hosted Supabase schema, files, account, billing, deployment or production
branch changed.

## What the reader now saves

- Each book has its own section/page and passage index, progress and bookmarks.
  Navigating, tapping a passage, scrolling or read-aloud position changes save
  automatically. Return to the shelf and reopen without manually finding a
  page. The **Resume reading** action opens the most recently read book.
  Reloading an open reader restores that same book if the same account still
  has access. A signed-out account cannot restore somebody else's cloud reader.
- For PDF, page/passage resumes; the Original/Text preference is retained on
  that browser per book. Text size and color are device preferences. There is
  no separate PDF zoom or precise canvas-scroll offset control; those were not
  claimed or tested.
- New TXT/EPUB imports use parser layout 3, bounded at 200 blocks/80,000 UTF-16
  units per section and surrogate-safe splitting (#2, #3). The older layout
  1/2 algorithms are still available when reading/reparsing old originals,
  backups or legacy migrations. This protects existing section/block
  bookmarks. Old saved books deliberately retain old boundaries (including
  historical oversized sections or split characters) until a future explicit
  re-layout migration can map anchors safely.
- Cloud metadata changes enter an account-scoped IndexedDB **metadata-only**
  outbox before network delivery. No original or parsed passages are persisted
  by default. Explicit offline pins have their metadata separated from
  original bytes; saving a reading place does not rewrite the original.
  Superseded reading-only updates are compacted; bookmark changes retained.
  Pin metadata follows the most recently observed cloud winner even if there
  was no new local action. Pending changes are replayed on reconnect/reopen;
  a failed network write is retained and shown as pending rather than claiming
  it was synchronized. Clearing browser site data still clears unsent actions
  and offline copies.
- An atomic owner-checked SQL RPC serializes same-book reading updates by
  user-action timestamp and UUID. A newer action can move backward; **maximum
  page is not the rule**. Delayed retries/stale offline movement do not roll
  back a newer position. Opening an already saved resume point is not itself
  a new movement. Independent title/author and per-bookmark-key clocks avoid
  overwriting unrelated edits; tombstones reject stale resurrected bookmarks.
  A 5-minute future-clock cap fails closed. Devices should use automatic
  date/time; severe clock skew or persistent server rejection can leave outbox
  entries pending for review instead of discarding them. Real hosted
  transaction timing is not yet verified.
- #4 duplicate source transfer fix retained. #5 cloud deletion still disabled
  until an owner-scoped coordinated lifecycle can safely prevent an upload/
  delete race; explicit offline unpin does not delete the cloud original.
  #6 automatic multi-label classification is a post-release feature, not part
  of this patch.

## Evidence

- Real reviewed Gutenberg EPUB and synthetic archive tests: 9 checks passed,
  including 31 sections/437,362 readable characters, bounded dense/long
  sections, correct Unicode, exact legacy layout coordinate preservation and
  malicious XML with zero external reads.
- Focused Node suite 33/33 passed, including 12 adapter tests incl actual Supabase JS SDK on loopback,
  stale and duplicate writes, per-key bookmarks, owner switch and immutable
  file verification; 9 embedded PostgreSQL/PGlite semantics checks incl RLS,
  transaction/clock/tombstone rules. See [SQL receipt](2027-01-01-cloud-schema.md).
  These are not hosted Supabase verification.
- Fresh production app built with localhost SDK configuration, tested at
  Chromium 158 mobile-width 390x844. The real approved source transfer and
  local HTTP fixture confirm cloud upload, no device book persistence, no
  repeat source download, retry after quota/upload failures, two browser
  profiles resume same account, separate PDF/MD/TXT/EPUB bookmarked positions,
  offline pin/reload and unpin, owner isolation, stale offline progress cannot
  override newer online movement, independent offline bookmark merges, newer
  offline position syncs on reconnect; cloud original remains after unpin.
  Final integrated browser rounds also checked cold reload directly to reader,
  same-profile sign-out/account switch while another owner's pin remains,
  and an online-indicated stalled API opens the cached pinned reader within
  10 seconds (#7).
- Explicit local compatibility mode: prior 30 Chromium regressions and
  dedicated four-format continuity test. Exact saved PDF page and original
  view, per-book positions/passages/bookmarks, cold reader reload, shelf
  reopen and new tab in same browser profile. The 31-check historical+continuity
  suite passed; 15 additional local browser source/backup/parser checks passed,
  including old no-layout TXT bookmark index 205 retained after restore,
  all five authorized originals, and new layout backup round trip.
- Independent root-agent earlier 0103ca branch check: Linux WebKit 26.5 headless
  iPhone 15-size touch viewport verified real TXT save/read, pin and device
  byte checks; after both app and mock API servers stopped, cached shell reload,
  pinned TXT open and unpin passed. Complete old flow took ~79s during API retries.
  Playwright WebKit setOffline emulation had a tooling navigation error;
  these are not physical iOS 27 Safari results.
- Actual phone process termination, physical iOS/Safari, real hosted
  data/Storage/Auth/RLS, quota and concurrent hosted transactions remain
  unverified. No claim of production launch.

## Reproduction

Use the previous [cloud-first setup](2027-01-01-cloud-first.md). For the
actual mock UI, set `VITE_SUPABASE_URL=http://127.0.0.1:4202` and
`VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_local_test_only` in build and
preview, preview on 4201, then
`CLOUD_FIRST_E2E=1 LIBRARY_URL=http://127.0.0.1:4201 node --test tests/cloud-first.e2e.js`.
This local HTTP fixture is not a hosted project. For local continuity use
`VITE_LIBRARY_MODE=local` at build and preview on 4203, then
`CONTINUITY_LOCAL_E2E=1 LIBRARY_URL=http://127.0.0.1:4203 node --test tests/continuity-local.e2e.js`.
Use installed Playwright browser executables. Unit tests:
`node --test tests/cloud-storage.test.js tests/offline-actions.test.js tests/epub.test.js tests/direct-download.test.js tests/discovery.test.js tests/catalog.test.js tests/speech.test.js`.

## Private release checklist (target Jan 2 Manila)

1. **Required, not done:** obtain the owner's authorized isolated Supabase
   test project URL and publishable key; use an owner-controlled email/password
   account. Do not send a service-role/secret key, password or private file in
   chat, commit or client environment. Disable public signup/anonymous access
   for this intended single-owner installation. Ensure the free-tier limits
   fit the intended library; no paid fallback.
2. **Required, not done:** inspect existing schema/buckets and existing
   migrations. The latest [SQL draft](../architecture/2027-01-01-cloud-schema.sql)
   is a create-new schema for an unused isolated project; earlier draft was
   never applied by this agent. If a real project already has similarly named
   tables/resources, do not execute this draft over them; generate/review an
   incremental migration using Supabase CLI and check the existing data.
   Apply only after owner authorizes the isolated test project; verify
   Data API grants, private bucket and RLS, run database advisors.
3. **Required, not done:** real hosted smoke tests with synthetic public-domain
   books, two authorized test accounts and signed-out/anonymous negative checks.
   Verify exact bytes, unauthorized object/row refusal, same-digest ownership,
   conflict RPC writes, bookmark tombstone, offline pin/unpin, no device bytes
   by default, interrupted upload retry and repeat/no-op source transfer.
   Do not turn on cloud deletion or classification in this release.
4. **Required, not done:** build actual release with ignored environment
   `VITE_SUPABASE_URL=https://<project>.supabase.co` and
   `VITE_SUPABASE_PUBLISHABLE_KEY=<public key>`; set hosting CSP
   `connect-src 'self' https://<exact project>.supabase.co` (no wildcard).
   Preview on an explicitly authorized separate origin, independently verify
   actual service-worker shell cache excludes originals/catalog, owner sign-in,
   refresh and original read. User should test private iPhone Safari on the
   same release candidate with non-sensitive books, including app close/
   reopen, airplane-mode pinned reading, reconnect, exact page and bookmarks.
5. **Only after passing:** request explicit release/deployment approval.
   Retain old local branch and backup as rollback; do not overwrite existing
   user data. If actual project or iPhone gate is blocked, identify what is
   missing, do not call the cloud branch live; use the previously tested local
   release for reading only if the owner chooses that fallback.

No production migration, merge or deployment is authorized by this checklist.
