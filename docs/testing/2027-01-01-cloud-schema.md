# Cloud schema draft verification

Created 2027-01-01 UTC. Experimental worktree, no deployment, no hosted project connection or data.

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
PASS owner can update reading data; identity/updated_at immutable
PASS malformed metadata and paths are refused
PASS second owner isolated for every operation even under broader storage policy
PASS anonymous sign-in, missing claim and signed-out access fail closed
PASS owner deletion does not touch another owner; restrictive policy leaves other bucket alone
7 isolated SQL checks passed. Real Supabase integration remains untested.
```

**PASSED:** SQL compiles and executes in embedded PostgreSQL, metadata checks and owner-specific row policies enforce the listed synthetic cases.

**BLOCKED/UNTESTED:** Actual Supabase service/API, real JWT issuance, Storage bytes and MIME/size restrictions, account cleanup, hosted migration history, advisors, and deployment. Supabase CLI, psql and Docker were unavailable. Public official documentation was consulted; no production/project connection was attempted. PGlite stubs do not validate the Supabase Storage service or replace a real integration check.
