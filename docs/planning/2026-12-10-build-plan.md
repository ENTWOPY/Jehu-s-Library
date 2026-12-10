# Jehu's Library: first-version build plan
Created: 2026-12-10
Status: planning baseline; implementation and device validation have not started.
Repository: ENTWOPY/Jehu-s-Library

## Problem and destination
A private English library for technical and philosophy books: read comfortably, listen while occupied, and discuss passages without leaving the book. The owner values control, exportability, and personal usefulness, not commercialization. Normal use must not require turning on a PC.

The first release is usable when import, reading, background listening, optional offline audio, cross-device resume, and saved passage discussion work together. A playback experiment is an early milestone, not permission to drop the discussion feature.

## Confirmed scope
- One owner account; iPhone first, Android and tablet web access. Independent audio-only watch playback is a future extension.
- Single and batch PDF/Markdown import chosen by the user. Queue per-book conversion with progress, pause, cancellation, retry and duplicate detection. Batch import does not trigger narration.
- Text-based PDFs initially. Preserve originals; produce cleaned Markdown and structured passage/page mappings. Existing Markdown is accepted directly. Scans/OCR and difficult-layout improvements follow.
- Mark suspicious conversions Needs review; expose affected text, original, retry/correct/proceed actions. Heuristics cannot certify accuracy.
- English technical/philosophy narration: prefer natural voices; clear synthetic voices acceptable. Default to skipping footnotes/bibliographies and announcing detected code/equations/tables with “See the text.” Keep the material in the reader. Policy is configurable and detection needs testing.
- Cloud TTS generation on demand by chapter, using bounded internal segments as needed. Retain completed narration for reuse within a storage policy. No mandatory PC preparation and no full-library pre-generation.
- Stream prepared narration or explicitly download selected chapters/books. Only verified complete selections are Ready offline. Retry/resume interrupted downloads.
- Import legally usable DRM-free MP3/M4B recordings. Support source chapter metadata where present; otherwise provide seekable playback. No generic YouTube extraction, DRM bypass, public book distribution, or promise that public-domain text implies unrestricted recordings.
- Device/browser speech fallback labelled Read aloud on this device. Offline voice availability varies; background behavior is not promised and this is not a downloadable audiobook file.
- Save position locally and synchronize online. Other devices can only see the last synced position.
- Discussion button preloads the current reading passage and nearby context into an editable excerpt; highlighting is an alternate precise path. Context editing does not edit the book. Include adjacent-paragraph controls and a visible size boundary.
- During generated narration, map the current audio segment to text. During imported narration, the user manually navigates to/selects the passage; automatic alignment is deferred.
- Open questions and presets, initially one cloud connection. Keep conversations attached to passage snapshots, with reopen, follow-up, search and delete.
- Prefer subscription-backed discussion, then APIs, then local LLMs. See [connection architecture](../architecture/2026-12-08-ai-connections.md). Codex is a provisional first candidate, not yet account-tested.
- Providers and budget remain undecided. Compare costs before committing.

## User stories
1. As the owner, I can import one book or a batch without narrating everything.
2. I can inspect an imperfect conversion and keep reading the original.
3. I can read cleaned text comfortably on a phone and refer to its PDF source.
4. I can request narration from my phone, see preparation state, and listen once audio is ready.
5. I can lock the phone, change apps, or reconnect headphones without losing my place.
6. I can download a chosen selection and know whether it is complete before going offline.
7. I can switch devices and resume from the latest synced position, with conflicts made explicit.
8. I can import an existing authorized recording and use the same player.
9. I can ask about the current passage without dragging tiny selection handles.
10. I can review or change the context the model will receive.
11. I can reopen a prior answer rather than spend another model request.
12. I can choose to refresh an old answer or continue its conversation.
13. I can export my books, text, progress and discussions independently of provider availability.
14. I can see quota/connection failures without losing reading or existing audio playback.

## Saved discussions and answer reuse
Persist every completed answer with the question, exact context snapshot, book/text version, passage IDs, creation time, provider/model, prompt/preset version and relevant conversation context. Save streamed partial answers as incomplete, not reusable answers.

