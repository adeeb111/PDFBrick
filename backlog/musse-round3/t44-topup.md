# T44 top-up — PDFBrick 1.1 round-3 bug hunt

- **Pin:** dev-1.1 @ `26b671a` (detached HEAD verified: `26b671a4e6aef31578a428f130ca049a0b50cbf1`)
- **Date:** 2026-12-08
- **Method:** read-only, code reading plus node re-runs of the exact functions where stated (`/tmp/t44check/verify.cjs`, `/tmp/t44check/split.cjs`). No live runs (no node_modules, no Windows box).
- **Scope:** re-read all landed round-3 tables (h1–h9, t1–t43, gate-round3); re-verified T43's "cells.set audit complete" claim once more; re-checked "checked and dropped" sections in t1–t43; re-verified element names and content types in earlier sanitizer findings; swept the zipKind/sniff/trueName routing path and the formats readers' thinnest edges.
- **Count: 12 new — 0 C, 0 H, 0 M, 5 ML, 7 L.**

## Findings

### T44-1 (ML) — `.odp` has no registry entry, so Open refuses it — and a photo-heavy `.odp` is sniffed as a comic book
- **Files:** `src/formats/registry.ts` (FORMATS has no `odp`), `src/formats/open.ts` (no KINDS entry), `src/office/newfile.ts:16`, `src/formats/open-more.ts:16-18`, `src/app/actions.ts` (openFiles toast)
- **Checked in code; zipKind behaviour verified in node with the exact `zipNames`/`zipKind` logic.**
- `FORMATS` has no `odp` entry, `KINDS` has none, `isOfficeName` (`routeOf === 'office'`) is false for it, and `isMore` handles odt/ods/rtf but not odp — so `openFiles` falls through to the "PDFBrick does not open this type of file" toast. Yet the app's own converter accepts `.odp` (`src/tools/convert/office-to-pdf.ts:31` accept list; `src-tauri/src/office.rs:79,101,228` ok-list plus a PowerPoint branch), bricks lists `odp` as slides (`src/bricks/kinds.ts:8`), and `src/app/shell.ts:535` treats `.odp` as slides for deck detection. It is refused at the front door and accepted everywhere else.
- Worse, a photo-heavy `.odp` is actively mis-routed: `zipKind` counts image parts, and a 30-file ODP with 25 pictures returns `'cbz'`, so the file is offered to the comic-book reader instead of being refused or opened as slides. A plain ODP zip returns `undefined` (refused, not mis-routed).
- **Distinct from:** T26-4 (the refusal *message* wording for unknown types) and the T27 drop (`.docm`/`.pptm`/`.xlsb`/`.dotx`/`.ott`/`.fodt` are consistently refused everywhere — `.odp` is not; it is refused in exactly one place).

### T44-2 (ML) — Split Column turns a text piece starting with `=` into a live formula
- **File:** `src/office/sheet-clean.ts:130-141` (`splitColumn`; the store is `:138`)
- **Verified in node with the exact `splitText`:** `'Total =2+2'` split on space gives `['Total', '=2+2']`; `'a,=SUM(A1:A5)'` split on comma gives `['a', '=SUM(A1:A5)']`.
- `splitColumn` stores each split piece raw via `cells.set` with no `styles.set` anywhere in the function. The engine policy (`src/office/formula.ts:563-566`) treats a cell as literal text only when `book.text?(sheet,r,c)` is set (fmt:text); otherwise any raw cell starting with `=` is parsed and evaluated. The source cell's style stays only on the first piece, so even a cell explicitly formatted as Text loses its protection on every right-hand piece: splitting a text cell `Total =2+2` writes a live formula `=2+2` (evaluates to 4) into the next column. `splitPlan`/`splitColumn` skip true formulas (`isFormula`, `:134`) but never check whether the source was text.
- **Distinct from:** T40-1/T42-1/T43-1 — those are import/paste entry points; this is an in-app transform path. Same root as T44-3/T44-4 (derived text stored without marking) but a different function and trigger.
- **Caller:** `splitCol`, `src/office/sheet.ts:1340-1356`.

