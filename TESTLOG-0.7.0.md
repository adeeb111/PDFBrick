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
