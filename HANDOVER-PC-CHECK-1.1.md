# PDFBrick 1.1: deep check on Windows before release

*For the Claude session on Adeeb's Windows PC, 6 December 2026. Branch `dev-1.1`; 1.0.0 is the live release.
Everything below was built and tested on Linux and in Windows CI. What only a real Windows PC can show is what this
check is for.*

## Rules (do not break)

- Work on `dev-1.1` only. Nothing to `main`, no tags, no GitHub releases.
- Commit as Adeeb: `git -c user.name=Adeeb -c user.email=48024041+adeeb111@users.noreply.github.com commit ...`. Add new commits on top;
  never force-push or rewrite pushed history.
- Before every commit: `npm run typecheck`, `npm test`, `npm run check:comments`, and `cargo test` in `src-tauri`.
- Never `//` after code: write `/* note */` (CLAUDE.md explains why).
- Every new `t()` string needs fr, es, ar, bn and zh entries (Spanish uses tú).
- Never replace or re-upload `PDFBrick-Setup-Store.exe`. Never change or remove an existing line of the Cloudflare
  worker's FILES map.
- The website never names or compares other products.
- Report first. Fix only small, clear bugs; ask Adeeb before anything that changes how a feature works.

## Get the build

```
cd C:\Users\you\PDFBrick
git fetch origin
git checkout dev-1.1
git pull origin dev-1.1
npm ci
npm run typecheck
npm test
cd src-tauri
cargo test
cd ..
pip install Pillow
python src-tauri/windows/make_card.py src-tauri/windows/card VERSION
npx tauri build
```

`make_card.py` draws the installer's pictures, which are not in the repository; VERSION is the one in
`src-tauri/tauri.conf.json`. CI runs it too.

The installer lands in `src-tauri\target\release\bundle\nsis\`. It is unsigned: Smart App Control or SmartScreen may
block it on this PC, which is expected here (signing is a separate step).

## What is new in 1.1 (since 1.0.0)

| Area | What to know |
|---|---|
| Text | 37 languages; Indic, Burmese and Khmer copy, search and read aloud as they read; OCR in those 37; the app itself is in 6 |
| Saving | Every edit is checked against the page it changed; reorder keeps inherited page settings |
| Inspect | Structure, Font Doctor, Earlier versions (saves inside one PDF), Size (what takes the space), Preflight |
| Forms | XFA detected; answers in and out as JSON, CSV, XFDF, FDF |
| AI | Edit ▸ Assistant, Settings ▸ Intelligence. Desktop only. Preview before anything leaves the PC; keys in Windows Credential Manager; a new Local or Custom address asks once in a Windows dialog |
| MCP | `pdfbrick mcp`: 5 tools over stdio, at most 2 runs at once, never writes over an existing file |
| Files | Right-click ▸ Show in folder |
| Website | Hero film (light and dark), short tool-card lines, SEO pages regenerated |

## The check, most important first

### P0: install and everyday use
1. Install per-user without admin. Open a PDF by double-click and by right-click ▸ Open with.
2. Edit, save, close, reopen: the change is there and no "not saved" warning is wrong.
3. Right-click a tab ▸ Show in folder: Explorer opens with the file selected. Also for a file on a network drive or a
   path with a short name.
4. Uninstall from Settings ▸ Apps: the install folder is gone (find it first: Start menu shortcut ▸ right-click ▸
   Open file location).

### P0: AI Assistant (never tried with real keys)
1. Settings ▸ Intelligence: add a real key for one provider. Check it shows in Credential Manager (Windows
   Credentials), and that Remove takes it out.
2. Edit ▸ Assistant: the preview shows exactly what will be sent; Cancel sends nothing.
3. Local mode with Ollama (`http://localhost:11434`): the first request opens the Windows dialog. Don't allow means
   nothing is sent. Allow is remembered (`%APPDATA%\io.github.adeeb111.pdfbrick\ai-addresses.json`).
4. Insert below adds one blank paragraph first (known, accepted) and one Undo removes it all.

### P0: MCP with Claude Desktop (never run on Windows)
In `%APPDATA%\Claude\claude_desktop_config.json`, with the installed exe's full path (Start menu shortcut ▸
right-click ▸ Open file location), each `\` written as `\\`:
```
{ "mcpServers": { "pdfbrick": { "command": "C:\\path\\to\\PDFBrick.exe", "args": ["mcp"] } } }
```
1. Claude Desktop lists the 5 tools. `list_tools`, `read_text` and `check_pdf` on a real file work.
2. `run_tool` compress with a new output path works; with an existing file as output it is refused; a relative path
   is refused.
3. Ask for three slow runs at once: the third is refused with "already running 2 tools".
4. Quit Claude Desktop during a run: no `pdfbrick.exe` left in Task Manager.
5. No `pdfbrick-mcp-*` left in `%TEMP%` an hour later (the next `pdfbrick mcp` start sweeps them).

### P1: the new inspection tools on real files
Use files from the wild, not only the test fixtures: a large scanned PDF, a signed PDF saved several times, a
government form with XFA, a print-shop PDF.
- Earlier versions: lists each save; Compare and Open as a copy work.
- Size: the bars add up; Shrink and Tidy make a smaller file that still opens in Acrobat Reader and Edge.
- Preflight: print, archive and screen give sensible results; a huge page says it was too large to check in full
  and never freezes.
- Forms: export answers as XFDF and FDF, import them into a clean copy, open in Acrobat Reader: the answers match.
- Bengali: copy a Bengali sentence from a PDF into Notepad and search for a Bengali word: both read correctly.

### P1: website
`cd site` then `python -m http.server 8765`, open `http://localhost:8765`.
- Hero film beside the headline from 1040 px; hidden on a narrow window. Switch theme: the film switches.
- Windows Settings ▸ Accessibility ▸ Visual effects ▸ Animation effects off: a still picture, nothing plays until the
  button is pressed. Tab to the button: Enter plays and pauses.
- No tool card ends in "…" at any window width.

### P2: signing (when the certificate is used)
After signing, `Get-AuthenticodeSignature` must show `Valid` for `pdfbrick.exe` and the setup exe. The uninstaller
is created inside the installer in CI, so it is unsigned in today's flow; Smart App Control may block it. Decide
whether to build and sign on this PC instead (Tauri's `signCommand` signs the exe, installer and uninstaller).

## Known limits (not bugs)

- The AI Windows dialog is English only, like the other messages from the Rust side.
- MCP reads any file the Windows account can read; limiting it to chosen folders is an open decision.
- Preflight is a quick check, not a PDF/A or PDF/X certification (the app says so).
- The hero film's start frame could not be tested locally on Linux (no seeking on the test server).

## Report back

Write findings to `CHECK-RESULTS-1.1.md` in the repo root, one row each:

| ID | Severity (P0/P1/P2) | Where | Steps | Expected | What happened |
|---|---|---|---|---|---|

Attach screenshots in `check-results\`. Commit the report (and any small fixes, each in its own commit) to `dev-1.1`
and push. Then stop: release is Adeeb's call.
