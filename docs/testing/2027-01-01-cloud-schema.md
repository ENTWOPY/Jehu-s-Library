# Cloud schema draft verification

Created/updated 2027-01-01 UTC. Experimental worktree, no deployment, no hosted project connection or data.

## Action ordering and conflict semantics

The review-only fresh-project SQL draft now includes an owner-bound, security-invoker
RPC named `jehu_library_update_book(p_user_id uuid, p_id text, p_patch jsonb,
p_action_at bigint, p_action_id uuid)`. It locks the current owner/digest row
with `FOR UPDATE`, compares action clocks, and returns the actual current row,
including for stale or duplicate requests. It accepts the original
user-action timestamp in milliseconds and a canonical UUID, not request arrival
time. Keep those values unchanged through retries and offline queues.

- Reading position and progress always form one atomic tuple; `last_read` is
  the action's timestamp. A newer user action may move backward in the book.
  Duplicate or late requests cannot overwrite a newer position.
- Title and author have independent clocks. An older title edit does not
  overwrite a newer title, and unrelated reading or author actions don't
  overwrite it either.
- Targeted bookmark add/remove operations have independent clocks per
  section/block. Unrelated device bookmarks survive a merge. A remove leaves
  a tombstone so an older offline add cannot resurrect it. Full bookmark
  snapshots are accepted only during initial book import; they are never
  blindly applied as updates.
- Equal timestamps use UUID lexical ordering as a deterministic tie-break.
  Same-device callers should allocate monotonic milliseconds at the moment
  of an action and persist the envelope before awaiting IO. Device clock
  skew remains an inherent limitation of action-time ordering. The server
  rejects timestamps more than five minutes in its future; devices should
  use synchronized clocks. There is no automatic conversion to request time.
- The trigger protects strictly monotone clocks, rejects equal-clock content
  changes and discarded bookmark history, and derives active bookmarks from
  the key state. RPC no-ops leave the server-controlled `updated_at` unchanged;
  successful mutations advance it. Maximum 500 active bookmarks and 10,000
  key history entries (2 MiB state cap); the API fails closed rather than
  evicting deletion clocks and resurrecting old entries.
- New EPUB/TXT editions use layout 3; NULL and 1/2 legacy values are accepted
  and interpreted by the reader without changing saved offsets. The server
  retains immutable format/layout/structural metadata. PDF uses NULL and
  Markdown uses 1/2.
- The RPC's explicit expected owner must match `auth.uid()`, guarding against
  account switches between browser checks and SDK token capture. RLS still
  applies; no service key or security-definer bypass.

**Cloud deletion remains disabled in the app.** SQL owner deletion permission
is separately tested, but metadata plus Storage bytes cannot participate in
one atomic transaction through these APIs. A future deletion protocol needs
a durable lifecycle/tombstone and serialized reuse of a digest; until then
the adapter refuses destructive cloud deletion and offline unpin is separate.

The draft is for a *new, isolated* project. If an earlier draft has already
been applied anywhere, do not rerun this create-table script there. Generate
and review a separate additive migration that backfills reading and bookmark
clocks from existing metadata and updates grants/triggers/RPC atomically.

## Isolated PostgreSQL semantics

PGlite 0.3.15 (embedded PostgreSQL/WASM), Node.js 24.24.0. Installed into separate scratch directory, not an application dependency. The harness supplies minimal synthetic auth and Storage metadata schemas, roles, JWT claims, two owners, an anonymous account, and a deliberately conflicting broad Storage policy. Database is created in memory and discarded.

Reproduce with `npm install --ignore-scripts --no-audit --no-package-lock --prefix /tmp/jehu-sql-check @electric-sql/pglite@0.3.15` (independent scratch package), then from the repository root:

```sh
PGLITE_MODULE=/tmp/jehu-sql-check/node_modules/@electric-sql/pglite/dist/index.js node docs/testing/2027-01-01-cloud-schema-check.mjs
```

Observed output:

```
PASS draft compiles; bucket private and capped
PASS owner can insert metadata and immutable object
PASS atomic action uses user timestamp, not maximum page or request arrival
PASS independent metadata clocks and per-key bookmark tombstones
PASS direct writes cannot bypass clock/order, shape or ownership guards
PASS malformed metadata and paths are refused
PASS second owner isolated for every operation even under broader storage policy
PASS anonymous sign-in, missing claim and signed-out access fail closed
PASS owner deletion does not touch another owner; restrictive policy leaves other bucket alone
9 isolated SQL checks passed. Real Supabase integration remains untested.
```

**PASSED:** SQL compiles and executes in embedded PostgreSQL, metadata checks and owner-specific row policies enforce the listed synthetic cases.

**BLOCKED/UNTESTED:** Actual Supabase service/API, real JWT issuance, Storage bytes and MIME/size restrictions, account cleanup, hosted migration history, advisors, and deployment. Supabase CLI, psql and Docker were unavailable. Public official documentation was consulted; no production/project connection was attempted. PGlite stubs do not validate the Supabase Storage service or replace a real integration check. The harness verifies ordering for delayed/replayed actions serially and row-lock syntax/behavior on embedded PostgreSQL; simultaneous transactions across actual hosted connections remain untested. Adapter tests exercise the official Supabase SDK against loopback HTTP routes, including the action RPC and account switch guard.

Official references checked: [Supabase RPC](https://supabase.com/docs/reference/javascript/rpc), [database functions](https://supabase.com/docs/guides/database/functions), [PostgreSQL row locking](https://www.postgresql.org/docs/current/explicit-locking.html).
