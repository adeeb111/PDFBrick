# T15 top-up — PDFBrick 1.1 round 3 (dev-1.1 @ 26b671a)

- Pin: `dev-1.1 @ 26b671a` (HEAD verified `26b671a4e6aef31578a428f130ca049a0b50cbf1`, clean, detached).
- Method: read-only code reading in `~/workspace/pdfbrick-review/repo`. No live runs (no node_modules in the clone, no Windows box); pdf-lib 1.17.1 was installed separately in `/tmp/pdflib-check` only to verify library behaviour the repo depends on.
- Dedupe: all 23 landed round-3 tables in `hunters8/` re-read in full (h1–h9, t1–t14, gate-round3.md); greps run against `hunters1/`–`hunters7/`, `workflow-studio/` and the six prior reports for every candidate below (overlay+rotation, n-up bookmarks/metadata, /CO, outline Count, PDF/A LZW/XFA). Total already on record: 2,483 findings.
- Result: **5 new findings — 0 C, 0 H, 0 M, 3 ML, 2 L.** No High found; the round stays at 0 Critical / 0 High.

## Findings

### T15-1 [ML] Overlay draws a turned overlay page sideways — CHECKED IN CODE
`src/core/pages-more.ts:99-113` (`overlay()`)

`overlay()` embeds the overlay PDF with a raw `doc.embedPages(o.getPages())` (:102) and draws each embedded page with `p.drawPage(ep, draw)` (:109), where `draw` carries only x/y/scale/opacity — no `rotate`. pdf-lib's `PDFPageEmbedder` builds the Form XObject from the MediaBox alone with an identity-based matrix and never reads `/Rotate` (verified in installed pdf-lib 1.17.1: `PDFPageEmbedder.js` contains no mention of Rotate; `fullPageBoundingBox` uses MediaBox dims; `PDFPageLeaf.normalize()` only wraps content streams and pins inherited Resources — it does not touch Rotate). So an overlay page stored portrait with `/Rotate 90` — exactly what the app's own Rotate tool writes (`src/core/ops.ts`, `p.setRotation(...)`), or a scanned letterhead — is drawn unturned: sideways, fitted against the wrong aspect (`sc` at :107 is computed from the unturned `ep.width`/`ep.height`), on every page, and baked into the saved document silently. The form offers no rotation choice and the toast only reports skipped pages.

Contrast proving this is the odd one out: `src/core/place.ts` documents that pdf-lib's `embedPages` "takes a page as stored (whole media box, never turned)", and `embedShown`/`drawShown` turn the page explicitly; `src/print/build.ts:71` (`buildPrintPdf`) uses the same raw `embedPages` call but pairs it with `quarterTurns()` + `rotate: degrees(-r)` in `drawPage`. `overlay()` is the only raw-`embedPages` site that does not turn (three sites total).

