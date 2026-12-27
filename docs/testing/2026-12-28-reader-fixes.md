# Reader fixes and visual comparison

2026-12-28 · [Code and regression tests](https://github.com/ENTWOPY/Jehu-s-Library/commit/16d9ae8a900b515085629380af49f328e3dc2fba) · [Round 1](2026-12-28-round-1.md) · [Round 2](2026-12-28-round-2.md)

The original build accepted 13 of 15 private Markdown books. The updated local build accepted all 15 and three sample PDFs. Both rounds restored the 18 originals byte for byte in a fresh profile.

These are cropped Chromium screenshots from the local builds at 430 px width. All examples use invented text. The baseline was `90b9e5a`. The captures use the same locally available dependencies and fallback fonts on each side. The final search test also checks a phrase spanning adjacent passages.

## Imports and headings

![Before and after importing a converted book and opening a chapter with two headings](2026-12-28-preview-1.png)

1. **Two valid books failed the UTF-8 check.** A few invisible characters from conversion triggered the binary-file guard. [books.js](../../src/books.js) replaces only U+0001, U+0003 and U+001A with spaces in the reading copy, allowing one per thousand characters up to 64. Invalid UTF-8, NULs, other disallowed controls, dense artifacts and PDF signatures still fail. Original downloads retain every byte.
2. **Consecutive headings disappeared.** When a heading had no intervening body text, the next heading replaced it. [The Markdown worker](../../src/markdown.worker.js) keeps the first as the section title and renders the next as a subheading. A trailing heading remains visible. An initial book title can still appear in the reader header.

## Search and passage selection

![Before and after searching wrapped words and selecting a passage inside a long paragraph](2026-12-28-preview-2.png)

3. **Search missed wrapped phrases.** [The reader](../../src/reader.js) treats runs of whitespace as one space and searches across passages within each section. Selecting a match opens its starting passage. A search still stops at a section or PDF page boundary.
4. **A tap could select pages of prose.** The longest observed prose block fell from 16,805 characters to 900. New imports prefer sentence endings, then whitespace. Long words can exceed the target. Code blocks, lists and tables keep their own boundaries.
5. **Saved positions need stable passage numbers.** [Storage](../../src/storage.js) and [backup](../../src/backup.js) now preserve the Markdown layout version. Existing books and older backups keep the earlier layout so a saved position still refers to the same passage. Importing an exact duplicate leaves it alone. Restore new backups with the updated reader. Older builds do not understand the new layout field.

## Verification

[Import tests](../../tests/books.test.js) check sparse controls, rejected inputs, headings, code and full prose order. [Browser tests](../../tests/library.e2e.js) check search across lines and passages. [Backup tests](../../tests/backup.test.js) check both layouts in one archive.

These checks cover a local prototype build. See the round reports for package substitutions and outstanding device checks. No private book, backup, filename, title, or screenshot of a private page is included.
