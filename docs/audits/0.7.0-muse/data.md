# PDFBrick — Data-Correctness Hunt (hunters2)

- Repo: `~/workspace/pdfbrick-review/repo`, branch `dev-0.7.0`, HEAD `08b2c75` (verified before hunting)
- Scope: data correctness only — anything the app SHOWS or WRITES that is wrong, stale-but-presented-fresh, or misleading.
- Method: code-only, no live runs, no network. Every finding is CHECKED in code at this HEAD.
- Exclusion set: hunters1 data pass (72 findings) + synthesis report, both read first. Only items not in that set are counted below. Residuals of the `639c80b` fix commit are counted only where the fix is ineffective or incomplete in a way distinct from the original finding.
- Per the low-usage update, only in-scope files were read; no full-repo scans. Count is real, no padding.

## Counts

| Severity | Count |
|---|---|
| Critical | 0 |
| High | 0 |
| Medium | 1 |
| Medium-Low | 8 |
| Low | 0 |
| **Total new** | **9** |

## Medium

### M1 — PDF/A Type0 check misses every real CJK font: it reads the CIDFont without resolving the reference
`src/tools/convert/pdfa.ts:44` — CHECKED

`const cid = desc instanceof PDFArray ? desc.get(0) : undefined` — `get(0)` returns the raw entry, and in real files `DescendantFonts[0]` is an indirect reference, so `cid instanceof PDFDict` is false and the font is never checked. The same codebase does it right two files over (`src/inspect/detective.ts:110`: `desc.lookup(0)`). A file whose only non-embedded fonts are composite CJK fonts still passes the check and gets a PDF/A claim written over it — the `639c80b` fix for hunters1 M5 only works when the CIDFont is inline, which real producers almost never do.

## Medium-Low

### ML1 — Built-in .xlsx date formats 45, 46, 47 still show as raw serial numbers
`src/office/sheet-io.ts:147` — CHECKED

The `639c80b` fix added ids 27–36 and 50–58 to the date list but skipped 45 (`mm:ss`), 46 (`[h]:mm:ss`) and 47 (`mmss.0`). Those cells fall through to `undefined` format and display as bare serials (e.g. 0.5 instead of 30:00). (48 is scientific and 49 is text, correctly left out.)

### ML2 — Chart-from-file drops the % unit: 12% is charted as 12 with no % anywhere on the chart
`src/office/chart-from-file.ts:12` — CHECKED

`numOf` strips a trailing `%` and charts the bare number ("charted in percent points: 12% is 12"). The 100× error from hunters1 M7 is fixed, but nothing in the chart (axis labels from `src/office/chart.ts`, title) marks the values as percents, so a column of percentages reads as plain numbers 100× the fraction — the unit is silently lost instead of shown.

### ML3 — Rebuild still flags "a. …" lines as list items; the fix only excludes "e. g." / "i. e."
`src/rebuild/extract.ts:132` — CHECKED

The list test is now `[a-z][.)](?!\s*[a-z]\.)`. For "a. new approach…" the lookahead sees "n" followed by "e", not ".", so it passes and the paragraph is still flagged as a list item. Only the two abbreviated-Latin cases the comment names are excluded.

### ML4 — Form formula divides by zero silently and writes 0
`src/forms/expr.ts:106` — CHECKED

`n.op === '/' ? (b === 0 ? 0 : a / b)` — a calculated field dividing by zero (empty or zero divisor) is written as 0 with no error, indistinguishable from a genuine zero total. Excel/Sheets show #DIV/0!; here the wrong value is saved into the PDF with no warning.

### ML5 — Form formula misreads European decimal-comma numbers ~1000×
`src/forms/expr.ts:86` — CHECKED

`toNum` strips all commas (`replace(/[$€£¥,\s]/g, '')`), so "1.234,56" becomes 1.23456 instead of 1234.56. Any form total computed from a decimal-comma amount is wrong by three orders of magnitude; "1,234.56" works, so the failure is silent and locale-dependent.

### ML6 — Form formula MIN() / MAX() with no arguments writes "Infinity" into the field
`src/forms/expr.ts:114-115` — CHECKED

`Math.min(...vs())` with zero args is `Infinity` (and `Math.max` is `-Infinity`); `calculate()` then stores `String(...)`, so the field shows "Infinity". `SUM()` (0) and `AVG()` (guarded to 0) handle the empty case; `MIN`/`MAX` do not.

