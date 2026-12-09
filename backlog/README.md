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

### Open questions for Adeeb
- The Office sanitizer: a structural rewrite (a real XML parser, refusing what can't be read) rather than patching each of the 19 Highs. Agree the approach before starting.
- Signing the installer in CI needs the certificate as a GitHub secret. Adeeb decides how it is stored.
