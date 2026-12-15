# T28 top-up — PDFBrick 1.1 round-3 bug hunt

Pin: dev-1.1 @ `26b671a` (verified `git rev-parse HEAD` in `~/workspace/pdfbrick-review/repo`, clean).
Method: re-read all landed hunters8 tables (h1–h9, t1–t27, gate-round3.md), then hunted the still-producing veins
(Office/ODF/RTF sanitizer spellings, binary-format fetch paths, copyPages without `secureClean`), re-verified the
prior drops with node checks against the exact regexes, and re-checked element/content-type names against the real
formats (OOXML ECMA-376, [MS-OODF2], Microsoft VML docs, KB 825765). No live runs; test-dependent claims are
labelled as such. Read-only; nothing pushed, fixed, or filed.

## New findings: 4 (0 C, 1 H, 1 M, 2 ML, 0 L)

### T28-1 [M] `projectPdf` copies pages with no `secureClean` — the project-export path (sibling of T27-4, different function)
- `src/project/manifest.ts:198` (`projectPdf`), called by `saveProjectPdf` at `src/project/project.ts:409-414`, which writes
  the result straight out via `writeOut` — no `secureClean` anywhere on the path (grep: `secureClean` is called only
  from `src/tools/protect/secure-export.ts`, `src/workflow/steps.ts:74`, `src/bricks/builders.ts:232`).
- Mechanism: `projectPdf` builds the one-PDF export of a project with `(await out.copyPages(src, src.getPageIndices()))`
  (`manifest.ts:198`). pdf-lib's `copyPages` copies each page dictionary as-is, so page/annotation JavaScript
  (`/A` with `/S /JavaScript` on annotations, page `/AA` open/close actions), `/FileAttachment` annotations and
  `/Thumb` pass through into the exported PDF — the same mechanism as T27-4, which listed `ops.ts` merge/`extractFrom`,
  `pages-more.ts` collate/divide, `split-bookmarks.ts`, `factory.ts:131`, `fill-many.ts:67`, but not this function.
  Document-level JS is NOT carried (fresh catalog), same as T27-4.
- Extra, same function: `readAttachments` (`manifest.ts:231-238`) re-attaches every embedded file from every source PDF
  into the export (`out.attach(f.bytes, …)`), so a nested malicious file (a second PDF carrying JS, an executable)
  is carried along too — by design ("so nothing is lost"), but it means the export is not a clean copy.
- Why it matters: this is the project's share/export path ("Project saved inside a PDF") — the natural way a hostile
  PDF sitting inside a project gets re-exported as a fresh PDFBrick-made file and sent on. Fixing `extractFrom`
  (T27-4) would not close this; `projectPdf` needs its own `secureClean` pass (or the same treatment `builders.ts:232`
  gives the Studio Combine brick).
- Checked in code.

