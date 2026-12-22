# Handover: what is true now

Last rewritten 22 December 2026. The only handover. Rewrite it at the end of your session.

## Start here (22 December, evening)

- **1.3.0 needs a new Windows build.** Build 51129873213 lacks everything below. Nothing below has been seen on Windows.
- **The newest code is on `claude/vigilant-curie-d7597p`** (`dev-1.3` plus the fixes). `dev-1.3` doesn't have them yet.
- **Five independent testers are done** (Office, PDF tools, security, AI door, website and app). No crash or damaged file. Fixed, each with a
  test unless said: `tests/security-1-3`, `office-1-3-numbers`, `pdf-1-3-tools`, `cli-1-3-agents`, `agent-tool-list`. Seen in Chromium: Compress
  on turned photos, deleting pages beside framed links, the reading bar at 1024 px, What's new, the hidden Assistant tab.
- **Not run:** the whole test suite on the last commit here (GitHub runs it when `dev-1.3` is pushed), any Windows build. `mcp.rs` passed its 26 tests
  in a small crate of its own; the rest of the Rust code is unchanged.
- **Found and left (he chooses):**
  - AI apps: cancelling a call doesn't stop the job, which keeps one of the two places until it ends. `pdfa` says what fails a strict
    validator in `messages`, not `warnings`. An output named `x.xlsx` gets PDF bytes. MCP version 2025-03-26 is accepted, its batches aren't.
  - Sheets: cut and paste leaves the file's own notes and links behind. `+5` in a CSV stays text (phone numbers). Database reads `0,125` in a
    comma CSV as 125. Dashboard counts a "Total" row as data.
  - PDF: Edit bookmarks drops colours and bold; an answer in a password field is drawn in clear; Pages per sheet drops attachments without a word;
    Bengali and Arabic answers lose the field's frame.
  - Security: JPEG 2000 pictures keep their own details after Secure Export. Attachments saved from the window: Windows' internet mark not checked. French and Bengali mix formal and informal address.

**To build on his PC** (a local session in `C:\Users\you\PDFBrick-dev`; the cloud can't reach this PC). Look at `git status` first: work of his that isn't
committed stays as it is. In PowerShell, stopping at the first one that fails:

1. `git fetch origin claude/vigilant-curie-d7597p`, `git checkout claude/vigilant-curie-d7597p`, `git pull --ff-only`
2. `npm ci`, `npm run typecheck`, `npm run check:comments`, `npm test`, `cargo test --manifest-path src-tauri/Cargo.toml`
3. `python -m pip install pillow==12.3.0`, then `python src-tauri/windows/make_card.py src-tauri/windows/card 1.3.0` (the setup's pictures)
4. `npm run bundle:fetch`, then `npx tauri build`. The installer: `src-tauri\target\release\bundle\nsis\*-setup.exe`

**Never run `tools/e2e/windows/check.py` on his PC:** it installs, removes and writes into Documents. It is for GitHub's throwaway Windows.
Start the setup by double-click, not only with `/S`. Then do "Left for his PC" below.

**The build to publish is GitHub's, from the tag, not the one made on his PC** (the statement of which commit made it comes from there). Before the
release steps, with his yes: `git checkout dev-1.3`, `git pull --ff-only`, `git merge --ff-only origin/claude/vigilant-curie-d7597p`,
`git push origin dev-1.3`. That push builds on GitHub; run the Windows check on that build and put its number below.

## In one minute

- Branch `dev-1.3`: **1.3.0 is the next release. 1.2.1 is skipped** (his decision, 22 December); all of it is in here. Live release: **1.2.0**
  (16 December 2026), on `main`. Version numbers, `RELEASE-NOTES-1.3.0.md`, CHANGELOG, website facts and tool pages (83 tools, 66 for AI apps) are done.
- **Seen on real Windows** (GitHub's, the installed program clicked through): `tools/e2e/windows/check.py`. To run it for a build: put the number
  of its "Windows build" run in `tools/e2e/windows/run.txt` and push a branch `check/<name>`; pictures are in the run's artifact `pc-check`.
  It sets WebView2's debugging port in HKLM of that throwaway PC only.
- **The last full build: run 51129873213** (22 December), out of date: don't sign or publish it. The next build's number goes here.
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
- "Looks like the PDF" (PowerPoint) of a sideways scan after OCR is jumbled.
- `redact` over MCP refuses words split over lines. OCR takes 24 to 30 s on a dense turned page.

## Traps that cost time before

- `check/windows-1.3` has commits of its own: merge it (`-s ours`) before pushing to it again, or the push is refused and an old result looks new.
- The test suite on a busy PC runs into time limits. Run those files alone once, don't hunt for a bug.
- A push with code builds on Windows for 20 to 25 minutes; one with only `.md` files doesn't build.
- Print and Office results can only be judged in the real programs on Windows.
