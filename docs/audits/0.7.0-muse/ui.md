# PDFBrick — UI + Print Studio hunt (hunters2)

- **Repo:** `~/workspace/pdfbrick-review/repo`, HEAD dev-0.7.0 @ `08b2c75` (verified via `git rev-parse`; read-only, no fetches, no pushes)
- **Scope:** `src/workspaces/` (Home/reading view, Edit ribbon), Print Studio (`src/app/print.ts`, `src/app/print-layout.ts`, `src/print/build.ts`, `src/ui/marks.ts`), File tab rename, first-run/first-open (`src/app/opening.ts`, `src/app/pins.ts`, `src/app/start.ts`), plus the in-scope files touched by the range (`src/app/shell.ts`, `src/app/keys.ts`, `src/app/nav.ts`, `src/app/reader.ts`, `src/app/studios.ts`, `src/workspaces/settings.ts`, `src/onboard/welcome.ts`, `src/onboard/next.ts`, `src/ui/workspaces.css`, `src/app/dom.ts`)
- **Exclusion set read first:** `~/workspace/your_files/PDFBrick-0.6.0-bug-hunt.md` and `~/workspace/pdfbrick-review/hunters1/ui.md` — nothing in there is re-reported. Per the low-usage update, only scope files were read; no full-repo scans or broad greps.
- **Method:** code-only; no Windows box, no live runs. Every finding is labelled **CHECKED** (verified in the code) or **GUESSING** (render-only, needs a human look).
- **Severity:** Critical = data loss / app unusable; High = a whole flow broken; Medium = a real defect in a normal flow; Medium-Low = edge case, misleading UI, or keyboard/a11y gap; Low = cosmetic/trivial.

## Counts

| Severity | Count |
|---|---|
| Critical | 0 |
| High | 0 |
| Medium | 5 |
| Medium-Low | 15 |
| Low | 7 |
| **Total** | **27** |

Target was ~50; the real count is **27** — no padding. (Per the low-usage update, the hunt stayed inside scope files only, which caps what could be found.)

## Medium

### M1 — Print Doctor never checks jobs over 300 pages, and "press Check again" does nothing
`src/app/print.ts` `check()` — the `pages.length > 300` branch prints "Long jobs are checked on request: press Check again" and returns; re-pressing Check hits the same branch (no flag distinguishes a requested re-check). Print Doctor is permanently dead for long documents. **CHECKED**

### M2 — Enter in any Print Studio text/number field prints the job immediately
`src/app/print.ts` — the Print button (`<button class="primary press" data-go>`) has no `type="button"`, so it is the form's submit button, and there is no Enter guard on the form's inputs. Typing a header, watermark, page range or scale and hitting Enter starts the print. **CHECKED**

### M3 — A saved preset does not restore custom paper size, label skip, header, footer or watermark
`src/app/print.ts` `write()` — restores ~25 fields but never `paperW`/`paperH`, `labelSkip`, `header`, `footer`, `watermark` or `copies`, although `savePreset(name, o, …)` saves the full options object. A preset saved with custom paper restores `paper: 'custom'` at whatever width/height are currently on screen. **CHECKED**

### M4 — "Only part of the page" drag applies to the wrong page
`src/app/print.ts` — the drag reads the box from the previewed sheet (`sheets[at]?.cells[0]`), but `chosenPages()` (`src/app/print-layout.ts`) forces the list to `[current]` whenever an area is set without "same part of every page". Drag a box on page 5's preview and it prints that box from page 1. **CHECKED**

### M5 — A one-sided-only printer gets a two-sided job
`src/app/print.ts` — `update()` calls `read()` then `showCaps()`; `showCaps()` forces the Two-sided select to Off when the printer lacks duplex, but `o.duplex` was already read as the remembered value (e.g. `'long'`) and is only corrected on the next change. Until then the summary says "two-sided", the estimate counts duplex paper savings, and Print sends `duplex: 'long'` to the printer. **CHECKED**

## Medium-Low

