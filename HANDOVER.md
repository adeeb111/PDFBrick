# Handover: what is true now

Last rewritten 22 December 2026. The only handover. Rewrite it at the end of your session.

## Start here (22 December, night)

- **The build for the PC round is GitHub's run 51169407254** (`dev-1.3`, commit a4ce86b1, artifact `pdfbrick-windows`, unsigned). Still running when this was written: look whether it is green, and the Windows check on it still has to run.
- **Six independent hunters went through 1.3** (first day, lost work, calculations, memory, Windows code, untested parts). What they found is fixed;
  the list is in CHANGELOG under "Fixed after independent testers". Tests: `lost-work-*`, `first-day`, `maths-1-3*`, `memory-hunt-1-3`,
  `fix13-pdf`, `office-1-3-fixes`, `numbers-1-3-fixes`, `cli-aidoor-fixes`, `web-charset`, `tables-spaced-rows`, `terminal-as-bash` and others.
- **Changed on purpose, he may notice:** form sums `2^3^2` = 64 and PRODUCT skips empty fields (as Excel); after Save as an Excel file, Ctrl+S goes
  into that file; Notes opens the notebook last changed; a very big PDF flattened many times offers fewer Undo steps.
- **Found and left (he chooses):**
  - A workbook open in Sheets isn't brought back after a crash (HOW-TO-USE says so). A restored Word or PowerPoint file saves back, without the parts
    only the original had (it says which first).
  - Attachments saved from the window don't get Windows' internet mark. A damaged `kept.json` loses the kept copies at the next save.
  - In a file over the undo memory limit, the very last Undo can jump back to the original. Split by bookmarks loses bookmark colours.
  - Sheets: cut to another sheet leaves notes and links (it says so). Subtotals in the middle of a table are still counted in Dashboard.
  - AI apps: an output's ending is checked after the work, not before; `rotate` and `extract-pages` take page 1 when no page is given.
  - Trim white margins ignores a page's own unit. draw.io: the web address on a shape isn't kept. Terminal: `set -e` and some of sed aren't done.
  - Words he should choose: French Sheets/Feuilles/Tableur, and two Bengali words for "project". No native speaker has read the new texts.

