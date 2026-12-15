# T20 top-up — PDFBrick 1.1 round-3 bug hunt

**Pin:** dev-1.1 @ `26b671a` (`26b671a4e6aef31578a428f130ca049a0b50cbf1`, local clone `~/workspace/pdfbrick-review/repo`, detached, clean — verified before starting and again before writing).
**Method:** re-read all landed round-3 tables (h1–h9, t1–t19, gate-round3.md) plus the prior-round exclusion set; hunted the T19 neighborhoods (Office convert sanitizers, `deletePages` dangling references, layout rebuilds dropping structure) and re-verified "checked and dropped" items, running the exact function logic in node with pdf-lib 1.17.1 (`/tmp/t20check`) where a claim could be tested. Read-only; nothing pushed, fixed, or filed.
**Result: 19 new — 0 C / 0 H / 0 M / 4 ML / 15 L.** No new High or Critical. The strongest items are the copier cluster (T20-14/15/16: two T14 drops overturned, both verified in node) and T20-1 (hidden layers revealed on extract, verified in node).

## Findings

### T20-1 [ML] Extract/split/merge (and bare-`copyPages` paths) drop `/OCProperties` while OCG dicts and `/OC` marked content survive, so hidden layers become visible — VERIFIED IN NODE
`src/core/carry.ts:287-303` (`carryAlong`), `src/core/ops.ts:189-201` (`extractFrom`); same shape in divide (`pages-more.ts` clone path), collate, split-by-bookmarks (`src/tools/organize/split-bookmarks.ts`, bare `copyPages`).

`carryAlong` copies bookmarks, form, labels and attachments, but never the catalog's `/OCProperties`. A page copied out of a layered file keeps its optional-content-group dictionaries (they ride along with the page's resources) and its `/OC /OC1 BDC … EMC` marked content — but the visibility configuration (`/OCProperties /D`, the ON/OFF lists that say which layers are hidden) is gone. Per PDF 32000 §8.11, with no `/OCProperties` a reader treats all OCGs as visible: a layer the author hid (a draft layer, a "do not print" layer, a redaction-adjacent hidden layer) is shown in the extracted file.

**Node verification** (`/tmp/t20check/verify-ocg.cjs`, `verify-ocg2.cjs`, pdf-lib 1.17.1): a 1-page source with an OCG and a hidden-layer word in `/OC` marked content, run through the `extractFrom`/`carryAlong` shape — the output catalog has no `/OCProperties`; the OCG dict survives; the page `/Resources /Properties` still maps `/OC1` → the OCG; the decoded content stream still contains `/OC /OC1 BDC … HIDDEN-LAYER-WORD … EMC`.

**Distinct from:** T18-2 (structure/lang/XMP, same path — different catalog entries); T14-4 (embedded files, same path); hunters3 SC-007 (Secure Export hidden layers — a different tool); H2-7 (redaction elsewhere sweep — a different mechanism: this is a copy-path loss, not a redaction gap).

### T20-2 [L] `fixPageRefs` leaves dict-form destinations pointing at the stray page copy — checked in code
`src/core/carry.ts:177-204`.

`fixPageRefs` remaps a link's destination only when `dest instanceof PDFArray`. A destination written as a dict — `/Dest << /D [page /Fit] >>` — is legal per PDF 32000 §12.3.2, but the `instanceof PDFArray` test fails, so the dict is kept unremapped and the link keeps pointing at the stray page copy the copier made (see T20-14 for why that copy exists). The link is dead in the output.

**Distinct from:** T13-4 (numeric form) and T14-1 (name/string form) — same function, different destination spelling; T17-11 (`/AA` form, same function). This is the fourth spelling, the dict form.

### T20-3 [L] `readOutline` drops bookmarks whose destination is a dict — checked in code
`src/core/carry.ts:55-85`.

`named()` returns a dict destination unchanged, the `instanceof PDFArray` test fails, the bookmark's page stays undefined, and `moveOutline` drops the bookmark (its kids are promoted). A bookmark written `/Dest << /D […] >>` vanishes on extract/split/merge.

**Distinct from:** T20-2 — same destination spelling, different function (outline reader vs link remapper) and different user-visible loss (bookmark gone vs link dead). Per the hunt's per-function precedent (T17-3 vs T17-9), filed separately.

