# Experimental direct import and EPUB/TXT reader — 2027-01-01 UTC

## Scope and comparison

This branch (`codex/library-direct-import-epub-experiment`) starts from audited commit
`8c2459337cbb928c6cc9137c443d08ec36ced1e5` on
`codex/manycopies-source-2027-01-01`. That branch and the released prototype
are not changed. No merge or deployment was performed.

| Capability | Audited baseline | Experimental branch |
| --- | --- | --- |
| Official author PDF editions | 2 direct Add & read | Same 2 direct, unchanged originals |
| PLOS ONE article previously listed by Many Copies | External download + manual import | Direct from reviewed official PLOS PDF mirror; same exact bytes |
| Gutenberg Frankenstein EPUB | External file; cannot read | Direct verified public-domain edition + manual EPUB import, text only |
| Gutenberg Frankenstein TXT | External file; cannot read | Direct verified public-domain edition + manual UTF-8 import |
| OAPEN books | 39,162-item licensed snapshot search; external file | Same catalog and source fallback; still no verified OAPEN file download |
| Alternate editions on shelf hit | Local shelf only | Shelf first; explicit Find other free editions |
| Reader/import | PDF/Markdown | PDF/Markdown + EPUB/TXT originals, sections, bookmarks, backup |
| Catalog/book requests | Explicit, same-origin | Same; no automated requests to Many Copies |

Recommended for comparison: run the experimental branch in a separate browser
profile or on a different localhost port. It keeps the old PDF/Markdown reader
and adds three working direct imports without substantially increasing shell
size. EPUB is a conservative text-only reader; it does not render images,
embedded fonts, CSS, fixed-layout pages, interactive content or DRM. Keep
the audited branch if faithful EPUB layout or broad browser compatibility
matters. Do not restore a backup containing EPUB/TXT into the baseline:
its parser doesn't recognize those formats. Keep a private original backup
before switching versions.

## Verified exact source files

Actual anonymous official file requests returned HTTP 200, no account.
PLOS and the two Gutenberg files are the *same exact approved editions*
independently acquired from the source UI in the prior audit, not substitutes.
PLOS documents non-bulk printable PDF downloads and CC BY article reuse;
Gutenberg lists its PGLAF mirror for file retrieval and its license permits
free unmodified redistribution subject to its conditions. Source/license
links appear in discovery and reader. The complete original Gutenberg
license is included in each retained file; the required notice is displayed.
Noncommercial author-source licenses are unchanged.

| Item | Format | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Think Java 2e | PDF, 372 pages | 1,957,655 | b1fec11a9d39765bb23a73d94452e7c8caf50a165034543eb1efceba1fd8a68e |
| Engineering Math | PDF, 359 pages | 4,812,506 | bcd6f024de1a3cb624ead82a5f231f2e7b2e539fc1bc61ec5cbabb01c0c70695 |
| Jowsey et al., PLOS ONE e0330217 | PDF, 13 pages | 405,918 | c9534d54e5d16ae5ebe82304e33e7cee405e64d30d687344b2de12ee79885944 |
| Frankenstein, Gutenberg #84 | EPUB, 31 readable sections | 440,216 | b6e688812023020349c0ea0810d1932709c56ce8d34a53cc966922da445ddcd1 |
| Frankenstein, Gutenberg #84 | UTF-8 TXT | 448,885 | 2b97b7f8aad508649481d8dd4f6b54f9b965ddb3ba634e9151c815f537b49e42 |