**To build on his PC** (a local session in `C:\Users\you\PDFBrick-dev`; the cloud can't reach this PC). Look at `git status` first: work of his that isn't
committed stays as it is. In PowerShell, stopping at the first one that fails:

1. `git fetch origin`, `git checkout dev-1.3`, `git pull --ff-only`
2. `npm ci`, `npm run typecheck`, `npm run check:comments`, `npm test`, `cargo test --manifest-path src-tauri/Cargo.toml`
3. `python -m pip install pillow==12.3.0`, then `python src-tauri/windows/make_card.py src-tauri/windows/card 1.3.0` (the setup's pictures)
4. `npm run bundle:fetch`, then `npx tauri build`. The installer: `src-tauri\target\release\bundle\nsis\*-setup.exe`

**Never run `tools/e2e/windows/check.py` on his PC:** it installs, removes and writes into Documents. It is for GitHub's throwaway Windows.
Start the setup by double-click, not only with `/S`. Then do "Left for his PC" below.

**The build to publish is GitHub's, from the tag, not the one made on his PC** (the statement of which commit made it comes from there).

## In one minute

- Branch `dev-1.3`: **1.3.0 is the next release. 1.2.1 is skipped** (his decision, 22 December); all of it is in here. Live release: **1.2.0**
  (16 December 2026), on `main`. Version numbers, `RELEASE-NOTES-1.3.0.md`, CHANGELOG, website facts and tool pages (83 tools, 66 for AI apps) are done.
- **Seen on real Windows** (GitHub's, the installed program clicked through): `tools/e2e/windows/check.py`. To run it for a build: put the number
  of its "Windows build" run in `tools/e2e/windows/run.txt` and push a branch `check/<name>`; pictures are in the run's artifact `pc-check`.
  It sets WebView2's debugging port in HKLM of that throwaway PC only.
- Older builds (51146408174, 51129873213, 51156308118) are out of date: don't sign or publish them.
- **Website for AI agents:** `site/agents/` from `content/agents/` and `geo/agent-tools.json`. After changing a tool: `npm run agent-tools`.

## Left for his PC (what GitHub's Windows cannot do)

1. Convert a Word file **with Microsoft Word installed**: the receipt shows. Print one page on paper if a printer is at hand (the PC has none).
2. Connect one real AI app with the snippets of `content/agents/page.md` (fix the page if one is wrong) and read a PDF.
3. Chart to table on a bar chart saved as PDF by Excel and by PowerPoint: compare with the sheet.
4. Open one of your own workbooks in Sheets and compare its totals with Excel.
5. Report a problem (Help) opens the browser. Convert a deck while PowerPoint has another one open: that one stays open.

## Then the release (his steps)

1. Merge: `git fetch origin`, `git checkout main`, `git pull --ff-only origin main`, `git merge --ff-only origin/dev-1.3`, `git push origin main`.
2. Tag: `git tag v1.3.0`, `git push origin v1.3.0`. Make a **draft** release for the tag on GitHub.
3. Actions > Windows build > Run workflow, "Use workflow from" the tag `v1.3.0`, and `v1.3.0` in the box: it puts the files on the draft.
4. Sign the installer from the draft, put it back in its place, correct the `.sha256` file and the SHA-256 line in the notes. Publish.

If the PC round finds a fault: fix it on `dev-1.3`, wait for the build, run the Windows check on it, change the run number above.

**After the merge, watch:** `pages.yml` is two jobs now (npm without the write token) and its publish side ran by hand only. The website job is
red until 1.3.0 is published. Still open and small: one page on a real printer, measured with a ruler (the PC has no printer).
**Branches that can go** (a session may not delete them): `wip/1.2.1`, `wip/1.3`, `check/windows-1.2.1`, `check/windows-1.3`, `check/windows-1.3-fixes` (after the release).

## Decided, don't ask again

- Ask has one engine, MindBot. The old one is gone.
- "Update all" in Brick Graph also changes live values inside text.
- The website never names or compares other products. No analytics in the app or the editor; the visitor counter (Cloudflare) stays on the website.
- The installer stays signed by Adeeb on his PC, never in GitHub.

## Known and left, only when he asks

- Sheets still shows #NAME? for ASC, BAHTTEXT, DBCS, PHONETIC, INFO, FILTERXML, GETPIVOTDATA, GROUPBY, PIVOTBY, REGEX*, FORECAST.ETS* and seven kinds
  of CELL. Euro columns where every price has three decimals (1.659 €) are read as thousands.
- Mermaid: in dense diagrams a line can cross a part's title; sequence, class and state diagrams are not read. OCR: a form drawn all in boxes reads 0 words.
- Workflows refuse a PDF locked against changes, in the window and the command line.
- "Looks like the PDF" (PowerPoint) of a sideways scan after OCR is jumbled. `redact` over MCP refuses words split over lines. OCR takes 24 to 30 s on a dense turned page.

## Traps that cost time before

- `check/windows-1.3` has commits of its own: merge it (`-s ours`) before pushing to it again, or the push is refused and an old result looks new.
- The test suite on a busy PC runs into time limits. Run those files alone once, don't hunt for a bug.
- A push with code builds on Windows for 20 to 25 minutes; one with only `.md` files doesn't build.
- The Windows code can be checked in the cloud: `apt install mingw-w64`, then `cargo check --tests --target x86_64-pc-windows-gnu`. On Linux,
  `cargo test` fails at times in `two_programs_never_replace_each_others_save`: the lock it tests exists on Windows only.
- Print and Office results can only be judged in the real programs on Windows.