### T20-4 [L] `placeLinks` drops links whose destination is a dict — checked in code
`src/core/place.ts:142-147`.

Same dict-form gap, third function: `placeLinks` reads only array destinations, so a `/Dest << /D […] >>` link is dropped when pages are placed (overlay/stamp/n-up paths that carry links).

**Distinct from:** T20-2 (`fixPageRefs`) and T20-3 (`readOutline`) — same spelling, different function.

### T20-5 [L] `placeLinks` drops links whose GoTo lives in `/AA` — checked in code
`src/core/place.ts:142-147`.

`placeLinks` reads only `/A` and `/Dest`. A link whose GoTo action lives in the annotation's additional-actions dict (`/AA /D` or `/AA /U`) is dropped. T17-11 filed the same location gap in `fixPageRefs`; this is the second function with it.

### T20-6 [L] `carryForm` merge branch drops the source form's `/DA` and `/Q` defaults — checked in code
`src/core/carry.ts:243-254`.

When merging into a document that already has a form, `carryForm` copies only the DR fonts and `NeedAppearances`. The fresh-form branch copies `['DA', 'DR', 'Q', 'NeedAppearances']`. Fields that rely on the form-level default appearance (`/DA`) or quadding (`/Q`) lose them on merge, so merged-in fields can render with the wrong font/size or alignment until something else sets them.

**Distinct from:** T15-3 (`/CO` — calculation order) and T16-5 (`/SigFlags`) — same key-list line family, different keys, different loss.

### T20-7 [L] Layout rebuilds drop `/OpenAction`, `/PageMode`, `/PageLayout` — checked in code
Booklet, scale-to-paper, combine-to-one, poster (`src/core/pages-more.ts`), n-up (`src/tools/organize/n-up.ts`), grayscale picture copy (`src/tools/optimize/grayscale.ts:30-46`).

All six build a fresh `PDFDocument.create()` and set none of the three catalog entries. A file that opened on a named page, with the bookmarks panel showing, or in two-page layout loses all three on rebuild — it opens on page 1, panel closed, single-page.

**Distinct from:** T19-7 (same three entries dropped in the extract/split copy path) — same pattern as T19-5 vs T18-2: the copy path and the rebuild path are different code with the same loss.

### T20-8 [L] `addBlank` labels the blank page "1" — checked in code + spec
`src/core/pages-more.ts` (`addBlank`, blank entry `{style:'', prefix:'', n:1}`).

`writeLabels` emits an empty dict for the blank page, and per PDF 32000 Table 159 an empty label dict means decimal numbering from 1 (S defaults to D, St defaults to 1) — not "no label" as the comment intends. The inserted blank page shows "1" in the reader's page display (and shifts the numbering the user sees), instead of showing nothing.

**Distinct from:** T13's note that addBlank "inserts blank label entries so labels stay with their pages" — that covers only the shift of the other pages' labels, not the blank page's own label value.

### T20-9 [L] Page labels "No number (prefix only)" still shows a number — checked in code + spec
`src/tools/edit/page-labels.ts` offers style `''` as "No number (prefix only)"; `pageLabels()` (`src/core/pages-more.ts`) writes no `/S` for it.

With no `/S`, a reader shows decimal numbering: "A-1" with prefix "A-", or plain "1" with no prefix. The UI promises a prefix-only label and delivers a numbered one.

**Distinct from:** T20-8 — same root (empty style = decimal default) but a different call site and a different user promise; filed separately per the hunt's per-function precedent.

### T20-10 [L] `overlay()` drops the overlay file's links — checked in code
`src/core/pages-more.ts:99-122`.

