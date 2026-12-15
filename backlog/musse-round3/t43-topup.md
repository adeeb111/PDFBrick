# T43 top-up — PDFBrick 1.1 round-3 bug hunt

- **Pin:** dev-1.1 @ `26b671a4e6aef31578a428f130ca049a0b50cbf1` (verified with `git rev-parse HEAD` before starting).
- **Dedupe:** every finding grep-checked against hunters1–hunters7, `~/workspace/pdfbrick-review/workflow-studio/`, the five PDFBrick reports in `~/workspace/your_files/`, and all landed round-3 tables h1–h9, t1–t42, gate-round3.md (re-read in full before hunting). Adjacent prior items are named in each finding with the exact difference.
- **Result: 5 new distinct — 0 C, 0 H, 0 M, 1 ML, 4 L.**

## Findings

### T43-1 (ML) — Pasting tab-separated text from another app runs a `=` cell as a live formula — checked in code — CORRECTS T40-1's "paste marks" claim
- **Files:** `src/office/sheet.ts:676-698` (paste handler), `:265-277` (`setCell`), `src/office/formula.ts:563-566` (engine policy).
- **Mechanism:** the clipboard paste handler's external-text branch does `parseDelimited(text.replace(/\n$/, ''), '\t').forEach((row, i) => row.forEach((v, j) => setCell(sel.r + i, sel.c + j, v)))` (`:698`) with no `fmt: 'text'` marking anywhere on that path, and `setCell` itself only ever adds a `date` or `currency` style — it never marks `=` text. The engine then evaluates the cell: `formula.ts:563-566` treats a cell as literal text only when `this.book.text?.(sheet, r, c)` is set, otherwise any raw cell starting with `=` is parsed and evaluated. So copying a table out of a web page, a document, a terminal or a text file and pasting it into Sheets silently turns a literal `=2+2` into `4` and a literal `=A1+B1` into a cross-cell read — the same wrong-values consequence as T42-1, through a different entry point. The in-app copy path (`sheetClip`, `:694-697`) is correct by design (a copied formula stays a formula); only the external-text branch is unmarked.
- **Correction to T40-1:** T40-1's "why it is the lone hole" cites "`src/office/sheet.ts:1398` (paste marks `=+-@`)". That line is not paste at all — it is the Combine-files path (`:1397-1398`, comment "what was text in the files stays text: =SUM(A1) or -x from a CSV is never made a live formula"), which does mark `^[=+\-@]`. The actual clipboard paste handler (`:676-698`) marks nothing. T40-1's ODS finding itself stands; its enumeration of the guarded sites was wrong on this one site, and the site is a live hole.
- **Distinct from:** T42-1 (CSV→Sheets open path, `readTable`/`tableSheet` — different entry point, different fix point); T42-2 (Factory/Fill Many CSV branch); T42-3 (Collect sheet); T41-3/T41-4 (chart/paper import paths). Same severity class as T42-1. There is no "Paste as text" alternative anywhere in `sheet.ts` (the only `paste` matches in the file are the handler and its comments), so the user cannot work around it from inside the app. Excel/Google Sheets do evaluate pasted `=` text the same way — but PDFBrick's own stated policy (`formula.ts:563-566`: "imported text that starts with = is kept this way so it is never run as a formula") and every other import path in the app say text stays text, and the paste path is the one outlier.