Evidence and retrieval:
- [PLOS article and DOI](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0330217), [individual article PDF](https://journals.plos.org/plosone/article/file?id=10.1371/journal.pone.0330217&type=printable),
  [PLOS non-bulk API guide](https://api.plos.org/text-and-data-mining.html), [terms](https://plos.org/terms-of-use/).
- [Gutenberg ebook #84](https://www.gutenberg.org/ebooks/84), [official mirror list](https://www.gutenberg.org/MIRRORS.ALL),
  [EPUB](https://gutenberg.pglaf.org/cache/epub/84/pg84-images-3.epub),
  [TXT](https://gutenberg.pglaf.org/cache/epub/84/pg84.txt), [license](https://www.gutenberg.org/policy/license.html),
  [robot access policy](https://www.gutenberg.org/policy/robot_access.html).
- Author source evidence for Think Java and Engineering Math:
  [previous direct-download test receipt](2027-01-01-direct-download.md).
- A clean empty-cache run of `node scripts/approved-pdfs.js` obtained and
  validated all five files, no redirects; source updates that change any
  approved digest cause a fail-closed unavailable button until reviewed.
- OAPEN exact result link and catalog remain intact; earlier source check
  returned HTTP 500/misconfigured Anubis. No bypass, proxy or claim of OAPEN
  automatic transfer. The same catalog still returns no free match for
  Suzuki Raider J110.

## Implementation and privacy

- Same-origin approved file paths are digest-pinned; legacy internal
  `/approved-pdfs/` directory name is retained for compatibility. Build
  obtains only the five fixed official URLs and validates headers, lengths
  and SHA-256. No downloaded binaries are committed; failed builds do not
  advertise an unavailable file. Runtime fetches demand-only, no cookies,
  redirect rejection, stream cap, exact length, signature and SHA check.
  Parsing precedes atomic IndexedDB save; cancellation before save does not
  leave a partial book.
- The EPUB parser uses native ZIP decompression with compressed cap of
  20 MiB, total declared expansion 80 MiB, 4,000 entries, XML/XHTML max 5 MiB
  each, 1,500 spine entries, 8 million text characters and 100,000 blocks.
  It validates local and central ZIP records, paths, offsets, sizes, CRC,
  compression types, rejects encryption and unsafe XML/DTD/entity/PI, and
  uses only text from XHTML spine documents. It never inserts archive HTML
  in the app; scripts, links, images, styles, forms and remote resources are
  not loaded. TXT is strict UTF-8 <=5 MiB. Originals are retained unchanged.
  Older browsers without native deflate-raw receive an explicit error.
- CSP stays same-origin. User search and local books are not transmitted
  to a provider. External source links remain explicit. The shell service
  worker excludes entire catalog and approved-file directories.
- Compressed shell assets from built outputs (individual gzip, excludes
  service worker itself): 772,157 bytes baseline vs 776,921 experimental,
  +4,764 bytes (~0.62%). Main JS 25,734 to ~27,018 gzip bytes; new lazy
  EPUB/TXT parser is 3,470 gzip bytes, also cached for offline. No new
  dependency or initial book/catalog payload. Additional optional approved
  files total 1,295,019 bytes on the host, transferred only when requested.
  OAPEN catalog snapshot/chunking unchanged.

## Verification and reproduction

Build passed. 18 focused Node tests passed (ZIP safety, TXT strict UTF-8,
catalog/direct-download bounds and speech). Existing Chromium regression
checks passed including PDF/Markdown, local storage, original bytes,
offline reload, desktop/mobile-width UI, backup and simulated speech.
The unsupported-file test uses MOBI rather than now-supported TXT.

Browser tests exercise production output at an actual localhost preview
and Chromium 158.0.8127.0 at 390 x 844 CSS pixels. All five real direct
downloads verified HTTP response, no external request/pop-up/file picker,
private file storage, offline reload, byte-for-byte original export with
correct extension and offline reopen. EPUB reflow parser test yielded
31 sections and 437,362 readable text characters, with the original book
title/author and first letter verified. Malicious fixtures produced zero
network requests and no script execution. Cancellation left no book.
The new-format backup test imported EPUB and TXT via explicit alternative
edition search, saved bookmarks, exported backup, restored offline in a
fresh browser profile, then verified original hashes and section position.
Many Copies stays manual fallback, and the previous reviewed files
import successfully. Existing reader tests passed at 1366px and 390px
with no horizontal overflow or external requests.

Reproduce a build with `npm ci --ignore-scripts`, `npm run build`, and
`npm run preview -- --host 127.0.0.1 --port 4173 --strictPort`. From a
second terminal, set `LIBRARY_URL=http://127.0.0.1:4173` and run
`npm run test:browser`, with Playwright Chromium/Firefox installed.
For actual authorized Gutenberg/PLOS sample fixture tests set
`AUDIT_GUTENBERG_EPUB`, `AUDIT_GUTENBERG_TXT`, `AUDIT_MANYCOPIES_PDF`
and `DISCOVERY_VERIFIED_PDF` to their reviewed originals (see hashes).
The documented download script requires actual source access; network
failure or changed bytes leave that file unavailable.

Not verified: actual iOS/Safari or Firefox on this computer (Playwright
browser download blocked; Chromium was the available executable); real
device speech audio, background playback, production deployment, other
EPUB editions, illustrated/fixed-layout/DRM books, or OAPEN PDF availability.
