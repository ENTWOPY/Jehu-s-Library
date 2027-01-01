# Download source audit

2027-01-01 UTC · Fresh checkout of feature revision `174cc95bc75520538db72026078467b69aa5de27` · Production preview, Chromium at mobile width. No production deployment or merge.

## Result by configured source

| Source / result | Actual source/file result | Current in-app result |
| --- | --- | --- |
| Official author repository: Think Java, 2nd ed. | Reviewed CC BY-NC-SA 4.0 PDF, 1,957,655 bytes, 372 pages; approved same-origin file verified on build. | **PASS — Add & read.** One click imports the exact PDF; offline reload, original export/hash and reopen passed. |
| Official author repository: Engineering Math | Reviewed CC BY-NC-SA 4.0 PDF, 4,812,506 bytes, 359 pages; approved same-origin file verified on build. | **PASS — Add & read.** Same single-click and offline checks passed independently. |
| OAPEN academic catalog | Catalog search works; The Essence of Software Engineering returned the expected full-book record, license, exact edition page and PDF URL. The OAPEN source browser returned HTTP 500 from its Anubis verifier (site identified a misconfiguration). Prior anonymous direct PDF test also returned HTTP 500. No successful file retrieval claimed in this run. | **BLOCKED for tested source PDF.** Open free PDF is an external link, not an Add & read action. Manual import/offline for an OAPEN file could not be tested without a retrieved file. The catalog itself works. |
| Many Copies / PubMed Central reviewed PDF | The exact configured DOI search opened the verified CC BY article and its visible Download PDF button delivered 405,918 bytes (13 pages), matching the previously reviewed SHA-256. | **PASS — manual PDF import.** Open source is an external link; after file download the actual Add downloaded file button imported it, read it, and exported byte-identical original after offline reload. Reopening offline passed. It is not a one-click app download. |
| Many Copies / Project Gutenberg reviewed TXT | Exact filtered catalog returned public-domain Frankenstein #84, TXT 448,885 bytes. Its Download TXT button delivered the reviewed file, matching SHA-256. | **NOT SUPPORTED — reader format.** External download works; Add downloaded file correctly rejects TXT, with no book saved. UI explains this before opening the source. |
| Many Copies / Project Gutenberg reviewed EPUB | Same filtered catalog, Frankenstein #84 EPUB 440,216 bytes. Its Download EPUB button delivered the reviewed file, matching SHA-256. | **NOT SUPPORTED — reader format.** External download works; Add downloaded file correctly rejects EPUB, with no book saved. UI explains this before opening the source. |
| General Gutenberg search fallback | Search opens Many Copies with the Gutenberg source filter and submitted query. Actual Frankenstein source results were confirmed. | **External search only.** Not a general direct download/import connector. Other records require independent rights/format review. |

Other Many Copies collections, unrestricted shadow-library books, arbitrary URLs, torrents or swarms are not configured download sources. Official manufacturer-manual sites discussed in project research have not been integrated into this feature. No unsupported or unauthorized work was downloaded to test them.

## Actual source file evidence

The source test used visible download controls in a cloud browser. Original public-domain/CC-licensed samples were not added to Git.

- Many Copies / PubMed Central, [Jowsey et al.](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0330217), PMC12412986, CC BY: `c9534d54e5d16ae5ebe82304e33e7cee405e64d30d687344b2de12ee79885944`.
- Gutenberg [Frankenstein #84](https://www.gutenberg.org/ebooks/84), TXT: `2b97b7f8aad508649481d8dd4f6b54f9b965ddb3ba634e9151c815f537b49e42`.
- Gutenberg Frankenstein #84, EPUB: `b6e688812023020349c0ea0810d1932709c56ce8d34a53cc966922da445ddcd1`.

OAPEN blocked opening the source edition via a site-served verifier error: “Internal Server Error: administrator has misconfigured Anubis.” The browser saw HTTP 500. No security challenge was bypassed; this is a tested-environment limitation, not proof every user or every catalog file fails.

## Reader verification

- **PASS**: fresh checkout production build, 7/7 Chromium end-to-end checks.
- **PASS**: real OAPEN catalog, no-match J110 case, no shell caching of catalog or book files.
- **PASS**: both direct approved books fetched, imported, opened and reopened offline; exact exported hashes matched. Cancelled pending download left no partial book.
- **PASS**: actual Many Copies/PubMed Central source PDF imported using the real manual file-picker path and reopened offline; export matched original hash and length.
- **PASS**: actual Gutenberg TXT/EPUB files rejected rather than mislabelled or added. Supported reader formats remain PDF and Markdown.
- **PASS**: source labels, links, privacy and explicit navigation audit.
- **UNVERIFIED**: general OAPEN transfer; Firefox and physical iPhone. The app performs no arbitrary or background external file downloads.

Run the existing direct and discovery tests and `node --test tests/sources-audit.e2e.js` against a production preview. To retest the real manual source files, provide the downloaded approved originals in environment variables `AUDIT_MANYCOPIES_PDF`, `AUDIT_GUTENBERG_TXT`, and `AUDIT_GUTENBERG_EPUB`. The optional test requires the exact documented hashes and skips rather than simulating a source download if the files are absent.

Audit added tests and this receipt only; no application runtime behavior changed.
