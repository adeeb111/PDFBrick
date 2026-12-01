# PDFBrick 0.7 — Performance + Memory hunt (hunters2/perf)

- Repo: `~/workspace/pdfbrick-review/repo`, HEAD dev-0.7.0 @ `08b2c75` (verified via `git rev-parse HEAD`).
- Scope: performance + memory only. Read-only; nothing pushed, fixed, or filed. Code-only trace — no Windows box, no live runs, nothing here is a measured run.
- Exclusion set read: `~/workspace/your_files/PDFBrick-0.6.0-bug-hunt.md` and `~/workspace/pdfbrick-review/hunters1/perf.md`. Per the low-usage update, only in-scope files plus those two were read; no full-repo scans.
- Labels: **CHECKED** = verified in the cited code; **GUESSING** = code path verified, magnitude inferred.

## Verified, not re-reported

- **Reader thumbnail 208-DOM-changes fix — VERIFIED in code, not re-reported.** `src/workspaces/home.ts:235` — `markCurrentThumb()` now only writes `aria-current` where the value changed. The zoom-only path also avoids a full rebuild.
- **0.6.0 H1 (renderer cache unbounded) — FIXED in count, residual kept as M1 below** (bound is 240 entries, no byte budget). **H2 — narrowed** (budgets now 150 MB/doc, 400 MB total, `src/core/controller.ts`). **H3 — narrowed** (recovery lists metadata, restores one at a time, 200 MB cap). **H4 — largely fixed** (OCR: one canvas, 12 MP cap, stop mid-page). **H5 — partially fixed** (per-page undo steps; whole-doc residue kept as M4). **H6 — partially fixed** (rAF-coalesced binary-search scroll tracking, zoom-only resize path).

## High

### H1 — Print Doctor renders every page twice over, with per-pixel JS scans, and re-runs from scratch on every option change
`src/print/doctor.ts:157-172` — CHECKED
`examine()` renders every page at 0.25 scale for `inkOf()` (per-pixel JS loop over the whole RGBA buffer), then renders the first 20 pages again at 240 dpi for `qrModules()` (per-pixel run scan plus vertical re-scans). No yield between pages, no caching of ink/QR results across runs; Print Studio re-runs it on a 900 ms debounce after each option change (`src/app/print.ts:561`).

### H2 — Ink estimate rebuilds the whole print-ready PDF, then renders every sheet, on any option change
`src/app/print.ts:284-286,351-354` — CHECKED
`showEstimate()` calls `fullPdf()` (rebuilds the entire print PDF via `buildPrintPdf`) and then renders every sheet at 0.25 scale in `withDoc` to measure coverage. The coverage cache key includes all print options, so a header/footer/watermark tweak re-measures every sheet; only a 500 ms debounce stands between keystrokes and the full rebuild.

### H3 — Print preview builds a fresh PDF and opens a fresh PDFium document per sheet shown
`src/app/print.ts:320` — CHECKED
`draw()` calls `buildPrintPdf(src, sheets, o, …, [at])` (embed pages + `out.save()`) and then `renderer.withDoc(one, …)` (a second PDFium open) for every sheet navigated to, even though only the sheet index changed; only the rendered blob URL is cached (24 entries).

## Medium

### M1 — Renderer page cache is bounded by count (240), not bytes
`src/engine/pdfium.ts:16,132` — CHECKED
Eviction is `while (this.urls.size > MAX_PICTURES)` with `MAX_PICTURES = 240`. At high zoom/DPR a single raster is tens of MB, so 240 entries can still be hundreds of MB; there is no byte budget. New variant of excluded 0.6.0 H1 (count bound is new; byte-unboundedness is the residue).

### M2 — OCR opens the whole document in PDFium twice per run
`src/tools/optimize/ocr.ts:57-58` — CHECKED
`recognise()` does `renderer.sync(key, 0, bytes)` (full `bytes.slice()` + open) and then `renderer.withDoc(bytes, …)` (a second full open of the same bytes) for one OCR pass.

### M3 — Every drawing change re-sums the whole undo stack to enforce its cap
`src/draw/store.ts:65` — CHECKED
`change()` runs `d.undo.reduce((n, u) => n + u.length, 0)` over every undo string on every change — O(total undo bytes) per pen/keystroke commit — only to check the 25 MB cap.

### M4 — Restoring a captured drawing state still pushes a whole-document undo snapshot
`src/draw/store.ts:119-122` — CHECKED
`restoreState()` does `d.undo.push(this.snapshot(d))` (full `JSON.stringify` of all pages) even though per-page steps exist; `capture()` likewise `structuredClone`s all pages. Residue of excluded 0.6.0 H5.

### M5 — Magnifier lens cache is unbounded per doc/page/zoom
`src/reader/aids.ts:113,131` — CHECKED
`sharp: Map<string, string>` is keyed `${doc}#${page}#${zoom}` with no eviction; entries (blob URLs from `renderer.page`, which also occupy the 240-entry renderer cache) accumulate until the lens is turned off, when they are all revoked at once.

### M6 — Spotlight paragraph grouping is quadratic on dense pages
`src/reader/aids.ts:89,94` — CHECKED
Per click, `paragraph()` calls `getBoundingClientRect()` on every text span on the page, then `lines.find(…)` per rect while building lines — O(spans × lines) with a forced layout read per span.

### M7 — `updateHome()` still touches every thumbnail on every update
`src/workspaces/home.ts:312-313` — CHECKED
The `forEach` over all `.thumb` elements sets `aria-selected`/`aria-current` unconditionally on every `updateHome()` call. The 208-DOM-change fix covers `markCurrentThumb()` only, not this loop.

