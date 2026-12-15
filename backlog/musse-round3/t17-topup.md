# T17 top-up — PDFBrick 1.1 round 3

- **Pin:** dev-1.1 @ `26b671a` (`26b671a4e6aef31578a428f130ca049a0b50cbf1`, detached, clean — verified with `git rev-parse HEAD` before starting).
- **Method:** read-only, code reading only (no node_modules in the clone, no Windows box). Where a mechanism turned on library behaviour, it was checked against pdf-lib 1.17.1 installed separately in `/tmp/pdflib-check` (the same copy T15/T16 used) or against a real XML parser — those checks are labelled "verified in node" / "verified against a real XML parser". Everything else is labelled "checked in code".
- **Dedupe:** all 25 landed round-3 tables re-read in full first (h1–h9, t1–t16, gate-round3.md, 2,565 lines), plus the prior-round reports (`PDFBrick-0.6.0` through `PDFBrick-1.1-round2` bug hunts and the workflow-studio review) and tables hunters1–hunters7 + workflow-studio. Total already on record: 2,483 findings. Adjacent findings name exactly how the mechanism or location differs.

## Findings — 12 new (0 C / 1 H / 3 ML / 8 L)

### T17-1 — H — An external relationship written with XML character references survives the Office pre-conversion clean-up, so Word/LibreOffice still fetches it — `src/tools/convert/office-to-pdf.ts:74-78` (`offlineOoxml`) — verified in node, and against a real XML parser