### ML1 — Booklet ignores the Turn (orientation) control
`src/app/print-layout.ts` `booklet()` — forces landscape (`if (W < H) [W, H] = [H, W]`) and never reads `o.orient`; the Paper section still offers Portrait/Landscape with no effect in Booklet mode. **CHECKED**

### ML2 — Header, footer or watermark in non-Latin-1 text prints as question marks
`src/print/build.ts` `plain()` — replaces anything outside `\x20-\x7E\xA0-\xFF` with `?`, with no warning. A CJK filename in `{file}`, or an Arabic watermark, prints as `?`. **CHECKED**

### ML3 — Alt+H keytip still sits on the renamed File tab
`src/app/keys.ts:7` maps `'[data-ws="home"]'` to `'H'`, while `src/app/shell.ts:25` now labels that tab `File`. The Alt keytip shows H on a tab called File. **CHECKED**

### ML4 — Templates page back button still says "Home"
`src/app/start.ts:68` — the Templates page lead button is labelled `Home`, though the tab is now `File` and the house tab is the start screen. **CHECKED**

### ML5 — Escape / backdrop click closes Print Studio and discards all settings
`src/app/print.ts` — `done()` runs on Escape and on backdrop mousedown, and `remember(o)` is only called on a successful Print submit. Closing, cancelling, or Save-as-PDF loses every setting changed in the session. **CHECKED**

### ML6 — Hand-tool state survives leaving Home, while its button says off
`src/workspaces/home.ts` — `hand` is module-level; neither `mountHome()` nor `unmountHome()` resets it, and the readbar re-renders `aria-pressed="false"`. Leave Home with the hand on, come back, and dragging grab-scrolls while the button says off. **CHECKED**

### ML7 — Links are dead on rotated pages, with no indication
`src/workspaces/home.ts` `linkLayer()` — returns early when `p.rotation` is set, so no link layer is built for a turned page; the links simply do nothing. **CHECKED**

### ML8 — "Back on page N, where you left off" is once per session per file
`src/workspaces/home.ts` — the `resumed` set is never cleared; `forgetHomeDoc()` (called on close, `src/app/actions.ts:127`) clears `fitDone`/`runCache` but not `resumed`. Close and reopen a file in the same session and the resume prompt never appears again. **CHECKED**

### ML9 — Edit ribbon scrolls horizontally with no affordance; "Put into PDF" sits off-screen right
`src/ui/workspaces.css:103` — `.wribbon` is `overflow-x: auto` with no wrapping; the commit button is in the last ribbon group. On a narrow window it sits off-screen to the right with no visible scrollbar cue. **CHECKED** (CSS + DOM order); how invisible the scroll is needs a human look — **GUESSING** on the render half.

### ML10 — The reading View menu can overflow the right viewport edge
`src/workspaces/home.ts` `popMenu()` — positions the menu from `offsetWidth` before content exists; `viewMenu()` passes `''` and fills it later via `draw()`, so the right-edge clamp uses the empty menu's width. The View button sits near the right end of the readbar. **CHECKED** (code trace); overflow itself is **GUESSING** — needs a human look.

### ML11 — Print Doctor "See" button silently does nothing for a skipped page
`src/app/print.ts` `.pfind` click handler — `sheets.findIndex(...)` returns −1 when the page is in `o.skip` (left out by Doctor), and nothing happens, no feedback. **CHECKED**

### ML12 — Remembered label-skip and copies are silently discarded on open
`src/app/print.ts` — `remember()` keeps `labelSkip` and `copies`, but the inputs render hardcoded `0` / `1` (`NUM('labelSkip', 0, …)`, `NUM('copies', 1, …)`), and `read()` overwrites `o` from them on the first `update()`. **CHECKED**

### ML13 — A mark dragged in the margin/gutter vanishes silently
`src/app/print.ts` `addMark()` — returns with no feedback when the drag centre is over no cell, or the box is under 3 pt; a tiny or mis-aimed drag just does nothing. **CHECKED**

