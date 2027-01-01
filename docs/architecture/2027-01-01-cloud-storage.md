# Private cloud library schema (experimental)

Created 2027-01-01 UTC. **Review draft; no hosted project was modified.** The checked remote browser-reader branches had no account, Supabase configuration, database migration, or book-upload service.

## Contract

| Resource | Contract |
|---|---|
| Metadata | `public.library_books`; composite key `(user_id, id)`, where owner is the authenticated UUID and ID is the lowercase SHA-256 digest of original file bytes. |
| Immutable metadata | `user_id,id,file_name,format,size,layout,added_at,warning,section_count,block_counts`. |
| Editable metadata | `title,author,last_read,progress,position,bookmarks`; dates are integer UTC epoch milliseconds (zero means never read). `updated_at` is a server-generated timestamp and cannot be client-written. |
| Original file | Private bucket `jehu-books`, object key exactly `<user UUID>/<SHA-256>`; PDFs up to 50 MiB, EPUBs up to 20 MiB, TXT/Markdown up to 5 MiB. Bucket maximum 50 MiB; narrower format limits also enforced on metadata and by the client. |
| Reading data | No parsed text or public URLs in metadata. Download bytes with the signed-in session, verify size and SHA-256, reparse locally using the existing safety limits and compare structure before reading. |

The SQL is [a reviewable migration draft](2027-01-01-cloud-schema.sql), not a CLI-generated migration. Never publish a service-role or secret key in the app. The owner must configure one approved account in Supabase Auth, disable public signup and anonymous sign-in, and use a publishable key plus that account's JWT. No account identity is hardcoded in source; authorization is per authenticated owner. This protects accounts from each other but is not an account allowlist; disabling signup is necessary for the intended single-owner installation.

Metadata RLS explicitly grants each required operation to an authenticated, nonanonymous owner. Column grants protect identity, original file metadata and server timestamps. A missing anonymous flag fails closed. Storage is private; owner path and digest shape are enforced by both operation-specific policies and a restrictive guard so unrelated permissive policies cannot widen access to this bucket. UPDATE on this bucket is denied, including rename/move and overwrite. This is not end-to-end encryption; trusted Supabase administrators and credentials with RLS bypass remain privileged. Do not log or publish file contents, signed URLs or tokens.

## Client operation and failure handling

1. Validate the file locally, calculate digest, and upload the immutable object (`upsert: false`). Use the canonical MIME type or application/octet-stream. An existing object can be reused only after authenticated byte/digest verification.
2. Insert validated metadata. A conflict is not permission to reassign a different file or overwrite progress. Fetch the existing owner row and reconcile explicitly. If upload succeeds but metadata write fails, preserve the known object and allow safe retry. No background uploading existing browser files without explicit permission.
3. Load metadata independently of book bytes; retrieve the original through authenticated Storage only when needed. No signed/public links or app-shell caching of private files. Verify digest and parse limits independently of cloud claims; Storage cannot itself prove that a key's hash matches its bytes or trust MIME labels.
4. **Cloud deletion is disabled in the app pending a safely coordinated protocol (issue #5).** The prototype adapter can delete the metadata row first, then its exact original via Storage API. Report an object-cleanup failure and permit retry; never manually delete `storage.objects` rows using SQL. Deletion and upload are separate APIs, so cross-service atomicity is not claimed. An interrupted upload or deletion can leave private orphan storage; reconcile explicitly, never automatically recreate a remotely deleted book.
5. Handle concurrent edit conflicts rather than silently assuming last writer wins; `updated_at` can be used as a conditional update token. Never overwrite newer cloud positions during local migration. Account deletion requires explicit Storage cleanup, because deleting an auth user or cascading metadata rows does not delete all object bytes.

## Before activation

- Review existing objects and permissions in an approved separate Supabase test project. This SQL deliberately fails on an existing table/bucket rather than taking over unknown objects. Do not run against production.
- Check CLI version and help first. For a new migration, use the installed CLI's migration generator; transfer the reviewed SQL into that generated migration, execute only in a local/disposable test project, run database tests/advisors and verify migration history. CLI is unavailable in the current execution environment.
- Verify Data API table exposure and grants; new project defaults differ. Auth signup and private bucket settings must be verified separately in the actual project.
- Confirm two synthetic signed-in accounts and signed-out/anonymous scenarios through the *real* Storage and Data APIs (create, read, update progress, cross-account rejection, delete, immutable conflict, cap enforcement, interruption/retry). Verify real private-file delivery never enters app-shell caches and account switching cannot leak local data. Confirm free-tier storage and egress limits before provisioning. Do not enable paid fallback.
- Do not deploy or activate the experimental cloud branch until the real API verification passes and the owner approves the deployment.

Current official references (checked 2027-01-01): [Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [private buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals), [bucket creation](https://supabase.com/docs/guides/storage/buckets/creating-buckets), [file limits](https://supabase.com/docs/guides/storage/uploads/file-limits), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [JWT fields](https://supabase.com/docs/guides/auth/jwt-fields), [Data API security](https://supabase.com/docs/guides/api/securing-your-api), [changelog](https://supabase.com/changelog.md).