### T44-3 (ML) — Join Columns stores the joined text raw, so a joined value starting with `=` becomes a live formula — breaking its own docstring
- **File:** `src/office/sheet-clean.ts:145-157` (`joinColumns`; the store is `:154`)
- **Checked in code.**
- The docstring says "Values are joined as shown (text), so a formula's result is kept as text." The parts are `shownText` values (`src/office/book-calc.ts:38-42`, the displayed value via `show()`), so a first shown value of `=2+2` — from a text-marked cell, or from a formula `="=2+2"` — makes the joined string start with `=`. It is stored with `cells.set` and no style, so the engine evaluates it. The promise holds for every value except the one the docstring names: the joined cell is not kept as text.
- **Distinct from:** T44-2 (different function, different trigger — joining rather than splitting); same root, filed separately per the hunt's per-entry-point precedent.
- **Caller:** `joinCols`, `src/office/sheet.ts:1359-1366`.

### T44-4 (ML) — Copy/cut-paste converts a text cell starting with `=` into a live formula (style not carried; refs shifted)
- **File:** `src/office/sheet.ts:670` (sheetClip), `:686-695` (cut-paste), `:697` (copy-paste)
- **Checked in code.**
- `sheetClip` holds only `{ text, raw, r, c }` — raw values, no styles. On internal copy-paste (`:697`) each pasted value starting with `=` is run through `shiftFormula` and stored with `setCell`, which never restores fmt:text (it only ever adds a `date` or `currency` style). On cut-paste (`:694`) the same happens with `moveRefs`. So copying a text-marked cell `=SUM(A1)` and pasting it two rows down writes a **live formula** `=SUM(A3)` — the text marking is lost and the references are shifted. Even a same-spot copy-paste converts the text to a formula (the style is lost even when the shift is zero).
- **Correction to T43-1:** T43-1 says "The in-app copy path (sheetClip, :694-697) is correct by design (a copied formula stays a formula)". That holds for formulas only. For a text cell it is not correct: the pasted cell stops being text. T43-1's finding (the external-text paste branch) stands; its enumeration of the guarded sites was wrong on this path too.
- **Distinct from:** T43-1 (external-text paste branch, `:698` — a different branch of the same handler, different fix point); T42-1/T42-2/T42-3 (import paths). The clipboard *text* is safe here — `csvSafe` adds a leading `'` — it is the internal `raw` path that drops the marking.

