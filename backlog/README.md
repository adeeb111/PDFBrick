# Backlog for 1.1 (Saturday)

1.1 ships only when this list is closed. No new features: gaps only.

## What is here

| File | What it is |
|---|---|
| `musse-round3/PDFBrick-1.1-round3-bug-hunt.md` | Musse's round-3 report: 1,244 new findings (0 Critical, 20 High, 20 Medium, 284 Medium-Low, 920 Low), verdict NOT READY |
| `musse-round3/gate-round3.md` | Round-2 and Workflow Studio Highs re-checked: what is fixed and what is still open |
| `musse-round3/h1`…`h9`, `t1`…`t137` | The hunters' tables, one finding per entry, with file and line |

The findings were verified at `26b671a`. The branch has moved on since then (to `628b266` on 9 December), so check each finding still holds at the current tip before fixing it. Some Ask findings may have changed with the work done since.

## Step 0: re-check before fixing

Every finding was verified at `26b671a`. For each one, before touching code:

1. Open the file and line it names, at the current tip of dev-1.1, and confirm the fault is still there.
2. Mark it in a new section at the end of this file: **holds**, **already fixed** (with the commit), **moved** (where it is now), or **does not hold** (and why).
3. Fix only what holds. Each fix gets a test that fails without the fix.

A finding is closed when its test passes, not when the code looks right.


1. **Release blockers**
   - R2-1: the version bump to 1.1.0 in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, plus `RELEASE-NOTES-1.1.0.md`. Without these, `windows.yml` refuses to release.
   - The installer is unsigned in CI: `windows.yml` has no signing step.
   - W-4, second half: the Studio Combine brick keeps attachments (`secureClean` there removes scripts only).
   - W-5: the symlink check on the bricks path gate never runs in CI.
2. **The 20 Highs**
   - T16-1, redaction: the page from before the redaction stays in the file while anything still points to it.
   - T17-1 to T35-1, the Office pre-conversion sanitizer: 19 findings, one family. Patching each regex has not held up (each round found new ways past it), so the fix should be structural. Read the parts with a real XML parser and refuse what can't be read, sanitize CSV, HTML, altChunk and zips with bytes before `PK`, and turn calculation off in both converters (T34-1).
3. **The 20 Mediums** (section 5 of the report).
4. **Medium-Low and Low**, family by family, as section 6 of the report groups them (PDF/A, `secureClean` direct dicts, MediaBox vs CropBox, number parsing, recursion, surrogates, format readers, Ask word lists).

## GPT's review of 628b266 (9 December): PB-D01 to PB-D05

These were found in the fixes made on 9 December, so they apply at the current tip; no re-check against an old commit is needed.

| ID | Severity | Issue | Where | Status |
|---|---|---|---|---|
| PB-D01 | P1 | CSV is read line by line, so a quoted cell that runs over several lines splits its record. | `src/agent/knowledge.ts` `csvFacts`, `csvCells` | open |
| PB-D02 | P1 | A PDFium restart clears shared state while calls made on the old engine may still be running. Give each engine a generation, and drop results that arrive from an older one. | `src/engine/pdfium.ts` `restart()` | open |
| PB-D03 | P1 | Masking in the conversation thread uses patterns, so an API key, token or password in an unusual shape can still be kept. Consider masking any long run of letters and digits mixed, and things that look like keys (`sk-`, `ghp_`, `AKIA`, JWTs). | `src/agent/thread.ts` `masked()` | open |
| PB-D04 | P2 | A document that fails to reload after a PDFium restart fails silently. Say which documents did not come back. | `src/engine/pdfium.ts` line 93 (`.catch(() => undefined)`) | confirmed |
| PB-D05 | P2 | The qualification reports write `rounds: 3` although the tests now run 10 rounds. It is in all three files, not only Excel and PowerPoint: write `ROUNDS`. | `tests/qualification/office-cycles.test.ts`, `office-cycles-word.test.ts`, `office-cycles-word-2.test.ts` | confirmed |

GPT also pointed out that the sealed Academy score (126/200) is the honest measure, and the open score (200/200) is not. Raising the sealed score without studying the sealed questions is part of the Ask work after the backlog.

## Also open (from GPT's hardening review, not done on 9 December)

- Performance against targets on the real Windows app: idle CPU under 0.5%, memory under 150 MB, cold start under 2 s, no growth over repeated open and close.
- Failure tests that need the installed app: Windows sleeping during processing, shutdown during automation, a failed update.
- OCR has no memory limit; it runs page by page, but one huge page can still be heavy.
- Independent checkers for qualification runs (QPDF, PDF.js, veraPDF, LibreOffice), as ProjectONE work.
- The sealed 2,000-question conversation exam, in ProjectONE Academy.

## Handover for the PC session

This file was written by a cloud session on 9 December. The PC session takes over on Saturday, does the work, and commits and pushes itself.

