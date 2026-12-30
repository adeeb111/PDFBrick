# End-to-end scripts

Scripts that drive the running app through WebView2's DevTools port: they click, scroll, measure and read results
inside the real app, and print short JSON. Used for testing on Windows before a release.

## Setup

1. Start the app with the port open and the test files' folder set:
   ```
   $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9222"
   npm run tauri dev
   ```
2. A folder with test PDFs named `bill.pdf` (many pages, colour), `scan.pdf` (a scan), `book.pdf`, `form.pdf` and
   `locked.pdf`. Use copies: Save writes back to them.
3. `$env:PDFBRICK_TEST_DIR = "C:\path\to\test-files"`, set before `npm run tauri dev` too: the app reads only files
   the person chose, and a development build also lets scripts open the files in this folder (`openPaths`).

## Running

`node tools/e2e/cdp.mjs SCRIPT.js [arg]` runs a script inside the app; `node tools/e2e/cdp.mjs -e "expression"` runs one
expression; `node tools/e2e/cdp.mjs --shot out.png` saves a screenshot. Set `T_MS` for runs longer than 2 minutes.

| Script | What it does |
|---|---|
| `crawl.js SCREEN` | Clicks every control on a screen (start, reader, edit, draw, tools, inspect, settings, print, form, sheet, …); reports errors, slow clicks, heavy redraw and layout faults. `node sumcrawl.cjs result.json` summarises. |
| `tools.js 0-24` | Opens each tool's window on bill.pdf. |
| `outputs.js "bill:rotate,compress;scan:ocr"` | Runs tools with their default settings and checks what they make. |
| `print.js`, `formtest.js`, `scroll.js`, `templates.js` | Print Studio modes, Form Studio end to end, a 208-page file, every template. |
| `term.js "cmd1\ncmd2"` | Types commands into the Terminal and returns what each printed. |

`lib.js` holds the helpers every script gets (`click`, `cost`, `audit`, `mod`, `openPaths`) and a guard that blocks
native calls with effects outside the app (saving, moving and deleting files, folders, AI keys and switches, printing, scanning, links, rights
servers, Windows settings); allow one for a test
with `window.__allowNative = ['save_to']`. The crawler saves and restores the app's stored settings around each run.

Notes: Tauri's `invoke` cannot be replaced (it is locked), so the guard sits on `fetch` and `chrome.webview.postMessage`.
In dev mode the app loads changed modules with `?t=` in their address; `mod()` imports the same copy the app uses.

## Web build (Playwright)

Scripts under `web/` drive the browser build with Python Playwright (`pip install playwright && playwright install
chromium`) against a running preview, and print one JSON line (exit code 0 when every check passes):

```
npm run build
npx vite preview --port 4207 --strictPort
python3 tools/e2e/web/save_as_keys.py --url http://localhost:4207/ --pdf copy-of-a.pdf [--where edit|reader]
```

| Script | What it does |
|---|---|
| `web/save_as_keys.py` | Opens a PDF, presses Ctrl+Shift+S, checks the Save as menu opens, picks PDF, and checks one `.pdf` download happens, nothing else is written (no second download, no save-file or folder picker) and the opened file is unchanged. `--where reader`: in the reader, which has no Save as button, the key is Save as itself (one download, no menu). |