### T44-5 (ML) — Ref-rewriting passes rewrite text cells that merely look like formulas
- **Checked in code.** Every pass below keys on a leading `=` and never checks the cell's text style, so a cell formatted as Text whose text is `=SUM(A1:A5)` or `=Summary!A1` has its text rewritten in place. The style is preserved, so the cell stays text — but its displayed text silently changes.
- **Sites:**
  - `src/office/sheet-data.ts:66` (`sortRows`): `x.raw.startsWith('=') && to !== row.from ? shiftFormula(x.raw, to - row.from, 0) : x.raw` — sorting a row moves a text `=SUM(A1:A5)` two rows down and it becomes `=SUM(A3:A7)`. The style is copied with the cell (`take()`), so only the text is corrupted.
  - `src/office/sheet-clean.ts:60-61` (`removeDuplicates`): `isFormula(raw)` gates `fix` (mapRefs) on every cell of the sheet and of `others` — a text cell pointing at a removed row can be rewritten to `=#REF!`.
  - `src/office/sheet-clean.ts:67-80` (`followRow`, called from `src/office/sheet.ts:1325` for a table's totals row after Remove duplicates): same `isFormula` gate, same mapRefs rewrite.
  - `src/office/sheet-io.ts:254` (`renameSheet`): `for (const [k, v] of s.cells) if (v.startsWith('=')) { const nv = renameRefs(v, target); ... }` — renaming a sheet rewrites a text cell `=Summary!A1` to `=NewName!A1` on every sheet.
  - `src/office/sheet.ts:1754-1761` (`shift()`, insert/delete row/column): `typeof v === 'string' && v.startsWith('=') ? fix(v, s.name) : v` on the sheet's own cells and on every other sheet's cells — inserting a row above a text `=A1` turns it into `=A2`.
  - `src/office/sheet.ts:690` (cut-paste sweep): `for (const [ck, v] of o.cells) if (v.startsWith('=')) { const nv = moveRefs(v, o.name, mv); ... }` — cutting cells rewrites text cells elsewhere in the workbook.
- `isFormula` is `!!raw && raw.startsWith('=')` (`src/office/sheet-clean.ts:10`) — no style check. The correct gate exists in the same codebase: `writeXlsx` (`src/office/sheet-io.ts`, "text that starts with = in a cell formatted as Text stays text") writes such a cell as `t="inlineStr"`, never a formula — so the file writer is safe and only these in-app passes are not.
- **Distinct from:** hunters5 M1 and H6-34 (those are about *formulas'* references being shifted by the wrong delta — the refs of real formulas; this is about text cells being rewritten at all). The fix is one guard (check the text style) at each site; filed as one finding because the root and the consequence are identical at every site.

### T44-6 (L) — EPUB `container.xml` with a single-quoted or spaced `full-path` is refused as "no package file"
- **File:** `src/formats/epub.ts:15`
- **Verified in node with the exact regex:** `full-path="OEBPS/content.opf"` matches; `full-path='OEBPS/content.opf'` (single quotes) returns null; `full-path = "OEBPS/content.opf"` (spaces around `=`) returns null; a newline before `=` returns null.
- The regex `/full-path="([^"]+)"/` requires double quotes and no whitespace around `=`. Both spellings are legal XML (an attribute value may be single-quoted; whitespace around `=` is allowed), and real-world EPUB producers emit both. The book is then refused with the "no package file" message.
- No prior filing (grep of all landed tables and prior reports found nothing on `full-path` or single quotes).

### T44-7 (L) — QIF file ending without a final `^` silently drops its last transaction
- **File:** `src/formats/parse.ts:201` (`qifRows`)
- **Verified in node with the exact function:** a complete file (2 transactions, each closed by `^`) gives 2 rows; the same file missing only the final `^` gives 1 row — the last transaction vanishes with no count and no note.
- The only push site is the `^` handler; there is no post-loop flush. The QIF open path (`src/formats/open.ts`) carries no cut-short note, unlike OFX, which throws on a cut-short file.
- **Distinct from:** T42-5 (SPSS truncated mid-case — different format, different reader).

### T44-8 (L) — KML Placemark with missing/empty coordinates is dropped with no count or note
- **File:** `src/formats/parse.ts:414` (`kml()`)
- **Checked in code** (DOMParser unavailable in node).
- `coords('')` returns `[]`, `badPoints += 0`, and `badShapes` is never incremented anywhere in `kml()` — a Placemark with no `<coordinates>` (or an empty one) simply disappears from the map with nothing counted. GeoJSON's `add()` counts bad shapes and GPX counts a waypoint with a missing lat/lon as 1 bad point; KML counts neither.

### T44-9 (L) — Notebook outputs in unhandled MIME types are silently dropped
- **File:** `src/formats/notebook.ts` (the output if/else chain in `openNotebook`'s cell rendering)
- **Checked in code.**
- The chain handles only image/png, image/jpeg, image/svg+xml, text/html, text/markdown, text/plain. An output whose only representation is a widget view (`application/vnd.jupyter.widget-view+json`), LaTeX (`text/latex`), application/pdf, or any other MIME type produces nothing — no counter, no note, no placeholder. `openNotebook` (`src/formats/open.ts`) only ever notes cells-beyond-2000 and `svgLeft`; a notebook whose outputs are all widget-view-only opens looking empty with no explanation.

### T44-10 (L) — Research BibTeX: a truncated last entry's missing fields are never reported
- **File:** `src/research/bibtex.ts:39-61` (`parseBib`), `:117` (`readBib`)
- **Checked in code.**
- `parseBib` sets a local `cut = true` when a `{...}` or `"..."` value is unclosed (`:45-46, 56, 61`) but only uses it to keep parsing (`cutOff` plus the field loop's `|| cut`); it is never returned — `parseBib` returns `Entry[]`, `readBib` returns `Ref[]`, `addText` returns `{added, same}`. A `.bib` cut short inside its last entry is added with whatever fields parsed, and nothing anywhere says the entry is incomplete.
- The worker `refs` reader (`src/formats/readers.ts:78`, parse.ts bibtex/ris plus `cutRefs`) has **no caller** — a grep of all `runReader('…')` calls in src shows no `runReader('refs')` — so the live Research path drops the cut signal entirely.

### T44-11 (L) — Research RIS: a final entry without `ER` is added partially with no note
- **File:** `src/research/formats.ts:10` (`readRis`)
- **Checked in code.**
- The loop ends with an unconditional `finish()`, so a RIS file cut short inside its last entry adds the partial entry silently — no "truncated" note, no field count. Same consequence family as T44-10, different file and mechanism (unconditional finish rather than a dropped flag); filed separately.
- **Distinct from:** T44-10 (BibTeX, `src/research/bibtex.ts` — different parser, different mechanism).

### T44-12 (L) — A draw.io diagram saved as `.xml` is refused at the trueName gate, though openMore would open it
- **Files:** `src/app/actions.ts:198` (trueName BY_CONTENT branch), `src/formats/registry.ts` (`byContent` — never names mxfile), `src/formats/open-more.ts:18-19, 39` (`isMore`/`openMore`)
- **Checked in code.**
- The Open dialog offers `.xml` (`src/app/dom.ts:111`, BY_CONTENT in the accept list) and the drop filter passes it (`src/app/shell.ts:239-248`, `exts` includes BY_CONTENT). But `trueName` refuses every `.xml` file `byContent` doesn't name — and `byContent` recognises only CAMT.053, GraphML, GEXF, OPML, GPX and KML roots, never `<mxfile>` — with the toast "PDFBrick opens .xml files that are bank statements (CAMT.053), graphs, outlines or maps, and this one is none of those". The file never reaches `openMore`, whose `isMore` explicitly checks `.xml` files for `<mxfile` or `<mxGraphModel` (`:19`) and whose `openMore` routes them to `mxfileOf` (`:39`) — that branch is unreachable through `openFiles`, because `openMore` is only ever called from `actions.ts:84` after `trueName` has already passed the file. The reader exists and the gate refuses the file anyway.

## Checked and dropped (re-verified, not filed)

- **T43's "cells.set audit is complete": re-verified, stands with the exceptions filed above.** A fresh grep of all `.cells.set(` sites in src matches T43's table. The only sites not listed in detail there were the in-book transforms, and of those the live holes are exactly T44-2 (splitColumn), T44-3 (joinColumns), T44-4 (copy/cut-paste) and T44-5 (ref-rewriting passes). Everything else is marked, safe by construction, or user-intended: `changeText` preserves the `'` mark and skips formulas; `removeDuplicates` copies raw+style together; the Combine-files path (`src/office/sheet.ts:1397-1398`) marks `^[=+\-@]` as text; the xlsx writer (`src/office/sheet-io.ts`) writes a text `=...` cell as `t="inlineStr"`, never `<f>`.
- **T24 duplicate zip part names, RTF BOM/uppercase detection, `offlineHtml` `<template>` contents, T22 `.rels` leading-control-char / `./`-prefixed part names / above-root-relative targets, T19 ODF DDE (LibreOffice profile Link=never), T23 pivot `<calculatedItem>`, T20 XLM-macro (AutomationSecurity=3) and PowerPoint linked-media type-16, T39 ODF `text:formula` (trigger not established — Writer fields don't fetch, no WEBSERVICE in Writer's evaluator), T42 WebP VP8X, T43 MOBI palmdoc dist=0 / truncated literal, T18 prefixed-`.rels` retired by T19-3, T21 `destReader` dict-form retired by T22-3, T20 collate/divide drops retired by T20-14/15, T16 `fixPageRefs` blank-page reasoning retired by T20-17, ODF DDE topic `C:\path` surviving `cleanLinks` (same item as the T19 DDE drop — relies on the profile): all re-read; the drops stand, no new evidence found.
- **Sanitizer element names / content types re-verified against the real formats:** T23-1's `calculatedColumnFormula` / `totalsRowFormula` under `tableColumn` are the real OOXML table-part elements (spec / Microsoft Learn). The altChunk content types cited in earlier findings are standard: `text/html` (T24-1), `text/rtf` (T25-2), Word document (T26-1), `message/rfc822` MHTML (T26-2).
- **Chart `numOf` and Indian grouping:** `readNumber` (`src/paper/table.ts:69-74`) has the Indian branch `^\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$`, so `numOf` (`src/office/chart-from-file.ts`) handles Indian-grouped amounts — no finding. `qifAmount`'s fallback strips all commas, so Indian `1,23,456.78` → `123456.78` is correct; Indian + decimal comma `1,23,456,78` → `12345678` is wrong but too stretched to file.
- **OFX investment statements (`INVSTMTRS`) not matched by the statement regex → refused as "no transactions in it":** held, not filed — a misleading message, but the file genuinely contains no bank transactions the reader supports.
- **KML/GPX namespace-prefixed tags** (`<kml:Placemark>` missed by unqualified `getElementsByTagName`): held, not filed — standard DOM behaviour, real-world prevalence unknown.
- **EPUB content documents not listed in the spine silently not opened; EPUB `nav[epub:type="toc"]` exact-match misses multi-value `epub:type` (e.g. `"toc landmarks"`, so TOC text leaks into the document):** held, not filed — the first is arguably a design choice, the second is thin.
- **Office sweep leaving stale conversion folders when a folder holds an unexpected subdirectory:** held, not filed — too thin.

## Areas covered (end to end, no new finding)

`src/formats/registry.ts` (zipKind/sniff/looksLike/byContent/decodeText); `src/tools/convert/office-to-pdf.ts` (offlineOoxml/offlineBook/offlineOdf/cleanLinks/offlineRtf/offlineHtml); `src-tauri/src/office.rs` (MS Word/Excel/PowerPoint scripts, LibreOffice profile, stop_office, sweep/is_ours, ps_quote, file_url); `src/formats/zip.ts` (safeUnzip caps, parseSafeXml ENTITY refusal); `src/formats/epub.ts`, `notebook.ts`, `mobi.ts`, `cheap.ts` (HAR/GraphML/GEXF/OPML/GEDCOM/CAMT fully); `src/formats/open.ts` (passports, checkContents, openRows, openStats, openHar/Graph/Opml/Gedcom/Camt); `src/formats/open-more.ts`; `src/app/actions.ts` (trueName/openFiles routing); `src/app/shell.ts` (drop filter, deck detection); `src/formats/parse.ts` (ICS/VCF/OFX/QIF/BibTeX/RIS/FASTA/subtitles/GPX/KML/GeoJSON/extentNote/measure); `src/formats/map.ts` (mapClip, unwrap, thin); `src/office/chart-from-file.ts`; `src/office/sheet-clean.ts`, `sheet-data.ts`, `sheet-io.ts` (writeXlsx cell writing), `formula.ts:563-566` (text policy), `book-calc.ts:38-42` (shownText).

No High or above found in this sweep.
