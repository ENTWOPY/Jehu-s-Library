# Many Copies source review

2027-01-01 UTC · Prototype branch, no production deployment.

## Scope

The Many Copies site is a volunteer archive containing both openly licensed and public-domain editions and works without verified redistribution permissions. The prototype now offers **Search free sources** only if a nonempty shelf query has no match. Selecting it reads a tiny local, dated catalog, with no outside HTTP request. Reviewed records show separate formats, source and independent rights evidence. The external Gutenberg-filtered search opens only after the user chooses its link, in a new tab with no referrer or opener. It sends only the selected search text (maximum 512 characters). Broader catalog results are not preapproved and must be checked individually.

The archive [statistics](https://manycopies.org/stats/) reported 3,894,320 book files/volumes, 1,927,214 files on servers, 147,192 Gutenberg files, 1,967,106 scan records (1,537 saved), and 9,415,933 paper records when checked. These counts are site-reported and not independently audited.

## Observed sample transfers

A separate anonymous browser session on 2027-01-01 retrieved these three files through ordinary human-visible download controls. No user books were used or committed. The Gutenberg catalog independently identifies the work; the paper's publisher explicitly states its CC BY license. SHA-256 records the retrieved bytes; this is not an independent upstream hash comparison.

| Edition | Format | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| [Gutenberg 84](https://www.gutenberg.org/ebooks/84) | TXT | 448885 | 2b97b7f8aad508649481d8dd4f6b54f9b965ddb3ba634e9151c815f537b49e42 |
| Gutenberg 84 | EPUB | 440216 | b6e688812023020349c0ea0810d1932709c56ce8d34a53cc966922da445ddcd1 |
| [Jowsey et al., PLOS ONE](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0330217), PMC12412986 | PDF | 405918 | c9534d54e5d16ae5ebe82304e33e7cee405e64d30d687344b2de12ee79885944 |

PDF was 13 pages and its title and DOI matched the publisher. The prototype continues to accept PDF and Markdown only; TXT and EPUB are shown as unsupported, not renamed. Download the verified PDF manually and use **Add downloaded file**, which opens the existing local file picker. No connector downloads files silently.

## Deferred

No documented public Many Copies API or permission for unattended bulk transfers was established. No scraping, torrent/swarm client, cross-origin fetch, new backend, hosting cost, storage schema change or automatic import has been added. The original [discovery architecture](../architecture/2026-12-28-discovery.md) still governs any future live provider integration: verify rights per edition and automation permissions, then use the approved same-origin handler with transfer limits and parser checks. The Project Gutenberg main site's [terms](https://www.gutenberg.org/policy/terms_of_use) prohibit automation against its primary web site and direct automated users toward its mirrors/catalogs. Manufacturer manual coverage is not verified; retain official manufacturer lookup as the preferred route.

## Test receipts

Environment: Linux, Node 24.24.0, locked dependencies installed with npm cache in a writable temporary directory. Production build passed. Official Playwright browser binaries were unavailable (download HTTP 403); the targeted browser test used isolated npm-provided Chromium instead, not a new project dependency.

- Round 1 (2027-01-01): **PASSED**, unit tests (2/2), and actual production shelf UI at 390px (1/1). Verified 3 filtered records, no outside requests while typing or opening the modal, format and rights labels, malicious query treated as text, exactly one explicitly requested popup navigation with fixed destination and no referrer/opener, manual file-picker import of a synthetic PDF, no external-search button on a shelf hit or Bookmarks, and no horizontal overflow. External navigation was intercepted for the privacy test; this check did not contact the archive.
- Round 2 (2027-01-01): **PASSED**, fresh Chromium profile (1/1), repeated the same workflow using the actual downloaded, rights-verified 405,918-byte CC BY PDF instead of the synthetic fixture. Imported title matched and the local shelf hit suppressed discovery. No file contents were added to Git.
- **BLOCKED**: Firefox/pinned Playwright browser install returned HTTP 403. Physical iPhone use, unattended archive access, and automatic download/import remain unverified.

Run the focused tests with `node --test tests/discovery.test.js` and, with a preview server running, `node --test tests/discovery.e2e.js`. The optional `DISCOVERY_VERIFIED_PDF` points to a private local copy of the independently approved PDF; never commit book files.

- Existing Chromium regression tests: **PASSED**, 35/35 checks including backup/restore, parser, storage, speech, and the new local-catalog tests. Chromium 158.0.8127.0 on Linux. Firefox was not included in this run.
