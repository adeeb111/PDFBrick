# PDFBrick 1.1: results of the Windows checks

Two checks: the second (7 and 8 December 2026, below) covers everything added since the first (6 December, after it).

# Second check, 7 and 8 December 2026

*Windows 11 Pro (build 26300). Builds of `dev-1.1` made on this PC, the last one at `7e31a7f` (the fixes in the
commit of this report are covered by tests only). `npm test`: 3,390 of 3,390. `cargo test`: 73 of 73.*

No known P0 or P1 is open. What is left before a release is at the end of this part.

## The handover's list

| ID | Result |
|---|---|
| PC-1, PC-2, PC-3 | Pass |
| PC-4 | Opening passes. The menu entries after an uninstall were not looked at |
| PC-5 | Passes in Edge and Chrome, offline, with the page made by Web Studio in the browser build. The desktop Save window was not driven |
| PC-6 | Passes in the app (the files were compared) |
| PC-7 | Passes. The only outside address in a saved page, `local.adguard.org`, is put there by AdGuard on this PC |
| PC-8 | Not tested: it needs the work PC |
| K-1 | As stated: kept in the browser's storage |
| K-2 | As stated: pages come as pictures |
| K-3 | Fixed |
| K-4 | The frame works in the saved page |
| K-5 | Said under the map |
| K-6 | As stated: 8 classic chart kinds on the sheet |
| K-7 | As stated: about 30 functions; others are reported |

## Findings 014 to 120

All have a verdict, and all that were faults are fixed.

