# Handover: what is true now

Last rewritten 21 December 2026. The only handover and the only list of what is next. Rewrite it at the end of your session.

## In one minute

- Branch `dev-1.2.1`. Live release: **1.2.0** (16 December 2026), on `main`.
- All 86 findings on 1.2.0 are fixed, and the Windows PC check of 19 December is done: the installed app, real Word, Excel and PowerPoint, and
  printing to PDF. What it found is fixed.
- Last full test run, on the PC: 6,190 passed. 5 files ran over their time limit on a busy PC and pass one at a time. The Windows build passes.
- Security update (20 December): node-forge 1.4.5, Tauri 2.13 (dialog plugin 2.9.0, `@tauri-apps/api` 2.13), serde 1.0.230,
  sha2 0.11.3; `ttf-parser` (unmaintained) replaced by `skrifa` in `src-tauri/src/fonts.rs` (same results on 269 font faces).
  `npm audit` and `cargo audit` are clean; three Linux-only zbus notices are ignored with the reason in `.cargo/audit.toml`.
  **Not checked on Windows yet:** wait for the Windows build on GitHub, then open the app once (fonts list, tray, print).
- **Your files, new (20 December):** multi-select, the Shelf (`library/shelf.ts`), Space preview and pane, status icons
  (`search/marks.ts`), collections, Rename with Undo (`rename_search_file`), no 300-file limit. **Not checked on Windows**.
- **BrickNote Ask (20 December):** each notebook has sources, linked from
  Your files or the Shelf (read where they are, a mark when one changed) or attached (kept in the .bricknote file).
  Ask this notebook (`src/notes/ask.ts`, `askpanel.ts`) quotes the pages and sources with clickable citations, and an
  answer can be saved to the page. Ask's own finder, no model; follows the AI switch. Tests: `tests/notes-ask.test.ts`.
  **Not checked on Windows** (opening a cited file was not seen working: the test had no desktop side).
- **Document lineage (20 December):** Your files ▸ ⋯ ▸ History and versions (`history.ts`, `lineage.ts`): versions,
  what changed (money first), the same sender's documents; Ask this notebook answers "what changed…". The main Ask
  (chat) does not use it yet. **Not checked on Windows.**
- **Made from (20 December):** `core/madefrom.ts`: saved notebook answers and Fusion warn when a source changed.
- **Sender corrections (21 December):** Details ▸ pencil by "From" sets who
  a file is from. Kept in the sorter's learned store (`sort.ts` `fixSender`): this file's fix, the wrong read (without
  its numbers, so one fix covers every bill of that layout), and the name as a known sender, so files that name it near
  their top get it; "Go back to what PDFBrick read" undoes it. Seen in a browser. Dates and totals not built yet.
- **Conversion check (21 December):** Convert reads the PDF back against the original (`inspect/receipt.ts`): words,
  numbers missing and added, empty pages, fonts; "Not checked" always listed. Only Convert checks (not Workflow or Bricks).
- **Search coverage and batch numbers (21 December):** `search/coverage.ts`: Ask's "not in your files" and Your files
  searches say what was searched and why not the rest. Workflow runs show done / not done with bars, reasons grouped
  (`bricks-ui.ts` `batchOf`); that panel not seen running.
- **Kept copies (21 December):** before Save over a file (and `pdfbrick … -o` to an existing path) the
  version on disk is copied to PDFBrick's local data folder ▸ kept (`src-tauri/src/kept.rs`; 2 GB in all, oldest first,
  files over 512 MB not kept; best effort, never stops a save). Your files ▸ History lists them: Open, Put back (the
  current one is kept first). Seen in a browser with a stand-in desktop side; the real save path not run on Windows.
- **Chart to table (21 December, Experimental):** toolbox ▸ Optimize and extract (`inspect/chart-data.ts`): bars and
  lines drawn as shapes, values from the axis numbers. Not tried on Excel or PowerPoint exports.
- **Review fixes (21 December):** receipt numbers are exact text with their sign (minus, brackets,
  trailing minus), a plain space never joins two numbers, "5.00" counts, long ids stay exact, and added numbers are said
  (page numbers aside); Chart to table gives each bar one category, refuses stacked charts, two charts on a page and
  pages of over 20,000 shapes, reads "(100)" as -100 and says what it is unsure of; a scan with no words counts as not
  searched. Not fixed: numbers swapped between rows (the receipt says it does not check tables).
- Found, not fixed: the sorter still reads a sender from the first line, often with the line after it; the corrections
  above fix it per layout once the person corrects one file.
- Found, not fixed (shared Ask code): `stem()` in `src/search/terms.ts` leaves words of 4 letters alone, so "end" never
  finds "ends" (also fee/fees, day/days).