### ML7 — Form formula ROUND() with negative digits rounds to an integer instead of to tens/hundreds
`src/forms/expr.ts:117` — CHECKED

`10 ** Math.max(0, Math.min(10, Math.round(d)))` clamps the digit count at 0, so `ROUND(1234.567, -2)` returns 1235 instead of 1200. Excel/Sheets round to the nearest 100 for negative digits; here the digit is silently dropped.

### ML8 — Print Studio calls booklet sides "sheets" in the preview and in printed footers, while its own paper count says otherwise
`src/app/print.ts:304`, `src/print/build.ts:64` — CHECKED

`{sheet}`/`{sheets}` and "Sheet X of N" both use `sheets.length`, which for a booklet is the side count (14 for a 26-page bill), while `paperUse()` (`src/app/print-layout.ts:280-286`) correctly counts physical paper (7). The same job shows "Sheet 12 of 14" in the preview/footer and "7 sheets of paper" in the paper line — two different "sheets" counts, and the footer printed on the booklet is wrong by 2×.

## Verified against the exclusion set — still open, NOT counted as new

- hunters1 H2 (constant-series chart draws nothing): `src/office/chart.ts` still computes `lo == hi` for all-equal values, dividing by zero → NaN. The fix commit never touched it.
- hunters1 M1 (page-numbers `{total}` is the selection count): `src/tools/edit/page-numbers.ts:40` unchanged — "Page 2 of 4" on pages 2–5 of 10.
- hunters1 M3 (Stata strL type test inverted): `src/formats/stats.ts:182` unchanged (`ty === 130 ? cstr(...) : \`${len} bytes\``).
- hunters1 M4 (`$` .xlsx cells display as CAD): `src/office/formula.ts:286` still defaults to `cur || 'CAD'`; built-in `$` formats never populate `cur`.
- hunters1 ML7 (Detective JavaScript count takes the max of two sources): `src/inspect/detective.ts:67` unchanged (`Math.max(js, docJs.length)`).
- hunters1 ML5 (folder search index goes stale on same-size in-place edits): the `639c80b` folder-search changes only added the 1,000-page note and the more/stopped counts; the mtime+size skip is untouched.
- hunters1 ML40 (find/replace misses matches split across formatting boundaries): `src/text/replace.ts` was not touched by the fix commit.
- hunters1 ML36 (rebuild drops sparse table columns): threshold lowered 40% → 25% in `639c80b`; a column filled in under 25% of rows is still dropped and its cells merged into the neighbour.

## Verified fixed in this range (spot checks, not findings)

Two-column rebuild ordering, PDF/A keeping the creation date, mail local-time stamps, signed EXIF, Stata `%tm/%tq/%tw/%th/%ty` dates, GC% denominator, QIF splits, dotted thousands, floating ICS across DST, docx `%` widths, rebuild table widths, DICOM 16-bit colour, DXF units, OCR skip threshold (now >80 non-space chars) and word counting, search whole-word/empty-match/drawing-match fixes, "1 - 3" page ranges, folder-search disclosure, Detective save count / `scn` white text / hidden-text split / unknown encryption, Secure Export Form XObjects + XFA removal + conditional earlier-versions note, a11y font advice, EPUB `../` paths and `[picture]`, map "…and N more", GEDCOM second family, CAMT comma decimals, future dates, GeoJSON empty polygons, lon ≤180 checks, images-to-PDF DPI, tiny-image counting, list-links balanced-paren trim and page order, chart tick decimals / ragged ranges / one-cell ranges / decimal commas, xlsx percent + date ids 27–36/50–58, word-count commas/colons, mbox blank-line split, mail inline attachments, parquet midnight, QIF splits, `readNumber` reuse in chart-from-file.

## Test-log cross-check (TESTLOG-0.7.0.md, commit 2594308)

- "All 8 modes … sheets 26, 13, 14, 130, 13, 26, 26, 26": booklet's 14 is the side count from `booklet()` (`src/app/print-layout.ts:172`, 2 sides per 4 pages → 14 sides for 26 pages); `paperUse()` correctly reports 7 physical sheets — but see ML8 for the preview/footer calling those sides "sheets".
- "Form Studio … saved file total 5": the basic `a + b` path in `src/forms/expr.ts` evaluates correctly; the errors found are in the edges (ML4–ML7), not the logged case.
- "Templates: All 33 open in under 1 s" and the crawl/control counts were not re-verified from code (out of this scope's tight read list); nothing in the files read contradicts them.