### T43-2 (L) — CAMT.053 entries with Indian-grouped amounts are dropped from the statement and counted as "no amount" — verified in node
- **Files:** `src/formats/cheap.ts` (`readCamt`, `plainAmount`/`amount`), `src/formats/open.ts:569,573-574` (reporting/reconciliation).
- **Mechanism:** `plainAmount` handles `1.234,56`, `1,234.56` and `1 234,56` but has no Indian-grouping branch, so `1,23,456.78` passes through unchanged, `amount()`'s `/^\d+(\.\d+)?$/` check fails, and the entry is left out of the rows and counted in `noAmount` (`cheap.ts`: `const a = amount(n); if (a === null) { noAmount++; continue; }`). Verified by running the exact `plainAmount`/`amount` logic in node (`/tmp/t43-camt.cjs`): `1,23,456.78` → amount `null`; `12,34,567.89` → `null`; `1,23,45,678.90` → `null`; while `1,234.56` → `1234.56`, `1.234,56` → `1234.56`, `1 234,56` → `1234.56`. The same root also takes out Indian-grouped opening/closing balances (`signed()` returns `NaN`, so `opening`/`closing` stay `null` and the reconciliation check at `open.ts:573-574` never runs). The loss is surfaced only as a count, and mislabelled: the passport note at `open.ts:569` calls them "entries with no amount" when they do have an amount, just grouped the South Asian way — and the dropped entries then make opening + net − closing disagree, so the user gets a phantom mismatch on top.
- **Distinct from:** T42-4 (Tables→Excel `numberOf` in `src/rebuild/xlsx.ts` — same missing-Indian-branch family, different function/file/consequence: there the value stays text in Excel; here the whole entry leaves the statement rows). The sibling number readers already handle it (`src/inspect/amount.ts` `grouped()` documents the South Asian way; `src/paper/table.ts` `readNumber` has the `^\d{1,2}(,\d{2})+,\d{3}` branch), so this is the one amount reader that does not.

### T43-3 (L) — A MOBI book cut short opens as if complete: the header's own declared text length is never compared — checked in code
- **Files:** `src/formats/mobi.ts:16,47` (`readMobi`), `src/formats/open.ts:448-452` (`openMobi`).
- **Mechanism:** `readMobi` reads the declared total text length (`textLen = d.getUint32(r0 + 4)`, `:16`) and the record count, then loops `i <= Math.min(count, n - 1)` over the records actually present — but `textLen` is never compared with anything. Its only use is the sizing expression at `:47`, `new Uint8Array(Math.min(total, Math.max(textLen, total)))`, which is identically `total`. So a file whose tail records are missing, or whose last record is cut mid-way (a truncated PalmDOC record unpacks short with no error — `palmdoc` just stops at the end of the bytes), opens with the text it has and no note: `cut` is set only when `total > MAX_TEXT` (8 MB, `:44-46`), and `openMobi` reports `cut` only as "the rest of the book (it is very long)". The header carries the exact expected length, so the check is one comparison.
- **Distinct from:** T42-5 (SPSS file with unknown case count truncated mid-case — different file/format, different mechanism: there the flag exists but its condition is wrong; here no flag exists at all). Same family as T1-12 (notebook caps dropped silently) and the stats `cut` handling at `open.ts:441-442`, which does exactly this comparison for statistics files.

### T43-4 (L) — A photo-heavy ODT/ODS is sniffed as a comic book (CBZ), so opening it asks the wrong "wrong name" question — verified in node
- **Files:** `src/formats/registry.ts` (`zipKind`, CBZ heuristic), `src/app/actions.ts:67-72,206-210` (`trueName`).
- **Mechanism:** `zipKind` checks the named zip formats first (`word/document.xml`, `xl/workbook.xml`, `META-INF/container.xml` for EPUB, `manifest.json` for Brick) and then falls through to a heuristic: if ≥ 80% of the files in the archive are pictures, it is a CBZ. ODT and ODS are zip formats `zipKind` never names, so a document whose pictures outnumber its XML parts 4-to-1 trips the heuristic. Verified by building minimal zips and running the exact `zipNames`/`zipKind` logic from source in node (`/tmp/t43-zipkind.cjs`): an ODT with 6 XML parts + 24 pictures (30 files, 80% images) → `zipKind: 'cbz'`; 25 pictures → `'cbz'`; 20 pictures (77%) → `undefined`; a genuine 30-picture CBZ → `'cbz'`. A photo-heavy document (travel report, product catalogue — 20+ pictures against ~5 XML parts) clears 80% easily. Consequence: `trueName` finds `looksLike(odt)` false, `sniff` says CBZ, and asks "{name} is named as OpenDocument text, but its contents are Comic books (CBZ). Open it as CBZ?" — if the user trusts the app and says yes, the document opens as a comic (its pictures as pages, its text gone from view; the file itself is unchanged and reopens correctly if declined). `openMore` itself never calls `checkContents`, so this is a misleading prompt plus a wrong open, not a refusal.
- **Distinct from:** T40-6 (CBZ "other files" list shows extensions — different file, different mechanism); T24-2 (prepended-bytes zip gate bypass — different gate). No prior table touches `zipKind`'s CBZ heuristic or the `trueName` misroute.