### Where things are
- Repo `adeeb111/PDFBrick`, branch `dev-1.1`, tip `628b266` at handover. Commits made in this run, from oldest:
  - `fdf3d14`: Ask everywhere and in the Terminal, audit fixes PB-A01 to A10.
  - `b0aef55`: word meanings, learned ranking, language packs.
  - `7aff4e0`: notes Ask notices by itself.
  - `3ca7103`: connections between files, reading how people type, the conversation layer.
  - `5e35f1e`: knowledge from every file, the conversation thread, your style, speed work, the AI switch.
  - `f239386`: guardrails, the note under Ask, the Stoics, lower memory use.
  - `9f84666`: step-by-step explanations.
  - `628b266`: GPT's review PB-C01 to C08, conversation gaps, Office round trips run 10 times, PDFium crash recovery.

### House rules (CLAUDE.md and Adeeb's preferences)
- Never put `//` after code on the same line; use `/* */`. Before every commit: `npm run typecheck`, `npm test`, `npm run check:comments`, and for Rust, `cargo check` and `cargo test`.
- Commit as `git -c user.name=Adeeb -c user.email=48024041+adeeb111@users.noreply.github.com commit`, ending the message with the attribution lines your session gives you.
- Show the work and wait for "commit" unless Adeeb says otherwise. Give full git commands. No builds or installers unless asked. Put a timeout on long runs.
- Before writing a new file, check that no file with that name exists. One test file was overwritten once and had to be restored from git.
- Don't just agree with Adeeb: if something looks wrong, say so.

### Things to know
- **Tests.** About 3,590 tests; the full suite takes about 6 minutes. The qualification tests live in `tests/qualification/`. Office round trips run 10 times. The Word round trips are split across `office-cycles-word.test.ts` and `-2`, and each Word file gets its own happy-dom window, closed after it, because happy-dom's DOMParser never frees what it parsed. That leak is in the test environment only, not in PDFBrick.
- **Ask Academy.** `tests/academy/`: the open set is for tuning, the sealed set (seed 9001) is only ever run and scored, never studied. Scores stood at open 200/200 and sealed 126/200 or better.
- **Ask's modules** (`src/agent/`):
  - `chat.ts` `respond()` is the entry point. Guardrails run first (crisis, violence, walk-out), then `plain.ts` (typing), `style.ts` and `thread.ts`, then `intent.ts` and `moves.ts` (conversation), then `knowledge.ts`, `frame.ts` and `answerTo` (files). `steps.ts` turns explanations into steps.
  - `graph.ts`, `notice.ts`, `vocab.ts` and `knowledge.ts` learn in the background (`learner.ts`, every 4 hours, gently).
  - Large stores go in IndexedDB (`askdb.ts`), not localStorage.
- **The AI switch** (`src/ai/switch.ts`, `src-tauri/src/aiswitch.rs`) has three positions: Off, Ask, and AI apps (MCP). The setting lives in a file that the `pdfbrick mcp` process also reads.
- **Pushing.** The cloud session could push only some of the time. From the PC, push normally.

### Decided with Adeeb (9 December)
- **The Office sanitizer gets a structural rewrite, agreed.** Read every part with a real XML parser and refuse what it can't read, instead of patching each of the 19 Highs. Turn calculation off in both converters. Sanitize CSV, HTML, altChunk and zips with bytes before `PK`, or refuse them.
- **The signing certificate stays private.** It never goes in the repo or in any file the repo holds. In CI it lives only as an encrypted GitHub secret (the certificate in base64, plus its password), read by the signing step. Confirm the details with Adeeb before setting it up.

### After the backlog: a full pass over every feature
When the backlog is closed, go through PDFBrick feature by feature: every tool in the registry, every studio, Ask, the phone layout, the website. For each one, look for:
- **Optimization:** work done again that could be kept, work done at startup that could wait, timers and listeners that run when nothing is shown.
- **Memory peaks:** whole files held more than once, caches without a limit, listeners or closures that keep closed windows alive. Open and close each feature 20 times and look for growth.
- **Bugs and logic errors:** edge inputs (empty, huge, damaged, another language, right-to-left), order of operations, off-by-one, wrong units or currency, and what happens when something fails in the middle.
- **Gaps:** a feature that says something it doesn't do, a button with no keyboard path, text that isn't translated, a failure with no clear message.

Write each finding with file and line, fix it with a test, and keep a list in this file of what was checked, so the pass can stop and resume.

## Round-3 triage, 11 December 2026

All 1,246 round-3 items were re-checked on dev-1.1 and sorted: 1,033 fixed, 87 waiting on Adeeb's decision, 46 held for later, 42 not an issue, 29 that no longer hold, 9 already fixed. The full list, with a note and commit for each item, is in musse-round3/TRIAGE.md.
