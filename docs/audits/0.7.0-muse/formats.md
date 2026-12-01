# PDFBrick formats + Office hunt — hunters2

Scope: `src/formats/` + `src/office/` (readers, File Passport, Write/Sheets/Slides, Office import/export, dashboard/templates-adjacent office code).
Repo: `~/workspace/pdfbrick-review/repo`, HEAD dev-0.7.0 @ `08b2c75` (verified). Read-only; nothing pushed, fixed, or filed. Code-only; no live runs.
Exclusion set read first: synthesis report + `hunters1/formats.md` + `hunters1/office.md`. Nothing in there is re-reported. Several hunters1 items were verified fixed in this range and are NOT counted (fail-soft Office readers now throw, `shift()`/`shiftRefs` now string/quote-aware, whole-column ranges, defined names, 1904 formula dates excluded as already-reported, EPUB chapter counting, CAMT sign/no-amount handling, mbox split, notebook cap disclosure, graph edge disclosure, DICOM cut flag, PSD truncation error, DXF cut/damaged flags, GLB buffer check, CBZ title regex, CSV `;` separator, UTF-16 BOM decode, `.xls` refusal, percent chart fix in the grid, CSV-injection quoting on the Sheets copy/save paths, sheet-name sanitising, freeze/split round-trip, merged cells + hyperlinks in losses, docx hyperlinks/links, nested lists, rowspan vMerge, PowerPoint connectors/ink/rotation/scheme colours, `losses.ts` additions).
Format per finding: severity, file:line, CHECKED vs GUESSING, one or two lines of evidence. No padding.

## Counts

| Severity | Count |
|---|---|
| Critical | 0 |
| High | 0 |
| Medium | 7 |
| Medium-Low | 47 |
| Low | 4 |
| **Total** | **58** |

Target was ~50; the real count is 58.

## Medium

### M-01 A date-formatted cell holding a huge number throws inside `show()` and breaks the sheet view
CHECKED — `src/office/formula.ts:237`
`show()` date branch does `fromExcelDate(v).toISOString().slice(0, 10)` with no validity check; `fromExcelDate` returns Invalid Date for extreme serials (e.g. `=1E15` in a date-formatted cell), and `toISOString()` throws `RangeError`. The throw happens inside `draw()` per visible cell, so the grid stops rendering instead of showing an error.

