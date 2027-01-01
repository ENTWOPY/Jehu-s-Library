# Searchable OAPEN catalog

2027-01-01 UTC · Isolated prototype only.

## What the user can do

Type any title, author, ISBN or DOI in the local shelf. With no local match, click **Search free sources**. The app searches a dated OAPEN snapshot locally using only a few compressed metadata chunks from its own origin. It does not transmit the exact search to a third-party provider. Results show full-book open-access PDF records, license, source details and **Open free PDF**. Download the original in that external tab and click **Add downloaded file** to import through the existing PDF/Markdown validation. Many Copies reviewed entries remain available. There is no automatic external navigation or download, login, advertising integration, generic web search or peer/swarm support.

## Source and coverage

[OAPEN's official KBART book-only metadata feed](https://memo.oapen.org/file/oapen/OAPENLibrary_KBART_books.tsv) is documented in its [metadata guide](https://oapen.org/librarians/metadata) and offered under CC0. Its 17,606,020-byte download worked without credentials. The 2027-01-01 index contains **39,162** deduplicated monographs with free/fulltext status, a recognized Creative Commons license and a PDF link on the OAPEN host matching the record's handle. Unknown rights, embargoes, chapter-only records, missing PDFs, malformed rows and unexpected URLs are excluded. The corpus is not the entire universe of books; titles lacking a legally available edition may return no results.

The [OAPEN website](https://oapen.org/oapen/about-us) describes its library as free to use without registration. For one real result, [The Essence of Software Engineering](https://link.springer.com/book/10.1007/978-3-319-73897-0), the identified publisher independently confirms the whole book is open access. The OAPEN file transfer timed out in the test shell and its REST search returned HTTP 403. Per-edition catalog rights and fulltext metadata are not proof every PDF transfer succeeds. **Automatic in-app OAPEN file retrieval is not enabled.** Existing manual file import preserves the 50 MiB/1,500-page PDF limits.

## Real snapshot queries

| In-app query | Catalog matches | Compressed bytes transferred by local search |
| --- | ---: | ---: |
| The Essence of Software Engineering | 1 | 161,077 |
| metallurgy | 2 | 16,352 |
| medicine | 119 (first 30 shown) | 127,542 |
| digital business models | 4 | 57,531 |
| Suzuki Raider J110 | 0 | 28,354 |

Metallurgy results include Bronze Age Metallurgy and The Rise of Metallurgy in Eurasia; this catalog does not supply an exact Suzuki Raider J110 manual. No different model is treated as a match. Searches require at least two letters/digits and return up to 30 results. Matching is on title/author/ISBN/DOI, not full book text.

The complete generated index contains 9,695,353 compressed bytes (11 MiB on disk), split between 256 term indexes and 1,224 small metadata groups, not loaded at startup. Typical index shard is 11,531 bytes; median metadata group is 3,882 bytes. The largest term shard is 527,396 bytes. No catalog or books enter the offline shell cache.

## Verification

- **PASSED**: production build and four catalog/discovery unit tests. Real dated feed successfully generated 39,162 qualifying entries. A separate `npm run catalog:refresh` run downloaded and indexed the official feed directly, without local-file override, yielding the same 39,162 records. Unit tests reject chapter/partial/embargoed/unknown-license/foreign-handle records and hostile destinations.
- **PASSED**: production Chromium UI, actual generated index, 390px width. Exact software engineering search found the real OAPEN result; exact J110 query showed no matches. No provider requests occurred while typing or searching; only fixed same-origin catalog paths were requested. No catalog data appeared in shell cache; no horizontal page overflow.
- **PASSED**: existing reviewed Many Copies shelf and privacy regression including manual PDF import and unsupported format labels.
- **BLOCKED/UNTESTED**: OAPEN automatic PDF retrieval (timeout), Firefox/pinned Playwright browser download unavailable in earlier run, physical iPhone. The OAPEN direct file link is a user-initiated source-page handoff, not a verified automatic import.

## Updating

On a clean build, `npm run build` creates a snapshot from the official feed if one isn't already present. To refresh, run `npm run catalog:refresh`, then `npm run build`. Generated metadata sits in ignored `public/catalog/` (not Git); no book binaries are committed. For an offline development build, set `OAPEN_CATALOG_TSV` to a separately downloaded copy of the documented KBART feed before the first build. A refresh failure preserves the existing snapshot if present; an absent catalog reports unavailable rather than claiming no match. The reader and manual imports remain usable. No scheduled crawling, billing or production deployment has been activated.
