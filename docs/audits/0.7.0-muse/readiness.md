# PDFBrick 0.7 — readiness gate (hunters2)

**Pin:** dev-0.7.0 @ `08b2c75` (verified by `git rev-parse` before hunting). Read-only; nothing pushed, fixed, or filed. Code-only; no Windows box, no live runs. All verdicts CHECKED in code unless marked GUESSING.

**Scope note (low-usage update):** only the files the 53 hunters1 Highs point at, plus the release-machinery files (versions, CHANGELOG, site Download, signing, first-run, offline, crash recovery, unsaved-work prompts). No repo-wide sweeps. Part (c) is therefore small — the real count, no padding.

## (a) Re-check of all 53 hunters1 Highs at 08b2c75

**46 FIXED / 4 PARTIAL / 3 STILL OPEN.** Re-checks are not counted as new findings.

| # | Finding (hunters1) | Verdict | Evidence at 08b2c75 |
|---|---|---|---|
| attack H1 / draw H1 | Embedded-drawing stored XSS (`frames[].html`, colours) | FIXED | `src/draw/model.ts:75-100` — `sanitizePage()` now runs frame HTML through `cleanFrameHtml()` (`sanitizeHtml`, allowlist tags/attrs, `sanitize.ts:14-60`) and forces every colour through `colour()` (`#rrggbb` only); `readDrawings`/`readStates` apply it on load (`src/draw/pdf.ts:38,54`). |
| attack H2 | Notebook image data-URI XSS | FIXED | `src/formats/notebook.ts:29-42` — `pic()` requires `image/(png\|jpeg)` and `/^[A-Za-z0-9+/]+={0,2}$/` base64; markdown attachments only re-insert via a `data:image/(png\|jpeg);base64,[A-Za-z0-9+/]+` regex placeholder. |
| data H1 | Rebuild interleaves two-column text | FIXED | `src/rebuild/extract.ts:29-60` — `toLines()` now detects two columns (`twoColumns()`, gutter search, above/left/right/below ordering) instead of grouping by vertical overlap alone. |
| data H2 | Constant-series chart draws nothing (NaN) | **STILL OPEN** | `src/office/chart.ts:80` — `step = niceStep(max - min \|\| 1)`; `niceStep(1)` returns `0.2` (`chart.ts:31-34`), so any constant value that is a multiple of 0.2 (5, 100, 7…) still gives `lo == hi`, `y(v)` divides by zero, coordinates are `NaN`. No `hi === lo` guard. |
| draw H2 | Cover can never be selected/moved/deleted | FIXED | `src/draw/features.ts:10,16-24` — `allItems()`/`anchorOf()`/`copyItems()` include covers; `src/workspaces/draw.ts:503,522,934,969` — move, Tab order, delete all handle covers. |
| engine H1 | Undo/redo/restore during in-flight `apply()` corrupts history | FIXED | `src/core/controller.ts:145-165,200-228` — `undo`/`redo` return false while `busy`; `restore` throws while `busy`; `apply()` refuses to commit if `d.revisions[d.cursor] !== base` after the await. |
| engine H2 | Page ops drop outline/forms/attachments/labels/metadata | PARTIAL | `src/core/ops.ts:72-112` — `reorder`/`reverse` now reorder in place (keeps doc-level content); `merge` keeps the base doc's. But `extract` (`ops.ts:119-122`) still rebuilds via `PDFDocument.create()` copying only title/author/subject/keywords, and `split`/`splitEvery`/`booklet`/`scaleTo` (`src/core/pages-more.ts:30,46,144,165,187,198,232,245`) still rebuild with no doc-level copying at all. |
| engine H3 | Crash recovery deleted before restore attempted | FIXED | `src/app/actions.ts:351-374` — `restoreRecovered()` reads one copy at a time and `recovery.remove()`s it only after a successful open; failures stay offered next time. |
| engine H4 | Renderer `sync()` last-finisher-wins; close during render | FIXED | `src/engine/pdfium.ts:36-107` — `wanted` map rejects stale revisions, `pending` dedupes in-flight loads, `inUse` + `retire()` waits for in-flight renders before closing, `close()` clears `wanted` first. |
| engine H5 / tools H3 | Overlay "behind" draws on top for single-stream pages | **STILL OPEN** | `src/core/pages-more.ts:55` — the Contents-array move is still guarded by `if (contents instanceof PDFArray && contents.size() > 1)` with no fallback; the common single-stream case still silently draws on top. Byte-identical shape to hunters1. |
| engine H6 | Content-scan image boxes wrong on rotated / offset pages | **STILL OPEN** | `src/core/content.ts:49,51` — still `const toDisplay = inv(displayMatrix(page))` and `mul(ctm, toDisplay)`; the inverse is still applied where the forward matrix belongs. |
| formats H-01 | EPUB bare `unzipSync` on main thread, no size checks | PARTIAL | `src/formats/zip.ts:11-25` — `safeUnzip()` now caps 256 MB/entry, 1 GB total, 20,000 files, and `epub.ts:8` uses it. But `openEpub` (`src/formats/open.ts:141-148`) still calls `epubToHtml()` synchronously on the main thread — no worker, timeout, or cancel; a 1 GB unzip still freezes the tab. |
| formats H-02 | `.docx` without `word/document.xml` opens blank, no error | FIXED | `src/office/docx-io.ts:187` — `docxToHtml()` throws `it has no document body (word/document.xml)`. |
| formats H-03 | `.pptx` without `ppt/presentation.xml` opens blank | FIXED | `src/office/pptx-io.ts:116` — `pptxToSlides()` throws `it has no presentation part (ppt/presentation.xml)`. |
| formats H-04 | `.xlsx` without `xl/workbook.xml` opens blank | FIXED | `src/office/sheet-io.ts:125` — `readXlsx()` throws `it has no workbook part (xl/workbook.xml)`. |
| office H1 | Insert/delete row/column corrupts formulas | FIXED | `src/office/sheet.ts:380-383` — `shift()` now uses `shiftRefs()` (`src/office/sheet-io.ts:99+`), which skips quoted strings, respects sheet qualifiers, and handles lowercase refs. |
| office H2 | PowerPoint import drops every connector | FIXED | `src/office/pptx-io.ts:225` — `walk()` now has a `cxnSp` branch (plus `sp` with `line`/`straightConnector` geometry). |
| perf H1 | Renderer page cache unbounded, per zoom/DPR | FIXED | `src/engine/pdfium.ts:16,116-133` — `MAX_PICTURES = 240`, LRU eviction with `URL.revokeObjectURL`; in-flight renders deduped per key. |
| perf H2 | 30 revisions / 300 MB, three parses per edit | PARTIAL | `src/core/controller.ts:45-49` — budget cut to 150 MB per doc (80 MB low-memory), 400 MB total, `trim()` keeps original/current/saved. Still 30 revisions, and `apply()` still does slice + `op.run()` load + `validatePdf` load (three parses). |
| perf H3 | Recovery writes full copy 3 s after every change; startup loads all | PARTIAL | `src/app/actions.ts:335-349,304-333` — startup now lists metadata only, drops copies older than 14 days, keeps newest per name; `src/core/recovery.ts` caps copies at 200 MB and `put()` reports failure with a toast. But the write is still a full-document IndexedDB copy after every change (3 s debounce, 20 s cap). |
| perf H4 | OCR fixed 300 dpi, two RGBA copies, no mid-page cancel | FIXED | `src/tools/optimize/ocr.ts:44-80` — scale capped at 12 MP, one reused canvas, pixels used in place (no second copy), abort races `worker.recognize()` mid-page. |
| perf H5 | DrawStore undo: 100 full-document JSON snapshots | FIXED | `src/draw/store.ts:10,25,64-66` — `change()` now pushes a per-page `snapPage()` and enforces `MAX_UNDO_CHARS = 25,000,000` total. |
| perf H6 | Home rebuilds all pages per zoom; O(pages) layout reads per scroll | FIXED | `src/workspaces/home.ts:198-215,268-282` — `trackPage()` is rAF-coalesced and binary-searches; zoom-only changes resize pages in place without rebuilding DOM. |
| perf H7 | `withoutArt()` re-run every page turn, defeats renderer cache | FIXED | `src/draw/pdf.ts:285-296` — `withoutArt()` memoised per bytes object in a `WeakMap`; artless bytes return unchanged. |
| projects H1 | Opening a project discards unsaved workbooks silently | FIXED | `src/project/project.ts:56-68,339+` — `openProject()`/`closeProject()` call `mayLeave()`, which asks when `project.dirty` (unsaved workbooks). |
| projects H2 | Caption/title-only story treated as blank, replaced silently | FIXED | `src/story/model.ts:75-79` — `isBlankStory()` now requires default title AND no caption; `openProject()` asks when the on-screen story differs (`project.ts:400-408`, uses `currentStory()`, not the stored one). |
| projects H3 | Save packs every open document, not just the project's | FIXED | `src/project/project.ts:40,262-276` — `buildBrick()` packs `projectDocs()` only; docs open before the project are recorded in `outside` and excluded. |
| projects H4 | Previous project's docs stay open, live items rebind | FIXED | Same `outside` mechanism (`project.ts:414-418`): pre-existing docs stay open but are not part of the new project, not saved with it, not filled from its workbooks; the toast says so. |
| projects H5 | Story-only project cannot be saved | FIXED | `src/project/project.ts:262-266` — `buildBrick()` counts `hasStory`; a story-only project now saves. |
| site H1 | "Word or PowerPoint to PDF" tile dead in browser | FIXED | `site/index.html:367` — tile now says "Windows app only: uses Microsoft Office or LibreOffice on the PC"; deeplink card warns for `DESKTOP_ONLY` tools (`src/app/deeplink.ts:9,31`). |
| site H2 | "HTML to PDF" tile dead in browser | FIXED | `site/index.html:377` — tile now says "Windows app only." Same deeplink warning. |
| site H3 | Service worker caches error pages as the app shell | FIXED | `public/sw.js:52-58` — navigate branch caches only when `r.ok`, serves the cached shell on error, 503 text when never cached. |
| site H4 | Offline cache-miss has no fallback | FIXED | `public/sw.js:60-67` — fetch branch `.catch()` returns a 504 "not kept on this device" response; install precaches the whole build list from `offline-files.json`. |
| site H5 | Unhashed assets cached forever; cache name never bumped | FIXED | `public/sw.js:4-15,38-50` — `VERSION = 'pdfbrick-app-v2'` plus the build's version in the cache name; activate deletes older caches; unhashed assets are stale-while-revalidate. |
| site H6 | Unknown `app/#tool=` link fails silently | FIXED | `src/app/deeplink.ts:19` — unknown / not-in-this-version tool now toasts an explanation. |
| site H7 | "Same tools two ways" table hides the differences | FIXED | `site/index.html:512-520` — comparison table now lists "Word and PowerPoint to PDF — With Office or LibreOffice / No", "Watched folders, folder search — Yes / No", "Save over the file — Yes / Downloads a copy", "Right-click in File Explorer — Yes / No". |
| terminal H1 | CRLF poisons every text tool | FIXED | `src/terminal/builtins.ts:7` — `lines()` splits on `/\r?\n/`. |
| terminal H2 | `read` never advances; `while read` loops on line 1 | FIXED | `src/terminal/builtins.ts:119-128` — `read` consumes from `io.feed.rest`, advances the cursor, returns 1 at end of input. |
| terminal H3 | Failed workflow step silently drops the file | FIXED | `src/workflow/studio.ts:171-199` — per-file failures are recorded in a `failed` map and drive the per-file run-log verdict (`ok: false`), not a regex over log lines. |
| terminal H4 | Redaction verification passes with readable text left (20% rule) | FIXED | `src/secure/redact.ts:135` — verification threshold is now 2% of the run's area (was 20%), matching the inventory's any-overlap intent. |
| terminal H5 | Secure Export invisible-text removal misses and deletes | FIXED | `src/secure/clean.ts:48-100` — `withoutInvisibleText()` is a real tokenizer tracking `Tr` as graphics state with a `q`/`Q` stack; only invisible `Tj`/`TJ` runs are dropped, and an unclosed layer is left in place instead of cutting the rest of the page. |
| terminal H6 | Watched-folder loop detection misses subdir cycles | FIXED | `src/workflow/watch.ts:33-48` — `loopProblem()` now follows chains by overlap (`inside()` both ways) with a BFS and a seen set. Residue, not re-verdicted: `norm()` still lowercases, so on a case-sensitive filesystem `/Watch` vs `/watch` still false-positive. |
| terminal H7 | Workflow input sniffing misclassifies UTF-16 / binary | FIXED | `src/workflow/inputs.ts:24-48` — `asText()` handles UTF-16 BOMs, lets the extension win for named text files, and requires valid UTF-8 with a low control-character ratio otherwise. |
| terminal H8 | Default `grep` (BRE) treats `( ) | { } ? +` as operators | FIXED | `src/terminal/builtins.ts:14-27,372,425` — `bre()` now translates BRE→JS properly (`\(` → group, bare `(` → literal) and `grep`/`sed` use it. |
| tools H1 | Blank owner password becomes an unrecoverable random UUID | FIXED | `src/tools/protect/protect.ts:27` — `const owner = String(v.owner) || String(v.user);` |
| tools H2 | Add/remove-blank, remove-duplicates, divide-pages move drawings to wrong pages | FIXED | `src/app/actions.ts:229` — `PAGE_SHAPE_TOOLS` now includes `add-blank`, `remove-blank`, `remove-duplicates`, `divide-pages`, `scale-pages`, `toc`; `runTool()` flattens drawings first, and commits unsaved drawings before every other tool. |
| tools H4 | Document Factory cannot use a normal PDF as template | FIXED | `src/tools/automate/factory.ts:77-103` — `fromPdfText()` scans the PDF's own text for `{{placeholders}}` and builds cover+frame slots when the Draw model has none. |
| tools H5 | Bates numbering stamps every open tab, no picker/confirm | FIXED | `src/tools/edit/bates.ts:8-52` — form lists every open file with tick boxes; failure rolls back with `undo()` on every already-stamped file ("all or nothing"). |
| tools H6 | Secure Export / Protect / PDF/A / Dark copy / Grayscale omit unsaved drawings | FIXED | `src/app/actions.ts:240-246` — `runTool()` commits drawings (`editable`) before any tool that is not a page-shape tool. |
| ui H1 | Narrow screens hide search box and results panel | FIXED | `src/ui/workspaces.css:601-608` — at narrow widths `.ribbon .search` becomes a full-width row and `.panel`/`.drawpanel` become bottom sheets (`max-height: 40vh`) instead of `display: none`. |
| ui H2 | Narrow screens hide Draw panel (only way to commit a drawing) | FIXED | Same `workspaces.css:607-608` — `.drawpanel` is a visible bottom sheet on narrow screens. |
| ui H3 | Regex search hits never highlighted / never scrolled to | FIXED | `src/search/search.ts:38-55` — regex hits now get real `rects` via a per-match `renderer.search()` lookup; empty matches are skipped (`if (!m[0]) continue`). |
| ui H4 | Every Settings toggle rebuilds the page, focus lost | FIXED | `src/workspaces/settings.ts:64-71` — `renderSettings()` restores focus to the same control (`keyOf`/`again` + `focus({ preventScroll: true })`) and keeps scroll. |
| ui H5 | Alt+Left / Back navigates under an open modal dialog | FIXED | `src/app/nav.ts:9` — `LAYERS` now includes `.dialog-wrap`, so Back closes the dialog first. |

