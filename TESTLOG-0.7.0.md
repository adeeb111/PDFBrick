# PDFBrick 0.7.0: first PC run

Started 2026-11-30 on Windows 11 (Adeeb's laptop), `npm run tauri dev` on `dev-0.7.0`.
Test files: copies in `Desktop\pdfbrick-test\files` (bill, book, scan, form, locked). Originals in Downloads untouched.
Skipped for now (no hardware): printing to paper, queue and cancel, scanner.

| # | Area | Check | Result | Fix |
|---|---|---|---|---|
| 1 | Reader | Page box in dark mode | Fail: white box | `3e56e3f` |
| 2 | Shell | Leaf in small logos | Fail: leaf invisible at 32 px and below | `b70fb40` |
| 3 | Shell | Way back to the start screen with a file open | Missing | `c9b885d` Home tab, pinned tabs |
| 4 | Dev setup | Pages never drawn under `tauri dev` (engine worker got a relative wasm address) | Fail, dev only | `8f7a18f` |
| 5 | Shell | Start screen, New and View menus, Studios list: layout and contrast, light and dark | Pass | |
| 6 | Reader | Open bill (26 pages) 1.7 s; scroll 50-80 ms a jump, pages drawn, page number follows; idle: no redraw | Pass | |
| 7 | Shell | Home tab, back to the file, pin shown on tab | Pass | |
| 8 | Tools | All 79 tools opened on bill.pdf: no errors, no layout faults, right messages where the bill doesn't fit | Pass | |
| 9 | Tools | Remove repeated pages 2.9 s, Document Factory 2.4 s, Make fillable 1.5 s with nothing on screen while they work | Minor: no progress shown | open |

Scripted with `scratchpad/t` (WebView2 DevTools port 9222): `cdp.mjs` runs a test inside the app; `lib.js` audit = clipped
text, overlaps, off-screen, light boxes in dark mode, contrast below 3; `cost()` = DOM changes and long tasks per action.

### Tools run for real (default options, output checked)

| # | Check | Result | Fix |
|---|---|---|---|
| 10 | Add blank, extract, split (zip of 26), pages per sheet (13), booklet (14 sides), fit to paper, crop, rotate | Pass | |
| 11 | Page numbers, watermark, header and footer, stamp, Bates (ABC000001): text lands on the page | Pass | |
| 12 | Compress (result card, 7% smaller), PDF/A (saved, 26 pages), dark copy, page labels, metadata | Pass | |
| 13 | Remove blank, remove repeated: "none found" on bill and scan | Pass | |
| 14 | Remove comments with nothing to remove still made a change (unsaved mark, empty Undo); same in Fill a form | Fail | `4916b2e` |
| 15 | OCR on an Adobe Scan: every page skipped (already has text) but said "No text was found" | Fail: wrong message | this commit |
| 16 | OCR on a picture-only copy: 3 pages, 15 s, 62-84% of the scan app's words (French text, English OCR) | Pass | |
| 17 | Grayscale copy: 300 KB bill becomes 7.1 MB (each page a colour JPEG) | Design limit, the window says pages become pictures | |
| 18 | Locked tax form opens (owner password) and compresses | Pass | |
| 19 | form.pdf (DSD) is a flat form: fill, flatten, fill-many say "no fields" | Pass | |
| 20 | QR code: dialog needs text, so it stayed open with defaults | Not a fault; to check by hand | |

### Fixes from the deeper pass

| # | Check | Result | Fix |
|---|---|---|---|
| 21 | Grayscale copy made a 300 KB bill 7.1 MB (pages as pictures) | Fixed: Saturation-blend layer, 283 KB, text kept, no colour left | `5c5df88` |
| 22 | Print Studio Grayscale only reached the printer driver; preview and Save as PDF stayed in colour | Fixed, same layer | `5c5df88` |
| 23 | confirm() in the desktop app returns a Promise (Tauri dialog plugin), read as yes: unsaved files closed, Redact, Remove pages, Reverse, PDF links, Clear data all went ahead without asking. Also in 0.6.1 | Fixed: in-app ask() and askText(); test keeps confirm/prompt/alert out | `e7fa782` |
| 24 | Dark mode: white text on the light accent, 2.3:1 on every main button | Fixed: near-black on accent in dark mode, 5.7 to 7.9 | `22873e9` |

### Click-every-control crawl (crawl.js)

| Screen | Controls | Errors | Notes |
|---|---|---|---|
| Title bar and ribbon | 17 | 0 | Edit and Inspect tabs about 430 ms (workspace loads) |
| Start screen | 41 | 0 | |
| Reader | 36 | 0 | |
| Draw | 43 | 0 | |
| Inspect | 12 | 0 | |
| Settings | 77 | 0 | only the contrast above |
| Tools | 259 | 0 | only the contrast above |

Test harness lesson: Tauri locks `__TAURI_INTERNALS__.invoke` and `ipc`, so stubbing them does nothing. The guard in
`lib.js` sits on `fetch` (ipc.localhost) and `chrome.webview.postMessage` instead. Before it, the crawl ran native calls
for real: it opened the licence page in the browser, turned off the Explorer menu and changed 11 settings (restored to
defaults, Explorer menu re-registered). The crawler now restores localStorage when it ends.

### Later fixes

| # | Check | Result | Fix |
|---|---|---|---|
| 25 | Print Studio watermark chips in dark mode: red chips about 3.9:1 | Fixed, about 5.6:1 | `e7df9cc` |
| 26 | Print Studio cache key left Grayscale out, so turning it on or off could reuse the other colour | Fixed | `623ecc0` |
| 27 | Closing the window with unsaved changes closed at once; F5 with unsaved changes froze the window for good (Leave site? cannot show in Tauri) | Fixed: closing asks in-app, reload goes ahead and recovery offers the files back. Also in 0.6.2 | `8ab5031` |
| 28 | A page turn rewrote aria-current on every thumbnail (208 DOM changes per scroll step in a 208-page file) | Fixed: 6 changes per step | `55d3f12` |
| 29 | Signing tests timed out at 5 s on a busy CI runner | 30 s | `abd3bd1` |

### End to end (scripts in the scratchpad `t/` folder)

| Area | What was checked | Result |
|---|---|---|
| Print Studio | All 8 modes on the 26-page bill: sheets 26, 13, 14, 130, 13, 26, 26, 26; colour preview drawn; Grayscale takes all colour out; Confidential adds red; Print Doctor ready in 4.2 s | Pass (mode change 1.4 to 1.9 s: slow, not wrong) |
| Form Studio | Fields a, b, total = a + b made with Form Studio's save; Fill a form offers a and b only; saved file total 5; other-readers AFSimple_Calculate written; JSON out | Pass |
| Long file | 208 pages: opens 1.9 s, scroll jumps 32 to 71 ms, no blank page after drawing, page number right, zoom 30 to 60 ms, idle 0 changes, memory back to 23 MB after closing (forced GC) | Pass |
| Templates | All 33 open in under 1 s with content (sheets filled, Slides boxes, Write frames), no errors | Pass |
| Click every control | 18 screens and studios, about 1,100 controls, guarded against native calls | No errors |
| 0.6.2 installed | Remove pages asks, Cancel keeps, OK removes; closing with unsaved work asks; F5 does not freeze | Pass |

### Not covered yet (for the hunters)

- Printing to paper, the print queue and Cancel, scanners (no hardware here); screen capture's permission prompt; Read aloud with real voices
- Write, Sheets and Slides: typing, saving and reopening in each format (opening and controls only so far)
- Edit and Draw: adding text, shapes and highlights, saving, reopening
- Reader: library position (page 9 then page 1), study cards, collected passages, search across files
- Inspect tools beyond opening; packets and network map with a real capture
- Light mode was audited only for the start screen and menus; dark mode everywhere
- Design question for Adeeb: Sheets keeps a white grid in dark mode (like a page); left as is
