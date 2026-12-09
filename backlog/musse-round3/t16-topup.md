# T16 top-up — PDFBrick 1.1 round 3 (dev-1.1 @ 26b671a)

- Pin: `dev-1.1 @ 26b671a` (HEAD verified `26b671a4e6aef31578a428f130ca049a0b50cbf1`, clean, detached).
- Method: read-only code reading in `~/workspace/pdfbrick-review/repo`. No live runs (no node_modules in the clone, no Windows box). Three findings below were verified end to end in node against pdf-lib 1.17.1 (installed separately in `/tmp/pdflib-check`, the same copy T15 used) using the repo's own `collectGarbage` traversal copied verbatim and the exact `insertPage` + `removePage` / `removePage` sequences the code runs; the scripts are `/tmp/pdflib-check/verify-t16[a-h].mjs`. Every finding is labelled "checked in code" or "verified in node".
- Dedupe: all 24 landed round-3 tables in `hunters8/` re-read in full (h1–h9, t1–t15, gate-round3.md); greps run against `hunters1/`–`hunters7/`, `workflow-studio/` and the six prior reports for every candidate below (redact raster, deletePages links/garbage, clean-scans page swap, carryForm signatures, PDF/A embedded files). Total already on record: 2,483 findings.
- Result: **6 new findings — 0 C, 1 H, 0 M, 5 ML, 0 L.** The round's first High.

## Findings

### T16-1 [H] Redaction's raster step leaves the pre-redaction page in the file whenever anything still points at it — VERIFIED IN NODE
`src/secure/redact.ts:385-397` (raster step), `src/core/gc.ts:4-24` (`collectGarbage`)

When a marked page's pictures cannot be blacked out in place (or in strongest mode, every marked page), Redact replaces the page with a picture of it: `d2.insertPage(i, [W, H])` draws the raster, `d2.removePage(i + 1)` drops the old page, and `collectGarbage(d2)` is supposed to take the old page — "with their text and comments" — out of the file (`:395-396`). It does not, whenever anything still references the old page, because nothing in the flow ever re-points or removes a reference *to* that page:

- **Bookmarks** (outline `Dest`) and **links** on other pages (`/Dest`, `/A /GoTo`) still name the old page's ref. The flow never calls `moveOutline`/`writeOutline` or `fixPageRefs`, and `blankElsewhere` (`src/secure/find-elsewhere.ts`) only blanks bookmark *titles* — destinations are untouched. `redact.ts` contains no reference to `Outlines`, `StructTreeRoot`, `MarkInfo` or `/Pg` at all (grep).
- **Named destinations** (`/Names /Dests`, `/Dests`) still name it.
- **A tagged document's structure tree** still names it: struct elements carry `/Pg` → the page. This one needs no bookmark or link at all — any tagged file (Word/Acrobat output) triggers it.

`collectGarbage` traverses from Root/Info/Encrypt through *every* dict/array/stream edge (`gc.ts`), so any of those references keeps the old page dict — with its content streams, images and resources — reachable, and pdf-lib's writer serialises every indirect object in the context (verified in installed pdf-lib 1.17.1: `PDFWriter.computeBufferSize` uses `context.enumerateIndirectObjects()`). The verification step cannot see it: `leftUnder` reads page text via PDFium only for pages *in the tree*, and `leftElsewhere` checks places outside page text — neither enumerates orphaned page objects — so the check passes and the report says "Gone: cannot be searched, selected or copied" while the pre-redaction page is still in the bytes.

What survives is the whole pre-raster page — which is exactly what step 1 could not already remove: the pictures under the marks (the reason the page was rasterised at all — a scanned ID, a photo, a chart), plus any text step 1 failed to strip. The codebase knows this failure mode: `wipe()` (`redact.ts:42-47`) exists precisely because "a tagged file's structure … may still point to it, which would keep it in the file with its text" — the same reasoning was never applied to the page swap.