Distinct from: T12-1 (encrypted overlay baked in — same function, different mechanism: encryption vs rotation); hunters1 H5 (overlay "behind" on single-stream pages — different mechanism; T11's drop on that stands).

### T15-2 [ML] N-up drops bookmarks, metadata and embedded files with no note — CHECKED IN CODE
`src/tools/organize/n-up.ts:8-43` (`run()`)

N-up builds a fresh `PDFDocument.create()` (:22), embeds pages via `readyToPlace`/`embedShown` (:23) and carries links via `placeLinks` (:36). It never calls `writeOutline`, never copies any info dict entry, and never carries `/Names /EmbeddedFiles` — the whole 43-line file has no outline, metadata or attachment handling at all. Form is flattened by design (readyToPlace without keepFields, answers drawn in) and links survive; what dies is specifically the document-level content: the bookmark tree, title/author/subject/keywords, and every attached file. The form discloses nothing about this.

Contrast: the booklet tool next to it (`src/tools/organize/booklet.ts` + `booklet()` in `pages-more.ts`) carries bookmarks (`writeOutline` + `moveOutline`) and its form discloses "Bookmarks and links open the sheet each page is on. Form fields are printed in with their answers, and page labels are left out." `scaleTo` also carries outline/labels/form. N-up is the only layout rebuild with no disclosure and no carrying at all.

Distinct from: hunters1 H2 (engine-core rebuild-style ops drop document-level content) — that finding listed only `src/core/pages-more.ts` locations; n-up lives in `src/tools/organize/n-up.ts`, a different file never listed in H2, and embeds rather than copyPages. Distinct from T14-7 (metadata loss in the four core rebuilds booklet/scaleTo/combineToOne/poster — n-up is a fifth rebuild in a different file) and T14-4 (embedded files dropped from extract/split/merge via carryAlong — a different path; n-up never routes through carryAlong).

### T15-3 [L] `carryForm` drops the form calculation order (/CO) — CHECKED IN CODE
`src/core/carry.ts:205-241` (`carryForm`)

When building a fresh AcroForm, `carryForm` copies only `['DA', 'DR', 'Q', 'NeedAppearances']` (:241) — never `/CO`, the calculation order for calculated fields. The merge-into-existing branch (:243-254) merges DR fonts and `NeedAppearances` but never merges `/CO` either, so fields added from a second source are not in the output document's order at all. A source form whose calculated fields depend on evaluation order loses its author-specified order in every extract/split/merge output; readers fall back to field order, which `carryForm` rebuilds in page/widget order, not the source's order — so order-dependent calculations can compute from stale or zero values.

The codebase knows /CO matters: `src/secure/redact.ts:44` reads /CO in `wipe()` to remove a deleted field from the order, and `src/forms/model.ts:148-150` preserves/merges it in Form Studio. A grep for `/CO` across `src/` finds only those two places (plus an unrelated country-code list in `src/office/paper.ts:4`).

Distinct from: hunters7 H7-4 (Form Studio's reader-totals write destroys /CO — different location `src/forms/model.ts`, different mechanism: overwriting /CO with only PDFBrick totals vs never carrying it in the copy path). No other prior /CO finding exists (grep for "calculation order|/CO" across hunters1–8 returns only H7-4 references).

### T15-4 [L] `writeOutline` undercounts Count for a closed bookmark with grandchildren — CHECKED IN CODE
`src/core/carry.ts:104` (`writeOutline`)

`d.Count = PDFNumber.of(m.open ? shown(m.kids) : -m.kids.length)`. Per PDF 32000-1 §12.3.3, a closed item's Count must be the negative of the total number of its descendants at all levels; the code writes the negative of the immediate-children count only. A closed parent A whose kid B has kids C, D should carry Count -3; the code writes -1. The open branch is correct (`shown()` counts recursively), so only the closed branch is wrong. Most readers tolerate it (they follow First/Next/Last/Parent links, and PDFBrick's own `readOutline` uses only the sign of Count), so the impact is outline-tree counts/display in strict readers — hence Low, not higher.

Dedupe: grep for outline Count / `shown(` across hunters1–7 and hunters8 returned nothing; no prior finding on this.

### T15-5 [ML] PDF/A check misses LZW and XFA — two hard PDF/A bars, so either passes as clean — CHECKED IN CODE
`src/tools/convert/pdfa.ts:31-69` (`pdfaProblems`), `makePdfa` :71-90

`pdfaProblems()` checks only three things: encryption, non-embedded fonts (simple + Type0/CIDFont), and JavaScript. It never looks at stream filters and never looks at the AcroForm — so it misses two categorical PDF/A-2b bars:

- **LZWDecode.** LZW is forbidden in PDF/A. A file whose images use LZW gets no "Needs attention" row and is downloaded as `<name>-PDFA.pdf` with a clean report, while a strict validator (veraPDF, which the report itself recommends) fails it. The codebase itself treats LZW as a PDF/A bar elsewhere: `src/inspect/preflight.ts:232` sets `lzw = true` when a stream filter matches `/LZWDecode/` in its Archive profile — the PDF/A tool simply never performs that check.
- **XFA.** XFA forms are forbidden in PDF/A-1/2/3. A dynamic XFA form passed through `makePdfa` gets the `pdfaid:part 2` mark, the sRGB OutputIntent and fresh XMP written over it, and a clean report — a PDF/A claim stamped onto a file that cannot be PDF/A. (hunters5 ML2 established the same gap for the Preflight Archive *profile* in `preflight.ts`; this is the *tool* that writes the claim, a different file and surface.)

`run()` names the file `-PDFA.pdf` whenever `problems.length === 0`, so both cases ship under a PDF/A filename with a report presenting the check as passed.

Distinct from: hunters1 M5 (unembedded CID fonts — different check, fixed); hunters1 ML20 (encrypted file downloaded as -PDFA.pdf — fixed: the file is now named `archive-draft` when problems exist); hunters2 (CIDFont lookup, unreachable encryption message — both fixed in current code); hunters5 ML2 (Preflight Archive profile, `src/inspect/preflight.ts` — different surface; the tool in `pdfa.ts` is not that profile).

## Checked and dropped

- **fixPageRefs blank-page hole (dropped — nearly unreachable).** `carry.ts` `pageFor()` matches a stray copied page to a real page by its Contents ref (`same` map); a link whose target page has no /Contents would return undefined and be removed. But this only bites when the target page reaches the output via a *different* `copyPages` call than the link's page (pdf-lib's copier memoises within one call, so same-call targets resolve via `real.has()`). The app's entry points use one `copyPages` call per source file (merge merges whole files; extract/split use one call per part), and cross-document links cannot exist — so the hole is real in code but essentially unreachable through the app. The shared-content-stream disambiguation branch is by design.
- **combineToOne bookmarks/embedded files (dropped — already on record).** `combineToOne` (`src/core/pages-more.ts:300-327`) drops bookmarks and embedded files, but hunters1 H2 explicitly listed `src/core/pages-more.ts:192` (combineToOne at the round-1 pin) among the locations losing outline/bookmarks/embedded files/metadata. Not re-counted. (Its metadata half was already filed as T14-7; the bookmark/attachment halves are the same H2 residual.)
- **`pinInherited` UserUnit/BleedBox/TrimBox/ArtBox (already filed).** hunters5 core-engine ML1 — `pinInherited` pins only Rotate/MediaBox/CropBox/Resources. Not re-filed.
- **Overlay "behind" on single-stream pages (already filed).** hunters1 H5; T11's drop stands — `tests/overlay-behind.test.ts` covers all three content shapes and pdf-lib's `addContentStream` converts a single stream to a list.
- **`placeFields` drops /XFA (stands as guessing, per T13/T14).** Explicit exclusion in `src/core/place.ts`; whether a pure-XFA form loses answers through this path could not be established from code reading alone. Not filed.
- **Compress image-dict replacement (checked, not a bug).** `src/tools/optimize/compress.ts` replaces an image dict wholesale, dropping keys other than SMask/OC/StructParent/Intent/Interpolate/Metadata — but `src/core/shrinkable.ts` excludes exactly the cases where a dropped key would matter (ImageMask, /Decode, /Mask, CMYK, multi-filter, JPX/JBIG2/fax/LZW, under 40,000 px). Only the safe subset is ever replaced.
- **Stamper on rotated pages (checked, not a bug).** Bates, page numbers and header/footer all draw through `src/tools/_text.ts` `Stamper`, which applies `displayMatrix(page)` and swaps w/h on rotation (`Stamper.size`). Stamps land in displayed orientation on turned pages.
- **Controller undo/save/trim (checked, no finding).** `src/core/controller.ts` read end to end: `validatePdf` reads the page tree lazily (PB-R1-006), `apply` validates before committing, `sameBytes` no-op returns the base revision, `trim` keeps original/current/saved/keep-marked revisions, `save` read-back check skips re-parse only on byte-identical output. Sound.
- **`collectGarbage` reachability (checked, no finding).** `src/core/gc.ts` traverses from Root/Info/Encrypt through dicts, arrays and stream dicts; objects unreachable from there are garbage by definition. No live reachable object is missed.
- **T14 drops re-confirmed as standing:** merge() never calls copyInfo (base keeps its own info — correct); divide links "approximately right" (Dest names the first piece); poster drops links/bookmarks (arguably correct — target pages do not exist in output); addToc form/metadata (in-place load/save, survives); factory "one PDF" combine (per-row files rebuilt from scratch by `documentOp`, no form/outline to lose); collate links un-remapped (all pages of each source copied in one `copyPages` call, copier maps refs).
- **Prior drops spot-checked as standing (no new evidence):** T12 `projectPdf` encrypted docs (input is unlocked open-doc bytes via `src/app/unlock.ts`); T13 `darkCopy` flatten failure (reloads fresh on throw); T13 `scaleTo` form note stale (placeFields copies AcroForm); T9 notes `md5()` (verified in node by T9); T8 IPv4 pattern over-match (anchored `\b` both sides); T1 `mermaid.ts` CJK widths (unverifiable from code); T6 donate PayPal handle (unverifiable); T5 `packNotebook` no total cap (theoretical).

