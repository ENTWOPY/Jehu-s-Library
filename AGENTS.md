# Jehu's Library: agent instructions

Created: 2026-12-11
Updated: 2026-12-31 UTC

## Start here

Work on `prototype/browser-reader`. The owner explicitly requested that this work stay off `main`. Do not push or merge the prototype into `main`. Read the [prototype handoff](docs/agents/2026-12-27-prototype-handoff.md) for the next task and test evidence.

Read this file before working. It defines collaboration rules, not proof that proposed features work. Read the relevant project documents and inspect the actual code and Git status before making claims or changes.

- Product scope and acceptance criteria: `docs/planning/2026-12-10-build-plan.md`.
- AI connection constraints: `docs/architecture/2026-12-08-ai-connections.md`.
- Conditional cost estimates: `docs/planning/2026-12-10-cost-scenarios.md`.
- Skill installation status: `docs/agents/2026-12-11-matt-skills-installation.md`.

Explicit user instructions take precedence over project conventions and skill defaults. Surface conflicts; do not silently rewrite agreed requirements. Keep product requirements in their existing documents rather than duplicating them here.

## Communicate with the owner

- The owner has no software engineering background. Use plain English and concrete consequences. Explain necessary jargon briefly when first introduced.
- Lead with a concise verdict, then a scannable core analysis. Add a jargon check or next-step checkpoint only when useful. No emojis, filler, automatic agreement or exaggerated promises. Avoid excessive em/en dashes.
- Recommend established practices suited to this private, single-owner app. Explain material trade-offs in reliability, cost, privacy and maintenance. Do not make the owner choose frameworks or resolve implementation details you can investigate.
- Ask about personal preferences, spending and consequential product trade-offs. Give a recommended answer. Keep discussions focused on one decision at a time; do not repeat already settled questions.
- Keep plans short. Do not launch into tutorials or write application code when the owner only asks for analysis. Once implementation is authorized, complete it without repeatedly asking permission for routine reversible steps.
- Work efficiently, but never trade away necessary verification to appear fast.

## Reproducing a reader issue

- Record the branch, revision, browser and device. Use a disposable book with the same file format and the shortest passage that reproduces the issue. Keep the original book and reading history private.
- Separate the steps for importing, reopening, reading offline and playing speech. For example, if a chapter opens offline but speech stops, record the selected voice and the last successful step. Check device-specific behavior on the affected device when available.
- Link the relevant test receipt in the handoff and identify the next unverified step. See the [reader guide](README.md) for the local checks and the current feature set.

## Evidence before conclusions

- Run the checks required by the task and acceptance criteria. Do not silently skip tests or claim success from code inspection alone.
- Report each relevant check as PASSED, FAILED, BLOCKED or UNTESTED. State what was tested, the environment/device and relevant revision, the expected behavior, actual result and an evidence reference.
- Provide concise results plus accessible logs, screenshots, recordings or dated test notes as appropriate. Remove secrets and private book content from shared evidence.
- A blocked check remains blocked. Explain what is missing and what conclusion cannot yet be drawn. Never fabricate results or treat an unrun check as passed.
- Desktop/browser emulation cannot prove locked-iPhone playback, Bluetooth interruptions or physical-device offline behavior. Those require real-device evidence and owner participation when the device is unavailable to the agent.
- Run two complete rounds of bug and security checks and provide separate dated receipts. Recheck affected behavior after changes. A passing narrow test is not proof the whole app works. For documentation-only work, verify content, references and diff; do not invent application tests.

## Project guardrails

- Build a private English library for reading, listening and saved passage discussions. Normal phone use must not require the owner's PC to be on.
- The owner narrowed the immediate release on 2026-12-26 UTC to local PDF and Markdown reading and built-in browser speech. Cloud sync, AI passage discussion and generated audio remain deferred. See README.md for shipped scope.
- Treat architecture, provider compatibility, voice quality and costs as provisional until supported by the planned feasibility checks. No silent paid provider fallback.
- Preserve originals, versioned text and historical discussion context. Keep secrets and private books out of Git.
- Do not activate billing, buy infrastructure or deploy paid services without applicable owner authorization.
- Date newly authored files with the exact creation date, and record update dates when materially revised. Use content headers/comments where filenames must remain conventional, such as `AGENTS.md` and `SKILL.md`.

## Skills and task tracking

- The owner selected GitHub Issues in `ENTWOPY/Jehu-s-Library` for task tracking on 2026-12-11. Do not ask that choice again.
- Matt Pocock's skills are installed under `.agents/skills/`. Read the relevant `SKILL.md` before use; use `ask-matt` when the owner requests workflow guidance.
- Installing a skill does not invoke it or authorize unrelated external actions. Respect the owner's concise, nontechnical communication preferences over skill formatting defaults.
- The remaining setup configuration is not complete merely because this file exists. Inspect configuration files and tracker state before claiming completion.

## Multiple-agent coordination

- Every agent reads this file and the task's relevant source documents. Use GitHub Issues for task ownership, acceptance criteria, dependencies and evidence once those issues exist.
- Before editing, inspect existing work. Preserve other agents' and the owner's changes. Prefer isolated branches/worktrees for concurrent edits; agree file ownership when sharing a workspace.
- Do not start blocked tasks on guessed assumptions or overwrite another agent's decisions silently. Report conflicts to the coordinating agent.
- Hand back a concise record of changes, files/commit, test evidence, unresolved limitations and next actions. Clearly distinguish local work, pushed branches and merged changes.
- The coordinating agent verifies integrated behavior; individual agents passing isolated checks does not establish that the combined app works.
- This file supports future coordination; it does not itself require spawning agents or beginning implementation.
