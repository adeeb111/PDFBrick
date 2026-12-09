# Hunter H3 — Office deep editing, sheets, slides, drawings (round 3)

- Repo: `~/workspace/pdfbrick-review/repo`, detached at `dev-1.1 @ 26b671a` (verified: `git rev-parse HEAD` = `26b671a4e6aef31578a428f130ca049a0b50cbf1`).
- Scope: `src/office/*`, `src/formats/*` (incl. `diagrams.ts`), `src/draw/*`, `src/forms/*`, `src/rebuild/*`. Charts, sheets, slides, drawings, forms data, rebuild.
- Dedupe: checked against all prior rounds (reports `~/workspace/your_files/PDFBrick-*.md`; tables `hunters1/`–`hunters7/` and `workflow-studio/`; 2,483 findings on record). Round-2 tables `hunters7/h2-office-deep-editing.md` and `hunters7/h6-sheets-slides-draw.md` read in full.
- No live runs (no node_modules, no Windows box); every finding below is labelled "checked in code".
- Count: **26 new distinct — 0 C, 0 H, 14 ML, 12 L.**

## Medium-Low

### H3-1. Decimal-comma numbers chart at the wrong value (or 100× too big) — ML
**`src/office/formula.ts:2239`, `src/office/sheet-io.ts:945,956`** — CHECKED
`chartNum` strips `,$€£%` and whitespace and then calls `Number()`, never converting a decimal comma. `chartText` (`formula.ts:2238`) returns `show(v, 'currency')` for currency-formatted numbers, so in a comma-decimal locale a value of 1234.56 formats as `1 234,56 €` and `chartNum` turns it into **123456** — 100× too big. Other shapes: text `1,5` charts as 15 (10×), `1.234,56` as 1.23456 (~1000× too small). The same strip set is in `chartXml`'s `isNum`/`num` (`sheet-io.ts:945,956`), so the numbers written into an exported .xlsx chart's `numCache` are wrong the same way. Hits Sheets charts (`sheet.ts:707–708,724`), PDF chart export (`sheet.ts:2023–2025`) and sparklines (`sheet.ts:347,2130` via `refCells(...).map(chartNum)`). Distinct from `hunters1/data.md:202` (old `numOf` → NaN/drop) and `hunters1/office.md:158` (percent 100× via `numOf`) — different functions, different outcome (wrong number vs missing).

### H3-2. Descending sort reverses the category order too — ML
**`src/office/sheet-data.ts:41`** — CHECKED
`compareCells` works out the rank difference between two values' kinds (numbers, text, logical, errors, blanks) and then does `if (desc) d = -d`, negating the rank difference as well as the within-kind comparison. A descending sort therefore puts text before numbers, booleans before text and errors before booleans; Excel keeps the category order (numbers, text, logical, errors, blanks last) and only reverses inside each category. Blanks are handled before the negation, so they stay last. Distinct from `hunters5/office-excel.md` ML36 (natural vs lexicographic text order in the same function).

### H3-3. Ethiopic runs are not recognised as complex script — ML (residue of H2-32)
**`src/office/docx-io.ts:842–843`** — CHECKED
`runHtml`'s complex-script test covers Hebrew/Arabic (`U+0590–08FF`), Devanagari/Bengali (`U+0900–0DFF`), Thai/Lao (`U+0E00–0FFF`), Myanmar (`U+1000–109F`) and Khmer/Mongolian (`U+1780–18AF`) but **not Ethiopic `U+1200–137F`**. An Ethiopic run carrying only `bCs`/`iCs`/`szCs` therefore loses its bold/italic/size on read (`on('b')` checks `b` only when `complex` is false). H2-32 (`hunters7/h2-office-deep-editing.md`) originally covered Tibetan/Ethiopic/Mongolian; Tibetan and Mongolian are now covered on the read side, Ethiopic is not — narrowed residue, not a re-count.