- 1.2.1 can be released only after the Windows checks.

## Branch `integration/appdoor` (one door, 21 December 2026): dev-1.2.1 and integration/mindbot-next merged in

- Agents on this PC and remote ones come through AppDoor only: `pdfbrick mcp` is AppDoor's helper (starts PDFBrick in the tray), `--remote`
  a remote controller's (off until turned on). Abilities: MindBot's `abilitiesOf` over the Terminal's catalog plus ask, status, list_files,
  investigate and `appdoor_shell`; calls through `agentCalls` (`src/ai/appdoor.ts`). No yes bar in the app: AppDoor's card (passwords as dots).
  Folders chosen for agents are read by Ask too (`index::include`). Vendored: MindBot 2dff827, AppDoor native from it.
- The catalog is typed: each command's needs, inputs and data in its def (`CmdSpec`); `tests/terminal-catalog` fails on a command left out.
  New: kept, restore (window only), verify, sender, coverage, search --from/--kind, flow --json numbers, check's conditions typed.
- Ask's orders: a full path in a planned line is lent to the person's Terminal for that line only, as a read-only /mnt/ask folder
  (`mounts.ts` lend, `ask-shell.ts` reachable); it is no longer opened as a tab (open still opens it). Not checked on Windows.
- Real agent run (made-up PDFs, test build `io.github.adeeb111.pdfbricktest`): every look, ask, list_files, status and shell line right; a
  pipe refused; an act waited for the card and was cancelled when nobody answered, nothing written. Planner misses are MindBot's (its HANDOVER).
- Fixed 21 December: remote-agents screen translated (5 languages); chart-data's learn card, its question, and its page read as the
  crop box; `.nb-src:hover` inside `@media (hover: hover)`.
- Still failing: `versions` and `discovery-audit-branches` (83 tools now, the public facts in `geo/products/pdfbrick.json` say
  82: updated with the 1.2.1 release, his go); `appdoor-abilities` (MindBot's recovery value, its HANDOVER); time limits on a busy PC.

## Branch `integration/mindbot-next` (the new MindBot SDK, pilot 2), 20 December 2026 evening

- SDK pinned in `vendor/MINDBOT-PIN.md` (68f7aeb). Work the run-once way: run the app once, list every bug, fix them together, check once.
- Agentic AI, run in the app: Settings, Intelligence, Agentic AI (Off/Look/Act, folders, config to copy). `pdfbrick mcp` is now a relay
  (`src-tauri/src/door.rs`) to the running app; MindBot's door answers in the page (`src/ai/door.ts`); the tools stay in `mcp.rs` (folders kept,
  never written over). The AI switch is Off or Ask; an older "mcp" reads as Ask with agents on Look. Checked live: read_text, a file outside the
  folder refused, the writing tool refused in Look. Not checked: an agent's question answered (Ask was still reading the folders).
- Ask swap, NOT run in the app: Ask is MindBot's own screen (`src/agent/ask-panel.ts`, models in `src/ai/models.ts`, answers by `askReply` in
  `chat-ui.ts`). Edit's Writing Assistant still opens the old panel. Failing: `ask-where-follows`, `backlog-r3-agentA-panel` (screen not drawn in
  tests; the worker start is fixed in source, not rechecked). Never released, never merged.
- Next, once: build, open Ask, ask pilot 2's 10 questions on made-up files and the 3 agent questions, list all bugs, fix together, rebuild once.

## Next

| # | What | State |
| --- | --- | --- |
| 1 | Release 1.2.1: version in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` (they still say 1.2.0); `RELEASE-NOTES-1.2.1.md`; `CHANGELOG.md`; `geo/products/pdfbrick.json`, then `npm run seo` and `npm run seo:check` | **wait for his go** |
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
- Dependabot requests still open on GitHub are feature updates only (fflate, hyparquet, marked, parse5, actions); the security ones are in.
- PDFium (`@embedpdf/pdfium` 2.15.1, September 2026) has no newer release; take the next one when it comes out.

## Finished, don't check again

The bug hunt of 1.1 (1,246 findings, closed 12 December) · the audit PB-A01 to A18 · the 86 findings on 1.2.0 · WebBrick (`.brickweb`,
`docs/brickweb-1.md`) · MindBot pilot bugs (fixed in MindBot) · the illustrated lessons for every tool.

## Traps that cost time before

- The test suite on a busy PC runs into time limits. Run those files alone once, don't hunt for a bug.
- A push with code builds on Windows for about 18 minutes; one with only `.md` files doesn't build.
- Print and Office results can only be judged in the real programs on Windows.