### ML14 — The "Opening…" cover gives up after 30 s
`src/app/opening.ts` — `setTimeout(hideOpening, 30_000)`; a file still loading after that leaves the user on the start screen with no sign the open is still in progress. **CHECKED**

### ML15 — A pinned file that fails to read is silently skipped
`src/app/pins.ts` `openPinned()` — no try/catch around `readPaths()`; it is called via an un-awaited `void` in `src/app/shell.ts`, so a read failure (e.g. permissions) rejects unhandled and the pinned files just don't open, with no toast. **CHECKED**

## Low

### L1 — One mark is stamped on every copy in photo-fill / labels-repeat
`src/print/build.ts` `buildPrintPdf()` — `paintMark()` runs for every cell whose `m.i` matches, so a highlight on a page repeated to fill a photo sheet (or every label on a sheet) appears on each copy. **CHECKED**

### L2 — A very long header/footer runs off the right edge
`src/print/build.ts` `texts()` `put()` — centres the text and clamps `x` at 6, but never shrinks or wraps; over-long text is cut at the sheet edge. **CHECKED**

### L3 — Header/footer overlap page content when margins are 0
`src/print/build.ts` `texts()` — header at `sh.h - 12`, footer at `y: 6`, drawn on top of the placed page regardless of the margin setting. **CHECKED**

### L4 — Thumbnail arrow keys jump to the current page when focus is on no thumb
`src/workspaces/home.ts` thumbs keydown — with `at === -1` (focus inside the nav but on no thumb button), any arrow key moves to `state.currentPage` instead of moving from the focused position. **CHECKED**

### L5 — A contents-list read failure masquerades as "no bookmarks"
`src/workspaces/home.ts` `showSide()` — `readMarks(...).catch(() => [])` turns a read failure into an empty list, and the sidebar then claims "This PDF has no contents list (bookmarks)". **CHECKED**

### L6 — Print Studio timers keep working after the dialog is closed
`src/app/print.ts` `done()` — does not clear `estTimer`/`checkTimer`; `showEstimate()`/`check()` can still run against the detached dialog and build the full print PDF after close (wasted work, harmless). **CHECKED**

### L7 — Booklet on a one-sided printer gets no warning
`src/app/print.ts` / `src/app/print-layout.ts` — booklet layout and `paperUse()` assume duplex; when the printer cannot duplex there is no warning that the booklet will come out single-sided in the wrong order (the hint only says to print both sides). **CHECKED**

## Appendix — checked and not counted

- **Print CSS is correct:** `src/ui/workspaces.css:1002-1008` — `@media print` hides everything except `.printroot`, one `@page` per sheet size, `break-after: page` per sheet. The raster-print path does not print the app UI.
- **Grayscale cache key is correct:** `optsKey()` in `src/app/print.ts` spreads the full options (including `gray`), and gray is applied in `buildPrintPdf`, not in the cached source — the 0.6.2 fix holds.
- **Watermark chips:** `src/ui/marks.ts` — the six chips and `markColour()` agree; typed text is matched case-insensitively (`wmSync` upper-cases) and unlisted text falls back to grey, as documented.
- **Print preview = printout:** both come from `buildPrintPdf()` on the same layout; the preview builds the single sheet on screen (`only: [at]`).
- **Toast stacking:** `src/app/dom.ts:11` appends each toast, so the "Save as PDF" + grayscale note pair both show.
- **Settings focus/scroll fix holds:** `src/workspaces/settings.ts` `renderSettings()` preserves focus and scroll (the hunters1 H4 fix).
- **File-tab rename, otherwise clean:** the `File` label, house-tab start screen, pinned-tab sorting and right-click pin menu are consistent; only ML3/ML4 are stale. The `Home` strings left in `src/workspaces/home.ts` and comments are internal names, not user-visible.
- **Not re-checked (out of scope / another hunter's ground):** Print Doctor's individual checks (`src/print/doctor.ts`), ink measurement (`src/print/ink.ts`), presets storage (`src/print/presets.ts`), grayscale conversion (`src/core/gray.ts`), annotation flattening (`src/print/annots.ts`) — read only where cited above.
