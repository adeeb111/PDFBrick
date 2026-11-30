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
