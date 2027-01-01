# Direct download and read inside Jehu's Library

2027-01-01 UTC · Isolated prototype, not deployed.

## Verified scope

The user can search for **Think Java** or **Engineering Math** in the shelf, select **Search free sources**, then click **Add & read** under **Download inside the app**. The single action downloads the verified original from the app's own origin, validates it, imports it into the existing private IndexedDB shelf and opens the reader. There is no external website, login, popup, or file picker. Each result shows exact approximate transfer size, page count, author, official source and license before selection.

Only these individually reviewed, immutable official editions are eligible today:

| Title | Publisher/author source and license | Bytes | Pages | SHA-256 |
| --- | --- | ---: | ---: | --- |
| Think Java, 2nd ed., Allen B. Downey & Chris Mayfield | [Canonical author repository and free PDF](https://github.com/ChrisMayfield/ThinkJava2/tree/012feca6a67950adacade05ce54ead64b362cf1b), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) | 1,957,655 | 372 | b1fec11a9d39765bb23a73d94452e7c8caf50a165034543eb1efceba1fd8a68e |
| Engineering Math, Nils Tilton | [Official author repository and free PDF](https://github.com/nilstilton/EngineeringMathBook/tree/d95d4535968c33d516181dee441e3fcd9ae71410), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) | 4,812,506 | 359 | bcd6f024de1a3cb624ead82a5f231f2e7b2e539fc1bc61ec5cbabb01c0c70695 |

These licenses explicitly permit unchanged noncommercial redistribution with attribution. The private prototype preserves the original bytes and shows source and license. Do not use this provider set commercially without separately resolving rights. GitHub source transfers returned anonymous HTTP 200, PDF signature, exact bytes and CORS `*`. Both original PDFs had no JavaScript in the file inspection. OAPEN's candidate file returned HTTP 500; OpenStax Chemistry exceeded the 50 MiB reader limit. Those are not direct-download options. No unrestricted archive search/download path has been added.

## Transport

The local browser's direct cross-origin test failed at the cloud proxy with `ERR_CERT_AUTHORITY_INVALID`; no certificate bypass or CSP relaxation was used. The approved path is the project's existing optional same-origin book-files design: the build fetches only those exact source URLs, refuses redirects, caps bytes, checks PDF signature, and verifies pinned SHA-256. Optional build outputs in ignored `public/approved-pdfs/` are copied into the app deployment, but no book binaries are committed or preloaded. The search only loads a tiny local availability manifest for matching approved editions. If a source fetch or verification fails, its button is unavailable.

The runtime fetches only the approved digest path from its own origin with credentials omitted, rejects changed size, non-PDF/oversized/truncated/modified bytes and redirects, checks explicit cancellation, then applies the existing 50 MiB/1,500-page PDF rules and verified page count. The user can cancel before the atomic shelf save. No arbitrary URL, server-side proxy or external query is used; CSP remains same-origin. Files are excluded from shell caching; the only reading copy is stored in the user's browser database.

## Evidence

- **PASSED**: real official-source anonymous downloads, exact file hashes and PDF metadata/page counts.
- **PASSED**: clean production build with both optional PDFs downloaded from their official pinned source URLs; no source files committed.
- **PASSED**: two independent production Chromium tests at mobile width. Each clicked **Add & read**, received the real HTTP 200 PDF from same origin, opened the reader, went offline and reloaded, exported the saved original, matched source byte count and SHA-256, and reopened offline. No popup, file picker, external request, or shell PDF cache occurred. No source PDF was intercepted or replaced in the successful tests.
- **PASSED**: cancellation test stopped a pending approved request and confirmed no new book after reload; the negative transfer guards rejected unapproved IDs, pre-aborted requests, HTML, wrong length, truncation, oversized payload and changed digest. All six focused unit checks and all five Chromium browser checks passed, including OAPEN and Many Copies/manual-import regression.
- **BLOCKED/UNTESTED**: direct browser cross-origin source transfer in this environment, arbitrary OAPEN remote files, unsupported formats, Firefox and physical iPhone. The latter two reviewed books are the only direct download options; other search results retain source and manual import.

Run `npm run build` to prepare/verify the two optional PDFs, `npm run approved-pdfs:refresh` to verify current cached copies or fetch missing ones, and `npm run preview` to test. No production deployment or merge has been made.
