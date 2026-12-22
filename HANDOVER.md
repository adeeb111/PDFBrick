# Handover: what is true now

Last rewritten 21 December 2026. The only handover. Rewrite it at the end of your session.
## In one minute

- Branch `dev-1.2.1`. Live release: **1.2.0** (16 December 2026), on `main`.
- All 86 findings on 1.2.0 are fixed; the Windows PC check of 19 December is done.
- **Version 1.2.1 is ready but for the PC check below** (21 December): version numbers, `RELEASE-NOTES-1.2.1.md`, CHANGELOG, website facts and
  tool pages (83 tools) are done.
- **Team review (21 December: 2 security, agent AI, optimizer, architect).** Their security findings are fixed but for the two below;
  the attacks were run against the real `pdfbrick mcp` on Linux and fail. Tests: `tests/agent-door.test.ts`, `mcp.rs`, `cli.rs`.
- **Website for AI agents:** `site/agents/` from `content/agents/` and `geo/agent-tools.json`. After changing a tool: `npm run agent-tools`.
- **Kept copies** and **Chart to table** were wrong and are fixed (what and why: the commits of 21 December). Chart to table is right on
  LibreOffice's and matplotlib's charts; not tried on Excel's.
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

1. Install over 1.2.0. The app opens, settings are kept, the font list fills, the tray icon works, a page prints to PDF.
2. **Kept copies:** open a PDF from a folder in Your files, change it, Ctrl+S twice. Your files ▸ ⋯ ▸ History shows 2 kept copies.
   Open one. Put one back: the file is the old one and there are 3. Rename the file in Your files: they are still there. Remove them.
3. **Redact** a word in that file, Ctrl+S: History shows no kept copies, and `%LOCALAPPDATA%\io.github.adeeb111.pdfbrick\kept` holds none of it.
4. Settings ▸ Privacy and data ▸ Kept copies ▸ Clear: the folder has no copies left.
5. Your files: pick 3 files, Shelf, Space preview, Rename with Undo, status icons on a locked and a signed PDF.
6. BrickNote: link a file, Ask this notebook, click the citation: the file opens at its page.
7. Convert a Word file with Word installed: the receipt shows. Run a workflow on 5 files, one of them broken: the bars and reasons.
8. **AI apps:** Settings ▸ Intelligence ▸ AI apps (MCP). Connect one with the snippets of `content/agents/page.md` (fix the page if one is
   wrong). Read a PDF, OCR a scan, turn the switch off during a long OCR: it stops. The `--json` commands print in PowerShell.
9. `pdfbrick mcp`: `read_text` of `\\some-pc\x\a.pdf` is refused at once. Extract attachments of a downloaded PDF: the results keep
   Windows' "from the internet" mark. A web page and a Word file to PDF, with Word and with LibreOffice.
10. Chart to table on a bar chart saved as PDF by Excel and by PowerPoint: compare with the sheet.

## Next

| # | What | State |
| --- | --- | --- |
| 1 | The PC check above | **next**; on his PC |
| 2 | **His decision:** the visitor counter's script (Cloudflare) runs on the same address as the web editor, so if it were ever hacked it could read notebooks kept in the browser. Move the editor to its own address, or drop the counter | ask him |
| 3 | `pages.yml`: build and publish in two jobs, so no npm package runs beside the write token | after 1.2.1 |
| 4 | Merge to `main`, sign, publish. He signs himself | his step |
| 5 | One page on a real printer, measured with a ruler. The PC has no printer | open, small |

## 1.3, proposed by the team (he has not said yes)

An agent finishes 1 of 5 real jobs cleanly today. In order, the first four matter most:
1. Answers as data over MCP (`structuredContent`: ok, files, warnings; a failed check is not an error), one result type for every check
   (`core/checked.ts`, from `inspect/receipt.ts`). A page comparison that could not be done is only a toast now: a run must say it. S-M
2. `read_text`: pages, find, page numbers, "continue at page N"; `search_files` in a folder. M
3. `redact` and `fill_forms` as tools (both are windows only), `tool_settings` with a file (form fields). `paper-to-data` waits 15 minutes
   for a window nobody sees. M
4. `list_tools` and `tool_settings` from `geo/agent-tools.json` built into the program: at once, not 1.5 s each. S-M
5. One settings definition for a tool and its brick (19 pairs, two disagree: rotate). M
6. Opening a PDF parses it 4 times (1.3 s of 2.0 s on 500 pages); 8 readers of amounts that disagree on "1.234 €". M, risky
7. A yes from the person in PDFBrick's own window for a workflow an agent runs; Your files for agents only if he agrees to a text copy. L
Not: a warm shared engine first, or "verified" on what was not checked.

## Decided, don't ask again

- Ask has one engine, MindBot. The old one is gone.
- "Update all" in Brick Graph also changes live values inside text.
- The website never names or compares other products. No analytics in the app or the editor.
- The installer stays signed by Adeeb on his PC, never in GitHub.

## Known and left, only when he asks

- A project save that ends after a newer one replaces the file; the app says so and keeps the project unsaved.
- Write, Sheets and Slides on a phone don't have their own layouts like Draw does.
- The direction of a part of a Mermaid diagram is ignored (T1-20): a redesign.
- With one file always open, the PDF engine keeps its highest memory. After closing it goes back (917 to about 400 MB with a 94 MB file).

## Finished, don't check again

The bug hunt of 1.1 (1,246 findings, closed 12 December) · the audit PB-A01 to A18 · the 86 findings on 1.2.0 · WebBrick (`.brickweb`,
`docs/brickweb-1.md`) · MindBot pilot bugs (fixed in MindBot) · the illustrated lessons for every tool.

## Traps that cost time before

- The test suite on a busy PC runs into time limits. Run those files alone once, don't hunt for a bug.
- A push with code builds on Windows for about 18 minutes; one with only `.md` files doesn't build.
- Print and Office results can only be judged in the real programs on Windows.