- **Mechanism:** the `.rels` handler tests the *raw* attribute values: `external` is true only when `TargetMode` literally reads `External` or `Target` literally starts with a scheme (`[a-z][a-z0-9+.-]*:`) or `//` (`:77`). XML character references are never decoded first. A relationship written as `Target="&#104;ttp://evil.example/x.png" TargetMode="&#69;xternal"` therefore tests as *internal* and is returned unchanged — while any XML parser decodes it to `Target="http://evil.example/x.png" TargetMode="External"`, a perfectly valid external relationship that Office then follows.
- **Verification:** the exact regex logic from `:74-78` was run in node (`/tmp/pdflib-check/verify-t17-rels.mjs`, `verify-t17-rels2.mjs`). A plain `http:` target is neutralised; with both attributes entity-encoded it **survives**; with only one encoded it is caught (the other test fires). Python's `xml.etree` on the both-encoded form confirms the decoded values are `http://evil.example/x.png` / `External`. The same bypass works for a UNC target (`Target="&#92;&#92;server\share\x.png"`).
- **Why it matters:** this is the sanitizer's whole job — the file's own comment says a linked picture on another computer "would be fetched while converting (and Windows sends its sign-in to a network share)". The bypass needs a crafted file, but the encoding is trivial (any `&#104;`/`&#x68;` spelling of the scheme, plus the same for `TargetMode`), and there is no second layer: the cleaned bytes go straight to Office via `office_to_pdf`.
- **The codebase knows the shape:** the ODF path decodes character references before testing (`offlineOdf`'s `inside` and `cleanLinks`' `outside` both decode `&#...;`/`&#x...;` — the round-2 CODE-3 fix), and the Excel formula path decodes too (`offlineBook` tests `plain(f)`). The `.rels` handler is the one place that tests raw values. T16 read this file end-to-end and recorded it as holding — the entity angle in the `.rels` branch was not tested.
- **Distinct from:** H2-3 (the Office pre-save check's missing entity guard — a *parser* DoS, different function, different outcome) and the workflow-studio SAFETY items (same file, different branches — ODF/RTF/HTML all hold; this is the OOXML `.rels` branch only).

### T17-2 — ML — Redaction's raster step destroys every annotation, link and form widget on a rasterised page, not just the ones under the marks, with no disclosure — `src/secure/redact.ts:385-397` — checked in code

- **Mechanism:** the strong-redaction step builds a bare picture page — `insertPage(i, [W, H])` + `drawImage` + `removePage(i + 1)` — and carries no annotations over. Step 2 only removes annotations *overlapping* the marks from the old page; every other annotation on the page (links, comments, form widgets) dies with it (or survives only as an orphan if something still references it, per T16-1). The non-strongest path rasterises pages silently as a fallback too (an inline, un-editable picture under a mark), without the user asking for it.
- **Disclosure:** the checkbox says only "Strongest (marked pages become pictures)" (`src/workspaces/redact.ts:41`); the result note says only "Pages turned into pictures" (`redact.ts:397-398`); no check row mentions fields or links. A user redacting a filled form loses the form answers on those pages and is told nothing.
- **Distinct from:** T16-1 (the same step *leaking* the pre-redaction page — the opposite direction: content kept that should be gone; this is content gone that should be kept), T16-4 (the same mechanism in `clean-scans`, a different tool and function), and hunters1 M7 (clean-scans wholesale page replacement — same class, different tool). Severity ML per the T16-4 precedent for this class.

### T17-3 — ML — `readOutline`/`moveOutline` drop every bookmark whose action is not GoTo/URI — GoToR, /Named, Launch, GoToE — `src/core/carry.ts:55-85` — checked in code

- **Mechanism:** `readOutline` (`:55-70`) only maps `/GoTo` → Dest and `/URI` → uri; any other action type is read as neither, so `moveOutline` (`:76-85`) drops the bookmark when `page === undefined` and there is no `uri`, promoting only its children. This bites on every extract/split/merge via `carryAlong` (`carry.ts:287-303`) and on any `deletePages` (`src/core/ops.ts:61`) — deleting one page drops ALL external bookmarks from the whole document, even ones unrelated to the deleted pages.
- **Distinct from:** T14-1 (named *destinations* inside GoTo actions left dead by `fixPageRefs` — a destination form, not an action type), T13-4 (numeric destinations in `placeLinks`/`fixPageRefs`), and T15-2 (n-up dropping the whole bookmark tree — a different function that never reads the outline at all). Grep for GoToR across hunters1–h8/workflow-studio finds only Secure Export stripping it (fixed since) — no prior finding on bookmark-action loss.

### T17-4 — ML — `overlay()` fits the overlay to the MediaBox, so on a page whose CropBox differs from its MediaBox the overlay is scaled and positioned wrong — `src/core/pages-more.ts:99-122` — checked in code

- **Mechanism:** `overlay()` sizes and positions the overlay from `p.getSize()`, and pdf-lib's `getSize()` uses the MediaBox (confirmed in the installed pdf-lib 1.17.1 source). The reader displays only the crop region, so the overlay appears as a misaligned, zoomed-in portion of what was intended — a letterhead or stamp lands in the wrong place and at the wrong scale, baked into the saved file silently.
- **The codebase knows the shape:** `addPicture` in the same file handles crop correctly via `displayMatrix`, and `place.ts`'s `embedShown` exists for the same reason (visible/crop area only).
- **Distinct from:** T15-1 (the same function drawing a turned overlay page sideways — rotation, not crop; different axis, different fix).

### T17-5 — L — `copyInfo` copies only title/author/subject/keywords — Producer, Creator, CreationDate and ModDate are lost in every extract/split/merge output — `src/core/ops.ts:189-192` — verified in node

- **Mechanism:** `copyInfo` copies four Info entries and nothing else; `extractFrom` (`:191-201`) calls it, so every extract, split and merge output is re-stamped by pdf-lib with Producer/Creator "pdf-lib (https://github.com/Hopding/pdf-lib)" and today's dates.
- **Verification:** `/tmp/pdflib-check/verify-t17-copyinfo.mjs`, replicating `copyInfo` exactly: the output kept title T and author A, but Producer came out "pdf-lib (https://github.com/Hopding/pdf-lib)", Creator the same, and CreationDate/ModDate both 2026-12-08 (now), against a source with Producer "Acrobat Pro", Creator "Word", CreationDate 2020-01-02.
- **Distinct from:** T14-7 (layout rebuilds dropping metadata — different paths; T14-7 treats extract as *preserving* metadata via `copyInfo`, which is only four fields).

### T17-6 — L — `addBlank` sizes the blank from `getSize()` (MediaBox), not the crop box — `src/core/pages-more.ts:232-234` — checked in code

- **Mechanism:** `sz()` reads the neighbour's size via `getSize()`, i.e. the MediaBox. A blank inserted beside a cropped page is media-sized, visibly a different size from its neighbours, against the function's own comment ("the size as shown").
- **Distinct from:** T17-4 (same root cause — MediaBox vs crop — but a different function and symptom: a wrong-sized blank page rather than a misplaced overlay).

### T17-7 — L — `addToc` makes a portrait contents page in a document whose pages display landscape — `src/core/pages-tools.ts:382,386` — verified in node

- **Mechanism:** `Stamper.size(first)` returns the first page's *displayed* size (rotation applied), but `addToc` then swaps w/h back when the page is rotated (`W = h, H = w`) before `insertPage(p, [W, H])` — so the new, unrotated contents page gets the media-box shape instead of the displayed shape.
- **Verification:** `/tmp/pdflib-check/verify-t17-sizes.mjs` — a 612×792 page with `/Rotate 90` displays 792×612, but the contents page is inserted as 612×792 (portrait) in that landscape document. The text and links still fit (they are laid out in the page's own space), but the page shape mismatches every other page.
- **Distinct from:** T13-2 (the same function breaking page labels — different mechanism, different symptom) and hunters5 L4 (all-contents document growth — different branch).

### T17-8 — L — `scanPage` tests off-page images against MediaBox dimensions while its coordinates are in crop-box (displayed) space — `src/core/content.ts:70,77` — verified in node

- **Mechanism:** the image boxes are computed through `inv(displayMatrix(page))`, and `displayMatrix` is explicitly crop-box based ("Viewers show the crop box… so that is what displayed space starts from", `src/draw/pdf.ts:76-77`). But `DW`/`DH` come from `page.getSize()` — the MediaBox. On a page whose CropBox is smaller than its MediaBox, an image sitting between the crop edge and the media edge (far/right-bottom side) has displayed coordinates inside `[0, DW]×[0, DH]` and is reported as on-page, even though the reader never shows it — exactly the hidden content PDF Detective exists to find.
- **Verification:** `/tmp/pdflib-check/verify-t17-sizes.mjs` — a 612×792 page cropped to 306×396: `getSize()` is 612×792 while `getCropBox()` is 306×396, so `scanPage`'s DW/DH are the media dims.
- **Distinct from:** hunters1 engine-core (the `scanPage` matrix-inverse bug — wrong *boxes* for rotated/non-zero-origin pages; this is wrong *page dimensions* with the boxes right, on an unrotated page — different trigger, different fix: use crop-box dims for DW/DH). Consumers are Rebuild picture extraction and Detective hidden-content reporting.

### T17-9 — L — `placeLinks` drops links whose action is GoToR, /Named, Launch or GoToE — `src/core/place.ts:142-147` — checked in code

- **Mechanism:** `placeLinks` builds a target only for a `/URI` action or a `/GoTo` action (resolved via `named()`); any other action type leaves `target` undefined and `if (!target) continue` (`:147`) drops the link entirely from n-up, booklet, poster, fit-to-paper and combine-to-one outputs. A link that opens another file, or jumps to the next/previous page, vanishes silently.
- **Distinct from:** T13-4 (the same function dropping *numeric* destinations — a destination form, not an action type) and T17-3 (the same action-type gap in *bookmarks* via `readOutline` — different function, different copy path).

### T17-10 — L — Secure Export's photo loop strips JPEG EXIF only for a bare DCTDecode — a JPEG behind a filter array, or a JPEG 2000, keeps its camera details — `src/secure/clean.ts:268-276` — checked in code

- **Mechanism:** `only` is the single filter, or the whole filter array when it has more than one entry (`:270`), so a JPEG behind e.g. `[/ASCII85Decode /DCTDecode]` is skipped (`only !== DCTDecode`), and JPXDecode (JPEG 2000, which can carry EXIF in its header boxes) never matches at all. The report lists "Camera details in N photos" only for the ones stripped; the skipped photos' place, camera serial number and date survive while the user was told the file was cleaned.
- **Distinct from:** T16's "extract-images filter-array JPEGs" drop (a different tool, and there the toast discloses it) and hunters1's clean-scans/exif items. Narrow trigger: filter arrays on JPEGs and JPXDecode are uncommon but real.

### T17-11 — L — `fixPageRefs` fixes `/A` and `/Dest` but not `/AA` additional-action GoTo destinations — `src/core/carry.ts:177-204` — checked in code

- **Mechanism:** the annotation loop reads only `a.lookup('A')` and `a.lookup('Dest')` and remaps the destination via `pageFor`. A link whose GoTo lives in `/AA` (e.g. a mouse-up action) is never examined, so it keeps pointing at the stray page copy `copyPages` made — the copy stays reachable in the file through that reference, and the link jumps to a page that is not in the document's page tree.
- **Distinct from:** T13-4 (numeric destinations in the same function — a destination form in `/A`/`/Dest`) and T14-1 (named destinations in the same function — same locations, different form). This is the fourth gap in the same function, in a location it never looks at. Narrow trigger: GoTo inside `/AA` is uncommon.

### T17-12 — L — Compress drops an image's `/Alt` alternate text, so a tagged PDF can lose image alt text on compress — `src/tools/optimize/compress.ts:44-50` — checked in code

- **Mechanism:** the replacement image dict is built fresh with only Type/Subtype/Width/Height/BitsPerComponent/ColorSpace/Filter/Length, plus SMask and OC/StructParent/Intent/Interpolate/Metadata. `/Alt` (the image XObject's alternate text, PDF 1.7 — the accessibility text for the picture) is not among them, and `shrinkable()` (`src/core/shrinkable.ts`) does not exclude images carrying `/Alt`. A tagged PDF whose alt text lives in the image dict rather than the structure element comes out of Compress with the picture intact and its alt text gone, silently.
- **Overturns a T15 drop:** T15 recorded "compress image-dict replacement (checked, not a bug)" on the claim that `shrinkable.ts` "excludes exactly the cases where a dropped key would matter". That holds for ImageMask, /Decode, /Mask, CMYK and the exotic filters — but `/Alt` is a dropped key that matters and is not excluded. T16 re-verified the drop as standing; the `/Alt` case was not considered in either pass. (Where the alt text lives in the structure element's `/Alt` instead — the common case — nothing is lost; the trigger is the image-dict spelling.)

## Checked and dropped (this sweep)

- **Attach duplicate names — dropped as too weak.** pdf-lib's `attach` pushes both files; PDFium's `getAttachments` (used by `src/tools/optimize/extract-attachments.ts`) lists by index, so both stay reachable and enumerable. Name-tree shadowing alone does not justify a finding.
- **Divide `keepOn` shared-annotation `/P` mutation — checked, sound, not a finding.** Each annotation's rect centre falls in exactly one tile (`cx >= x && cx < x + w`), so `/P` is set once per annotation dict; pieces share content/resources by design.
- **Fill-form "XFA part was taken out" toast — checked, truthful.** `fillForm` only sets the `plain` flag, but pdf-lib removes XFA on load (verified in node against 1.17.1: loading a file with an XFA entry logs "Removing XFA form data as pdf-lib does not support reading or writing XFA" and the entry is gone before save). No finding.
- **Office-to-PDF ODF/RTF/HTML sanitizers — hold.** `cleanLinks`/`inside` decode character references before testing (round-2 CODE-3); `offlineRtf` reads groups, not words; `offlineHtml` reads attribute values through DOMParser, which decodes entities before the checks see them. Only the OOXML `.rels` branch has the hole (T17-1).
- **PDF/A check — no new bar beyond T15-5 (LZW, XFA) and T16-6 (embedded files).** Type 3 fonts are correctly not flagged (PDF/A-2b permits them); transparency, OCGs and JPXDecode are permitted in PDF/A-2b; the ICC profile, output intent and XMP shapes were read and hold.
- **`placeFields` signature handling — clean.** It deletes each `/Sig` field's `/V` and drops `/SigFlags` once all are gone (contrast T16-5's `carryForm` gap, a different function).
- **`grayPages` — clean.** The Saturation-blend rectangle covers the media box, which is harmless on cropped pages (the cropped-out area is never shown); annotations keep their colour, as the form note discloses.

## Drop re-check (t1–t16 "checked and dropped" sections, second pair of eyes)

Re-read T16's drop ledger and re-verified the most promising overturn candidates independently. These **stand as recorded**: `fixPageRefs` blank-page hole (no app entry point does a cross-`copyPages` link); `scaleTo` form note stale (`placeFields` re-points every widget); `placeFields` drops `/XFA` (pdf-lib strips XFA on load — verified in node, see above); `placeFields` copies widgets of pages not placed (only caller `scaleTo` places every page); `darkCopy` flatten failure (reloads on failure); overlay "behind" (disproved in T11); Stamper on rotated pages; controller undo/save/trim; `collectGarbage` reachability; T14 drops; `keepVarShorthands`; PayPal handle; `packNotebook` cap; `mermaid.ts` CJK widths; `partCrcs` UTF-8; `buildPrintPdf` tile `c.clip!`; `addPicture` rotation; PDF/A Type 3 fonts; grayscale links; extract-images filter-array JPEGs (disclosed in toast).
**One overturn:** the T15/T16 "compress image-dict replacement" drop — its "excludes exactly the cases where a dropped key would matter" claim misses `/Alt` (T17-12).

## Other files read end-to-end with no finding

- `src/secure/find-elsewhere.ts` (full — `eachPlace`/`blankElsewhere`/`leftElsewhere`/`eachContent`/`eachXmp`/`inAttached`; field-name masking, XFA exclusion and content-stream rewrites all hold)
- `src/core/content.ts` (full — except T17-8), `src/core/gc.ts` (full — reachability from Root/Info/Encrypt, streams' dicts traversed; correct as written), `src/core/verify.ts` (full — `checkPairs`/`checkCandidate` pixel and word comparison hold)
- `src/core/place.ts` (full — except T17-9), `src/core/pages-tools.ts` (full — except T17-7), `src/tools/convert/pdfa.ts` (full — except T15-5/T16-6), `src/tools/convert/html-to-pdf.ts`, `src/tools/optimize/grayscale.ts`, `src/core/gray.ts`, `src/core/shrinkable.ts`, `src/tools/optimize/compress.ts` (except T17-12)
- `src/secure/redact.ts`, `src/secure/clean.ts`, `src/core/ops.ts`, `src/core/carry.ts`, `src/core/pages-more.ts` (full — except the findings above)

## Areas covered

- All 25 landed round-3 tables re-read (h1–h9, t1–t16, gate-round3.md).
- T16's neighborhoods re-dug: redaction raster/GC (`redact.ts`, `gc.ts`, `find-elsewhere.ts`), `deletePages` links/GC (`ops.ts`, `carry.ts`), clean-scans/`carryForm`/PDF/A (`clean.ts`, `pdfa.ts`), plus the convert/* tools (`office-to-pdf.ts`, `html-to-pdf.ts`, `pdfa.ts`), `place.ts`, `content.ts`, `verify.ts`, `pages-tools.ts`, `pages-more.ts`, and optimize/compress + grayscale.
- Drop re-check across t1–t16 (see above): one overturn (T17-12), the rest stand.
- High-or-above sweep: one new High (T17-1, sanitizer bypass). No Critical found. The remaining High-or-above surface checked — redaction verification blind spots (H2-6/H2-7, T16-1), GC gaps (T16-3/T16-4), reference-kept-removed-content (T16-1 class) — produced no further High; the closest were T17-2/T17-3/T17-4 (ML, silent loss on ordinary operations).

## Count

**12 new distinct findings — 0 C / 1 H / 3 ML / 8 L.**