### T28-2 [H] `PPT_UNLINK` misses linked pictures/objects nested two or more groups deep — MS path, binary `.ppt`/`.pps`
> **STRUCK — DUPE of round-2 hunters7 H2-3** (verified by the coordinator 2026-12-09: H2-3, `src-tauri/src/office.rs:72` (`PPT_UNLINK`) — M — "a linked picture inside a group-in-a-group is never reached", same mechanism, same file:line family, same fix. T20's drop ledger had already called it a dupe; T28 re-filed it without naming H2-3. NOT counted in the round-3 total. The prior-rounds total stays 2,483 — H2-3 is already on record there.)
- `src-tauri/src/office.rs:115-116` (`PPT_UNLINK`), run on the MS path at `office.rs:124` (`$p.SaveAs({o}, 32)`).
  The script's group check is one level only:
  `($h.Type -eq 6 -and @($h.GroupItems | Where-Object {$_.Type -eq 10 -or $_.Type -eq 11}).Count)` —
  it looks at a group's *immediate* `GroupItems` for a linked object (10) or linked picture (11), and the `$L`
  block is invoked only on top-level collections (`SlideMaster.Shapes`, `CustomLayouts`, `Slides`, `NotesPage.Shapes`),
  never on `$h.GroupItems`. A linked picture inside a group inside a group (Group A → Group B → linked picture)
  therefore survives: Group A's children are `[Group B]` (type 6, not 10/11), and Group B is never iterated.
- Why it fetches: `office.rs:130-131` itself records that PowerPoint "reads a linked picture again when it draws the
  slide", and `SaveAs(…, 32)` (PDF) draws every slide — the same fetch T27-2 established for the LibreOffice path.
  The `.pptx`/`.ppsx`/`.odp` forms are NOT affected (their linked pictures are relationships, already neutralised
  by `offlineOoxml`'s `.rels` branch / `offlineOdf`'s `cleanLinks`); only binary `.ppt`/`.pps` carry the link inline
  in the file, so `PPT_UNLINK` is their only defence — and it has this hole. Grouping a group is a normal PowerPoint
  operation, so the crafted file is trivially made.
- Differs from T27-2: that is the LibreOffice path (no Impress link setting, LO merges linked graphics on open);
  this is the Microsoft path (the unlink script itself, recursion depth). Differs from the T20 drop on linked media
  type 16 (different shape type; this is types 10/11, which the script claims to remove).
- Checked in code (script text; fetch-on-draw per the repo's own comment and T27-2).

### T28-3 [ML] VML `<v:imagedata src="http://…">` direct-URL pictures survive — no sanitizer branch touches them
- `src/tools/convert/office-to-pdf.ts:60-88` (`offlineOoxml`): the only branches are the `xl` branch
  (`/^xl\/.*\.xml$/i`) and the `.rels` branch (`/\.rels$/i`). Verified in node with the exact regexes:
  `word/document.xml`, `word/drawings/vmlDrawing1.vml` and `xl/drawings/vmlDrawing1.vml` match NEITHER branch,
  and the `.rels` element regex does not match a `<v:imagedata src="…">` attribute at all. `word/*.xml` is never
  processed (T19-4's family), and `.vml` parts fall outside even the `xl` gate.
- Mechanism: VML's `src` is a direct image URL, not a relationship — Microsoft's VML docs define `Src` as "a source
  for the image" that "must point to an image", and the classic web-bug advisory records that an external image link
  inside an Office document "will cause the document to reach out to the Internet each time the document is opened".
  A `<w:pict><v:shape><v:imagedata src="http://evil.example/x.png"/></v:shape></w:pict>` in `word/document.xml`
  (inline VML, incl. the `mc:AlternateContent` fallback) or in a `word/drawings/*.vml` part therefore reaches Word
  with its address intact; Word must resolve it to draw the picture into the PDF. Same family for `<v:fill src="…">`
  (fill picture). The `xl/drawings/*.vml` form has the same gate hole but a weaker trigger (comment pictures,
  print-dependent), so it is noted, not counted separately.
- Differs from T19-4: that is `w:instrText` fields; this is a different element/attribute (`v:imagedata @src`,
  plus standalone `.vml` parts) and a fix against T19-4 would not strip it. Differs from the `.rels` family
  (T17-1 etc.): there is no relationship to neutralise.
- Checked in code (sanitizer gap, node-verified gates); the fetch during headless `ExportAsFixedFormat` needs a
  Windows run to confirm.

### T28-4 [ML] Word mail-merge data source in `word/settings.xml` is never sanitised — Word acts on it at open
- `src/tools/convert/office-to-pdf.ts:60-88`: `word/settings.xml` matches no `offlineOoxml` branch (node-verified:
  not `xl/`, not `.rels`), and the `refreshOnLoad|refreshOnOpen` zeroing does not touch it (the regex changes
  nothing in a `<w:mailMerge>` element). The mail-merge data source is inline, not a relationship:
  `<w:mailMerge><w:dataSource w:val="\\attacker\share\data.xlsx"/><w:connectString w:val="Provider=…;Data Source=evil.example;…"/><w:query w:val="SELECT …"/></w:mailMerge>`
  (element names per ISO/IEC-29500 §17.14, confirmed in [MS-OODF2] §6.5.1: `dataSource`, `connectString`, `query`,
  `headerSource`).
- Mechanism: opening a mail-merge main document makes Word run the stored command against its data source — the
  documented prompt is "Opening this document will run the following SQL command… data from your database will be
  placed in the document" (KB 825765). Nothing in `office.rs` governs it (`AutomationSecurity=3` stops macros,
  `UpdateLinksAtOpen=$false` stops link updates; neither governs the mail-merge connection). Two branches, both
  needing a Windows run to confirm which one the conversion path takes: (a) on a stock PC the modal SQL prompt most
  likely stalls the invisible Word instance until the 180 s `LIMIT` kills the conversion (file never converts);
  (b) where `SQLSecurityCheck` is 0 (the common fix for the annoying prompt), Word connects silently — a fetch to
  a remote database/share, and for a UNC data source the same Windows-sign-in exposure the `convertWithOffice`
  comment already names. The LibreOffice branch is unestablished (headless LO's data-source confirmation is unknown).
- Differs from T27-3: that is the *attached template* (binary `.doc`; the `.docx` form is a rel and handled). This
  is a different `settings.xml` element (`<w:mailMerge>` data source vs `<w:attachedTemplate>`), not a relationship.
  Differs from T19-4 (fields) — no field is involved.
- Checked in code (sanitizer gap, node-verified); the open-time behaviour under automation needs a Windows run to confirm.

## Checked and dropped (re-verified, no new finding)

- **Case spellings are closed**: `FETCHES` (`workbook.ts:5`) is `/i`; the `.rels` scheme test and `TargetMode` test
  (`office-to-pdf.ts:78-80`) are `/i`; ODF `outside()`/`inside()` are `/i`. Lowercase `webservice(...)`,
  `Target="HTTP://…"`, `TargetMode="EXTERNAL"` are all caught.
- **`.xml` / `.mht` / `.xhtml` cannot reach Office**: none is in the `ok` list (`office.rs:228`) or the Convert
  accept list (`office-to-pdf.ts:28`) — the T22-2 (CSV) / T23-2 (HTML-by-name) class does not extend to them.
- **`spreadsheetToPdf` does not fetch**: `book-calc.ts` / `formula.ts` / `sheet-io.ts` contain no `WEBSERVICE` /
  `IMPORT*` implementation and no `fetch(` — a fetching formula in a `.csv`/`.xlsx` opened that way is calculated
  locally or shows an error value, never fetched. `FETCHES` is enforced only on the Combine path (`workbook.ts`
  `outside()`, called from `builders.ts:258`).
- **`asPdf` routing is consistent**: `src/workflow/inputs.ts:25` routes `OFFICE` through `toPdf` → `convertWithOffice`
  (sanitised); `SHEET` goes to `spreadsheetToPdf` (above). T25-3 (no HTML branch) and T26-3 (dry-run list) stand.
- **`print-files.ts` exclusion stands**: `src/tools/organize/print-files.ts:12` copies pages but hands the bytes to
  `printBytes` (a print job), not a saved file — T27-4's exclusion is correct.
- **`copyPages` callers, fully enumerated**: `ops.ts:179,198`, `pages-more.ts:244,255`, `split-bookmarks.ts:23`,
  `factory.ts:131`, `fill-many.ts:67` (all T27-4); `builders.ts:222` (cleaned, `:232`); `edit.ts:1565` (same-doc,
  excluded); `print-files.ts:12` (print job, excluded); `manifest.ts:198` (NEW — T28-1). `carry.ts` only documents
  the helpers; it calls no `copyPages`.
- **`secureClean` itself re-checked** (`src/secure/clean.ts`): strips page `/AA` and `/JS` on every indirect object
  (`:290-296`), risky `/A` actions (`RISKY`, `:152`), catalog `/OpenAction`/`/AA`, `/Names` JavaScript, XFA
  (`:302-305`), `/EmbeddedFiles` and `/AF` (`:309-318`), `/Thumb` (`:278-281`), media annotations/actions — no gap
  found at this level. The gap is callers that never invoke it (T28-1), not the cleaner.
- **`offlineBook` shared-formula `si` spellings are dead**: `si="00"` / `si=" 0"` evade `si()` (`/\ssi\s*=\s*["'](\d+)/`),
  but a slave whose master was stripped inherits nothing — Excel has no formula to evaluate. Only a surviving master
  matters, and those are T18-1/T21-1/T22-1/T27-1.
- **`.rels` attribute spellings fail safe**: an entity-encoded slash in `Type` (`&#47;hyperlink`) does not match the
  `/\/hyperlink\s*$/i` exemption, so the rel is neutralised, not kept; duplicate `Target` attributes are malformed XML.
- **`cleanLinks` attribute scanning holds**: values may hold `>` and newlines (`indexOf(q)` finds the real close quote);
  `outside()` decodes numeric refs and strips control chars before testing, so `http\t://` / `&#10;`-split schemes are
  caught; `inside()` does the same for hrefs. ODF double-encoding (`&amp;#104;`) stays T25's agreed case.
- **`offlineHtml` coverage holds**: every element/attribute in the loop was re-checked against the list — `srcset`
  bare-comma hole stays Word-ignores (T20); SVG data-URI internals stay unestablished whether Word honours secure
  static mode (T25); `<template>` contents stay unestablished (T20/T22); `<a ping>` fires only on click, not on open.
- **`offlineRtf` holds**: `{ \*\fldinst` spacing stays unestablished Word tolerance (T20); `\bin` is T23-3 (same fix
  covers a field hidden in binary data — T27's drop); `\'hh` is a char escape, not a control word (T18).
- **Prior drops re-checked with no new evidence — they stand**: CSV `=WEBSERVICE` on the LO path (T27 — Calc's
  CSV-import formula evaluation still unestablished); linked media type 16 on the LO path (T27 — no render-time play
  during export); XXE in `xl/*.xml` (T22 — Excel's external-entity handling unestablished); rich data types
  (Stocks/Geography refresh, T24 — no sanitizer hook, fetch-on-open unestablished); ODF `%2e` dot-encoding (T24);
  `.rels` leading-control-char targets and above-root relative targets (T22); ODF Writer field formulas (T24);
  binary `.xls` recalculation (T22 — disclosed gap; `office.rs` sets no recalc switch).
- **Other formula-bearing `xl` elements re-checked**: `<calculatedColumnFormula>` / `<totalsRowFormula>`
  (T19-1/T23-1), CF `<formula>`, `<definedName>`, validation `<formula1>`/`<formula2>` (T19-1) are all filed;
  pivot `<calculatedItem>`/`<calculatedMember>` `<formula>` cannot carry a fetching call in their grammar and are
  gated by the `refreshOnLoad` zeroing; `<x:FmlaLink>` in VML ClientData is a cell reference, not a formula;
  `<w:dataBinding>` binds to an internal custom-XML part. No new element found.
- **High-or-above sweep**: no silent data loss, crash or hang beyond T28-4's possible 180 s stall (bounded by the
  existing `LIMIT` timeout and `kill_tree`); no other security boundary found unguarded.