### H3-4. A text box's fill and border are lost whenever it fails floatBack pairing — ML
**`src/office/docx-io.ts:464–465,783`** — CHECKED
The read side renders a box as `<div data-txbx="1" style="border:0.75px solid #8E95A1;...">` with a fixed grey border and never reads the shape's `wps:spPr` `solidFill`/`ln` (no `solidFill` read anywhere in `docx-io.ts`). The write side `textBox()` (`:464–465`) always writes `<a:noFill/>` and the same fixed grey `8E95A1` border. Boxes survive only through `floatBack` pairing in `src/office/docx-keep.ts` (`pairBoxes` pairs by text, then by place when counts match). Any box that fails pairing — a new box, or one added/deleted so the counts differ, or a partly-deleted group — is written with no fill and the grey border, and the editor never shows the real fill either. Concrete case: adding a second text box to a paragraph that had one filled box leaves `got.size` 0, box restoration is skipped, and both boxes lose their fill. `keepable` (`docx-io.ts:1156`) excludes `txbxContent`, so the pairing cache does not save these. No prior "text box fill" hits in hunters1–7.

### H3-5. A non-rectangle shape's per-run text formatting is flattened — ML
**`src/office/pptx-io.ts:640`** — CHECKED
`walkOne`, `sp` branch: a non-rect shape (ellipse/diamond/parallelogram) with ≤120 characters of plain text becomes a `DBox` with `text: plain` — all HTML stripped, so bold/italic/colour/size/link variation inside the shape text is lost; on save (`slidesToPptx` box branch) the whole text is written as one run with one size/bold/colour. Distinct from `hunters2/formats.md:111` (longer text loses the shape itself — different mechanism).

### H3-6. `officeLosses`' .xlsx list is stale — ML (false data-loss warning)
**`src/office/losses.ts:55–65`** — CHECKED
The .xlsx branch still flags pivot tables, conditional formatting, data validation, merged cells, cell links, tables and external links, but Sheets now reads AND writes pivot tables (`sheet-pivot.ts`, `sheet-io.ts:790–793`), CF (`sheet-cf.ts`, `rulesXml`), data validation (`sheet-valid.ts` `readValid`/`validXml`), merged cells (`sheet-io.ts:450` read, `:770` write) and tables (`sheet-table.ts`, `tableXml`). Consequences: (a) for a normal .xlsx (repack path, `src/office/newfile.ts:155–167`), `keptOnSave` returns `lost: []` so no toast, but the passport lists them via `unseen()` as "(not shown here, kept when saved)" — the "not shown" part is wrong, they are shown; (b) for an .xlsm-origin workbook (repack false), the full list is stored via `rememberSheetLosses` and `okToSaveSheet` (`src/office/sheet.ts:1919`) prompts "Save anyway?" claiming those will be lost when `writeXlsx` keeps them. Genuinely still lost in a fresh write: cell hyperlinks (no hyperlink handling in `sheet-io.ts` at all; only preserved by the `package.ts:1001,1015,1028` merge path) and external links.

### H3-7. `broken()` flags merge/CF/validation/table/sparkline changes as forbidden with no `forbids()` guard — ML (false refusal)
**`src/office/sheet-protect.ts:53–70`** — CHECKED
`broken()` returns `!same(was.merges, now.merges) || !same(was.cf, now.cf) || !same(was.valid, now.valid) || !same(was.tables, now.tables) || !same(was.sparks, now.sparks) || (forbids(was, 'pivotTables') && ...)` — merges, CF, validations, tables and sparklines are unguarded, unlike pivots/charts which check `forbids()`. In Excel these are format operations governed by `formatCells`, so on a protected sheet where formatting is explicitly allowed (`formatCells="0"`), Sheets still reverts the change via `keepProtected` (`src/office/sheet.ts:175–181`) with the misleading "This sheet is protected" toast. Same shape for filters: `broken()` returns true when filter presence changes (`!was.filter !== !now.filter`) even when `autoFilter` is allowed. Distinct from H2-26 (wrong sheet checked after reorder) and H2-31 (chart drag silent fail) in `hunters7/h2-office-deep-editing.md`.

