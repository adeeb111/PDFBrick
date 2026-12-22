# Handover: what is true now

Last rewritten 22 December 2026. The only handover. Rewrite it at the end of your session.
## In one minute

- This is `dev-1.3`; 1.2.1 is on `dev-1.2.1`. Live release: **1.2.0** (16 December 2026), on `main`. Version numbers, `RELEASE-NOTES-1.2.1.md`, CHANGELOG, website
  facts and tool pages (83 tools) of 1.2.1 are done.
- **21 and 22 December: a review team, then ten rounds by helpers, five of them independent testers.** Everything they proved is fixed here with
  a test, but for the list "Known and left". The worst: Sheets gave wrong numbers without a word (nearest lookups with blank rows, DSUM, MAXIFS),
  and Redact could leave words in hidden parts of a file or in a kept copy.
- **Seen on real Windows** (GitHub's, the installed program clicked through): `tools/e2e/windows/check.py`. To run it for a build: put the number
  of its "Windows build" run in `tools/e2e/windows/run.txt` and push a branch `check/<name>`; pictures are in the run's artifact `pc-check`.
  It sets WebView2's debugging port in HKLM of that throwaway PC only.
- Formulas have one implementation each (`src/office/formula.ts`), checked against LibreOffice, not against Excel itself.
- **Website for AI agents:** `site/agents/` from `content/agents/` and `geo/agent-tools.json`. After changing a tool: `npm run agent-tools`.

## Left for his PC (what GitHub's Windows cannot do)

1. Convert a Word file **with Microsoft Word installed**: the receipt shows. Print one page on paper.
2. Connect one real AI app with the snippets of `content/agents/page.md` (fix the page if one is wrong) and read a PDF.
3. Chart to table on a bar chart saved as PDF by Excel and by PowerPoint: compare with the sheet.
4. Open one of your own workbooks in Sheets and compare its totals with Excel.

## Next

| # | What | State |
| --- | --- | --- |
| 1 | The four checks above | on his PC, about 10 minutes |
| 2 | `pages.yml` is two jobs now (npm without the write token). Its publish side ran by hand only: watch its first run on `main` | after the merge |
| 3 | Merge to `main`, sign, publish. He signs himself | his step |
| 4 | One page on a real printer, measured with a ruler. The PC has no printer | open, small |

## 1.3, on this branch (`dev-1.3`)

- **AI door:** 9 tools, answers as data, reading by page, `search_files`, `fill_form`, `redact`, `run_workflow` (asks him first in a window of its
  own, `cli.rs` `flow_ask`). Tests: `tests/agent-door-13.test.ts`, `mcp.rs`. The agents pages of the website here describe 1.3, not 1.2.1.
- **Else:** one list of choices for a tool and its brick (`tools/choices.ts`), one reading of a PDF when it opens (`core/reading.ts`), "1.234 €" is
  a thousand in databases and charts, turned scans in OCR, bars below zero, fee finds fees (every PC's word list is made again once), the sender's
  name ends where the address starts.
- **Known:** `redact` leaves a typeface's own name and refuses words split over lines, rather than marking them. A dense turned page takes 24 to
  30 s in OCR. Not over MCP: Your files (`search_files` finds words in a folder and keeps no copy).
- **Left:** version numbers, release notes and changelog of 1.3. The dialog of `run_workflow` was seen on Windows: it comes to the front, Enter and Escape are no.
- Merge `dev-1.2.1` into this after every change there.

## Decided, don't ask again

- Ask has one engine, MindBot. The old one is gone.
- "Update all" in Brick Graph also changes live values inside text.
- The website never names or compares other products. No analytics in the app or the editor.
- The visitor counter (Cloudflare) stays on the website.
- The installer stays signed by Adeeb on his PC, never in GitHub.

## Known and left, only when he asks

- Sheets has no PRICE, YIELD, DURATION, VDB, MDETERM, CELL (they show #NAME?); AND and OR ignore typed text such as "FALSE".
- PDFBrick Web: Save on a PowerPoint file gives a PDF. Ask him.
- The command line refuses a PDF locked against changes (the window opens it). Ask him.
- A page that is only a photo takes about 2 minutes in OCR. PDF to images has no Cancel.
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