## Other files read end-to-end with no finding

- `src/core/carry.ts` (288 lines), `src/core/ops.ts` (223), `src/core/place.ts` (193), `src/core/pages-more.ts` (380), `src/core/pages-tools.ts` (440), `src/core/controller.ts`, `src/core/gc.ts`, `src/core/verify.ts`, `src/core/content.ts`, `src/core/shrinkable.ts`
- `src/print/build.ts` (full), `src/tools/organize/n-up.ts`, `one-page.ts`, `booklet.ts`, `merge.ts`, `split.ts`, `extract-pages.ts`, `remove-duplicates.ts`, `remove-blank.ts`, `reverse.ts`, `rotate.ts`, `scale-pages.ts`, `poster.ts`, `collate.ts`, `divide-pages.ts`, `organize.ts`, `add-blank.ts`
- `src/tools/edit/overlay.ts`, `bates.ts`, `header-footer.ts`, `page-numbers.ts`, `remove-annotations.ts`
- `src/tools/optimize/compress.ts`, `extract-attachments.ts`, `add-attachments.ts`
- `src/tools/convert/pdfa.ts`
- `src/tools/_text.ts` (Stamper)
- `tests/layout-carry.test.ts`, `tests/overlay-behind.test.ts`

## Areas covered this sweep

- Copy-path neighbourhoods (carry/ops/pages-more/pages-tools/place, organise wrappers): the next layer under T13/T14 — /CO, outline Count, n-up as a fifth rebuild, overlay rotation. FixPageRefs blank-page hole re-examined and judged nearly unreachable.
- PDF/A conformance gate: `pdfaProblems` vs the Preflight Archive profile — LZW and XFA gaps in the tool that writes the claim.
- Compress / Stamper / controller / gc / verify / content: read end to end for a High (silent loss, crash, hang, security boundary) — nothing found.
- Drop re-check: T1–T14 "checked and dropped" sections spot-checked; the most promising overturn candidates (fixPageRefs, combineToOne, placeFields/XFA, T14 drops) all stand as recorded above.

## Count

- Critical: 0
- High: 0
- Medium: 0
- Medium-Low: 3 (T15-1, T15-2, T15-5)
- Low: 2 (T15-3, T15-4)
- **Total new: 5**
