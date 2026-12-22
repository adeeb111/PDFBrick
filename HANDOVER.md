# Handover: what is true now

Last rewritten 21 December 2026. The only handover and the only list of what is next. Rewrite it at the end of your session.

## In one minute

- Branch `dev-1.2.1`. Live release: **1.2.0** (16 December 2026), on `main`.
- All 86 findings on 1.2.0 are fixed, and the Windows PC check of 19 December is done: the installed app, real Word, Excel and PowerPoint, and
  printing to PDF. What it found is fixed.
- **Version 1.2.1 is ready but for the PC check below** (21 December): version numbers, `RELEASE-NOTES-1.2.1.md`, CHANGELOG, website facts and
  tool pages (83 tools) are done. Full suite 6,362 passed, 0 failed; Rust 145; bench, memory, npm and cargo audit clean (on Linux).
- Every Windows build from 20 December to `8407ad66` had failed on 8 tests. All fixed.
- **Kept copies** could never have shown on Windows: Save knew a file as `\\?\C:\…`, History asked for `C:\…`. Now one key for both
  (`kept.rs` `key`); held against `pdfbrick` runs beside the app; follow a rename; Remove in History, Clear in Settings; a save with
  words blacked out leaves none (`redact-hold.ts`). The privacy page and Settings list them.
- **Chart to table** gave wrong numbers on a cropped page (12, 18, 25 read as -10, -4, 3), joined series coloured with `cs`/`scn`, and
  gave 60 rows for a smoothed line. Fixed, and right on LibreOffice's bar and line exports and matplotlib's. Not tried on real Excel's.
- Security: node-forge 1.4.5, parse5 8.1.1 (new high advisory), Tauri 2.13, `ttf-parser` replaced by `skrifa`.
- New in 1.2.1, none of it seen on Windows yet: Your files (multi-select, Shelf, Space preview, status icons, Rename with Undo),
  History and versions (`history.ts`, `lineage.ts`), sender corrections (`sort.ts` `fixSender`), BrickNote's sources and Ask this notebook
  (`src/notes/ask.ts`, `askpanel.ts`), Made from (`core/madefrom.ts`), the conversion check (`inspect/receipt.ts`; Convert only, and it
  does not check tables: numbers swapped between rows pass), search coverage (`search/coverage.ts`), a workflow run's numbers
  (`bricks-ui.ts` `batchOf`), kept copies (`src-tauri/src/kept.rs`: 2 GB in all, files over 512 MB not kept, never stops a save).
- Found, not fixed: the sorter still reads a sender from the first line, often with the line after it; the corrections
  above fix it per layout once the person corrects one file.
- Found, not fixed (shared Ask code): `stem()` in `src/search/terms.ts` leaves words of 4 letters alone, so "end" never
  finds "ends" (also fee/fees, day/days). A fix makes every PC's word list again (`store.ts` fmt), so it waits for 1.3.
- 1.2.1 can be released only after the Windows checks.

## PC check for 1.2.1 (installer: the Windows build of this branch, artifact `pdfbrick-windows`)

Fix nothing bigger than a line there; write what fails here.
1. Install over 1.2.0. The app opens, settings are kept, the font list fills, the tray icon works, a page prints to PDF.
2. **Kept copies:** open a PDF from a folder in Your files, change it, Ctrl+S twice. Your files ▸ ⋯ ▸ History shows 2 kept copies.
   Open one. Put one back: the file is the old one and there are 3. Rename the file in Your files: they are still there. Remove them.
3. **Redact** a word in that file, Ctrl+S: History shows no kept copies, and `%LOCALAPPDATA%\io.github.adeeb111.pdfbrick\kept` holds none of it.
4. Settings ▸ Privacy and data ▸ Kept copies ▸ Clear: the folder has no copies left.
5. Your files: pick 3 files, Shelf, Space preview, Rename with Undo, status icons on a locked and a signed PDF.
6. BrickNote: link a file, Ask this notebook, click the citation: the file opens at its page.
7. Convert a Word file with Word installed: the receipt shows. Run a workflow on 5 files, one of them broken: the bars and reasons.
8. Chart to table on a bar chart saved as PDF by Excel and by PowerPoint: compare with the sheet.

## Next

| # | What | State |
| --- | --- | --- |
| 1 | The PC check above | **next**; on his PC |
| 2 | Merge to `main`, sign, publish. He signs himself | his step |
| 3 | One page on a real printer, measured with a ruler. The PC has no printer | open, small |

## Decided, don't ask again

- Ask has one engine, MindBot. The old one is gone.
- "Update all" in Brick Graph also changes live values inside text.
- A website's only page can't be taken offline.
- The website never names or compares other products. No analytics in the app or the editor.
- The installer stays signed by Adeeb on his PC, never in GitHub.

## Known and left, only when he asks

- Deleting a website's only page leaves an empty page.
- A project save that ends after a newer one replaces the file; the app says so and keeps the project unsaved.
- Write, Sheets and Slides on a phone don't have their own layouts like Draw does.
- The direction of a part of a Mermaid diagram is ignored (T1-20): a redesign.
- Page elements grow by about 14 for each file opened; the cause isn't known.
- With one file always open, the PDF engine keeps its highest memory. After closing it goes back (917 to about 400 MB with a 94 MB file).
- `docs/store-listing-1.1.md` is the Store text of 1.1, not updated for 1.2.
- Dependabot requests still open on GitHub are feature updates only (fflate, hyparquet, marked, actions); the security ones are in.
- PDFium (`@embedpdf/pdfium` 2.15.1, September 2026) has no newer release; take the next one when it comes out.

## Finished, don't check again

The bug hunt of 1.1 (1,246 findings, closed 12 December) · the audit PB-A01 to A18 · the 86 findings on 1.2.0 · WebBrick (`.brickweb`,
`docs/brickweb-1.md`) · MindBot pilot bugs (fixed in MindBot) · the illustrated lessons for every tool.

## Traps that cost time before

- The test suite on a busy PC runs into time limits. Run those files alone once, don't hunt for a bug.
- A push with code builds on Windows for about 18 minutes; one with only `.md` files doesn't build.
- Print and Office results can only be judged in the real programs on Windows.