### H3-8. Sparkline group display settings dropped on round-trip — ML
**`src/office/sheet-spark.ts:16–42`** — CHECKED
`readSparks` captures only type, `colorSeries`, ref and src. `sparksExt` hardcodes `displayEmptyCellsAs="gap"`, writes `negative="1"` only for non-line types, and writes all marker colours (`colorMarkers`/`colorFirst`/`colorLast`/`colorHigh`/`colorLow`) as the `NEG` constant. Lost: markers/high/low/first/last point display, `displayEmptyCellsAs` "zero"/"span", `negative` for line sparklines, custom marker/high/low/first/last colours, `manualMin`/`manualMax`, `lineWeight`. No prior sparkline group-settings hits (hunters5 mentions are about refs/rename only).

### H3-9. Dashboard `toNum` misreads decimal-comma numbers — ML (wrong numbers)
**`src/office/dashboard-data.ts:20–24`** — CHECKED
`NUM = /^[-+(]?\s*[$€£¥₹]?\s*[\d,]*\.?\d+\s*%?\)?$/` then strips `[$€£¥₹,%\s()+]` and calls `Number()`. French "1,5" passes the regex and becomes 15 (10× too big); "1 234,56 €" fails the regex entirely so the column is not detected as numeric ("No column of numbers was found"). Dashboard input comes from `gridsOf`/`show()`, which formats per the user's locale — so the dashboard's own locale-formatted values are misread. Distinct from hunters2/formats.md M-06 (day-first dates), M-07 (money always $), ML-28 (by-month drops months past 24), ML-29 (columns past 60th).

### H3-10. Handout drops tables and shape text — ML
**`src/office/convert-docs.ts:84`** — CHECKED
`handout()` builds the body only from frames' innerHTML plus `p.texts`; `p.tables` (DTable) and `p.boxes` (shapes with text) and `p.pics`/`p.links` are not included, so a slide whose content is a table or a shape loses that content in the handout document. Live use confirmed: `src/app/sendto.ts:92` (deck → handout PDF). No prior "handout" hits in hunters1–7.

### H3-11. `mergeXlsx` `unchanged` check misses sheet protection — ML (protection change silently lost on save-back)
**`src/office/package.ts:679`, `src/office/sheet.ts:1890`** — CHECKED
The `unchanged` comparison covers filter, cf, valid, tables, pivots, print, merges, name, moves, cells, styles, colW, split, freeze, hidden, hiddenRows, hiddenCols, names and sparks — but NOT `s.protect` (read at `sheet-io.ts:455` via `readProtect`, written by `writeXlsx` via `protectXml(s.protect)` at `sheet-io.ts:770`). Protection CAN change in the app: `unprotect()` (`sheet.ts:1435–1447`) sets `s.protect = { ...p, off: true }`, marks dirty, and toasts "Saved like this, the file has no protection". A protection-only change therefore makes `unchanged` true, so `mergeXlsx` returns `original` (the save-back path for a .xlsx opened from disk, `sheet.ts:1890` `pkg ? mergeXlsx(pkg, fresh, book) : fresh`) and the change is silently lost — the saved file is still protected. The merge path itself handles protection correctly (`mergeSheet`: swaps `sheetProtection` when `off` changes) — only the early return skips it. Re-protecting is lost the same way. Note hunters6 already examined this check and found `rowH`/`art`/`lost` cannot change in the app — `protect` can, and was not covered there.