Note on the count: hunters1's 53 distinct Highs come from 56 raw Highs minus 3 merges (attack H1 = draw H1; engine H5 = tools H3; terminal H5 folded into attack ML8's Secure Export `Tr` finding, whose fix is verified above under terminal H5). The table above lists all 53 distinct items.

## (b) Release-machinery checks — verified clean

- **Versions consistent (0.7.0 everywhere):** `package.json:3`, `src-tauri/tauri.conf.json:4`, `src-tauri/Cargo.toml:3` all `0.7.0`; `__APP_VERSION__` comes from `package.json` (`vite.config.ts:12`); Settings and bug reports show version + build (`src/workspaces/settings.ts:131`, `src/onboard/report.ts:15`). Only stale `0.6` mentions are history (whatsnew `0.6.0` entry; an example string in `src/env.d.ts:3`).
- **CHANGELOG / release notes truthful:** `CHANGELOG.md` has a `0.7.0 (2026-11-30)` section noting 0.6.2 was folded in unreleased; `RELEASE-NOTES-0.7.0.md` says "Tester build… Replaces 0.6.1" and discloses the unsigned installer honestly; `src/onboard/whatsnew.ts:10` has a `0.7.0` entry.
- **Site Download:** `site/index.html:411` links `releases/download/v__PDFBRICK_VERSION__/PDFBrick-Setup.exe`; `.github/workflows/pages.yml:39-47` substitutes the newest non-draft release that actually has the installer asset (a build still running has none, so no 404), falling back to `package.json`'s version.
- **Build/release pipeline:** `.github/workflows/windows.yml` builds on push/release, runs typecheck + tests + bench, copies exactly one `*-setup.exe` to `release-files/PDFBrick-Setup.exe`, and the release job refuses a tag that doesn't match `package.json` / lacks its release-notes file.
- **First-run:** welcome screen wired (`src/app/start.ts:81,97`); What's new fires once per version (`src/onboard/whatsnew.ts:32-35`).
- **Offline:** `public/sw.js` (v2 cache, per-build name, precache from `offline-files.json`, which the Vite plugin in `vite.config.ts` emits from the real bundle) — verified in (a) site H3–H5.
- **Crash recovery:** per-entry delete-after-success (a, engine H3); startup lists metadata only, 14-day expiry, newest-per-name (`src/app/actions.ts:335-349`); 200 MB cap with a toast (`src/core/recovery.ts`, `src/app/actions.ts:312`).
- **Unsaved-work prompts:** window close asks in-app on desktop and uses `beforeunload` in the browser (`src/app/shell.ts:188-203`); closing a tab asks per document (`src/app/actions.ts:119-120`); project switch asks when workbooks are unsaved (`src/project/project.ts:56-68`).

