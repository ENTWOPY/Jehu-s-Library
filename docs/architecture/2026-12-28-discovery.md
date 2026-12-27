# Finding and importing books

2026-12-28 · Proposed design for prototype/browser-reader at 4121181

## What the reader already does

[The shelf](../../src/main.js) searches local records. [The importer](../../src/books.js) accepts Markdown up to 5 MiB and PDFs up to 50 MiB and 1,500 pages. [Storage](../../src/storage.js) identifies identical originals by SHA-256 and writes the shelf record and contents in one transaction. [The site policy](../../vercel.json) limits connections to the app origin. [The offline worker](../../scripts/offline.js) caches the app shell only.

## Proposed path

1. Search the shelf first. Offer **Search free sources** on a miss. This keeps unfinished queries private. For an automatic mode, ask once before sending submitted searches externally and provide an off switch.
2. Start with a small, dated catalog of approved editions served from the app origin. Searching that catalog needs no network disclosure. Bundle only files with documented redistribution permission. Place optional book files outside the shell asset list so installing the app never downloads the whole catalog.
3. For live coverage, use a same-origin search endpoint with one connector per approved catalog. Send only the submitted query and chosen filters. Separate timeouts from empty results, discard stale responses, and show results from working providers. Avoid storing searches or passing private shelf data to providers.
4. Return source ID, stable edition ID, title, authors, language, format, size if known, source page, rights evidence and allowed action. Rank exact ISBN or manual model first, then title and author, preferred language and full readable editions. Show the edition before download. A catalog hit alone cannot authorize an import.
5. Show **Add and read** only for verified full files in supported formats. Otherwise offer **Open source** with a reason, including preview only, login required, unsupported EPUB, uncertain permission or size limit. Keep manual import available. EPUB needs a separate parser, navigation and backup tests.
6. For a live download, pass an edition ID to a same-origin handler that resolves only previously approved destinations. Reject arbitrary URLs, private addresses and unapproved redirects. Enforce deadlines, request quotas and streamed byte limits even without a declared size. Check hosting transfer limits and costs per provider before enabling this path. Never forward user credentials or keep a permanent server copy. Use no-store responses.
7. Turn the completed bytes into a named File. Route it through validateFile, parseBook and addBook. Reject HTML responses, mismatched files and truncated transfers. Render catalog labels as plain text. Reopen an exact duplicate at its saved position. Keep different editions distinct. Report success only after the transaction completes. Cancel before saving on interruption.

## Release checks

These are acceptance criteria. A simulated response tests the interface only.

| Exercise | Evidence required |
| --- | --- |
| Local hit or private typing | Browser trace shows no external query or download. |
| Missing title and two editions | Correct language and edition are selectable. A delayed earlier search cannot replace the latest results. |
| One provider fails | Show which source failed while preserving other results and retry. |
| Real anonymous download | Record date, provider, public edition URL, rights basis, HTTP status, format, byte count and digest comparison. Test in a fresh browser profile without credentials. |
| Download interrupted, oversized, HTML or wrong type | No new shelf entry. Existing books and progress survive. |
| Duplicate and new edition | Repeating the import preserves position and bookmarks. A different file can coexist. |
| Offline and backup | Disconnect, reload and open the book. Restore into another profile and compare bytes and progress. Verify no book URLs entered the shell cache. |
| Phone and speech | Verify narrow viewport and keyboard access. Separately check actual offline speech on a physical phone. |
| Security and cost | Confirm only approved destinations are reachable. Verify no secrets or book contents appear in logs and downloads stop at configured quotas. |

Enable providers individually after checking their actual download path. Retain the source-page fallback when a provider changes its terms or delivery method.
