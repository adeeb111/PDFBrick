# T45 top-up — PDFBrick 1.1 round-3 bug hunt

- **Pin:** dev-1.1 @ `26b671a4e6aef31578a428f130ca049a0b50cbf1` (verified `git rev-parse HEAD` before starting; commit "Website: the how-to page has the part on Ask PDFBrick"). Read-only; nothing pushed, fixed, or filed.
- **Date:** 2026-12-08
- **Method:** re-read all landed tables in `hunters8/` (h1–h9, t1–t44, gate-round3.md, 5,612 lines) and scanned their `### ` headings; re-enumerated every path that moves cell text; swept the format readers and the zipKind/sniff/trueName routing end to end; re-checked the "checked and dropped" sections in t1–t44 with node evidence where possible. No live runs (no node_modules, no Windows box); node verification in `/tmp/t45/verify.cjs` (exact copies of `decimalCommas` and `ris()`) and `/tmp/t45/rename.cjs` (exact copies of `walk`/`renameColumn`/`structured`/`resolveRef` from `src/office/sheet-table.ts`).
- **Count: 8 new — 0 C, 0 H, 0 M, 1 ML, 7 L.** Running total on record: 2,483 (task baseline) + 6 (T40) + 6 (T41) + 9 (T42) + 5 (T43) + 12 (T44) + 8 (T45) = **2,529** (2,528 if T28-2 is dropped per T35's note that it duplicates hunters7 H2-3).
- **No High or above found.**

## Findings

### T45-1 — ML — Table column rename and un-table rewrite text cells that look like structured references (two more T44-5 sites)

- **File:** `src/office/sheet.ts:509` (`typedIn`, column rename) and `src/office/sheet.ts:1050` (`unTable`)
- **Mechanism:** On renaming a table column, `typedIn` rewrites *every* cell in the whole workbook whose value starts with `=` and contains `[` (`f.startsWith('=') && f.includes('[')`, `:509`) through `renameColumn`, with no check on the cell's style. `renameColumn`/`walk` (`src/office/sheet-table.ts:125,146`) take a formula string only — there is no style parameter, so a text-marked cell is rewritten exactly like a formula. Likewise `unTable` rewrites every cell with `v.startsWith('=')` containing `TableName[` (`:1050`) through `structured()`, again with no text-style check. The xlsx writer is safe (it gates `toFileStructured` on `st?.fmt !== 'text'`, `src/office/sheet-io.ts:737`), so this damage happens on in-app operations, not on save.
- **Verified in node** with the exact functions: a text cell `=Sales [Amount] note` becomes `=Sales [Price] note` on renaming the column to `Price`; a text cell `=Sales[Amount]` becomes `=$A$2:$A$5` on un-table (the text is silently turned into an A1 reference). Checked in code.
- **Distinct from T44-5:** that item listed six ref-rewriting sites (paste, cut-paste, Split/Join, sort, dedupe, follow/rename/insert/delete passes); neither the column-rename site (`:509`) nor the un-table site (`:1050`) was in its list. Same root cause and consequence, two new locations.

### T45-2 — L — `decimalCommas` misses Indian-grouped and space-grouped decimal-comma amounts; they stay text in Sheets

- **File:** `src/office/delimited.ts:70` (`decimalCommas`, used by `readTable` for `;`-separated CSVs, `:92`)
- **Mechanism:** `decimalCommas` recognises only `1.234,56` (dot-thousands, comma-decimal) and `1,25` (bare comma-decimal). `1,23,456.78` (Indian grouping), `12,34,567`, `1 234,56` and `1 234 567,89` (space grouping) are all left unchanged. Downstream cannot rescue them: `literal()` in `src/office/formula.ts` accepts `PLAIN = /^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/` — 2-digit groups and space grouping both fail — so the cell stays text and never sums.
- **Verified in node** with the exact function: `1.234,56` → `1234.56`, `1,25` → `1.25`; `1,23,456.78`, `12,34,567`, `1 234,56`, `1 234 567,89` all unchanged. Checked in code.
- **Distinct from T42-4** (Tables→Excel `numberOf` in `src/rebuild/xlsx.ts` — different function, file, and consequence) and **T43-2** (CAMT `plainAmount` — different reader). No prior filing of `decimalCommas` anywhere in hunters1–hunters8 or workflow-studio.

### T45-3 — L — RIS: a second `TY` mid-file silently discards the entry still open (`cutRefs` stays 0)

- **File:** `src/formats/parse.ts:324` (`ris()`)
- **Mechanism:** On `TY` the parser does `r = {…}; continue;` — it overwrites the in-progress record without pushing it. The record is only pushed at `ER` (`:330`) or at end of file (`finish()`, unconditional). So a file with two `TY` blocks and one `ER` returns only the second entry; the first is dropped with no `cutRefs` increment, so the import looks complete.
- **Verified in node** with the exact function: two `TY` blocks + one `ER` → one entry returned, `cutRefs: 0`. Checked in code.
- **Distinct from T44-11** (final entry without `ER` — the unconditional `finish()` at end of file; this is mid-file overwrite, a different mechanism). Narrow precondition (malformed RIS missing an `ER` mid-file).

### T45-4 — L — Notebook output with an unusable `image/png` drops the whole output with no fallback to its `text/plain`

- **File:** `src/formats/notebook.ts:65-72` (output chain in `notebookToHtml`)
- **Mechanism:** When `img` (`image/png`/`image/jpeg`) is present, the only thing pushed is `pic(img, join(d[img]))` (`:72`); `pic()` returns `''` for invalid base64 (after whitespace strip, the `B64` test). The `else if` chain (SVG → rich HTML → markdown → plain text) is skipped entirely, so an output whose PNG is corrupt (or stored with a data-URI prefix) shows nothing even though `text/plain` exists in the same output. The no-image branch does fall back to plain text (`:74-78`).
- **Checked in code** (not node-verified — DOM/markdown imports unavailable in node).
- **Distinct from T44-9** (output MIME types never handled — widget/LaTeX/PDF) and **T42-8** (markdown attachment base64). This is the handled-image branch failing closed with no fallback.

### T45-5 — L — ODS import silently drops rows/columns/sheets past its caps, with no import note

- **File:** `src/formats/documents.ts:149-161` (`odsToRows`); note in `src/formats/open-more.ts:58`
- **Mechanism:** Rows capped at 100,000 (`rows.length < 100_000`), row width at 1,000 columns, repeated rows/columns capped at 1,000 each, total budget `room = 5_000_000` cells, sheets `slice(0, 200)`. The ODS branch notes only "Formulas (their results came in), formatting and charts" — no truncation note, unlike the Parquet/stats/notebook caps, which are all reported. A 250-sheet ODS opens as 200 sheets with the rest silently absent.
- **Checked in code.**
- **Same family as T1-12** (notebook caps) but a different reader and different caps.

### T45-6 — L — RTF with more than 200,000 paragraphs is silently cut, with no import note

- **File:** `src/formats/documents.ts:34` (`rtfToHtml`); note in `src/formats/open-more.ts`
- **Mechanism:** `while (i < rtf.length && out.length < 200_000)` — the loop exits at the cap and the rest of the document is dropped; `rtfToHtml` never sets a truncation flag, and the RTF import note lists only pictures/tables/notes/fonts. A very long RTF (log-style or generated report) opens truncated with no sign.
- **Checked in code.**
- **Same family as T1-12**, different reader.

### T45-7 — L — ODT comments (`text:annotation`) are dropped with no count

- **File:** `src/formats/documents.ts:125` (`odtToHtml`, `inline`)
- **Mechanism:** `if (ln === 'annotation') return '';` — the annotation's text is discarded and `left` is never incremented. Footnotes (`text:note`) *are* counted in `left.notes` and reported, so the import note mentions footnotes but never comments. A reviewed ODT opens with all reviewer comments silently gone.
- **Checked in code.** Thin because comments are marginal content and much is already declared left out; filed as L because the neighbouring construct (footnotes) is counted, so the omission is asymmetric, not a policy.

### T45-8 — L — Mermaid `#quot;` / `#35;` / `#<decimal>;` entity codes in labels are shown literally

- **File:** `src/draw/mermaid.ts:21` (`unquote`, used for node labels and edge labels)
- **Mechanism:** `unquote` replaces `<br>`, `&quot;` and `&amp;` only. Mermaid's documented escape for a double quote inside a quoted label is `#quot;` (and `#35;` for `#`, `#<decimal>;` for any Unicode character — e.g. `#9829;` for ♥). A label `A["He said #quot;ship it#quot;"]` therefore draws as `He said #quot;ship it#quot;` instead of `He said "ship it"`.
- **Checked in code;** the Mermaid convention was confirmed against Mermaid's own flowchart syntax docs and the Mermaid escaping guide (both state `#quot;` is a double quote, `#35;` a hash, `#<decimal>;` any Unicode character). Not node-verified (module imports `uid`/`t`).
- **Distinct from T42-9** (Excalidraw arrow defaults) and the draw.io edges — different diagram reader, different escape mechanism. No prior filing of `unquote` or Mermaid entity codes.

## Checked and dropped

- **GEXF `defaultedgetype` omitted → drawn as directed:** GraphML side is correct per spec (official DTD documentation: edgedefault is optional, "The default value for `directed` is `directed`"); GEXF schema default was NOT established (gephi.org schema page returned 404). Dropped as unverified; do not re-file without the schema text.
- **`validUtf8` regex in `src/formats/registry.ts`:** raw bytes show `/[^\x00-\x7f]/` — correct; the read tool rendered it oddly. No bug.
- **`package.ts` `fixRefs`/`fixXml`:** applied only to `<f>`/`<formula>` elements, hyperlink locations, and `_xlnm.*` defined names — all real formulas, never text cells. Safe.
- **Undo/redo:** `snap()` in `src/office/sheet.ts:160` serialises cells AND styles; undo restores both. Safe.
- **`syncHeads` (`sheet.ts:1889`):** writes header names back into header cells but never touches styles, so a fmt:text marking survives. Safe.
- **`refreshPivots` (`sheet.ts:1080`):** pivot output prefixes `'` for values matching `/^[=+\-@']/` or numeric-looking — guarded. Safe.
- **`changeText` (`sheet-clean.ts`):** skips `isFormula(whole)` cells entirely, so text `=…` cells are never rewritten. Safe.
- **Table auto-fill (`sheet.ts:522`, `shiftFormula(up, 1, 0)`):** copying a text `=…` cell down as a live formula requires a column of text cells forming an exact shifted series — too contrived; dropped.
- **Collect file-name/header cells (`src/workspaces/collect.ts:288,290,298,300`) and fusion header/file-name cells (`src/inspect/fusion.ts:78–93`):** unmarked, but only reachable via a contrived file/column name starting with `=` — same family T42 explicitly declined to file for fusion. Dropped for consistency.
- **`src/paper/table.ts`:** header cells are translated strings; receipt totals (`:281–289`) are deliberate formulas; `:275` check-sheet copy is part of T41-4. No new finding.
- **`.xml` SVG refused at `trueName`:** `byContent` names only CAMT.053/GraphML/GEXF/OPML/GPX/KML; SVG-as-.xml is refused, but no registry entry or reader claims SVG-in-.xml, so the refusal is consistent (unlike T44-12's draw.io, which `openMore` explicitly handles). Dropped.
- **zipKind CBZ heuristic vs Keynote/other unclaimed zip formats:** same mis-sniff shape as T43-4/T44-1, but those formats are refused consistently everywhere (unlike `.odp`, accepted elsewhere). Dropped.
- **FASTA sequence data before any `>` header** (dropped silently) and **ICS/VCF property line with no colon** (dropped by `props()`): both require malformed files; too thin. Dropped.
- **DXF decoded as UTF-8 only** (`src/formats/readers.ts` dxf reader): non-UTF-8 bytes become replacement marks; DXF is UTF-8 in practice since 2007. Dropped as thin.
- **Draw.io `endArrow` undefined → arrow:** matches mxGraph's default edge style (endArrow classic); correct, unlike the Excalidraw case in T42-9. Dropped.
- **SVG turned text/image counted as `skipped` while still drawn** (`src/formats/svg-shapes.ts` `words()`/`image`): the passport wording covers "drawn as its nearest shape"; misleading count only. Dropped.
- **Mermaid subgraph contents:** the skip regex (`/^(subgraph|end$|direction\s|classDef\s|class\s|style\s|linkStyle\s|click\s)/i`) skips only the `subgraph …` / `end` / directive lines themselves; node and edge lines inside a subgraph are parsed normally. Only the grouping/title is lost. Dropped (design limitation, not data loss).
- **Mermaid `dev---ops` (id starting with `o`/`x` after a link):** the EDGE regex `--+[xo]` reads it as a circle-end link, exactly as real Mermaid does per its docs. Matches upstream behaviour. Dropped.
- **`safeUnzip` (`src/formats/zip.ts`) and `parseSafeXml`/`xmlite` (`src/formats/xmlite.ts`):** re-read end to end — entry/total/file limits, the 1032× deflate-ratio damage check, the `<!ENTITY` refusal (including the fail-closed `indexOf('>')` + `[` check in xmlite's DOCTYPE branch), the 2M-node / 200-depth limits, and the `stopAt` early-stop all hold. No new finding.
- **Prior drops re-confirmed as standing:** T44's drops (T43 cells.set audit, T24 zip part names, RTF BOM, `offlineHtml` `<template>`, T22 `.rels`, T19 ODF DDE, T23 pivot `<calculatedItem>`, T20 XLM-macro, T39 ODF `text:formula`, T42 WebP VP8X, T43 MOBI palmdoc, T18 prefixed-`.rels`, T21 `destReader`, T20 collate/divide, T16 `fixPageRefs`, OFX INVSTMTRS message, KML/GPX namespace prefixes, EPUB spine/nav notes, Office sweep stale folders); T43's drops (GraphML Geometry NaN guarded by `cheap-draw.ts:61`, EPUB `../` failing lookup only, GEDCOM death place, `zipKind` vs named zips, `sendto.ts` guard = T10-2, `rebuild/xlsx.ts` space-grouped Indian = same root as T42-4, `secureClean` catalog scripts, T42 WebP, T40 fflate/surrogate); T42's drops (WebP VP8X verified against three sources, formula guarded sites); T41's drops (SPSS bias sign, MOBI name offset, ODT `javascript:` links, EXIF/Parquet/EPUB/CBZ/RAW re-reads); T40's drops (fflate callback, surrogates, ODT `javascript:`, notebook attachment injection, SPSS endianness, WebP sizes, DXF SOLID/TRACE order). No overturn found this sweep except the new findings above.
- **Sanitizer element/content-type re-verification:** T23-1's `calculatedColumnFormula`/`totalsRowFormula`, T28-4's `<w:mailMerge>` children, T28-3's VML `<v:imagedata src>`, T24-1/T26-2 altChunk types — all stand per T36's re-check; nothing new surfaced.

## Areas covered

- **Formula/text-cell paths:** full `cells.set` re-enumeration across `src/` (all sites dispositioned against T43's table — new sites found were `collect.ts:288–300`, `paper/table.ts:256–289`, `fusion.ts:78–93`, `sheet.ts:509,522,1050,1889`, `sheet-io.ts:844`, `sheet-clean.ts:40,98`); every `mapRefs`/`renameRefs`/`shiftFormula`/`moveRefs` call site grepped and checked; `book-calc.ts` `shownText`; `formula.ts` text policy (`:563–566`) and `literal()`.
- **Format readers:** `parse.ts` (ICS/VCF/OFX/QIF/BibTeX/RIS/FASTA/subtitles/GPX/KML/GeoJSON), `cheap.ts` (HAR/GraphML/GEXF/OPML/GEDCOM/CAMT), `epub.ts`, `notebook.ts`, `documents.ts` (RTF/ODT/ODS), `diagrams.ts` (draw.io/Excalidraw/SVG/Mermaid dispatch), `svg-shapes.ts`, `draw/mermaid.ts` (first full sweep), `readers.ts`, `open.ts`, `open-more.ts`, `registry.ts` (zipKind/sniff/looksLike/byContent/decodeText), `actions.ts` trueName/openFiles (lines 1–240), `json-table.ts`, `delimited.ts`, `zip.ts`, `xmlite.ts`.
- **No High or above found in this sweep.**