## (c) New release-machinery findings — 6 total (0 C, 0 H, 1 M, 4 ML, 1 L)

### M1 — CHECKED — The installer is not code-signed: every first install hits SmartScreen "unknown publisher"
`windows.yml` (no signing step anywhere), `src-tauri/tauri.conf.json` (no signing config). `site/index.html:522-530` install dialog and `RELEASE-NOTES-0.7.0.md:3-4` both tell the user to choose "More info, then Run anyway". Honest copy, but for a release aimed at testers who are not the author, an unsigned installer is the single biggest first-run friction and the easiest way to lose a new user — or to train them to click through publisher warnings. Why it matters: SmartScreen reputation has to be earned per binary; each new version starts over.

### ML1 — CHECKED — Crash recovery deletes the older copy when two different files share a name
`src/app/actions.ts:335-349` — `checkRecovery()` dedupes by `e.name`, keeping only the newest and `recovery.remove()`ing the rest. Keys are per-session unique (`actions.ts:17-18`), so two same-named files from different folders both have live copies — then the older one is silently deleted at startup. Open `report.pdf` from two folders, crash, and only the newest crash copy survives.

### ML2 — CHECKED — The recovery offer's Discard button deletes every crash copy with no confirmation
`src/app/shell.ts:135` calls `discardRecovered()` directly on the click; `src/app/actions.ts:376-379` clears both IndexedDB stores unconditionally. One misclick on the post-crash offer destroys all unsaved work with no undo. The restore path is careful (per-entry delete after success); the discard path is not.