Proposed first-version behavior:
- Within a passage, list previous discussions before requesting inference. Search saved questions/answers by text; no extra LLM call is needed to browse history.
- An exact repeat is eligible for direct reuse only when the question (conservatively normalized), context, book version, prompt/preset version and conversation state match. For initial questions the state is empty; follow-ups must include prior turns. Do not strip meaningful punctuation or technical symbols.
- Label reused output Saved answer, with date/model and Open discussion / Ask again controls. Never present it as newly generated.
- Similar wording or overlapping passages yields suggested previous discussions, not automatic answer substitution. The user decides whether the answer fits. Semantic matching can be added later after measuring need.
- Changed source text, changed context, requested fresh/current information, incomplete/failed responses, or deleted discussions bypass automatic reuse. Age alone cannot prove correctness or relevance.
- Reuse is a convenience, not a factual guarantee. Historical answers remain visible with their original context and date. Refresh creates a new answer version instead of silently overwriting history.
- Reuse only within the owner's library. Deletion removes associated search/reuse entries and follows the documented backup-retention policy.
- Provider choice remains explicit. If an old answer used another model, show that and offer fresh generation with the currently selected connection.

## Proposed architecture, pending feasibility gates
Start as one deployable application/backend with clear modules and a durable job queue; do not introduce microservices or a vector database solely for future scale.
- Web/PWA reader, player, downloads and discussion UI.
- Private backend with owner authentication and provider-independent conversation APIs.
- Import/conversion worker and narration worker, with bounded concurrency, durable states, retries and cancellation.
- Relational database for metadata, jobs, passage IDs, versioned progress and discussions.
- Private object storage for originals, Markdown assets and audio. Audio does not belong in database rows.
- Optional isolated Codex runtime managed by the backend; default stdio transport, persistent protected credentials, no public raw agent endpoint or unnecessary tool access.
- Provider interfaces for TTS, discussion, storage and conversion. Keep file formats portable and store provider IDs separately from application IDs.

Suggested core records: Book, SourceAsset, TextVersion, Passage, ImportJob, NarrationJob, AudioAsset, AudioSegment, DeviceDownloadManifest, ProgressEvent, Discussion, ContextSnapshot, Message, ConnectionProfile.
Stable passage IDs are scoped to a text version; corrections create a version and preserve historical snapshots. A narration key includes text hash, narrator/model/version, voice and narration policy. Prevent duplicate generation with unique jobs/locks and reuse validated assets.
Generated segment audio includes duration and passage mapping. Word-by-word highlighting is not a first-version requirement.

## Reliability and ownership
- Progress writes locally during playback, at pause/seek and on lifecycle opportunities, with best-effort sync. Store revision/session/device data; detect divergent offline histories and offer a choice. Do not pick the furthest point automatically because rewinding is intentional.
- Persist pending sync changes across reloads. Local deletion can lose unsynced data; never promise otherwise.
- Verify download manifests against expected asset sizes/hashes before Ready offline. Check availability on reopen and show missing assets with repair actions. Browser eviction is recoverable when online, not preventable in all circumstances.
- Reconcile generation jobs after worker restart. Publish complete validated audio atomically; bound retries and report provider failures.
- Track generation characters/usage, storage and delivery. Apply concurrency and application-level generation caps before external limits; billing alerts alone are not spending caps.
- Provisional cleanup: least-recently-played unprotected generated audio can be removed near capacity. Preserve text/progress/discussions. Pause new generation if protected assets fill capacity. Imported original recordings are source assets, not regenerable cache: do not silently evict their sole stored copy.
- Private storage and authenticated media delivery; support seeking/range requests and URL renewal. Expired URLs must not break already downloaded playback.
- Treat book text as untrusted model input; separate it from instructions and constrain tool access.
- Export originals, Markdown, mappings, progress and discussion snapshots in documented formats. Back up database and source assets; verify restoration. No private content or credentials in the public GitHub repository.

