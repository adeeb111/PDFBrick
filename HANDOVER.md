# Handover: what is true now

Last rewritten 22 December 2026. The only handover. Rewrite it at the end of your session.
## 1.4 (this branch, `dev-1.4`, for 2027)

**1.3.0 goes out first, from `dev-1.3`.** A fix made there is merged in here. Everything below "In one minute" is about 1.3. His decisions of
22 December: all five stages in one release, in this order, our own code only (nothing taken from another product's source).

| Stage | State |
| --- | --- |
| 1. AI apps change real Office files | **built.** Left: seen on Windows, the results opened in Microsoft Office, one real AI app using it |
| 2. Every AI change can be reviewed | Word's changes from AI apps are marked already. Left: review in Write, Sheets and Slides; back to before an AI turn; words hidden from AI everywhere |
| 3. Decks, sheets and web pages from a sentence | not started |
| 4. Sequence diagrams, mind map of a document, Visio export | not started |
| 5. .doc, .xls, .ppt as editable copies; Word file of two versions' differences; links between notes | not started |

Stage 1: `office/changes.ts` (what can be changed, all or nothing, read again after), `office/write-file.ts` (the one writer, windows included),
`office/page-pictures.ts` (pages as pictures), `app/cli-office.ts` (`pdfbrick office`), `mcp.rs` (`read_office`, `change_office`, `check_office`,
`page_pictures`: 13 tools now), `skills/pdfbrick/SKILL.md` and `skill.rs` (Settings > Intelligence puts it in place). A new change goes into
`TAKES`, the door's `CHANGES` text and the skill file. Test: `tests/office-changes.test.ts`. Seen on Linux with the real program; **not checked on Windows, nor in Microsoft Office.** Website, README and
the agents page still say 9 tools: they change with the release. Commits so far say [skip ci], so no Windows build was made.
Found on the way, **also wrong in 1.3**: underline and strike-through round words with their own font were missing in PDFs and prints, so tracked
changes ran together (`text/layout.ts` `decoOf`). On Linux, charts are missing in page pictures; in Chrome they are there.

## In one minute

- Branch `dev-1.3`: **1.3.0 is the next release. 1.2.1 is skipped** (his decision, 22 December); all of it is in here. Live release: **1.2.0**
  (16 December 2026), on `main`. Version numbers, `RELEASE-NOTES-1.3.0.md`, CHANGELOG, website facts and tool pages (83 tools) are done.
- **21 and 22 December: a review team, then ten rounds by helpers, five of them independent testers.** Everything they proved is fixed here with
  a test, but for the list "Known and left". The worst: Sheets gave wrong numbers without a word (nearest lookups with blank rows, DSUM, MAXIFS),
  and Redact could leave words in hidden parts of a file or in a kept copy.
- **Seen on real Windows** (GitHub's, the installed program clicked through): `tools/e2e/windows/check.py`. To run it for a build: put the number
  of its "Windows build" run in `tools/e2e/windows/run.txt` and push a branch `check/<name>`; pictures are in the run's artifact `pc-check`.
  It sets WebView2's debugging port in HKLM of that throwaway PC only.
- **The build to hand out: run 51129873213** (commit 86de59af, 22 December; Actions > the run > Artifacts > `pdfbrick-windows`). All tests
  green, and on real Windows 94 of 94 checks passed. Commits after it change only this note. Not signed yet. **Nothing is left to build
  for 1.3.0: it waits for his PC round.**
- Last fixed on 22 December: two PDFBrick programs saving one file at the same moment take turns (`files.rs` `Between`); PDFBrick Web saves
  a presentation as PowerPoint (`office/saveas.ts` `downloadOffice`); a change made just as a deck opens is saved (`office/newfile.ts` `keep`).
- Formulas have one implementation each (`src/office/formula.ts`), checked against LibreOffice, not against Excel itself.
- **Website for AI agents:** `site/agents/` from `content/agents/` and `geo/agent-tools.json`. After changing a tool: `npm run agent-tools`.

## Left for his PC (what GitHub's Windows cannot do)

1. Convert a Word file **with Microsoft Word installed**: the receipt shows. Print one page on paper if a printer is at hand (the PC has none).
2. Connect one real AI app with the snippets of `content/agents/page.md` (fix the page if one is wrong) and read a PDF.
3. Chart to table on a bar chart saved as PDF by Excel and by PowerPoint: compare with the sheet.
4. Open one of your own workbooks in Sheets and compare its totals with Excel.

## Then the release (his steps)

1. Merge: `git fetch origin`, `git checkout main`, `git pull --ff-only origin main`, `git merge --ff-only origin/dev-1.3`, `git push origin main`.
2. Tag: `git tag v1.3.0`, `git push origin v1.3.0`. Make a **draft** release for the tag on GitHub.
3. Actions > Windows build > Run workflow, "Use workflow from" the tag `v1.3.0`, and `v1.3.0` in the box: it puts the files on the draft.
4. Sign the installer from the draft, put it back in its place, correct the `.sha256` file and the SHA-256 line in the notes. Publish.

If the PC round finds a fault: fix it on `dev-1.3`, wait for the build, run the Windows check on it, change the run number above.

**After the merge, watch:** `pages.yml` is two jobs now (npm without the write token) and its publish side ran by hand only. The website job is
red until 1.3.0 is published. Still open and small: one page on a real printer, measured with a ruler (the PC has no printer).
**Branches that can go** (a session may not delete them): `wip/1.2.1`, `wip/1.3`, `check/windows-1.2.1`, `check/windows-1.3` (after the release).

What is new in 1.3 and its known limits: `HANDOVER.md` on `dev-1.3`.

## Decided, don't ask again

- Ask has one engine, MindBot. The old one is gone.
- "Update all" in Brick Graph also changes live values inside text.
- The website never names or compares other products. No analytics in the app or the editor.
- The visitor counter (Cloudflare) stays on the website.
- The installer stays signed by Adeeb on his PC, never in GitHub.

## Known and left, only when he asks

- Sheets still shows #NAME? for ASC, BAHTTEXT, DBCS, PHONETIC, INFO, FILTERXML, GETPIVOTDATA, GROUPBY, PIVOTBY, REGEX*, FORECAST.ETS* and seven kinds
  of CELL. Euro columns where every price has three decimals (1.659 €) are read as thousands.
- Mermaid: in dense diagrams a line can cross a part's title; sequence, class and state diagrams are not read. OCR: a form drawn all in boxes reads 0 words.
- An older save that ends after a newer one says "Not saved" in red, though the newest version is safely in the file.
- Workflows refuse a PDF locked against changes, in the window and the command line.
- "Looks like the PDF" (PowerPoint) of a sideways scan after OCR is jumbled.
- Write, Sheets and Slides on a phone don't have their own layouts like Draw does.

## Finished, don't check again

The bug hunt of 1.1 (1,246 findings, closed 12 December) · the audit PB-A01 to A18 · the 86 findings on 1.2.0 · WebBrick (`.brickweb`,
`docs/brickweb-1.md`) · MindBot pilot bugs (fixed in MindBot) · the illustrated lessons for every tool.

## Traps that cost time before

- `check/windows-1.3` has commits of its own: merge it (`-s ours`) before pushing to it again, or the push is refused and an old result looks new.
- The test suite on a busy PC runs into time limits. Run those files alone once, don't hunt for a bug.
- A push with code builds on Windows for 20 to 25 minutes; one with only `.md` files doesn't build.
- Print and Office results can only be judged in the real programs on Windows.
