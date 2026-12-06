# PDFBrick 1.1: results of the Windows check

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