| How it was checked | Findings |
|---|---|
| Fixed before this check | 014 to 027, 029 |
| Reproduced, then fixed | 030, 032, 035, 041, 042, 050 to 052, 059 to 061, 063, 064, 068 to 076, 089 to 115 |
| By reading the code and tests | 028, 031, 033, 034, 036 to 040, 043 to 049, 053 to 058, 062, 065 to 067, 077 to 088, 116 to 120 |
| Kept as a limit | 034 (Paint to web keeps the drawing as a picture), 078 (a link's query is not given to the page in the browser preview) |

The later reviews were cleared too: round 2 (518 findings: 382 fixed, 14 fixed already, 99 not faults, 19 limits, 4
decided by the owner) and the automation engine (288: 241 fixed, 30 limits, 17 not faults).

## New faults found in this check, all fixed

| No. | Area | What was wrong | Commit |
|---|---|---|---|
| 121 | Database Studio | Saves lost, a delete right after opening, "30 largest" in the wrong order, today's date in UTC, large SQLite numbers, CSV cut at 200,000 rows, text turned into formulas | `90b0987` |
| 122 | Redaction | A photo's rotation tag moved the black box; pictures with a `/Decode` list came back negative | in `dev-1.1` |
| 123 | Dashboards and charts | Totals of only the first 2,000 rows; live charts drew percentages 100 times too large | in `dev-1.1` |
| 124 | Automation engine | The faults of the engine review, and text ending in Windows letters read as UTF-8 | `d722ed9` |
| 125 | Conversion | RTF letters doubled after `\u`, `\rightarrow` read as `\right` | `aa65029` |
| 126 | Terminal, Publish, Draw | Results sent to `~/` failed; at most 60 pages counted; screenshots landed half off the page | `c77da9c`, `a807153`, `a283047` |
| 127 | Sheets | Text starting with an apostrophe lost it on saving | `b4bbcb4` |
| 142 | Updates | Check for updates could never work | `f223027` |
| 143 | Excel conversion | It could refresh a workbook's data connections | `9cede10` |
| 144 | Databases | No way to delete a database, a table or saved print settings | `20cf9a0` |
| 145 | Command line | A run that was ended did not say what it left | `1eab33f` |
| 146 | Ask PDFBrick | Totals of every invoice for a question about one; totals read from subtotals; an edited open file answered from its old text; attached PDFs not read; dates read as sums | `e927434` |
| 147 | Sheets | Amounts in €, £ and ¥ in a CSV lost their sign | `924582e` |
| 148 | Ask PDFBrick | A name three letters off taken as a spelling guess; another file's line given as the answer; "Verified" on a line that did not answer; useless Linux commands | `7e31a7f` |
| 149 | Ask PDFBrick | "Make all PDFs smaller" after another request kept that request's steps | with this report |

Numbers 128 to 141 are the security review (PB-128 to PB-141), which came in with the merge `e927434`.

## The automation engine in the real app

| Checked | Result |
|---|---|
| Dry run | Moves nothing |
| Damaged and locked PDFs | Go to Review, each with its reason |
| A run ended part way | The next one finishes: 150 of 150 files, each done once |
| Two runs at once on 80 files | No file done twice |
| A file open in another program | Left alone |
| Bengali and accented names, a 297-character path | Work |
| Watched folder, chosen in Windows' own folder window | 3 files done, 1 damaged file in Review |
| Window closed to the tray | The folder goes on; an earlier result is not overwritten |
| Pause, Resume, Open and Quit in the tray menu | Work. Paused files wait |
| A file put in the folder while PDFBrick was not running | Done after the next start |

## Ask PDFBrick in the real app

| Checked | Result |
|---|---|
| About 40 questions on a folder of 9 test files | Right, or "not in your files", after the fixes above |
| Totals and comparisons of invoices | Right to the cent, each file listed |
| Questions on a workbook | Worked out by Sheets' formulas; the formula is shown |
| Questions about PDFBrick, its features and code | Answered from the documents and notes of the same version |
| A flow run from the chat | Runs; the result is saved |
| A stand-in model on this PC that lies, sends junk, HTML or errors | Its answer is not shown; the files' own lines are |
| Text hidden in a PDF, with orders for AI tools | Not sent to the model |
| Offline mode | No request reached the stand-in server |

## Choices made, to know about

- A fused table's rows are recognised by their values: a renamed label counts as new, and the old one as missing.
- A live value whose source is gone keeps what it says and is listed.
- Undo everywhere leaves out files changed since.
- Amounts in different currencies are not added together; unclear dates and unlike units are not compared.
- A `totals` check fails when it finds no totals.
- The site preview leaves scripts out.
- Ask PDFBrick is in English only in 1.1. It finds text in files in any language.

## Not tested

- AI with a real key, a real Ollama, Claude Desktop.
- The work PC (PC-8), the new file icons in Explorer, and the installer's steps in the last build.
- Start with Windows (the setting was left off on this PC).

## Before the release

1. Version number, release notes and What's new (the build still says 1.0.0).
2. Signing the installer in GitHub: later, by Adeeb.
3. Decided on 8 December and built: a redaction does not pass while an attached file still has the word. The file stays
   as it was, and the message says what to do.
4. The Store listing for 1.1 is in `docs/store-listing-1.1.md` (1.0 was refused for a keyword, rule 10.1.3).

# First check, 6 December 2026

*6 December 2026, Windows 11 Pro (build 26300), 125 % screen scale, Smart App Control off. Build: `dev-1.1` at
`60dc834`, made on this PC with `npx tauri build`. The fix for W03 was checked in a second build.*

No P0 found in what was tested. Three P0 items could not be tested here (real AI keys, Ollama, Claude Desktop itself):
see "Not tested".

## Findings

| ID | Severity | Where | Steps | Expected | What happened |
|---|---|---|---|---|---|
| W01 | P1 | Opening PDFs with many objects | Open IRS Publication 17 (3 MB, 142 pages, 70,588 objects) or NIST SP 800-53r5 (6 MB, 492 pages) | A few seconds | 24.3 s and 21.4 s. pdf-lib waits with `setTimeout(0)` after every 100 objects, and opening made about 3,000 to 3,600 such waits. With only those waits made instant in the running app: 3.5 s and 3.3 s. `pdfbrick check` takes as long in 0.8.1, so probably not new in 1.1. Saving waits the same way |
| W02 | P1 | Form answers in Bengali | Put a Bengali answer into a text field of the IRS W-9 (`fillForm`, run from a test script), open the result | The answer shows | Blank in PDFBrick, dots in Acrobat Reader. The stored value is right. `fillForm` leaves text that needs shaping "for the viewer"; by the code, Arabic goes the same way (not tried). Screenshots W02 |
| W03 | P1, **fixed** | `pdfbrick check --contains`, MCP `check_pdf` | Type "SECOND UNSAVED" in a text box, save, check for it | PASS | FAIL, though Find finds it. Letters placed one by one (kerning) were joined with spaces. Fixed with a test; PASS in the rebuilt app |
| W04 | P1 | Command line and MCP, `%TEMP%\PDFBrick-command-line` | Run any tool | The run's browser data is removed at the end | It stayed: 44 folders, 318 MB after this check. Most were runs that ended well. `remove_own_data` tries for about a second; the likely cause is WebView2 still holding the files (not proven). Leftovers are only cleared by a later run, after 25 hours. No document text was found in them by a search for two words |
| W05 | P2 | Inspect ▸ Size, "Shrink pictures" | Scanned book with JPEG 2000 pictures (24.2 MB) | About what the button says | "up to 10.7 MB"; saved 0.2 MB. The figure is always half of all pictures |
| W06 | P2 | Inspect ▸ Size, "Attached files" | IRS W-9 (XFA form) | No attached files | "Remove the attached file, up to 47 kB"; saved 7 kB. The form's own XFA parts are marked `/EmbeddedFile` and counted as attachments |
| W07 | P2 | MCP | Force-end the `pdfbrick mcp` process during a run | The run stops | It went on for more than 13 s and still wrote its output file. Closing the connection does stop the runs. A Windows job object would cover both |
| W08 | P2 | Edit ▸ Home ribbon | Open Edit at the window's default size | One row | The Save group falls to a second row of its own. Screenshot W08 |
| W09 | P2 | Local AI | Any request to `http://localhost:11434` with a server on 127.0.0.1 only | Starts at once | About 2 s before each request, most likely IPv6 tried first. Ollama listens on 127.0.0.1 by default |
| W10 | P2 | Uninstall | Allow an AI address, uninstall | The private lists go | `ai-addresses.json` stays. `hooks.nsh` has no line for it, nor for saved AI keys (that part read in the code, not tried) |
| W11 | P2 | Status bar | Type in a new text box | "Not saved" | It says "Saved" until the text is committed. Closing the window does ask, and Save keeps the text |
| W12 | P2 | Unsaved mark | Assistant ▸ Insert below, then Undo | Back to saved | The text is back as it was, but the file stays marked as changed and closing asks |
| W13 | P2 | Search panel | Search in one file, open another | Results for the file shown, or none | The first file's results and "1 of 12 hits" stay |
| W14 | P2 | MCP `run_tool` | `remove-pages` without `confirm` | Refused, as the tool's description suggests | It ran, into a new file (the original is untouched). The message says "Ctrl+Z brings it back", which means nothing there |
| W15 | P2, **fixed** | Tests | `npm test` with Node 26 | Pass, as in CI (Node 22) | 3 failed with "SOI not found in JPEG": pdf-lib ignores where a slice starts in its buffer, and Node 26 gives small files as slices. The tests now pass a copy |
| W16 | P2 | Handover, "Get the build" | Follow the steps on a clean checkout | Builds | `python src-tauri/windows/make_card.py src-tauri/windows/card VERSION` (needs Pillow) is missing from the steps; CI runs it before the build |
| W17 | Before release | Version | Look at the installer | 1.1.0 | The build still calls itself 1.0.0 |

## Fixes after the check

The table above is how `60dc834` behaved. "App" below means checked in a built app; "tests" means automated tests only;
"code" means written, not yet tried.

| ID | What changed | Checked |
|---|---|---|
| W01 | pdf-lib stops for the window after every 1,500 objects, not every 100 (50 when saving): `core/pdf-lib-limits.ts` | Tests. Opening times not measured again yet |
| W02 | Answers that need shaping or several fonts are drawn into the field with their fonts: `forms/draw-shaped.ts`. Passwords, one-letter-a-box fields and turned boxes are still drawn by the PDF reader, and PDFBrick says so | Tests. Not yet seen in PDFBrick or Acrobat |
| W04 | A run closes its window, waits for WebView2, then removes its folder. The next run clears what an ended run left, 1.0's included | App: 9 of 10 runs left nothing. For the tenth, WebView2 is now ended after 2 s: code |
| W05, W06 | "Shrink pictures" counts only pictures Compress can shrink. Attached files are only those a file description leads to | Tests |
| W07 | The MCP server's runs end with it (a Windows job object) | App: force-ended, the run stopped and wrote nothing |
| W08 | On Home, Review, Mark and Colour are left to the Insert tab on narrower windows | Browser: one row at 1366 px in all 6 languages. French at 1280 px still takes two |
| W09 | "localhost" is tried on 127.0.0.1 first | Tests |
| W10 | Uninstalling (not updating) removes the AI addresses and AI keys | Code |
| W11 to W13 | Unsaved drawings show in the status bar; a change that puts the saved drawing back is clean; results follow the file shown | Tests (W12, W13), code (W11) |
| W14 | What the command line says leaves out Undo, and "Made a copy" comes only once the file is written. The MCP text for `confirm` says what it does | App |
| W16 | The step is in the handover | Nothing to run: a written step |
| W17 | Left for the release | Not yet |
| W18, new | Opening Edit within a frame of scrolling could label page 1 as the last page, so text could go onto the wrong page. A view that has been left no longer sets the page | Tests |

Findings PB-NEW-014 to 023 came from a separate source review. For 014 to 019 only the one-line summaries were at hand.

| ID | What changed | Checked |
|---|---|---|
| 014, 020 | A call's place is taken before its thread is made | App: of 10 calls at once, 2 ran and 8 were refused |
| 015 | `pdfbrick mcp --folder DIR` keeps calls to those folders, links resolved. It is optional: without it an AI app can name any file the person can open. Saving no longer tells the page which files exist | App (`--folder`), tests |
| 016 | Limits on what pdf-lib streams, PNG data, colour profiles and Office files unpack to | Tests |
| 017, 022 | The desktop app writes the whole AI request and shows exactly that in a window of its own. Only that window can say Send. A model on this PC is not asked about; one elsewhere on the network now is, each time. The whole address is approved, not only its host | Tests. The window not yet tried |
| 018, 023 | Each call has its own folder. Only real folders with exactly PDFBrick's naming are cleared, never links | Tests; App for the clearing |
| 019 | Only the first 4 KB of an AI error is read | Code |
| 021 | `--new-only`: the output's name is taken in one step that fails if it is in use | App: a file made during the run was left alone. Tests: 8 threads, one name |

## What works

| Area | Checked |
|---|---|
| Install | Over 0.8.1 and fresh, without admin; 19 s for the upgrade |
| Open | From the exe with a path, as Open with does: spaces and brackets, short (8.3) names, a second file into the open window, an encrypted CRA form |
| Save | Edit, save, close, reopen: the change is there. Closing with changes asks |
| Show in folder | Explorer opens with the file selected, for a normal path and a short name |
| Uninstall | Install folder, shortcuts, right-click entries and the Apps entry are gone |
| AI key store | A dummy key showed in Credential Manager; Remove took it out |
| AI sending (a stand-in server, not a real model) | Don't allow: nothing sent. Allow: remembered. Preview Cancel: nothing sent. Send: exactly the text in the preview. Insert below, one Undo takes it all back |
| MCP (a test client, not Claude Desktop) | 5 tools; all used on real files; Bengali and accented output name; existing output and relative paths refused; third call refused; ping answered while busy; temporary files older than an hour swept |
| Earlier versions | Both saves in the W-9 listed; Compare and Open as a copy work |
| Size, Preflight (Print), Fonts, Structure | W-9 and a 568-page scanned book: longest freeze 1.4 s. Size bars add up |
| Form answers | IRS W-9 and 1040 through JSON, CSV, XFDF and FDF into a clean copy: all match. Run through the app's code, not its window. The W-9 filled from FDF opens in Acrobat Reader (but see W02) |
| Compress | The compressed scanned book opens in Acrobat Reader |
| Bengali | Copy keeps the letters and the line break; search finds each word |
| Website | Film from 1040 px, hidden at 1039; follows the theme button; still with reduced motion until Enter plays it, Enter pauses; no cut-off text at 12 widths from 320 to 1920 |

## Not tested

- AI with a real provider key, and with a real Ollama (not installed here).
- Claude Desktop itself. On this PC it is the Store version and `%APPDATA%\Claude` does not exist, so the config path in
  the handover needs checking.
- Double-click and Explorer's Open with menu (another program is the PDF default here), and network drives.
- A PDF signed and saved several times, a dynamic XFA form, a print-shop PDF, a page too large for Preflight.
- Size ▸ Tidy; Preflight's Archive and Screen; results opened in Edge; all Inspect tabs on the two slow files of W01.
- Signing. The uninstaller is unsigned, as the handover says.

## Tests before the commits

Typecheck, comment check and `cargo test` (42) pass. `npm test` with its usual settings did not pass in one go here
after the fixes: 11, then 27 tests failed, nearly all on time limits, different ones each time, on a laptop slowed by long
builds. With 4 workers and a 30 s limit, 2,276 of 2,277 passed; the last, a 500 ms speed check, then passed 3 times of 3
in a smaller run. CI should confirm.
