# Jehu’s Library prototype

Created 2026-12-26 UTC. Cloud-first experimental branch, 2027-01-01.

**This branch is not the released prototype. It requires a configured private Supabase test project to save cloud books. Built-in and reviewed read-only samples can be opened without cloud setup.** See [experimental comparison and test receipt](docs/testing/2027-01-01-epub-experiment.md) and keep its origin/browser data separate when evaluating. See [cloud-first setup and verification](docs/testing/2027-01-01-cloud-first.md) and [reading continuity/private-release checklist](docs/testing/2027-01-01-reading-continuity.md).

**[2026-12-28 fixes and before/after screenshots](docs/testing/2026-12-28-reader-fixes.md)**

**[Previous agent handoff](docs/agents/2026-12-27-prototype-handoff.md)** · [Open the released prototype (not this experiment)](https://jehu-library-reader.vercel.app/) · [Test receipts](docs/testing/2026-12-27-release.md) · [Phone view](docs/testing/2026-12-26-shelf-390.png)

Open the same address in your regular browser each time. You can start with a sample or tap **Add books** (the **+** on small screens). Import a PDF, text-only EPUB, UTF-8 TXT or UTF-8 Markdown file. Search the shelf and choose **Search free sources** for open catalogs. Verified official editions offer **Add & read**; other catalog entries link to their source. Your computer can stay off while you read on your phone.

## Read and listen

- Tap any paragraph and choose **Read aloud** to start there. Tap the speed control for voice choices. The reader defaults to local voices. Online voices may send text to their provider and require your approval.
- Use the list icon to find a section or search the book. Use **T** for text size and page color. The bookmark icon saves a passage. The shelf remembers your place automatically.
- For a PDF, choose **Original** to see the page layout. Scans without selectable text are view-only. Complex layouts may read out of order. Password-protected files need an unlocked copy.
- Use the three dots on a saved book to edit details, download the original or delete the local copy. The sample catalog remains available after deletion.
- New Markdown imports split long prose into shorter passages. Existing books and older backups keep their original passage boundaries so bookmarks stay in place.
- Before disconnecting, check for **Ready for offline reading** below the shelf. Offline speech depends on the installed voice. Screen-lock and background speech depend on the device and browser.

## Keep your books safe

With a configured owner account, new books and reading metadata live in private Supabase storage. The browser fetches the original temporarily for reading; choose **Save for offline** to persist a copy on that device, and **Remove offline copy** to remove the pin without deleting the cloud original. Existing local-only books remain on the device unless explicitly copied to cloud and their old copy explicitly removed. Cloud deployment has not been authorized or verified against real Supabase. Access to the unlocked browser profile (especially an offline pin) is still sensitive.

Keep the original files. Use **Backup → Export backup** regularly. The unencrypted `.jehu` file contains your books and reading data. Transfer it privately and use **Backup → Restore from backup** on another device. Restore adds missing books and skips exact duplicates, including their saved places. It does not merge progress between devices.

Import limits are 50 MiB and 1,500 pages for PDF, 20 MiB compressed EPUB (80 MiB bounded expansion; text-only, no DRM), 5 MiB for Markdown and TXT. Backups support up to 500 books, 512 MiB of original files and 4 MiB of reading data. Very complex files may hit additional safety limits.

## Project handoff

For this experiment, continue on `codex/library-cloud-first-storage`, preserving the original download and audited baseline branches. Cloud deletion is disabled pending safe concurrency and cleanup verification. Keep the prototype off `main`. The playback experiment has its own branch and site. See [AGENTS.md](AGENTS.md) for collaboration rules. The older project plan describes longer-term goals.

```text
Vercel serves static app files
               ↓
Browser → PDF.js or inert text parser → local book storage
               ↓                            ↕
        Original PDF page           Text reader and bookmarks
                                            ↓
                                   Browser speech engine
```

For local work use Node.js 24 and `npm ci --ignore-scripts`. Run `npm run dev` for development. To reproduce the two test rounds, install browser binaries with `npx playwright install chromium firefox`, run `npm run build`, then `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort`. In a second terminal set `LIBRARY_URL` to `http://127.0.0.1:4173` and run `npm audit --json`, `npm test` and `npm run test:browser`. Set `LIBRARY_URL` to the deployed address for the live browser checks. Production builds include a versioned offline cache. No service keys are required.