**Node verification** (pdf-lib 1.17.1, repo's GC traversal verbatim, `/tmp/pdflib-check/verify-t16[a-h].mjs`): a 2-page file with a bookmark and a link to page 2, raster-swapped exactly as `redact.ts` does — `gcDropped=0` (nothing collected) and the saved file, reloaded, still holds an orphan `/Page` dict (ref `7 0 R`, not in the page tree) whose decoded content stream still contains the marked text (`SECRETWORD-REDACTME-7f3a9`, pdf-lib writes text as a hex string, which is why a plain byte search misses it). Controls: the same swap with no bookmark/link collects 2 objects and leaves no orphan; a tagged-only file (one `StructElem` with `/Pg` → page 2, no bookmark, no link) also collects 0 and keeps the orphan. So the trigger is any single surviving reference, and tagged files always trigger it.

Distinct from: H2-6 (redaction never looks inside annotation appearances — different mechanism, appearance streams, not the page swap), H2-7 (elsewhere sweep misses JS/URIs/named destinations *as text* — the named-destination *text* half; this is the destination *reference* pinning the whole page), hunters1 ML20 (annotation removal leaves orphaned objects — removeAnnotations, fixed since via GC; this is the raster page swap, where GC runs but is defeated by live references), and the round-1/2 redaction Highs (attachment survival, fixed elsewhere). No prior finding covers the raster swap's dangling references.

Severity — H, not M: this is the redaction path, whose whole promise is that the marked content is gone from the file. The content that survives is the content the marks were covering, in a file the user shares believing it redacted, and the tool's own verification reports it gone.

### T16-2 [ML] Deleting pages leaves links to the deleted pages dangling — VERIFIED IN NODE
`src/core/ops.ts:45-67` (`deletePages`)

`deletePages` is careful about three of the four things that can point at a deleted page: bookmarks to deleted pages are dropped (`moveOutline`, `:61`), page labels are filtered (`:62`), and form fields wholly on deleted pages are removed (`dropFieldsOn`, `:59`). Links are never examined — no annotation pass at all. A link on a kept page whose destination names a deleted page stays in the file, pointing at a page object that `removePage` took out of the page tree. It opens nothing (or, in some readers, the wrong place), and — worse — it pins the deleted page's objects in the file (see T16-3): even `collectGarbage` could not drop a page a surviving link names.

**Node verification:** a 2-page file with a link on page 1 → page 2, `removePage(1)` exactly as `deletePages` does — the saved file reloads with 1 page, the link annotation still present, its `Dest` still `[7 0 R /Fit]`, and ref `7 0 R` still present as a `/Page` dict outside the tree.

Distinct from: hunters1 M14 (the same function's *form* half — dangling AcroForm fields — FIXED via `dropFieldsOn`, confirmed fixed in hunters2) and hunters5 ML3 (the `dropFieldsOn` residual for direct-object widgets — a different mechanism in the field path; this is the link path, which no fix ever touched). Named destinations pointing at deleted pages (`/Names /Dests`, `/Dests`) are left dangling the same way, by the same omission — same finding, same fix (a `fixPageRefs`-style pass over the kept pages after removal).

Severity — ML, not M: the pages and their text survive; what dies is navigation, silently, plus the deleted page's bytes stay pinned in the file.

### T16-3 [ML] Deleting pages never runs `collectGarbage`, so the deleted pages' bytes stay in the saved file — VERIFIED IN NODE
`src/core/ops.ts:45-67` (`deletePages`), `src/core/gc.ts`

`deletePages` ends with `return doc.save()` and never calls `collectGarbage`. pdf-lib's `removePage` only unlinks the page from the page tree (`PDFCatalog.removeLeafNode`); the page dict, its content streams, fonts and images stay in the context — and pdf-lib's writer serialises *every* indirect object (`enumerateIndirectObjects()`, verified in installed pdf-lib 1.17.1). So deleting pages from a file does not shrink it: a 100 MB file with 90 MB of pages deleted still saves at ~100 MB, with the deleted pages' content recoverable from the raw objects. The codebase knows this: `clean-scans` (`src/tools/optimize/clean-scans.ts:76`) calls `collectGarbage` after replacing pages with the explicit comment "the replaced pages' pictures and text must not stay in the file unseen (they doubled its size)", and `flattenForms`/`removeAnnotations`/`divide`/`carryAlong` all GC after removing things. `deletePages` is the one removal path that never does.

**Node verification:** the deletePages sequence (`removePage`, save, no GC) leaves the deleted page's `/Page` dict in the reloaded file (orphan `7 0 R`, test C); the control with the repo's GC traversal drops it (2 objects, test B).

Distinct from: hunters1 ML20 (annotation removal leaving orphaned objects — `removeAnnotations`, fixed since: `pages-more.ts:161` now GCs when anything was removed) and hunters2 engine-core:53 (stripped content streams in `content.ts`, fixed since: `content.ts:180` GCs). Both are the same defect class in *other* functions that have since been fixed; `deletePages` never got the fix. Second site, same mechanism, smaller impact: `addToc` (`src/core/pages-tools.ts:369-403`) also `removePage`s its old contents pages without a GC — the old TOC pages' objects linger too (TOC pages are small, so the bloat is trivial there).

Severity — ML: silent bloat plus deleted content retained in the bytes (privacy-adjacent for a delete operation, though the pages are still reachable by undo in-session and the file is the user's own).

### T16-4 [ML] Clean scans replaces pages without re-pointing references, so links/bookmarks to a cleaned page die and the old page survives — CHECKED IN CODE
`src/tools/optimize/clean-scans.ts:69-76`

`clean-scans` swaps each cleaned page in place: `doc.insertPage(i, [W, H])`, draw the picture, `doc.removePage(i + 1)`, then `collectGarbage(doc)`. Like the redaction swap (T16-1) and unlike `deletePages`, it *does* GC — but nothing re-points the references to the old page first, so the swap has two consequences the tool never mentions:

- **Links and bookmarks to a cleaned page die.** Their destinations still name the old page's ref, which is no longer in the tree — the same dead-reference outcome as T16-2, but for a page that still *exists* (as a picture). The tool's note discloses only that "links, comments and form fields *on* them are removed" — links *to* the page from elsewhere are a different thing, undisclosed.
- **The GC is defeated wherever such a reference exists.** The old page — with its original text and pictures — stays reachable through the dead link/bookmark and survives `collectGarbage`, against the code's own comment that "the replaced pages' pictures and text must not stay in the file unseen (they doubled its size)".

Mechanism verified in node via the identical `insertPage` + `removePage` + repo-GC sequence (tests A/B in `/tmp/pdflib-check/verify-t16[a-h].mjs`: with a bookmark+link, 0 objects collected and the orphan page survives with its content; without, 2 collected and it is gone). The clean-scans file itself was read end to end; only the swap site is at issue.

Distinct from: hunters1 tools.md:95 (cleaned pages lose the links/fields/comments *on* them — the annotations of the replaced page itself; this is references *to* the page from elsewhere, and the GC defeat) and T16-1 (same root mechanism, different function and impact: redaction/security vs dead navigation + bloat). The grayscale "picture copy" path (`src/tools/optimize/grayscale.ts`) does it right by contrast — it rebuilds the outline and labels onto the new file (`writeOutline`/`writeLabels`).

Severity — ML: navigation breaks silently on cleaned pages that other pages link to, and the old page's bytes stay in the file.

### T16-5 [ML] `carryForm` copies signature values into new files where they cannot validate, and drops `/SigFlags` — CHECKED IN CODE
`src/core/carry.ts:205-241` (`carryForm`)

When extract/split/merge copies a form, `carryForm` builds the new AcroForm from the copied field tree — and the copied field dicts carry their `/V` (signature dictionary, with `/ByteRange` offsets into the *source* file's bytes) with them. Nothing strips it, and `/SigFlags` is never copied: the fresh-form branch copies only `['DA', 'DR', 'Q', 'NeedAppearances']` (`:241`), and the merge-into-existing branch copies only DR fonts and `NeedAppearances` (`:243-254`). So every extract/split/merge output from a signed source carries signature fields whose byte ranges point at unrelated content in the new file — any reader that checks them reports an **invalid signature**, i.e. the document looks tampered with — while the document does not even declare `SigFlags`, so readers that gate signature UI on the flag may not offer validation at all. The two halves are one defect: a signature is carried without either its validity or its flag.

The codebase knows the right handling and does it one function away: `placeFields` (`src/core/place.ts:186-193`, scale-to-paper) strips a copied signature's `/V` and deletes `SigFlags` from the new form, with the comment "a signature signed the old file's bytes and would be shown as broken in the new one: its look stays, the signature itself does not". `carryForm` does neither half.

Distinct from: T15-3 (`carryForm` drops `/CO` — same function, same key-list line, but a different key with a different impact: calculation order vs signature validity), and hunters4 gate-leftovers-0.8.0.md:32 (the `placeFields` stripping, recorded as CHECKED — this is the `carryForm` path, which no check covers). No prior finding covers signatures in the copy path (grep for `SigFlags` across hunters1–8 returns only the `placeFields` note).

Severity — ML: the pages and form survive; what breaks is the signature's meaning — a file the user just extracted presents as invalidly signed, which in a signed-document workflow is the worst possible silent outcome short of losing the signature entirely.

### T16-6 [ML] PDF/A check misses embedded files — a third hard PDF/A bar, so a file with a spreadsheet attached passes as clean — CHECKED IN CODE
`src/tools/convert/pdfa.ts:31-69` (`pdfaProblems`), `:71-90` (`makePdfa`)

`pdfaProblems()` never looks at `/Names /EmbeddedFiles`. PDF/A-2b allows an embedded file only when that file is itself PDF/A (same part, with an `/AFRelationship`); an ordinary attachment — a spreadsheet, a photo, a Word file — fails a strict validator. But here it gets no "Needs attention" row, the file is downloaded as `<name>-PDFA.pdf` with a clean report, and the `pdfaid:part 2` mark plus sRGB OutputIntent and fresh XMP are stamped over it — a PDF/A claim on a file that cannot be PDF/A. The codebase's own Preflight Archive profile treats attachments as at least a warning (`src/inspect/preflight.ts:280`: `if (files || dict(cat, 'Names', 'EmbeddedFiles')) add('attachments', 'warn')`); the tool that writes the claim does not even warn.

Distinct from: T15-5 (same function, the *other* two bars — LZW stream filters and XFA forms — different checks, different fix; this is the third bar that function misses, filed separately so the LZW/XFA fix does not close it by accident). Also distinct from hunters5 ML2 (Preflight Archive *profile* gaps — different surface) and T14-4 (`carryAlong` never carries embedded files in extract/split/merge — the opposite direction: loss, not a false claim).

Severity — ML, same as T15-5: a false conformance claim on an archival copy, caught only if the user runs veraPDF afterwards (which the report itself recommends).

## Checked and dropped

Second pair of eyes on t1–t15's drops, plus items found and dropped in this sweep. None of these is filed.

- **T15 drop — `fixPageRefs` blank-page hole: STANDS.** Re-traced: a link's target resolves via `real.has()` whenever the target was copied in the same `copyPages` call (the copier rewrites the ref), and cross-document links cannot exist, so the no-`/Contents` branch only bites for a target reaching the output via a *different* `copyPages` call than the link's page — which no app entry point does (merge/extract/split use one call per source file). The shared-content-stream disambiguation branch is by design.
- **T13/T14/T15 drop — `placeFields` drops `/XFA`: STANDS (guessing, not filed).** The exclusion (`src/core/place.ts:178`, `k.asString() !== '/XFA'`) is explicit and deliberate-looking, and whether a pure-XFA form loses answers through this path still cannot be established from code reading alone — the copied AcroForm fields carry their own `/V` values where they have them. No new evidence.
- **T12 drop — `projectPdf` encrypted docs: STANDS.** Re-verified: input is unlocked open-doc bytes via `src/app/unlock.ts`; no encrypted bytes can reach it. Not filed.
- **T13 drop — `darkCopy` flatten failure: STANDS.** Reloads fresh on throw (`src/core/pages-tools.ts:245-252`). Sound.
- **T13 drop — `scaleTo` form note stale: STANDS.** `placeFields` copies the AcroForm and re-points every widget; the live form survives scale-to-paper. No defect demonstrated.
- **T11 drop — `overlay()` "behind" does nothing: STANDS.** Repo test `tests/overlay-behind.test.ts` plus pdf-lib's `getContentStream` still disprove it; T15-1's rotation finding is a different mechanism in the same function.
- **T15 drop — compress image-dict replacement: STANDS.** `src/core/shrinkable.ts` excludes exactly the cases where a dropped key would matter. Only the safe subset is replaced.
- **T15 drop — Stamper on rotated pages: STANDS.** `src/tools/_text.ts` `Stamper` applies `displayMatrix` and swaps w/h on rotation. Stamps land in displayed orientation.
- **T15 drop — controller undo/save/trim, `collectGarbage` reachability: STAND.** Controller read end to end this sweep too; `collectGarbage` traverses from Root/Info/Encrypt through dicts, arrays and stream dicts — which is precisely what makes T16-1 bite (the traversal *finds* the dangling references and keeps the old page).
- **T14 drops — merge() never calls `copyInfo`, divide links "approximately right", poster drops links/bookmarks, addToc form/metadata, factory "one PDF" combine, collate links un-remapped: STAND.** No new evidence; the divide-link note is the same "approximately right" reasoning T16-2 does not disturb (divide's links point at the first piece, which *is* in the tree).
- **T6 drop — `keepVarShorthands` matching: STANDS (unverifiable here).** The editor's parser lives in `node_modules`, not present; no order mismatch demonstrated from code.
- **T6 drop — donate PayPal handle: STANDS (unverifiable).** Same four-1s handle in AdeeboMeter's FUNDING.yml; ownership cannot be settled from here.
- **T1/T5 drops — `packNotebook` no total cap, `mermaid.ts` CJK widths, `partCrcs` UTF-8 names: STAND.** Theoretical / unverifiable from code reading alone, as recorded.
- **T3/T4 drops — `buildPrintPdf` tile `c.clip!`, Terminal `&`, `xargs -0` (overturned by T9-6, stands as filed): STAND.** Tile sheets always carry `clip` (`src/app/print-layout.ts:235`); the rest were adjudicated by T3/T4/T9.
- **Candidate dropped — `addPicture` on rotated pages.** Checked against pdf-lib 1.17.1 source: `drawImage` does `translate(x, y)` then `rotate`, i.e. rotation is about the image's bottom-left corner, which is exactly the point `addPicture` computes via `displayMatrix`. Sound; the rotation is correct.
- **Candidate dropped — `placeFields` copies widgets of pages not placed, smuggling stray pages in.** Disproved: the only caller is `scaleTo` (`src/core/pages-more.ts:87`), which places every page. The shared copier's `mapped` preset (`place.ts:169`) covers exactly the placed pages.
- **Candidate dropped — PDF/A check misses Type 3 fonts.** Not filed: `pdfaProblems` explicitly skips `/Type3` (`pdfa.ts:37`), and nothing in the codebase (Preflight Archive profile included) treats Type 3 as a bar; whether PDF/A-2b bars them could not be established from code reading alone. Guessing, not filed.
- **Candidate dropped — `extract-images` misses JPEGs behind a filter array.** A `/DCTDecode` inside a filter array (e.g. `[ /ASCII85Decode /DCTDecode ]`) falls through to the raw-decode path and is skipped as "unusual format" — counted, disclosed in the toast, and the raw path is the safe side. Narrow, disclosed, not filed.
- **Candidate dropped — `grayscale` picture copy drops links.** Checked: it rebuilds the outline and labels onto the new file (`grayscale.ts:64-70`); links are the one thing it does not carry — but the tool's note says the copy is pictures only, and unlike clean-scans it builds a *new* file rather than swapping pages in place, so no dangling references are created. Not filed.

## Other files read end-to-end with no finding

- `src/core/ops.ts` (full — except T16-2/T16-3), `src/core/carry.ts` (full — except T16-5), `src/core/place.ts` (full), `src/core/pages-more.ts` (full — except the T15-1 overlay rotation, already filed), `src/core/pages-tools.ts` (full re-read — `addToc` GC note folded into T16-3; `fillForm`/`autoMultiline`/`darkCopy`/`cropTo`/`findHeadings`/`repeats`/`countText` all hold), `src/core/gc.ts` (full), `src/core/controller.ts` (apply/undo/redo/restore/save/trim re-read).
- `src/secure/redact.ts` (full — except T16-1), `src/secure/find-elsewhere.ts` (full — `blankElsewhere`/`leftElsewhere`/`eachPlace`/`eachContent`/`eachXmp`), `src/secure/clean.ts` (skimmed for the GC pattern only).
- `src/tools/convert/pdfa.ts` (full — except T16-6), `office-to-pdf.ts` (full — `offlineOoxml`/`offlineOdf`/`offlineRtf`/`offlineHtml`/`cleanLinks` all hold), `html-to-pdf.ts`, `pdf-to-markdown.ts` (delegation, read), `dark-copy.ts` (delegation, read).
- `src/tools/optimize/clean-scans.ts` (full — except T16-4), `grayscale.ts` (full), `extract-images.ts` (full), `list-links.ts` (full), `word-count.ts` (full), `repair.ts` (full).
- `src/tools/organize/remove-pages.ts`, `poster.ts`, `one-page.ts` (full — thin wrappers; `one-page.ts` is `combineToOne`, whose metadata half is T14-7), `src/tools/edit/metadata.ts`, `make-fillable.ts` (full — `findBlanks`/`addFields` rotation handling holds via `toPdf`/`displayMatrix`).
- `src/tools/automate/collect.ts` (one-line delegation, read).
- Greps: `ignoreEncryption` (no new site), `insertPage`/`removePage` across `src/` (all sites enumerated: ops deletePages/reorder, pages-more addBlank/collate/divide, pages-tools addToc, clean-scans, grayscale is a fresh build, redact raster, office/flow trim, draw/edit insert-only), `collectGarbage` callers (controller has none — no GC-on-save step exists), `SigFlags` (only `place.ts` and this table), `EmbeddedFiles` in `pdfa.ts` (none), `StructTreeRoot|/Pg|Outlines` in `redact.ts` (none).

## Areas covered this sweep

- T15's neighborhoods, next layer: the page-operation core end to end (`ops.ts`, `carry.ts`, `place.ts`, `pages-more.ts`, `pages-tools.ts`, `gc.ts`, `controller.ts`), every `insertPage`/`removePage` site in the codebase, the redaction pipeline end to end (`redact.ts`, `find-elsewhere.ts`, `gc.ts`), the PDF/A tool (`pdfa.ts`) against the Preflight Archive profile, and the convert/optimize/edit wrappers around them.
- Drop re-check: t1–t15 "checked and dropped" sections re-read; the most promising overturn candidates (`fixPageRefs` blank-page hole, `placeFields`/XFA, `projectPdf` encrypted docs, `darkCopy`, `scaleTo` form note, overlay "behind", compress, Stamper, controller, T14 drops, `keepVarShorthands`, PayPal handle, `packNotebook`, `mermaid.ts`, `buildPrintPdf` tile clip) all stand as recorded — except that the GC reasoning behind several drops is exactly what the new findings turn on (T16-1/T16-3/T16-4).
- Same-class sweeps: page-swap sites (redact raster, clean-scans, addToc, deletePages — three of the four have a live defect); `collectGarbage` callers vs removal sites (deletePages and addToc never call it); signature handling across copy paths (`placeFields` strips, `carryForm` does not); PDF/A bars in `pdfaProblems` vs the Preflight profile (LZW/XFA filed by T15, embedded files filed here, Type 3 dropped as unverifiable).
- Cross-feature: redaction verification vs orphaned objects (the check reads only pages in the tree, so it cannot see the leak it is meant to catch); `wipe()`'s dangling-reference reasoning vs the raster swap's lack of it; clean-scans' explicit GC comment vs the dead references that defeat it.
- High-or-above sweep: **one High found (T16-1)** — the round's first. Redaction leaving the pre-redaction page in the file is a security-boundary failure, verified in node with the repo's own GC traversal and the exact page-swap sequence.

## Count

- Critical: 0
- High: 1 (T16-1)
- Medium: 0
- Medium-Low: 5 (T16-2, T16-3, T16-4, T16-5, T16-6)
- Low: 0
- **Total new: 6**