### ML3 — CHECKED — Crash copies older than 14 days are deleted silently at startup
`src/app/actions.ts:338-340` — `if (e.at < old) { await recovery.remove(e.key); continue; }`, no toast, no offer. A user returning after three weeks loses crash copies they never knew were there. A one-line "2 old crash copies were removed" would close it.

### ML4 — CHECKED — Download's fallback version can still point at a release that does not exist
`.github/workflows/pages.yml:44-46` — if no non-draft release has `PDFBrick-Setup.exe` at all, `v` falls back to `package.json`'s version and the site links `releases/download/v0.7.0/…` whether or not that release exists. Narrow (needs zero releases with an installer) but the fallback is exactly the 404 the "newest release with installer" logic was written to avoid; falling back to the newest release *without* an installer check, or to no link, would be safer.

### L1 — CHECKED — Stale example version in a doc comment
`src/env.d.ts:3` — the `__APP_BUILD__` doc comment still gives `"dev-0.6.0 8db162d"` as its example. Cosmetic only; it will mislead the next person reading the build string.

## Verdict: NOT READY

**Blockers:**
1. **Overlay "behind" still draws on top** (engine H5, STILL OPEN) — a documented tool does the exact opposite of what it promises on the common single-stream page, silently.
2. **Content-scan image boxes wrong on rotated pages** (engine H6, STILL OPEN) — wrong boxes feed Rebuild picture extraction and Detective hidden-content reporting.
3. **Constant-series chart still draws nothing** (data H2, STILL OPEN) — narrower, but a valid series renders as a blank chart.
4. **Installer unsigned** (new M1) — every first install meets a SmartScreen "unknown publisher" warning; the release notes disclose it, but for a public tester release this is the first thing a new user sees.

Non-blocking: 4 PARTIAL Highs (page-op doc-level loss narrowed to extract/split/booklet/scaleTo; EPUB still on the main thread; revision/recovery budgets still full-copy), 4 new MLs and 1 L above. Everything else in the gate — versions, changelog, Download plumbing, offline, first-run, crash recovery order, unsaved-work prompts — checks out.
