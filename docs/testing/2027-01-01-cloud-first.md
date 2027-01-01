# Cloud-first storage experiment — 2027-01-01 UTC

**Isolated branch:** `codex/library-cloud-first-storage` from
`13605b8f5e52e22abefa460c2db3ec6463d09605`. The experimental direct-import
and audited baseline branches remain unchanged. No deployment, production
database, user account, billing change or real hosted migration was performed.

**Updated continuation:** [Reading continuity and private-release checklist](2027-01-01-reading-continuity.md) supersedes the offline-progress limitation described in this historical receipt.

## User-facing flow and scope

- Sign in with the owner's pre-existing email/password account. No signup UI.
  New approved direct imports and manually supplied books require a connected
  cloud account. Without configuration/sign-in, no silent local import occurs.
- Originals are immutable private Storage objects at
  `jehu-books/<authenticated UUID>/<SHA256>`, not large Postgres byte rows.
  Postgres stores the owner-specific metadata, positions/bookmarks, format and
  size, never parsed passages. Original bytes pass through temporary browser
  memory and are uploaded; this version still uses the device's network
  (download + upload on first import), not a server-side ingestion worker.
- After an import, the same verified in-memory bytes open the reader without
  requesting the copy again. Repeated discovery shows **Read saved copy**;
  the existing digest is checked before source transfer (issue #4). The
  existing cloud copy is read from private Storage; no redundant source
  download or upload. Concurrent first imports may both transfer before the
  unique metadata key/digest resolves the race.
- **Save for offline** explicitly pins original bytes, parsed sections and
  reading metadata in a separate account-scoped IndexedDB. **Remove offline
  copy** removes the pin without deleting cloud. The normal cloud import/read
  does not write book bytes or parsed text to IndexedDB/app-shell caches.
  Offline pins are not encrypted independently of the browser/device profile.
  Sign-out hides the owner's pinned shelf; it does not erase the offline files.
  Clear the browser data or unpin before sharing a device. Offline use assumes
  the previously authenticated browser profile; session expiry and actual
  iPhone behavior require real-service/device verification.
- Existing legacy local books are preserved, labeled local; **Copy to cloud
  library** explicitly migrates a selected book without deleting its original.
  Where both copies exist, **Remove old local copy** verifies cloud bytes
  before deletion of the redundant legacy original. There is no background
  upload/migration.
- Cloud reading progress/bookmarks persist on the connected shelf. Offline
  pin progress stays on the device while disconnected. Conflict-safe offline
  reading-progress synchronization is deferred; reconnecting may show the
  existing cloud reading position. Ordinary backup/export explicitly produces
  a device file.
- Cloud delete is disabled because Storage + database cannot safely coordinate
  simultaneous deletion and re-import yet ([issue #5](https://github.com/ENTWOPY/Jehu-s-Library/issues/5)).
  OAPEN source transfers remain blocked upstream, Many Copies only offers
  reviewed manual fallbacks, and EPUB text-only limitations remain.

## Configure and try locally

A real project **must be explicitly authorized**; first use an isolated test
project, not an existing production database. See
[private schema contract](../architecture/2027-01-01-cloud-storage.md) and
[reviewable SQL draft](../architecture/2027-01-01-cloud-schema.sql).
Use the official Supabase dashboard/CLI to create the owner account, disable
public signup and anonymous sign-in, apply a reviewed migration in that isolated
project and run owner/other-user/unauthenticated API tests. Never put passwords,
secret keys or a service role key in the repo or frontend.

For local preview configure ignored `.env.local`:
```
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLIC_PUBLISHABLE_KEY
```
```sh
npm ci --ignore-scripts
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```
Vite preview appends only the configured exact project origin to CSP. Before
an approved hosting deployment, update `vercel.json`'s `connect-src` policy
to the exact same HTTPS project origin (never a wildcard), configure the
build's public env variables, and repeat real-service integration tests.
Do not change production headers without authorization. Use a distinct
preview origin/browser profile from the existing app. To explicitly run
the local-only compatibility mode for historical regression tests set
`VITE_LIBRARY_MODE=local` for both build and preview (no Supabase required;
new cloud behavior is not exercised in this mode).

### Local mock test

The actual browser uses the pinned official Supabase JS SDK with a local
HTTP protocol fixture, not a real Supabase project. Start preview with the
same synthetic config for build and preview:
```sh
VITE_SUPABASE_URL=http://127.0.0.1:4202 VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_local_test_only npm run build
VITE_SUPABASE_URL=http://127.0.0.1:4202 VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_local_test_only npm run preview -- --host 127.0.0.1 --port 4201 --strictPort
```
From another terminal (Playwright Chromium installed):
```sh
CLOUD_FIRST_E2E=1 LIBRARY_URL=http://127.0.0.1:4201 node --test tests/cloud-first.e2e.js
node --test tests/cloud-storage.test.js tests/epub.test.js tests/direct-download.test.js tests/discovery.test.js tests/catalog.test.js tests/speech.test.js
```
Local fixture's fake JWTs and credentials are strictly synthetic, never use
them in a real project. It enforces owner checks in memory for browser
interaction tests; its responses do not prove actual hosted Supabase RLS.

## Verification status

- PASSED: 26 focused Node tests, including 8 cloud adapter tests (official
  SDK localhost HTTP, failed upload/metadata retry, exact digest, dedupe,
  owner mismatch and corrupted retrieval rejection, progress and config).
- PASSED: 7 embedded PostgreSQL/PGlite SQL policy checks in two rounds
  ([schema receipt](2027-01-01-cloud-schema.md)); no real hosted migration.
- PASSED: production UI/SDK local mock browser test at 390x844:
  Sign in, real reviewed Gutenberg TXT source transfer, immutable object
  store writes, one owner metadata row, no persisted default device bytes,
  no redundant source request/upload for saved edition, second browser
  opens same original, explicit offline pin, offline reload/read, unpin
  retains cloud original, second account cannot see or retrieve owner's book. Injected cloud upload quota and offline pin quota fail without partial records; retry succeeds. Synthetic legacy local book stays local until explicit migration, then cloud-verified cleanup removes only old device copy. Three production mock browser runs passed after fixing mobile status visibility.
- PASSED: historical local compatibility regression suite 30/30 Chromium checks, including 390px and 1366px layouts, PDF/Markdown, private local storage, backups, offline shell, simulated speech.
- Main JS gzip ~90.7 KB vs prior ~27.3 KB (official Supabase SDK addition, ~63.4 KB); no new book bytes at startup, no catalog or originals in app-shell cache.
- BLOCKED: actual Supabase service/Auth/Storage, real project configuration,
  hosted RLS, physical device/browser, hosted CSP, deployment and
  concurrent multi-device ingress/deletion. Connector needs reauthentication;
  Docker, Supabase CLI and psql not available. No claim that the live service
  is ready. Validate free tier storage/egress and actual browser limits
  before activation; no paid fallback.