### M-02 A formula that returns a date shows as a raw serial number
CHECKED — `src/office/formula.ts:222-224`, `src/office/sheet.ts:162`
`cellFmt()` only recognises a typed date from the raw text (`/^\d{4}-\d{2}-\d{2}/` on the cell's raw input). A formula cell's raw text starts with `=`, so `=A1+1` where A1 is a typed date displays as `45659`, not a date, unless the user formats the cell by hand.

### M-03 Chart ranges past row 1000 / column 52 reset to 0 on a project round-trip
CHECKED — `src/office/sheet-io.ts:329-330`
`bookFromJson` validates chart ranges with `int(v, 999)` / `int(v, 51)`, and `int()` returns `0` for anything over the max. A chart over rows 1001–2000 comes back as range row 0–0 after the workbook is kept in a project and reopened — the grid itself now grows past 1000 rows, but the chart range does not survive.

### M-04 A bank payee (or other imported text) starting with `=` becomes a live formula on import
CHECKED — `src/formats/open.ts:129-137`, `src/office/sheet-io.ts:79-83`, `src/office/sheet.ts:36`
`open.ts` `sheet()` builds the sheet via `toDelimited(rows)` → `newSpreadsheet` → `openSheet` → `parseDelimited`, which stores a field starting with `=` verbatim as a formula cell. `toDelimited` still writes formula-like text raw (only the Sheets copy/save paths add the protective `'`). A payee or memo starting with `=` in an OFX/QIF/CAMT file is executed as a formula when the statement opens.

### M-05 PowerPoint export drops GIF / WebP pictures from slides
CHECKED — `src/office/pptx-io.ts:93`
`pic()` matches only `/^data:image\/(png|jpeg);base64,/` and returns `''` otherwise. A slide picture that is a GIF or WebP data URL (which the importer now carries) vanishes from the exported `.pptx` with no warning and no conversion, unlike `openDrawingPages`, which converts such pictures to PNG first.

### M-06 Day-first dates on or before the 12th are read month-first in dashboards
CHECKED — `src/office/dashboard-data.ts:22`
`month()` parses `03/04/2026` as `[2026, 3]` (`a > 12 ? b : a` — day-first only when the first number exceeds 12). A European date column is silently charted a month (or months) off; only dates with a day above 12 are read correctly.

### M-07 Dashboard money is always shown in dollars, whatever the column's currency
CHECKED — `src/office/dashboard-data.ts:95-99`
`compact()` hard-codes `cur = money ? '$' : ''`. A column whose values carry € or £ still gets `$` on every KPI, chart title value and "biggest rows" figure, even though `analyse()` already detects that the column has money in it (but not which currency).

## Medium-Low

### ML-01 Percent columns chart 100× too high in the PDF export (the grid chart was fixed; this path was not)
CHECKED — `src/office/sheet.ts:221` vs `src/office/sheet.ts:455`
`drawCharts`' `numOf` divides by 100 when the shown value ends in `%`; the `sheetsToPdf` local `num()` strips `%` and takes the number as-is. A 12.5% column charts as 12.5 in the exported PDF.

### ML-02 Inserting a row/column at a range's start shifts the range instead of extending it
CHECKED — `src/office/sheet-io.ts:96-100`
`shiftRefs` `move()` for an insert returns `n + 1` for every endpoint at or after the insertion point. Inserting a row above row 1 turns `A1:A3` into `A2:A4`; Excel extends it to `A1:A4`.

### ML-03 A chart whose whole range is deleted keeps pointing at the deleted row's cells
CHECKED — `src/office/sheet.ts:341-345`
`shift()` computes the shrunken chart range and does `if (nh < nl) continue;` — the chart range is left unchanged. After deleting the row a chart covered, it silently charts whatever row moved into its place.

### ML-04 CSV export writes leading-zero IDs unquoted, so Excel turns `00123` into `123` on reopen
CHECKED — `src/office/sheet.ts:411-420`, `src/office/sheet-io.ts:79-83`
The CSV path writes `show(v, 'general')` — the string `00123` — and `toDelimited` quotes only fields containing the separator, a quote or a line break. Reopening that CSV in Excel parses the ID as the number 123.

### ML-05 `.xlsx` font colours given by theme are lost (no `rgb` → default black)
CHECKED — `src/office/sheet-io.ts:126`
The font reader takes only `color.attrs.rgb?.slice(-6)`. A cell coloured by theme (`<color theme="1"/>`, the usual case in real workbooks) comes back with no colour at all.

### ML-06 A `<col>` range wider than 1000 columns only gets widths for its first 1000
CHECKED — `src/office/sheet-io.ts:175`
The column-width loop is `for (let i = lo; i <= hi && i - lo < 1000; i++)`. A `<col min="1" max="16384">` entry (Excel writes these) leaves columns past 1000 at default width.

### ML-07 A shared-formula master that appears after its dependents loses the formula
CHECKED — `src/office/sheet-io.ts:152-160`
`masters` is filled in row order as the sheet is read; a dependent cell met before its master increments `lostShared` and keeps only the cached value. The formula is gone on re-export, with only a note that the saved value was kept.

### ML-08 A column-only freeze still renders a frozen first row in the sheet UI
CHECKED — `src/office/sheet-io.ts:178-180`, `src/office/sheet.ts:175`
`readXlsx` sets `s.freeze = !!pane` for any frozen pane, and `draw()` renders the frozen first row whenever `s.freeze` is set — even when the file froze only columns (`xSplit` > 0, `ySplit` = 0). The split itself round-trips correctly; the display does not match it.

### ML-09 Defined names past the first 2000 are dropped with no note
CHECKED — `src/office/sheet-io.ts:183`
`defs` is `.slice(0, 2000)` before being attached to sheets. A workbook with more defined names silently loses the rest, and formulas using them become `#NAME?`.

### ML-10 A workbook with every sheet hidden exports with no sheet hidden
CHECKED — `src/office/sheet-io.ts:266`
`writeXlsx` writes `state="hidden"` only when `sh.hidden && sheets.some(o => !o.hidden)`. If all sheets are hidden, the condition is false for every sheet and the hidden state is lost entirely.

### ML-11 First-line indent is lost on Word export (import reads it; export never writes it)
CHECKED — `src/office/docx-io.ts:102-106`, `src/office/docx-io.ts:229-233`
`ppr()` builds `<w:ind>` from `marginLeft` only. A paragraph with a first-line indent (which `paraHtml` imports from `w:ind/@firstLine`) exports with no indent at all.

### ML-12 Relative and in-document links are dropped on Word export
CHECKED — `src/office/docx-io.ts:73-78`
`runs()` only keeps `<a>` elements whose href matches `/^(https?:|mailto:)/i`. A `#section` anchor or a relative link falls through to plain text with the destination silently gone.

### ML-13 `.docx` margins over 2 inches are clamped to 2 inches on import
CHECKED — `src/office/docx-io.ts:283`
`margin = Math.max(18, Math.min(144, margin))`. A document with 2.5-inch margins opens (and re-exports) with 2-inch margins, with no note.

### ML-14 Custom bullet characters all become `•` on PowerPoint import
CHECKED — `src/office/pptx-io.ts:361-364`
`txHtml` records a bulleted paragraph only as kind `ul`; the `buChar` character itself is never read. `►`, `–`, `✓` and every other custom bullet comes back as a plain round bullet.

### ML-15 A shape with more than 120 characters of text loses its shape on PowerPoint import
CHECKED — `src/office/pptx-io.ts:286-290`
The shape branch requires `plain.length <= 120`; a longer text falls through to a plain text frame. The text survives, the ellipse/diamond/parallelogram does not, with no warning.

### ML-16 A filled freeform with no outline is dropped on PowerPoint import
CHECKED — `src/office/pptx-io.ts:275-281`
The `custGeom` ink branch requires `pts.length >= 2 && (lineColor || !bgColor)`. A freeform that has a fill but no line colour fails the test and is skipped entirely.

### ML-17 PowerPoint table cell fills and borders are lost on import (text only)
CHECKED — `src/office/pptx-io.ts:308-314`
The `graphicFrame` table branch rebuilds each cell as `<td>` with only `txHtml(tc)` inside. Per-cell fill, borders and alignment from the `.pptx` table are gone.

### ML-18 Slide backgrounds inherited from the master or layout are ignored on import
CHECKED — `src/office/pptx-io.ts:196-199`
Only a `bgPr` on the slide itself is read. A deck whose slides inherit their background colour from the master opens with a white background.

### ML-19 A table inside a text frame is placed at a guessed height on PowerPoint export
CHECKED — `src/office/pptx-io.ts:140-146`
`frame()` puts the exported table at `y = f.y + t.before * 16` — 16 pt per preceding paragraph. With larger fonts the table overlaps the text above it; with smaller fonts it floats below it with a gap.

### ML-20 Links inside slide text frames are dropped on PowerPoint export
CHECKED — `src/office/pptx-io.ts:24-50`
`htmlParas`/`runs` has no `<a>` handling: link text is written into the paragraph, the destination is never written. (The same loss for boxes is covered by the shape-text path; frames are the live case.)

### ML-21 Mixed page sizes export every slide at the first page's size
CHECKED — `src/office/saveas.ts:39`
`saveAs('ppt')` takes `sz` from `renderer.get(id)?.doc.pages[0]?.size` and passes it for all slides. A presentation whose pages differ in size gets every slide forced to page 1's dimensions.

### ML-22 The loss warning toast fires even when the file failed to open
CHECKED — `src/office/newfile.ts:108-109`
`officeLosses` is computed and the toast scheduled with `setTimeout(..., 400)` before the `try` that opens the file. If the reader then throws, the user gets both "could not be opened" and, a moment later, "this file has macros…" for a document that never opened.

### ML-23 A workbook reopened from a project never warns about its losses at save time
CHECKED — `src/office/losses.ts:52-58`, `src/office/sheet.ts:405`
`okToSaveSheet` looks up warnings by the original file's bytes (`bySheet` WeakMap), and `saveMenu` only checks when `file` exists. A workbook restored from a project has no `file`, so saving it to `.xlsx` silently drops the flagged parts (macros, merged cells, etc.) with no prompt.

### ML-24 A blockquote containing a list collapses to plain text on Markdown import
CHECKED — `src/office/markdown.ts:30`
`styleHtml` replaces every `blockquote` with a single `<p>` holding `q.textContent`. A quoted list (or quoted headings) loses all of its structure.

### ML-25 JSON nesting deeper than 4 levels collapses to one JSON-blob cell
CHECKED — `src/office/json-table.ts:14-17`
`flat()` only recurses while `depth < 4`; a deeper object is stored via `cell(v)` — the whole subtree as one JSON string in a single cell, with no column for its fields.

### ML-26 A JSON array of more than 20 objects becomes one JSON-blob cell
CHECKED — `src/office/json-table.ts:16`
`flat()` expands an array of objects only when `v.length <= 20`. A 21-item list of records lands as a single JSON string in one cell instead of columns.

### ML-27 A JSON object with 4+ fields and one list does not unwrap the list
CHECKED — `src/office/json-table.ts:45-53`
The unwrap requires `entries.length <= 3`. `{"version":1,"a":2,"b":3,"items":[...]}` opens as key/value rows with the list as a JSON blob, not as a table of the items.

### ML-28 Dashboard by-month chart silently drops months past the last 24
CHECKED — `src/office/dashboard-data.ts:80-82`
`keys.sort().slice(-24)` keeps only the newest 24 months. Older months vanish from the chart with no "earlier months" note, while the KPI totals still cover the whole file.

### ML-29 Dashboard analysis never sees columns past the 60th
CHECKED — `src/office/dashboard.ts:32`
The grid is built with `Math.min(u.cols, 60)`. A sheet wider than 60 columns has its later columns ignored entirely — they cannot become the amount, a category or a KPI, silently.

### ML-30 "Chart from Excel" silently charts only the first 500 rows / 60 columns of a selection
CHECKED — `src/office/chart-from-file.ts:54-58`
`cells()` stops at `out.length < 500` rows and `row.length < 60` columns. A larger selection charts its top-left corner with no note that the rest was left out.

### ML-31 EPUB image-only chapters vanish without being counted
CHECKED — `src/formats/epub.ts:30-33`
A spine entry whose file exists but has no body text hits `if (!body.trim()) continue;` — it is neither counted in `chapters` nor in `missing`, so the passport and toast both under-report the book.

### ML-32 A cut MOBI book's text is padded with NUL bytes
CHECKED — `src/formats/mobi.ts:55-58`
When the book is cut at `MAX_TEXT`, `all` is sized from the declared `textLen` (larger than the bytes actually read) and only the first `total` bytes are filled. The rest decode as `\0` characters left in the document text.

### ML-33 Non-table HTML outputs in a notebook are shown as plain text
CHECKED — `src/formats/notebook.ts:52-55`
Only `text/html` outputs matching `/<table/i` are rendered as HTML. Any other rich HTML output (formatted result, embedded widget markup) falls through to the `text/plain` branch and loses its formatting.

### ML-34 KML drops bad coordinates without counting them
CHECKED — `src/formats/parse.ts:272-282`, `src/formats/open.ts:175-180`
`kml()`'s `coords()` filters per coordinate but never touches the shared `badPoints` counter that GPX and GeoJSON use, so `openMap` never reports them. Bad KML points disappear with no passport note.

### ML-35 CAMT amounts with thousands separators are dropped as "no amount"
CHECKED — `src/formats/cheap.ts:187`
`amount()` first rewrites only `^(\d+),(\d+)$` (comma decimal), then requires `/^\d+(\.\d+)?$/`. `1.234,56` — the way many European banks write it — fails both and is counted in `noAmount`, not booked.

### ML-36 BibTeX quoted values containing an escaped quote are cut short
CHECKED — `src/formats/parse.ts:164-166`
The quoted-value scanner breaks on the first `"` at brace depth 0 and never handles `\"`. A title containing an escaped quote ends at the quote, and the rest of the entry is mis-parsed.

### ML-37 DXF POINT entities are dropped (counted only as "skipped")
CHECKED — `src/formats/dxf.ts:146`
`POINT` is in the `skipped++` branch alongside HATCH and DIMENSION. A drawing made of survey points loses every point; the passport lumps them under "hatching, dimensions, pictures or others not drawn".

### ML-38 The DXF layer list includes layers that only ever held skipped entities
CHECKED — `src/formats/dxf.ts:104-106`
`layers.add(str(e, 8))` runs for every entity before the `switch`, so a layer containing only HATCH/DIMENSION/POINT entities is listed as a layer of the drawing even though nothing on it was drawn.

### ML-39 GLB sparse accessors are read as dense — wrong geometry, no error
CHECKED — `src/formats/mesh.ts:79-95`
`acc()` never checks `a.sparse`. A sparse accessor's overrides (indices + values) are ignored and the base buffer is drawn as-is, so the mesh is silently wrong instead of refused.

### ML-40 GLB line and point primitives are skipped silently
CHECKED — `src/formats/mesh.ts:96-98`
`add()` continues unless `(p.mode ?? 4) === 4` (triangles). A GLB holding lines or points loses them with no note; a lines-only file fails as "no triangles in it".

### ML-41 One NaN vertex blanks the whole 3D render
CHECKED — `src/formats/mesh.ts:133-136,156-166`
`bounds()` propagates a single NaN coordinate into `lo`/`hi`/`centre`, so every projected point becomes NaN and the rasteriser's `if (!area) continue` skips every triangle. One bad vertex hides an otherwise good model.

### ML-42 CBZ pages in subfolders are ordered by folder name, not archive order
CHECKED — `src/formats/cbz.ts:24`
Pages are sorted by full path with `localeCompare(..., { numeric: true })`. A comic stored as `ch1/`, `ch2/` … comes out in folder-name order, which need not be the archive's intended reading order.

### ML-43 A worker load failure is reported as "the file looks damaged"
CHECKED — `src/formats/run-reader.ts:33`, `src/formats/open.ts:53-58`
`w.onerror` rejects with a `RangeError`, and `friendly()` rewrites every `RangeError` as "the file looks damaged or cut short". A worker that fails to load (script/CSP problem, not a bad file) is misdiagnosed as file damage.

### ML-44 UTF-16 text with no BOM still opens as mojibake
CHECKED — `src/formats/registry.ts:84-88`
`decodeText` detects UTF-16 only by BOM (`0xFF 0xFE` / `0xFE 0xFF`). A UTF-16 file without a BOM (some Windows tools write them) decodes as UTF-8 and opens as NUL-separated garbage with no error.

### ML-45 If the family-tree drawing fails after the sheets open, the passport says the file failed while its sheets stay open
CHECKED — `src/formats/open.ts:335-348`
`openGedcom` opens the People/Families sheets first, then calls `drawClip`. If the drawing throws, `openOne`'s catch marks the passport `failed` and toasts "could not be read" — while the sheets are already open. (Mirror image of the HAR case, which was fixed by opening the sheet first; here the second step has no rollback either.)

### ML-46 A defined-name chain deeper than 20 returns `#NAME?`
CHECKED — `src/office/formula.ts:193-195`
`eval` for `{ k: 'nm' }` returns `ERR.name` when `this.naming.size > 20`. A legitimate chain of 21 nested defined names fails instead of evaluating, with no indication that a depth cap was hit.

### ML-47 A formula returning a range silently collapses to its top-left cell
CHECKED — `src/office/formula.ts:152`
`value()` does `if (Array.isArray(v)) v = v[0]?.[0] ?? null`. `=A1:B2`, or a defined name standing for a range, yields only the first cell's value with no spill and no warning.

## Low

### L-01 Markdown horizontal rules vanish with no marker
CHECKED — `src/office/markdown.ts:36`
`styleHtml` removes every `<hr>` outright. A document's section dividers disappear on import without a trace.

### L-02 "Chart from Excel" rejects sheet-qualified ranges
CHECKED — `src/office/chart-from-file.ts:50-53`
`cells()` splits the range on `:` and runs `parseRef` on each half; `Sheet2!A1:B2` fails `parseRef` and the dialog says "Write the cells like A1:D12", even though the sheet picker already knows which sheet is meant.

### L-03 RIS continuation lines are dropped, so wrapped titles lose their tail
CHECKED — `src/formats/parse.ts:195-198`
`ris()` only processes lines matching `/^([A-Z][A-Z0-9])  - ?(.*)$/`; anything else is skipped with `continue`. A title wrapped onto a continuation line loses everything after the first line.

### L-04 A file named exactly `.csv` (leading dot, no basename) is not recognised as a format
CHECKED — `src/formats/registry.ts:90`
`formatOf` requires `dot > 0`, so `.csv` yields extension `''` and no format. It is routed as an unknown file instead of opening as a CSV sheet.