`embedPages` embeds content only, and `overlay()` never calls `placeLinks` for the overlay pages, so URI links on a letterhead/stamp overlay are lost silently. (The base document's own links survive — it is edited in place.) The wrapper (`src/tools/edit/overlay.ts`) promises only "letterhead, form background, a stamp", no link promise; but the codebase's own standard elsewhere is that placed pages keep their links via `placeLinks`.

### T20-11 [L] Fill in a form leaves native (Acrobat JS) calculated fields showing stale totals — checked in code
`src/tools/edit/fill-form.ts` + `src/core/pages-tools.ts` (`fillForm`).

The wrapper recalculates only Form Studio's own formulas (`E.calculate`); native `/AA /C` JavaScript calculations and the `/CO` order are never run — pdf-lib cannot run PDF JavaScript, and the app deliberately does not run PDF JS. A read-only native calculated field is excluded from the fill list, keeps its old `/V` and `/AP`, and shows the old total after its inputs change.

**Distinct from:** T15-3 (`/CO` loss in `carryForm`) — that is about the order being lost on copy; this is about the calculation never running on fill. Platform limitation stated explicitly, not a fixable bug in the usual sense — but the user-visible result (a wrong total after filling) is silent.

### T20-12 [L] `deletePages` leaves `/PageMode /UseOutlines` with no `/Outlines`, and a stale `/PrintPageRange` — checked in code
`src/core/ops.ts:45-67`.

When all bookmarks are dropped, `writeOutline([])` deletes `/Outlines` but `/PageMode` is untouched, so the file still opens asking for an (empty) bookmarks panel. `/ViewerPreferences /PrintPageRange` page numbers are never shifted after deletion, so a print range that meant pages 3–5 now means different pages (or pages that no longer exist).

**Distinct from:** T19-7 (extract/split dropping the entries) — different operation (delete vs copy), same entries. One finding covering both entries, mirroring T19-6's grouping.

### T20-13 [L] `fillForm`'s undrawn branch leaves the old answer's `/AP` stream in the file — VERIFIED IN NODE
`src/core/pages-tools.ts` (`fillForm`).

When an answer cannot be drawn by any font, `fillForm` deletes each widget's `/AP` and never calls `collectGarbage`. The old appearance stream survives in the file as an orphan — the previous answer's text is still in the bytes, reachable by anyone who opens the file in a text editor, even though no reader shows it.

**Node verification** (`/tmp/t20check/verify-ap5.cjs`, pdf-lib 1.17.1): after delete + `save({updateFieldAppearances:false})`, the old appearance stream (ref `11 0 R`, drawing `OLD-ANSWER-12345` as hex `<4F4C442D414E535745522D3132333435>`) survives as an orphan; the control (AP kept) confirms the search method. (Earlier attempts failed because `getContents()` returns compressed bytes and the answer is hex-encoded in the appearance stream; `verify-ap5.cjs` inflates Flate streams with node zlib before searching.)

**Distinct from:** T16-3 (removal without GC) — same class, different function and trigger. Narrow trigger: only fields whose text no font can draw — the toast names "Korean with Arabic in one field".

## The copier cluster — bare `copyPages` leaves links dead (T20-14/15/16/18/19) and one `fixPageRefs` hole (T20-17)

**Shared root, verified in node.** pdf-lib 1.17.1's `PDFObjectCopier` memoises by object identity — except that `copyPDFPage` **clones the page dict before** the memo check (`copyPDFDict(clonedPage)`). So when `copyPages` copies page A, the traversal through A's link annotation copies page B as a stray object (ref R6); when `copyPages` then copies page B itself, the fresh clone has a different identity, the memo never hits, and page B is copied **again** (ref R10). Every intra-document link therefore points at a stray copy that is not in the page tree, and the stray copy stays in the file.

**Node verification** (`/tmp/t20check/verify-copier.cjs`): a 2-page source with a link on page 1 → page 2, both pages copied in one `copyPages` call into a fresh doc — the link's `Dest` target is `6 0 R` (stray), the real output page 2 is `10 0 R`, and the output contains **3** `/Page` dicts. Same-doc shape (`/tmp/t20check/verify-copier4.cjs`, the `duplicateSlide` path): link target `12 0 R` vs real page `7 0 R`, **4** `/Page` dicts for 3 pages.

The codebase knew this: `projectPdf` (`src/project/manifest.ts:189-201`) strips each link's `Dest`/`A` **before** copying and re-points it after, with the comment "copying it would bring a second copy of the page it points to, outside the joined PDF's pages". The organize tools below never got that treatment.

### T20-14 [ML] Collate leaves every intra-document link pointing at a stray page copy (dead link) and retains the stray pages — VERIFIED IN NODE — OVERTURNS T14 DROP
`src/core/pages-more.ts:241-248` (`collate`).

Bare `copyPages` per source, no `fixPageRefs`, no `placeLinks`. Every link between pages of the same source file is dead in the collated output, and each link-target page is retained twice (once real, once stray).

**Overturn:** T14 dropped "collate links left un-remapped" on the claim that "all pages of each source are copied in one `copyPages` call, so the copier maps intra-document link destinations to real output pages". That claim is false — proven by the node test above (the copier makes a second copy; it does not rewrite the ref). The `verify-copier.cjs` test is exactly the collate shape.

**Distinct from:** T16-2 (deletePages dangling links — a different operation, no copy involved; this is a copy path with no remap at all).

### T20-15 [ML] Divide leaves links to other pages in the same file pointing at stray copies (dead links) — VERIFIED IN NODE — OVERTURNS T14 DROP
`src/core/pages-more.ts:251-260` + `keepOn` (`:262-277`).

Same root: `divide` copies all pages in one `copyPages` call (`:255`) and never remaps destinations. `keepOn` fixes only the annotation's `/P` entry ("each kept one points at its own piece, not at a stray copy of the first file's page" — `:274`), never the `Dest`. A link on a divided page whose target is another page in the file points at a stray copy, not at any piece.

**Overturn:** T14 dropped "divide links whose target page became several pieces" on the claim that "the link's `Dest` still names the copied source page, which is the first piece of the target page (`all[i]`) — approximately right, not dead". False: the `Dest` names the stray copy the copier made during the annotation traversal, not `all[i]` (the real copied page). The link is dead, not approximately right.

**Distinct from:** T20-14 — same root, different entry point and different fix (divide must map `Dest` → the target's first piece; collate must call `fixPageRefs`).

### T20-16 [ML] Split by bookmarks leaves the links in each part pointing at stray copies (dead links) — VERIFIED IN NODE
`src/tools/organize/split-bookmarks.ts:23`.

Bare `copyPages` per part, no `fixPageRefs`/`placeLinks`. Bookmarks are re-written correctly via `writeMarks` (each part keeps its own bookmarks, re-pointed at its own pages) — but the links on the copied pages are not remapped, so they point at stray copies in every part. Same mechanism as T20-14/15, verified by the same copier test (the split shape is a subset copy into a fresh doc).

**Distinct from:** T13-1 (split-by-bookmarks bookmarks — a different structure, correctly handled); T20-14/15 (different tool, same root).

### T20-17 [L] `fixPageRefs` drops links to a content-less page — VERIFIED IN NODE — OVERTURNS T16 DROP (reasoning)
`src/core/carry.ts:166-204` (`fixPageRefs`/`pageFor`).

`pageFor` rescues a stray-copy destination only by content matching: it looks up the stray dict's `/Contents` and finds a real page sharing that contents ref. A target page with **no** `/Contents` entry at all — a genuinely blank page, which is legal (Contents is optional) and is exactly what pdf-lib produces for a page never drawn on — has nothing to match on: `like` is empty, `pageFor` returns undefined, and the filter drops the link annotation entirely (`:196-198`).

**Node verification** (`/tmp/t20check/verify-copier2.cjs`, `verify-copier3.cjs`): link → a page with no `/Contents` → **link deleted** by a faithful re-implementation of `fixPageRefs`. Control: link → a page with a `/Contents` stream (a single drawn space) → link survives and is correctly remapped to the real output page 2.

**Overturn:** T16 dropped the "fixPageRefs blank-page hole" on the claim that "a link's target resolves via `real.has()` whenever the target was copied in the same `copyPages` call (the copier rewrites the ref)". False — the copier does not rewrite the ref (proven above); the target resolves only via content matching, which cannot rescue a content-less page. The hole bites for **any** link to a blank page in the same call, not only for cross-call links. This affects every `carryAlong` path (extract, split, merge).

**Severity — L, not ML:** narrow trigger (the target page must have no `/Contents` entry, not merely be empty) and only the link dies.

### T20-18 [L] Duplicate slide/page leaves the copy's links pointing at stray copies (dead links) — VERIFIED IN NODE
`src/workspaces/edit.ts:1565` (`duplicateSlide`).

`doc.copyPages(doc, [state.currentPage])` — a same-doc copy with no remap. A link on the duplicated page pointing at another page in the file points at a stray copy in the duplicated page (verified: link target `12 0 R` vs real page `7 0 R`, 4 `/Page` dicts for 3 pages — `verify-copier4.cjs`). The app's own jump model is remapped (the comment notes the copy's "jumps to other slides already point where they go"), but the PDF-level link annotations are not.

**Distinct from:** T20-14/15/16 — same root, same-doc copy instead of cross-doc, and only the duplicate's outgoing links break (the original page's links still work).