## Delivery stages and dependencies
| Stage | Deliverable | Completion gate |
|---|---|---|
| 0: feasibility | Dated results for playback, TTS, conversion and discussion connection | Resolve blockers below before committing to architecture/provider |
| 1: library and reader | Private single/batch import, versioned conversion, review flow, mobile reading | Representative technical/philosophy books reviewed; failed jobs recover |
| 2: discussion | Context preview/edit/highlight, one provider, saved threads and answer reuse | Repeat question can reopen saved answer without a model call; stale/partial context not silently reused |
| 3: narration and player | On-demand generation, imported audio, device speech fallback | Generated audio maps to passages; playback survives tested background transitions |
| 4: offline and sync | Verified downloads, conflict-aware resume, recovery | Airplane-mode playback, cross-device resume and failure cases pass |
| 5: usable release | Integrated flows, usage limits, backup/export and restore | Owner completes acceptance checklist; remaining limitations documented |

Stage 0 contains small experiments, not polished application work. Stages 2 and 3 depend on stable text identities from Stage 1. Stage 4 depends on player/audio identity. Subscription login feasibility is checked before depending on it in Stage 2.

## Technical investigation tasks
- PLAYBACK: Real iPhone Safari and installed PWA, screen locked for at least 30 minutes spanning two segment/chapter boundaries, online and fully downloaded; seek controls, Bluetooth interruption, app switching and resume. Desktop automation cannot establish this. Repeat on Android for the declared support target. If boundaries fail, investigate longer prepared media units; if the web cannot meet the core requirement, document native playback implications before proceeding.
- TTS: Compare English voices on the same authorized technical/philosophy excerpts, including quotations, names, numbers and long paragraphs. Measure generation latency, billed input, voice consistency and internal segment joins. Verify quotas, retention/download rights and output formats. No signup or billing activation is implied by this plan.
- CONVERSION: Test several representative PDFs/Markdown examples, including columns, footnotes, formulas/code and one problematic/scanned input to verify explicit unsupported/review behavior. Compare text order, omissions, source mapping and false flags. Use user-supplied or public-domain examples; do not put private books in Git.
- DISCUSSION: Test Codex-managed sign-in, available models/allowance, English passage Q&A, follow-up context, cancellation, reconnection, renewal/restart and isolated tool behavior. If unsuitable, present an API fallback and its cost before switching.
- HOSTING: Measure memory/CPU for conversion and Codex runtime, choose process-capable deployment and private storage, then replace illustrative hosting estimates with a quote.

## First-release acceptance checklist
- Single and batch imports work; one corrupt book does not stop others; retries do not duplicate books or jobs.
- Original and cleaned text remain accessible; user corrections preserve old discussion context.
- First-time narration clearly shows preparation; replay does not regenerate unchanged audio.
- Complete offline downloads play in airplane mode; incomplete/missing assets never claim readiness.
- iPhone background test passes; Android results and supported browser versions are recorded.
- Switching devices resumes synced progress; conflicting offline changes are not silently destroyed.
- Discuss button/highlight both show the exact context before sending. Imported audio does not claim automatic passage alignment.
- Saved exact-answer reuse makes zero model requests; similar matches require selection; changed context/edition and incomplete responses are tested.
- Connection failure or exhausted allowance leaves reading and existing audio usable; no silent paid fallback.
- Export and restore recover books, progress and completed discussions.
- Costs and limits are visible; no production secret or source book appears in the repository.

Test at user-visible boundaries: import job API, playback UI on real devices, discussion service/provider mock call counts, and sync/export behavior. No existing application tests exist to reuse. Browser emulation supplements but cannot replace real locked-device tests.

## Deferred
Standalone smartwatch apps; OCR for scanned libraries; automatic alignment of imported audiobooks; whole-book retrieval; all-provider support; local models; voice conversations; word-level narration highlighting; public/multi-user libraries. Batch import is included, but arbitrary thousands-at-once throughput is not promised.

## Cost and commitment
See [cost scenarios](2026-12-10-cost-scenarios.md). These are estimates and published allowances, not a selected paid plan. The owner wants costs before setting a budget. No infrastructure, API billing or deployment is authorized by documenting these options.
