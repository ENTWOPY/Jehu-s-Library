Created 2026-12-27 16:17 UTC

# Jehu’s Library prototype handoff

Work on `prototype/browser-reader` in [ENTWOPY/Jehu-s-Library](https://github.com/ENTWOPY/Jehu-s-Library/tree/prototype/browser-reader). The owner wants this kept as a prototype. **Do not push or merge into `main`.** This is a snapshot. Check the current branch, working tree, remote, open issues and pull requests before acting.

Read [AGENTS.md](../../AGENTS.md) and the [user guide](../../README.md) first. The [original plan](../planning/2026-12-10-build-plan.md) describes a broader product. Current scope is local PDF and Markdown reading with built-in browser speech. Automatic sync, online accounts, AI discussion and generated audio remain deferred.

## First task for the next agent

Test the owner’s sample books privately. The previous cloud session could not read the owner's Windows desktop. No personal books were imported or committed.

1. Check whether a PDF and a Markdown sample are accessible in the current session. If neither the files nor the local folder is accessible, request the files privately. Keep them outside the checkout. Markdown files can be tracked by Git.
2. Use a fresh browser profile and a local device voice. Import both files using **Add books**. Check headings, reading order, search, bookmarks, reopening after a reload and speech across sections. Compare a PDF page with **Original**. A scan without selectable text is view-only.
3. Wait for **Ready for offline reading**, disconnect and reload. Check reading and local speech separately. Export a private backup, restore it into a second fresh profile and compare the originals and saved places. Test deletion only on disposable copies.
4. Record two rounds of functional and security checks with separate dated receipts. Include the commit, browser, expected outcome, observed result and any failures. Remove titles, passages, filenames, personal paths, backups and screenshots of private pages from shared evidence.

A cloud test profile cannot populate the owner's phone. The owner can import their originals or restore a private backup in their usual browser. Restore skips files already present and does not merge newer progress.

## Start a clean checkout

Use Node.js 24. These commands assume a new checkout. In an existing one, inspect local changes before switching branches.

```sh
git clone --branch prototype/browser-reader https://github.com/ENTWOPY/Jehu-s-Library.git
cd Jehu-s-Library
git status --short --branch
npm ci --ignore-scripts
npx playwright install chromium firefox
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Use a second terminal in the repository. Set `LIBRARY_URL` to `http://127.0.0.1:4173` for the local production build. In PowerShell use `$env:LIBRARY_URL = 'http://127.0.0.1:4173'`. In Bash use `export LIBRARY_URL=http://127.0.0.1:4173`.

```sh
npm audit --json
npm test
npm run test:browser
```

The browser tests use synthetic files. Only point them at the [live reader](https://jehu-library-reader.vercel.app/) when verifying that deployed revision. Offline caching is enabled in production builds. The development server is useful for UI changes.

## Where to look

| Area | Files |
| --- | --- |
| Shelf, imports and book management | [main.js](../../src/main.js), [ui.js](../../src/ui.js) |
| PDF pages and Markdown extraction | [books.js](../../src/books.js), [markdown.worker.js](../../src/markdown.worker.js) |
| Navigation, bookmarks and speech | [reader.js](../../src/reader.js), [speech.js](../../src/speech.js) |
| Browser storage and portable backups | [storage.js](../../src/storage.js), [backup.js](../../src/backup.js) |
| Offline app files and security headers | [offline.js](../../scripts/offline.js), [vercel.json](../../vercel.json) |

## Evidence and limits

The branch starts from `library/browser-reader` at `e4ad849`. [Verification notes and raw receipts](../testing/2026-12-27-release.md) identify the deployed application revision and the later test-only change. The [WebKit retest](../testing/2026-12-27-webkit-retest.txt) covers the storage fix. The [native speech evidence](../testing/2026-12-26-native-speech.txt) used an earlier build. The browser suite simulates speech to check controls.

Physical iPhone lock-screen speech, app switching and Bluetooth interruption recovery remain unverified. The separate `prototype/browser-playback-2026-12-11` experiment played audio files. Its phone results cannot establish how browser speech behaves.

## Suggested skills

Use the Skill tool for `diagnosing-bugs` if a sample fails and `code-review` before handing off a fix. The repository includes the [diagnosing guide](../../.agents/skills/diagnosing-bugs/SKILL.md) and [review guide](../../.agents/skills/code-review/SKILL.md).