### T43-5 (L) — A GEDCOM file with two people (or families) sharing one `@id@` silently keeps only the second — checked in code
- **Files:** `src/formats/cheap.ts:137-138` (`readGedcom`).
- **Mechanism:** a level-0 `INDI`/`FAM` record does `people.set(xref, cur)` / `families.set(xref, cur)` with no duplicate check, so a second record reusing an earlier `@I1@` (or `@F1@`) overwrites the first person's whole record in the map — name, dates, family links and all — and nothing counts or notes it: no duplicate list, no passport note, and the 100,000-person cap counts map size, so duplicates do not even inflate it. The People/Families sheets then show one person where the file named two, and any family pointing at the lost id resolves to the surviving record's name. (Verified the map behaviour in node: two `set('@I1@', …)` calls leave size 1 holding only the second value.)
- **Distinct from:** no prior table files a GEDCOM duplicate-id case (checked hunters1–hunters8 + workflow-studio); T1-5 is the analogous silent-import case for SQLite shadow tables, different file/mechanism. Narrow precondition (a malformed file — GEDCOM ids must be unique), so L.

## T42 enumeration re-verification (cells.set / value-storing calls in src/)

T42 said the `cells.set` audit was "now effectively complete". Re-enumerated every `cells.set` site in `src/` and checked each against the `= text` marking:

| Site | Verdict |
|---|---|
| `src/formats/open-more.ts:58` (ODS branch) | Already filed — **T40-1**. |
| `src/office/sheet.ts:698` (clipboard paste, external text) | **Unmarked — filed as T43-1 above.** This is the one site T42's audit missed, and it overturns T40-1's "paste marks" claim (see T43-1). |
| `src/office/sheet.ts:1398` (Combine files) | Marked (`/^[=+\-@]/` → `fmt: 'text'`); this is the line T40-1 mis-cited as paste. |
| `src/formats/open.ts:431` (openStats Data), `:518` (openGedcom `mk()`) | Marked (`startsWith('=')` → `fmt: 'text'`). |
| `src/formats/open.ts:435` (openStats Variables) | Unmarked — already filed **T41-5**. |
| `src/office/sheet-io.ts:417-422` (xlsx reader) | Marked (`startsWith('=')` → `fmt: 'text'`, incl. `t='str'`/`inlineStr` text cells). |
| `src/office/json-table.ts:34-35` (`jsonSheet`) | Marked (`/^=/` → `fmt: 'text'`). |
| `src/office/delimited.ts:86` + `src/office/sheet-io.ts:139-145` (`readTable`/`tableSheet`) | Unmarked for plain `=` — already filed **T42-1**. |
| `src/tools/automate/factory.ts:36` (`readRows` CSV branch) | Unmarked — already filed **T42-2**. |
| `src/workspaces/collect.ts:294` (`toSheet`) | Unmarked — already filed **T42-3**. |
| `src/office/chart-from-file.ts:27` | Unmarked — already filed **T41-3**. |
| `src/paper/table.ts:275` (check-sheet copy of a paperBook cell) | Same root as **T41-4** (Paper to Data) — the value copied is the paperBook cell itself, in the same function; not a separate finding. |
| `src/workspaces/database.ts:552,566`, `src/database/store.ts:54` (`sheetText`) | Safe: `sheetText` (`src/database/model.ts:389`) prefixes `'` for `^\s*[='+@]`, and `literal()` (`src/office/formula.ts:268`) strips a leading apostrophe and never evaluates it. |
| `src/bricks/workbook.ts:37,56`, `src/bricks/builders.ts:267` | Marked (prefix `'` for `=` cells). |
| `src/inspect/fusion.ts:78-93` (header/file-name/where cells) | Unmarked but only reachable via a contrived file/column name starting with `=` — stands as T42 noted it. |
| `src/office/sheet-io.ts:844` (`bookFromJson`) | Loads the app's own saved-workbook format; a `=` cell there is the file's own formula, intended. Not a finding. |
| `src/office/sheet.ts:265` (`setCell`, user typing), `:694-697` (internal copy/cut), `:1016-1050` (table totals/structured refs), `:1422` (Goal Seek), `:1696` (insert function), `src/office/sheet-data.ts:66`, `src/office/sheet-clean.ts` (moves/transforms within a book) | User's own data/formulas or in-book moves — intended. Not findings. |
| `src/office/templates.ts:128,146` | Hardcoded template rows, not an import path. |
| `src/workspaces/simulate.ts:119` (`asFormulas`) | Deliberate formulas (the Simulator's whole point). |
| `src/viz/studio.ts:177` (`firstRows` slice) | Slices only; chart `numOf` (`src/office/chart-from-file.ts:14`) treats `=2+2` as non-numeric — re-verified, stands. |
| `src/workspaces/database.ts:595`, `src/workspaces/collect.ts:249` (`parseDelimited` into grids/tables) | Feed Database Studio / Collect, whose Sheets export is covered by `sheetText` / T42-3 respectively. |

Net: with T43-1 filed, the `cells.set` audit is now complete for every site reachable by grep — every unmarked site is either filed (T40-1, T41-3, T41-5, T42-1/2/3, T43-1), marked, safe by construction, or user-intended.

## Checked and dropped (this sweep)

- **GraphML node with a `<Geometry>` lacking x/y (NaN coordinates) — dropped.** `graphml()` (`src/formats/cheap.ts:83-86`) does store `Number(geo.attrs.x)` = `NaN` in that case, but the drawer already guards it: `src/formats/cheap-draw.ts:61` `has = n => Number.isFinite(n.x) && Number.isFinite(n.y)`. No bug.
- **MOBI `palmdoc` dist=0 / truncated literal run — dropped as a separate item.** A zero-distance copy yields spaces and a truncated literal run yields short output; both are covered by the T43-3 truncation finding (no length check against `textLen`), not a distinct mechanism. The 64 KB output cap (`mobi.ts`, `palmdoc`) holds against crafted-record growth.
- **EPUB `../` hrefs escaping the package — dropped.** The collapse loop (`src/formats/epub.ts:28`) removes `x/../` but a leading `../` survives; it can only fail the exact-key lookup in `safeUnzip` and be counted `missing++` — no traversal, since lookups are map keys, not paths. T42-6 (root-absolute href) stands as filed.
- **GEDCOM death place (`2 PLAC` under `DEAT`) dropped — dropped.** Only birth place is read, but the sheets have no death-place column at all, so nothing is lost relative to what the app shows.
- **`zipKind` CBZ heuristic vs `.docx`/`.pptx`/`.xlsx`/EPUB/Brick — dropped.** All named zip formats are checked before the heuristic, so only ODT/ODS (which `zipKind` never names) can be mis-sniffed; that is T43-4.
- **`sendto.ts` CSV guard, leading-space/`|`/`%` — already filed (T10-2).** Re-read `src/app/sendto.ts:31` (`csv`): the guard is exactly as T10-2 describes; the composition with T42-1 (an unprefixed ` =…` cell also goes unmarked through `readTable`) is a consequence of those two filed items, not a third.
- **`rebuild/xlsx.ts` `numberOf` space-grouped Indian amounts (`1 23 456`) — same root as T42-4.** The missing Indian branch covers every separator spelling; one fix point, not a separate finding.
- **`secureClean` catalog-level scripts — re-verified, stands as filed.** The scripts branch (`src/secure/clean.ts:285,287`) drops catalog `/OpenAction` and `/AA` and the `Names` JavaScript tree, and enumerates indirect dicts for `/A`/`/AA`/`/JS`; the remaining hole is only direct (inline) dicts, as filed in T35-2 (annotations) and T36-1 (outline). No further container found.
- **T42's WebP VP8X drop — stands.** Not re-tested; T42 verified the flag layout against three independent sources and the repo's own `src/text/animated.ts:16`.
- **T40's fflate-callback and surrogate drops — stand.** Verified by T40 in node against real fflate 0.8.3; not re-run.
- **T39's ODF `text:formula` drop — stands as recorded** (trigger not established); nothing in this sweep established one.
- **Notebook attachment base64 / ODT `javascript:` links — stand as dropped** (T40/T42): `src/text/sanitize.ts` allow-list and the `pic()` B64 gate hold; re-read `src/formats/notebook.ts` end to end with nothing new beyond T42-8 (SVG figures load as images, so no script runs; `svgToPng` width/height fall back safely).

## Other files read end to end with no finding

- `src/formats/mobi.ts`, `src/formats/cheap.ts` (HAR/GraphML/GEXF/OPML/GEDCOM/CAMT), `src/formats/cheap-draw.ts` (NaN guard), `src/formats/epub.ts`, `src/formats/notebook.ts`, `src/formats/map.ts`, `src/formats/parse.ts` (GPX/KML/GeoJSON readers — bad points/shapes are reported via `src/formats/open.ts:284`), `src/formats/registry.ts`, `src/formats/zip.ts` (`safeUnzip`/`parseSafeXml`), `src/formats/xmlite.ts` (depth 200 / 2M-node caps), `src/formats/webpage-doc.ts`, `src/formats/documents.ts` (RTF `fldinst` skipped; ODT links via sanitize allow-list), `src/formats/open-more.ts`, `src/rebuild/xlsx.ts` (beyond T42-4), `src/inspect/amount.ts` (`readNumber` handles Indian grouping), `src/paper/table.ts` (`readNumber` handles Indian grouping), `src/office/sheet.ts` (paste handler, `setCell`, Combine path), `src/office/formula.ts:266-280,563-566` (`literal`, engine text policy), `src/office/book-calc.ts:55-75` (`gridsOf`), `src/app/sendto.ts`, `src/app/actions.ts:185-210` (`trueName`), `src/secure/clean.ts:244-330` (scripts/attachments branches).

## Areas covered this sweep

- **Formula/text-cell paths:** full `cells.set` re-enumeration across `src/` (see table above) — one missed site found (T43-1) and the audit now complete.
- **Format readers:** MOBI, CAMT, GEDCOM, OPML, HAR, GraphML, GEXF, EPUB, notebook, maps (GPX/KML/GeoJSON), ODT/ODS/RTF (documents.ts), webpage-doc — read end to end.
- **Rebuild/extract paths:** `rebuild/xlsx.ts` (`numberOf`, `buildXlsx`, `csvCell`, `tableRows`); `zipKind`/`sniff`/`looksLike`/`trueName` content-routing.
- **Drop re-checks:** t1–t42 "checked and dropped" sections re-read; T40-1's paste citation overturned (T43-1); T35-2/T36-1 `secureClean` containers, T42 WebP/EPUB drops, T40 fflate/surrogate drops re-verified as standing. No other overturn found.

## Count

**5 new — 0 C, 0 H, 0 M, 1 ML, 4 L.**
