# Book and manual sources

2026-12-28 · Public source review for Jehu’s Library

**Start with the three verified Markdown files below.** No provider has passed an automatic download and import test yet. These are public catalog and file observations. An accessible page alone does not establish permission to automate, transfer size or cross-site browser access.

| Source | Evidence inspected | Proposed action |
| --- | --- | --- |
| [OpenStax](https://openstax.org/student-hub) | Public student guide offers free PDF access. Indexed PDF extracts showed the title pages of [Chemistry](https://assets.openstax.org/oscms-prodcms/media/documents/Chemistry-LR.pdf) and [Introduction to Computer Science](https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_To_Computer_Science_-_WEB.pdf). | Check each edition's license, size, page count and actual download response before offering direct import. |
| [Directory of Open Access Books](https://doabooks.org/en/librarians/doab-metadata) | The directory publishes metadata feeds and API access for scholarly books. | Search by title, author and ISBN. Verify full text at the publisher separately. |
| [Open Book Publishers](https://www.openbookpublishers.com/books/10.11647/obp.0328) | Public edition record for Greening Europe. | Open the edition page and check format availability. |
| [Open Education Network](https://manifold.open.umn.edu/projects/introductory-solid-mechanics) | Public Introductory Solid Mechanics page. | Link to the engineering textbook. File retrieval remains unverified. |
| [Project Gutenberg](https://www.gutenberg.org/ebooks/1342) | Pride and Prejudice catalog entry and [access terms](https://www.gutenberg.org/policy/terms_of_use). | Offer the catalog page. Use approved mirrors for automation and check territory and format. |
| [Honda Philippines](https://www.hondaph.com/owner-manual) and [Yamaha Philippines](https://aftersales.yamaha-motor.com.ph/) | Public motorcycle support pages. | Match region, model and year. Use the official viewer until each download path is tested. |
| [Samsung Philippines](https://www.samsung.com/ph/support/user-manuals-and-guide/) | Public Manuals & Downloads lookup. | Match exact model code and language before opening the source. |

## Independent reader test

2026-12-28 · Windows Chromium 148 · Reader 16d9ae8 · Local build with [cached dependencies](2026-12-28-round-1.md).

I retrieved these files through GitHub and matched their Git blob IDs locally before using the real reader's file input. Each original includes Karl Seguin's attribution and noncommercial license. No book files were committed.

| Source | Git blob verified |
| --- | --- |
| [go.md](https://github.com/karlseguin/the-little-go-book/blob/master/en/go.md) | `439b7fba74fad137665e8a0d753f706c5f83f129` |
| [redis.md](https://github.com/karlseguin/the-little-redis-book/blob/master/en/redis.md) | `2b28c38e207b4a4fd9e358a0a6873e6b9e611ca1` |
| [mongodb.markdown](https://github.com/karlseguin/the-little-mongodb-book/blob/master/en/mongodb.markdown) | `5cd06ca76736e394a48ec8d041b53014876ea68a` |

**PASSED** · Three shelf entries, three offline opens after reload, three stored originals matching SHA-256 against the downloaded files. Section counts in shelf order were 51, 56 and 51.

**FAILED** · Distinct automatic titles. All three became “About This Book” because that is their first heading. Use verified edition metadata for title and author on new catalog imports. Never overwrite an existing reader edit.

## Interactive study

[Download the standalone HTML](2026-12-28-discovery.html) and open it in a browser. Try Tides for edition selection and Engines for the manual fallback.

![Edition comparison in the simulation](2026-12-28-discovery.png)

**PASSED** · Independent Chromium runs at 390 and 1366 px selected the 2023 edition, simulated adding it, opened the reader, advanced a chapter, reopened from the demo shelf, displayed the manual fallback and reset. No HTTP requests or page errors were observed. Demo state is temporary. The demo and the real reader import test are separate.

## Limits

The local network could not resolve the OpenStax file host. Web research could inspect indexed copies, but direct file retrieval was inconclusive. No anonymous live transfer or import success is claimed. Anna’s Archive remains outside the automatic path because free anonymous unattended access and per-edition permissions were not established. Commercial titles may have no free full edition.

[Proposed architecture and release checks](../architecture/2026-12-28-discovery.md)