### H3-12. `writeXlsx` never writes custom row heights — ML (Save As drops them)
**`src/office/sheet-io.ts:770`** — CHECKED — **POSSIBLE DUPE — check**
The row XML is `<row r="N" hidden="1"?>` with no `ht`/`customHeight`; `rowH` is read at `:444–445` but never emitted by `writeXlsx` (grep for `ht=` finds only the read side). So any workbook saved through a fresh `writeXlsx` — .xlsm-origin (repack false, `newfile.ts`), project-kept workbooks (`bookToJson`/`bookFromJson` carry `rowH`, `:832,877`), or any save with no original package — drops all custom row heights. The merge path preserves them (`mergeSheet` keeps the original's row opening tags) and row insert/delete maintains `rowH` in the model (`sheet.ts:1824`), so only the fresh writer drops them. Flagged because hunters6/sheets-excel.md notes `rowH` "cannot change in the app" — that note was about the merge `unchanged` guard, not about the fresh-write drop, but the topic was considered there; confirm it is a different mechanism before counting.

### H3-13. Form formulas: `$` is rejected and a thousands comma silently miscomputes — ML (wrong numbers)
**`src/forms/expr.ts:5,38`, `src/forms/model.ts:107`** — CHECKED
The header comment promises "Numbers may be typed with $ and thousands commas", but the lexer has no `$` handling (`lex` throws `"$" cannot be used in a formula`, `:38`) and `,` is the argument separator. `model.ts:107` calls `parse(src)` directly on the stored formula with no preprocessing. So `Qty * $1.13` errors, and worse, `SUM(1,234)` parses as `SUM(1, 234)` = **235** instead of 1234 — a silent wrong number in a calculated form field, via the fill path (`src/tools/edit/fill-form.ts:35,52` uses `E.calculate`). No prior form-expression thousands-separator hits (hunters1/office.md:48 is about sheet cells, a different subsystem).

### H3-14. Form Studio shows only the first widget of a multi-widget field — ML
**`src/forms/model.ts:43,80`** — CHECKED
`fieldsOf` takes `f.acroField.getWidgets()[0]` only. A field with widgets on several pages (same field repeated on every page of a multi-page form — common in real forms) shows only its first box in Form Studio; the other instances cannot be seen, moved or resized there, and a rect change in `applyEdits` (`:80`, also `getWidgets()[0]`) moves only the first widget. The field itself is not deleted (filling writes by field name via `formFields`, not `fieldsOf`), so this is a Studio completeness gap, not data loss. No prior `getWidgets`/multi-widget hits.

## Low

### H3-15. CSV formula-injection guard misses a leading space — L
**`src/office/delimited.ts:77`, `src/rebuild/xlsx.ts:60`** — CHECKED
`csvSafe`'s regex `/^[=+\-@\t\r]/` misses a leading space (`" =2+2"` sails through unquoted) and `|`/`%` prefixes. Used in sheet CSV export at `src/office/sheet.ts:665` (copy) and `:1927` (`csvBytes` save). The same regex is in rebuild's `csvCell` (`rebuild/xlsx.ts:60–62`), so Tables-to-Excel CSV export has the same bypass. Contrast `src/forms/data.ts` `risky()`, which does handle leading quotes/spaces before the trigger character. Distinct from H6-53 (`src/draw/sketch-out.ts:150` `toCsv` only).

### H3-16. Scatter `crossBetween="midCat"` on a value axis — L (schema nit)
**`src/office/chart-part.ts:59`, `src/office/sheet-io.ts:995`** — CHECKED
Both chart writers put `<c:crossBetween val="midCat"/>` on the scatter x value axis (`chart-part.ts:59`; `sheet-io.ts:995` puts it on BOTH scatter value axes) — `crossBetween` is only valid in `catAx`, not `valAx`. PowerPoint is tolerant, so this is a schema nit. No prior hits for `crossBetween`.

### H3-17. PROPER doesn't capitalise a letter after a digit — L
**`src/office/sheet-clean.ts:96`** — CHECKED
`changeText` proper regex `/(^|[^\p{L}\p{M}\p{N}'’])(\p{L})/gu` excludes `\p{N}` from the separator class, so `123abc` stays `123abc`; Excel PROPER gives `123Abc` (capitalises after any non-letter). No prior PROPER hits. (Note: `formula.ts` `OWN.PROPER` uses a different regex, `/(^|[^\p{L}])(\p{L})/gu`, which does capitalise after a digit — the two PROPER implementations disagree.)

### H3-18. `containsBlanks` treats error values as blank — L
**`src/office/sheet-cf.ts:98,120–124`** — CHECKED
`cfLooks`' `text()` maps `Err` → `''`, so `#DIV/0!` etc. get "blank" formatting under `containsBlanks`/`notContainsBlanks` rules. The exported rule disagrees: `:98` writes `LEN(TRIM(...))=0`, which in Excel does not match an error cell — so the live display and the saved file show different formatting. No prior conditional-formatting + blank hits found.

### H3-19. A mixed Latin+complex run loses its complex formatting — L
**`src/office/docx-io.ts:842–843`** — CHECKED
Same line as H3-3, different mechanism: the `!latin` gate means any Latin letter in the run disables complex detection entirely, so a mixed Latin+Arabic run using only `bCs`/`iCs`/`szCs` loses its complex formatting (and the `east` test is gated the same way, so a mixed Latin+CJK run loses its east-Asia font too).

### H3-20. PPTX picture whose rel-target part is missing is silently dropped, not counted — L
**`src/office/pptx-io.ts:483`** — CHECKED
`media()`: `if (!d || !kind) { if (d) unreadable++; ... }` — a picture whose part exists but is an unsupported kind (EMF/WMF/TIFF) increments `unreadable`, but a picture whose part is absent from the zip entirely (`d` undefined) is dropped with no count, so the opening note never mentions it. No prior hits for this case (hunters5/office-slides.md:365 mentions the `picturesToPng` chart branch as CHECKED, different). Note: on save-back via `mergePptx` an unchanged slide keeps the original, so the loss bites when the slide is changed.

### H3-21. Excalidraw scenes over 20,000 elements silently drop the rest — L
**`src/formats/diagrams.ts:182`** — CHECKED
`readExcalidraw`: `els.filter(e => !e.isDeleted).slice(0, 20000)` with no count of the dropped elements — `skipped` (`:195`) counts only unknown element types, and `fit()` (`:38`) surfaces `skipped` to the user, so a 25,000-element scene loses 5,000 elements with no mention anywhere.

### H3-22. Footer frames overlap on narrow slides — L
**`src/office/slide-tools.ts:117–124`** — CHECKED
`footerFrames`: `dx = Math.max(44, Math.min(size.w * 0.6 + 44, size.w - 96 - 8 - 60))`. The comment (`:120`) says the date stays clear on a narrow slide, but the arithmetic fails: with footer text + date + number, text (x=36, w=max(20, dx−44)) overlaps the date (x=dx) whenever `dx < 56`, i.e. slide width < 220 pt; with text + number but no date, the text frame (w = 0.6 × width) overlaps the number frame (x = width − 96) whenever width < 330 pt. Narrow slides are rare, hence Low.

### H3-23. An unreadable pattern rule passes any answer on fill — L
**`src/forms/model.ts` (`check`, pattern case), `src/forms/pattern.ts` (`matchWhole`)** — CHECKED
`matchWhole` returns `null` for an unsupported pattern (back-reference, look-ahead) or an oversized one (states × chars > 50,000,000), and `check()` only rejects when it returns exactly `false` — so `null` passes. The code's own comment in `formulaProblem` (`model.ts`) says "a pattern that cannot be read would let any answer through, without a word" — but that guard runs only in Form Studio (`studio.ts:102,257`, on edit/save). The fill path (`src/tools/edit/fill-form.ts:54`, `M.check(rules[f.name], ...)`) loads rules straight from the PDF's `PDFBrickForm` key with no such check, so a foreign/crafted form carrying an unreadable pattern, or a very long pasted answer, is accepted with no warning.

### H3-24. Table banding-off silently no-ops when the original lacks `showRowStripes` — L
**`src/office/package.ts:1360–1361`** — CHECKED
`fixTables`: the stripes update is a replace on an existing attribute only — `t.replace(/(<tableStyleInfo\b[^>]*\sshowRowStripes=")[^"]*"/, ...)`. When the original table part has no `showRowStripes` attribute at all (some non-Excel producers omit it), turning banding off in Sheets (`mt.stripes === false`, read at `sheet-io.ts:470` which defaults a missing attribute to on) does nothing on save-back — the saved file keeps its stripes. Contrast the totals path just above it, which correctly adds the attribute when missing. Narrow precondition, hence Low.

### H3-25. A table spanning 3+ pages splits in a multi-column layout — L
**`src/rebuild/join.ts:19–26`** — CHECKED
`joinTables` joins a continuation table into `open`, but when the middle page has content after the continuation block, execution falls through and `open` is reassigned to that page's last block (`open = last?.kind === 'table' ? {...} : null`), losing the accumulated table. A table spanning three pages where the middle page also carries other content (e.g. the table runs down one column while the other column has text) therefore becomes two tables in flow output (Word/Markdown) — the third page's part is not joined. Single-column 3-page tables are unaffected (the middle page is all table, so the `continue` path keeps `open`).

### H3-26. A field depending on a cyclic formula silently computes from 0 — L
**`src/forms/expr.ts:219`** — CHECKED
`calculate()` reports the loop for the fields in the cycle (`errors[f] = 'Goes round in a loop…'` and they are never evaluated), but a field that DEPENDS on a cyclic field is still in evaluation order and is evaluated with `get()` returning `''` for the cyclic field — `toNum('')` is 0 — so e.g. `Total = Subtotal * 1.13` shows 0 with no error when `Subtotal` is in a loop, instead of reporting the broken input.

## Checked, not counted

- Pivot PRODUCT of an empty group returns 1 — `hunters5/office-excel.md` ML19. Still in code (`sheet-pivot.ts` `agg` product `reduce(..., 1)`), already on record.
- Pivot blank header → `pivotXml` returns null / pivot destroyed on save-back — `hunters6/sheets-excel.md` M2. Still in code.
- H6-39 (pivot with no row fields loses grand-total row) — still open in code (`sheet-pivot.ts` `pivotGrid`, `if (rf.length)`), already on record.
- H2-15 (time ≥24h copies/exports as plain number) — still present (`sheet.ts:665`, `:1927`); already reported.
- H6-34 (sort moves formula by own delta only) — still present (`sheet-data.ts` `sortRows`); already reported.
- H6-35 (re-apply filter un-hides manual hides) — still present (`sheet-data.ts` `applyFilter`); already reported.
- H2-43 (random content-control ids) — still present (`docx-io.ts`); already reported.
- H2-16 (weekday wrong for Excel serials 0–59) — still in `formula.ts` `formatDate`; already reported.
- COUNTIF-family numeric criteria also match text that looks like the number — `hunters5/office-excel.md` ML4. Still in code (`formula.ts` `critTest`); already reported.
- veryHidden sheets become merely hidden on save — `hunters5/office-excel.md` ML34. The fresh-write part is FIXED (`sheet-io.ts:819` now writes `state="veryHidden"` when `sh.deep`); the merge path keeps veryHidden via the reused original entry, and `deep` cannot change alone in the app (`sheet.ts:1543` unhiding deletes `deep` together with `hidden=false`). Treated as fixed, not re-counted.
- H6-37 (structured ref to empty table → #REF!), H6-36 (non-ASCII table names), H6-38 (pivot `dateGroup` rounds to nearest day), H6-40 (pivot keeps at most 10 value fields), H2-23 (TOC levels 4–9 reference undefined styles) — all FIXED in code, not re-counted.
- Legal/A3/A5/B5/Executive section paper read as Letter/A4 — `hunters5/office-word.md:20` (same `sectPaper` test at `docx-io.ts:965` / `newfile.ts:77`). Already reported.
- Paragraph borders and paragraph shading dropped on read — `hunters6/word-write.md` L11.
- Markdown non-PNG/JPEG images dropped to alt text — hunters1 ML6 (confirmed still present in `hunters5/office-word.md:6`).
- PPTX shape branch length threshold (longer text loses the shape) — `hunters2/formats.md:111`. Distinct from H3-5.
- Dashboard M-06, M-07, ML-28, ML-29 — already reported (see H3-9).
- Round-2 High H1-1 (SVG `<use>` dropped on import) is the coordinator's gate, not re-counted here.