### T20-19 [L] Fill forms from a spreadsheet, "One PDF with every row": the combined file's links are dead — checked in code
`src/tools/forms/fill-many.ts:67`.

The "one" output is built with bare `doc.copyPages(...)` per filled file — no `carryAlong`, no link remap. Each per-row file is a full-fidelity filled form, but any intra-document link in it points at a stray copy in the combined file. (The lock option does not avoid this: flattening the form does not touch link annotations.)

**Distinct from:** T14-5 — same entry point, same bare-`copyPages` line, different loss: T14-5 is the dead **form** in the combined file; this is the dead **links**. Same class as T20-14, different tool.

## Checked and dropped (this sweep)

- **`picturesForWord` fetching a remote image on .docx save — dropped, no reachable trigger.** `src/office/docx-io.ts:74-88` loads a non-data-URL `<img src>` via `new Image()` when converting Write HTML to .docx (called from `src/office/saveas.ts:86`, `src/publish/make.ts:64`, `src/bricks/builders.ts:333`). But no remote `src` can reach it: pasted HTML is stripped by `sanitizeHtml` (`src/text/sanitize.ts:60` — removes any `<img>` whose src is not a png/jpeg data URL); picture insert goes through `toDataUri` (`src/workspaces/edit.ts:1973`, blob: URL of a local file); the docx reader drops linked pictures (it reads only `r:embed`, `docx-io.ts:824`). No finding.
- **`offlineHtml` srcset bare-comma hole — verified in node, then dropped (no fetch trigger).** The exact branch: `data:image/png;base64,AAA 1x,http://evil.example/x.png 2x` passes `split(/,\s+/).every(inside)` → kept; the spaced version is caught. But a web search established Word's engine ignores `srcset` ("It grabs `src` and moves on", email-dev.com srcset glossary), so there is no fetch trigger in the conversion path. Dropped with that evidence.
- **`offlineHtml` `<template>` contents escaping the attribute loop — dropped, guessing.** Whether Word fetches an `<img>` inside `<template>` could not be established from code reading. Same standard as T19's VML drop.
- **RTF `{ \*\fldinst` (space after `{`) and bare `\fldinst` outside a group — dropped, guessing.** Word's tolerance could not be established. (T18's hex-escape disproof still holds: `\'hh` is a character escape, not a control word.)
- **ODF DDE links — dropped, stands (T19).** The LibreOffice profile blocks link/DDE refresh; the MS path sets `UpdateLinks=0`.
- **VML `<v:imagedata src>` direct URL — dropped, stands (T19).** Word fetch behaviour unestablished.
- **Excel XLM macro functions (CALL/EXEC/REGISTER) in defined names — dropped.** Blocked by `AutomationSecurity=3` in the Rust layer (`office.rs`).
- **PowerPoint linked media (type 16) not covered by `PPT_UNLINK` — dropped.** The TS `.rels` layer handles it; whether PowerPoint fetches linked media during PDF export is unestablished.
- **`print-files.ts` bare `copyPages` — dropped.** The merged bytes go straight to Print Studio (`printBytes`), a print job, not a saved PDF: links are irrelevant to printing, and the only effect is stray-copy bloat in the job. Too weak to file. (T11-2's encrypted-file finding in the same function stands.)
- **fillForm XFA bytes surviving as orphans — dropped, not filed.** Systemic pdf-lib behaviour on any load+save of an XFA form (pdf-lib strips the `/XFA` entry on load; the stream becomes an orphan); readers do not use it and the toast is truthful about reader behaviour.
- **`darkCopy` never calling `collectGarbage` — skipped.** Bloat only: flattened field values are visible on the page, no hidden content retained.
- **`darkCopy`/`bakeAnnotations` struct tree still referencing baked annotations — skipped.** Ambiguous: arguably preserves accessibility.
- **Redaction vs Type 3 fonts — no hole.** `fontInfo` handles Type 3 widths (`src/text/glyph-map.ts:64-69`, FontMatrix scaling); if `redactPageText` returns null the page falls to PDFium (`src/secure/redact.ts:283-303`, `redactTextInRects` with `recurseForms`), a safe fallback not a skip. `formHasText`'s depth cap returns `true` (assumes text → falls back), the safe direction, unlike `scanPage`'s cap (H2-9). Tiling-pattern text in redaction: T18 drop stands (theoretical, verification behaviour unestablished).
- **Raw `<` in an `<f>` formula — no bypass.** Malformed XML (Excel would repair/reject); `&lt;`/`&#60;` spellings are caught by the regex + `plain()`. Over-stripping of a literal `"WEBSERVICE("` string is safe-direction, absurd edge — not filed.
- **Nested-group PPT_UNLINK hole — dupe.** Already on record as hunters7 H2-3 (M).
- **stderr pipe not drained — dupe.** Already on record as hunters7 H2-13 (ML).
- **Failed conversion reports only the last stderr line — dupe.** Already on record as hunters7 H2-30 (L).

## Drop re-check

- **T14 drops — collate links un-remapped: OVERTURNED (T20-14). Divide links "approximately right": OVERTURNED (T20-15).** Both rested on the claim that the copier maps intra-document destinations to real output pages. Verified false in node (see the copier cluster above). The other T14 drops stand: merge `copyInfo` (base keeps its own info, no sensible single title from appended files), factory "one PDF" combine (per-row files rebuilt from scratch, no form/outline/links to lose), poster drops links/bookmarks (arguably correct — the target pages do not exist in the output), addToc form/metadata (in-place edit, form and metadata survive; only page labels break — T13-2, already filed).
- **T16 drop — `fixPageRefs` blank-page hole: OVERTURNED in its reasoning (T20-17).** The claim that "the copier rewrites the ref" is false; the hole is real for content-less target pages in the same call. The rest of the T16 drop ledger stands (merge `copyInfo`, divide links — now superseded by the T20-15 overturn above, poster links, addToc form/metadata, factory combine, collate links — now superseded by T20-14, `fixPageRefs` blank-page hole — now T20-17, `scaleTo` form note, `placeFields` drops `/XFA`, `projectPdf` encrypted docs, `darkCopy` flatten failure, overlay "behind", Stamper on rotated pages, controller undo/save/trim, `keepVarShorthands`, PayPal handle, `packNotebook` cap, `mermaid.ts` CJK widths, `partCrcs` UTF-8, `buildPrintPdf` tile `c.clip!`, `addPicture` rotation, PDF/A Type 3 fonts, grayscale links, extract-images filter-array JPEGs).
- **T13/T15/T17/T18/T19 drop ledgers — stand**, except as noted above. Re-read in full; no other wrongly dropped item surfaced a new finding.
- **Office.rs second layer — CORRECTION to the T17/T18/T19 write-ups (not an overturn).** `src-tauri/src/office.rs` is a second layer the round-3 top-ups never connected to the sanitizer findings: MS Office path sets Excel `Workbooks.Open(..., 0, $true)` (UpdateLinks=0), `AskToUpdateLinks=$false`, `EnableEvents=$false`, `AutomationSecurity=3`; Word `Options.UpdateLinksAtOpen=$false`, `UpdateLinksAtPrint=$false`, `UpdateFieldsAtPrint=$false`; PowerPoint `PPT_UNLINK` deletes linked pictures/objects; LibreOffice path uses a throwaway profile with Writer Link=2 / Calc Link=1 ("never" update links), Field update false, macros disabled, `DisableActiveContent`, `BlockUntrustedRefererLinks` (explicitly "best effort: … whether it took cannot be checked from here"). Evidence: `office.rs:96` comment ("Links to other files are not updated…"), the PowerShell scripts, `PROFILE_SETTINGS`, `PPT_UNLINK`.
  - WEBSERVICE formula Highs (T18-1, T19-1, T19-2) **stand unchanged** — nothing in `office.rs` disables calculation/volatile recalculation.
  - `.rels` Highs (T17-1, T19-3) now have a documented second layer whose draw-time effectiveness cannot be established from code reading (needs a Windows run). The attached-template rel type plausibly still survives the second layer (template loads on open, not governed by link-update settings) — noted as a narrowing, not a separate finding.
  - T19-4 (Word fields, ML) **stands**: LO blocks field updates, but the MS path never disables the document-level `w:updateFields` update-on-open.
  - Grep confirmed no round-3 table mentions `office.rs`/`UpdateLinks` except the "no second layer" claims in t17/t18/t19.

## Other files read end-to-end with no finding

- `src/tools/convert/office-to-pdf.ts` (full), `src/core/ops.ts`, `src/core/carry.ts`, `src/core/place.ts`, `src/core/pages-more.ts`, `src/core/pages-tools.ts`, `src/secure/redact-text.ts`, `src-tauri/src/office.rs` (full), `src/tools/organize/n-up.ts`, `src/tools/optimize/grayscale.ts` (picture-copy half), `src/tools/optimize/clean-scans.ts`, `src/tools/organize/remove-blank.ts`, `remove-duplicates.ts`, `remove-pages.ts`, `extract-pages.ts`, `split-bookmarks.ts`, `src/tools/edit/fill-form.ts`, `src/tools/edit/overlay.ts`, `src/tools/edit/page-labels.ts`.
- `src/office/docx-io.ts` (`picturesForWord` + blip handling — dropped, see above), `src/text/sanitize.ts:14-62` (paste sanitizer), `src/workspaces/edit.ts:1940-1990` (paste + `toDataUri`), `src/tools/organize/print-files.ts` (full — dropped, see above), `src/tools/forms/fill-many.ts:50-72` (combine step), `src/project/manifest.ts:169-230` (`projectPdf` — the careful contrast for the copier cluster).
- Greps: `copyPages` across `src/` — all 11 sites enumerated (ops merge/extract via `carryAlong`; pages-more collate/divide; carry comment; manifest `projectPdf` (careful); factory (rebuilt files); print-files (dropped); split-bookmarks; fill-many; edit.ts same-doc duplicate; builders `combinePdf` via `carryAlong`); `copyInfo` callers (only `extractFrom`); `EmbeddedFiles`/`/Names` in `src/core/`.

## Areas covered this sweep

- Re-read all landed round-3 tables (h1–h9, t1–t19, gate-round3.md) plus the prior-round exclusion set.
- Office convert sanitizers end to end (`office-to-pdf.ts` — `.rels` tag/attribute spellings, Excel formula element names, ODF formulas, Word fields, RTF groups, HTML DOMParser pass, srcset, template contents) **plus the Rust conversion layer (`src-tauri/src/office.rs`) for the first time in round 3** — the second-layer re-check above.
- Page-operation core end to end (`ops.ts`, `carry.ts`, `place.ts`, `pages-more.ts`, `pages-tools.ts`), redaction text path (`redact-text.ts`, `redact.ts` null-fallback), optimize/clean-scans + grayscale + n-up, organize wrappers (remove-blank, remove-duplicates, remove-pages, extract-pages, split-bookmarks).
- Same-class sweeps: destination forms across `fixPageRefs`/`readOutline`/`placeLinks` (array handled; name/string T14-1, numeric T13-4, `/AA` T17-11, dict-form new here); catalog entries in copy path (T18-2/T19-7) vs rebuilds (T20-7) vs deletePages (T20-12); `/OCProperties` loss (T20-1); `carryForm` key lists (T15-3 `/CO`, T16-5 `/SigFlags`, T20-6 `/DA`+`/Q`); label-dict empty-style (T20-8/T20-9); GC gaps (T16-3 family — fillForm `/AP` orphan T20-13 verified); every `copyPages` entry point in the codebase (T20-14/15/16/17/18/19 — the copier cluster, verified in node against pdf-lib 1.17.1's `PDFObjectCopier`).
- High-or-above sweep: **no new High or Critical found.** The closest were T20-1 (ML, silent visibility change on layered files) and the office.rs second-layer correction (narrows but does not overturn T17-1/T19-3).

## Count

- Critical: 0
- High: 0
- Medium: 0
- Medium-Low: 4 (T20-1, T20-14, T20-15, T20-16)
- Low: 15 (T20-2, T20-3, T20-4, T20-5, T20-6, T20-7, T20-8, T20-9, T20-10, T20-11, T20-12, T20-13, T20-17, T20-18, T20-19)
- **Total: 19 new**