### M8 — Folder search rebuilds a RegExp per unit and materialises all matches per keystroke
`src/search/folders.ts:93` — CHECKED
`find()` does `new RegExp(re.source, …)` plus `[...u.text.matchAll(…)]` (all matches, though only 5 hits are shown) for every unit of every indexed file, on every 200 ms-debounced keystroke. The in-memory index cache fixed the IDB re-read; the per-keystroke full scan remains.

### M9 — Folder-index writes open a fresh IndexedDB connection per file
`src/search/folders.ts:32-33` — CHECKED
`put()` and `drop()` each call `db()` (`indexedDB.open`) per file, so reindexing a folder with many changed files pays one open + one transaction per file.

### M10 — Sheet charts are re-derived on every draw, before the change check
`src/office/sheet.ts:291` — CHECKED
`drawCharts()` runs `list.map(svgOf)` (full chart SVG per chart, reading all range cells) on every `draw()`, then builds the signature string; the signature only avoids the DOM write, not the recomputation.

### M11 — Story video finds the current scene with a linear scan per frame
`src/story/video.ts:63` — CHECKED
`starts.findIndex(...)` runs per encoded frame — O(scenes) per frame, O(frames × scenes) over the video — instead of advancing an index as time moves forward.

### M12 — Whole encoded video accumulates in one in-memory buffer
`src/story/video.ts:42,85` — CHECKED
`ArrayBufferTarget` with `fastStart: 'in-memory'` grows one `ArrayBuffer` for the complete output, returned as `new Uint8Array(target.buffer)`; a long 1080p story holds the full video in RAM with no streaming target.

### M13 — Read-aloud extracts up to 18 pages sequentially before starting, then re-extracts the current page
`src/app/aloud.ts:48-49,65` — CHECKED
`toggle()` awaits `renderer.pageText()` in a loop for up to 12 pages ahead (plus 6 behind), then `readPage()` calls `pageText()` again for the page it just sampled.

### M14 — Crash recovery still writes the full current revision to IndexedDB per change
`src/app/actions.ts:312` — CHECKED; `src/core/recovery.ts:33,38` — CHECKED
`snapshot()` puts `controller.current(docId).bytes` whole into IndexedDB 3 s after the last change (20 s cap while editing steadily). The 200 MB cap and metadata listing narrow 0.6.0 H3; the write itself is still a full-document copy per change, with no incremental behaviour.

### M15 — Print Doctor parses the document twice per check
`src/print/doctor.ts:157` — CHECKED
`examine()` loads the bytes with `PDFDocument.load()` for the font/picture checks, then opens the same bytes again in PDFium via `withDoc()` for the pixel checks — two full parses per check run, on top of H1's renders.

## Medium-Low

### ML1 — Auto-scroll rAF loop runs every frame even while paused
`src/reader/aids.ts:177-179` — CHECKED
`step()` re-arms `requestAnimationFrame(step)` unconditionally, including when `paused` is true; the loop runs for as long as the aid is on.

### ML2 — Magnifier does a layout read and style writes on every pointermove
`src/reader/aids.ts:130-131` — CHECKED
`lensMove` calls `getBoundingClientRect()` on the page and writes `backgroundSize`/`backgroundPosition` per pointermove, including while the sharp render for that page is still pending.

### ML3 — Watch journal is a whole-value localStorage rewrite per file state change
`src/workflow/watch.ts:11-13` — CHECKED
`record()` does `journal()` (parse whole journal) + `note()` (stringify whole journal) per state change, and `handle()` records three times per file (processing, written, done). Residue of excluded 0.6.0 M12 (backoff fixed; journal rewrite not).

### ML4 — `markCurrentThumb()` still reads every thumbnail per page turn
`src/workspaces/home.ts:235` — CHECKED
The verified fix writes only on change, but the loop still does `querySelectorAll('.thumb')` + `getAttribute` per thumb on every page turn — O(pages) DOM reads per turn on a long document.

## Low

### L1 — Recovery `warned` set is never cleared
`src/app/actions.ts:307` — CHECKED
`warned` (doc ids that once failed a recovery write) is only added to, never deleted on close; one entry per document that ever warned, for the session.

### L2 — `resumed` set is never cleared for a closed document
`src/workspaces/home.ts:13-14` — CHECKED
`resumed` gains the doc id the first time a file's last page is restored and is never deleted (unlike `fitDone`, which `forgetHomeDoc` clears). One entry per document opened; the behavioural effect is the resume toast never re-fires for a reopened file.

## Counts

| Severity | Count |
|---|---|
| Critical | 0 |
| High | 3 |
| Medium | 15 |
| Medium-Low | 4 |
| Low | 2 |
| **Total** | **24** |

Target was ~50; real count is **24**. Per the low-usage update, the report is tight and only in-scope files were read — no padding, no findings from other hunters' scopes. The drop from 52 in the 0.6.0 round is largely real: the 0.7.0 range contains explicit perf-fix commits (`ea0af18`, `4351fb8`, `e200170`, `2a99dbf`) that closed or narrowed most of the 0.6.0 perf findings (bounded renderer cache, revision budgets, recovery metadata listing, OCR single-canvas + 12 MP cap, per-page drawing undo, folder-search in-memory index, watch backoff, Home unmount cleanup). The remaining cost is concentrated in the new 0.7.0 surface: Print Studio (H1–H3, M15) and the reader aids (M5–M6, ML1–ML2).
