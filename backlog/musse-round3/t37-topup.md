# T37 top-up — PDFBrick 1.1 round-3 bug hunt

Hunter T37. Read-only; nothing pushed, fixed, or filed. Repo `~/workspace/pdfbrick-review/repo`, detached at dev-1.1 @ `26b671a4e6aef31578a428f130ca049a0b50cbf1` (verified with `git rev-parse HEAD` before starting). No live runs (no node_modules in the clone, no Windows box); node verification below runs the exact function logic copied from the source against pdf-lib 1.17.1 (in `/tmp/t33check/node_modules`).

**Result: 5 new findings — 0 C, 0 H, 0 M, 3 ML, 2 L.**

Re-read all landed round-3 tables in full (h1–h9, t1–t36, gate-round3.md) plus the prior-round exclusion set, and re-read in full `src/secure/clean.ts`, `src/workspaces/size.ts`, `src/inspect/size.ts`, `src/rebuild/extract.ts`, `src/rebuild/docx.ts`, `src/rebuild/pptx.ts`, `src/rebuild/xlsx.ts`, `src/rebuild/markdown.ts`, `src/rebuild/join.ts`, `src/rebuild/ooxml.ts`, `src/rebuild/run.ts`, `src/tools/convert/pdf-to-markdown.ts`, `src/tools/optimize/extract-images.ts`, `src/secure/sign-pdf.ts`, `src/secure/certs.ts`, `src/secure/sig-words.ts`, `src/secure/redact-text.ts`, `src/secure/find-elsewhere.ts`, `src/inspect/a11y.ts`, `src/core/pages-tools.ts`, `src/core/gc.ts`, `src/formats/photo-meta.ts`, `src/workflow/inputs.ts`, `src/tools/convert/images-to-pdf.ts`, `src/tools/convert/pdf-to-images.ts`, `src/tools/convert/text-to-pdf.ts`, `src/tools/convert/photo-details.ts`, `src/tools/convert/photo-map.ts`, `src/tools/convert/paper-to-data.ts`, `src/tools/protect/protect.ts`, `src/tools/protect/unlock.ts`, `src/tools/protect/compare.ts`, `src/tools/protect/accessibility.ts`. The new ground this sweep is the two files nobody had swept end-to-end yet (`src/rebuild/*` and `src/workspaces/size.ts`'s fix side), plus the next layer past T36 in `extract-images.ts`.

## Findings

### T37-1 — [ML] Size "Remove the attached file" leaves a file associated with a comment (or picture, or structure element) in place — the fix deletes `/AF` only from the catalog and pages — VERIFIED IN NODE

**Files:** `src/workspaces/size.ts:65` (attach fix) + `:73-79` (`dropFileNotes`), `src/inspect/size.ts:46-48,86-95` (the count the fix is measured against)

**Mechanism:** `sizeOfFile` counts an attached file whenever *any* dict reachable from the trailer carries an `/EF` entry (`specs` set, `size.ts:46-48`), so a file associated with a comment via `/AF` — a PDF 2.0 associated file, e.g. a `/Text` annotation with `/AF` pointing at a file-spec dict with `/EF` — is counted in the "Attached files" total and in the fix button's promised saving ("Remove the attached file — up to X"). The fix, however, deletes only three things: the `EmbeddedFiles` name tree, the catalog's `/AF`, and — in `dropFileNotes` — each page's `/AF` plus `/FileAttachment` annotations. An `/AF` on any other object (a comment annotation, an image XObject dict, a structure element) is never deleted, so `collectGarbage` still reaches the file-spec dict and its embedded stream, and both survive the save byte for byte.

**Verification** (`/tmp/t37check/verify-size-attach.cjs`, `verify-size-attach2.cjs`, pdf-lib 1.17.1, the exact attach-fix logic including `dropFileNotes` and `collectGarbage` copied from `gc.ts`): a 1-page file with a `/Text` annotation carrying `/AF` to a file spec whose embedded stream holds a ~3 KB marker payload. `sizeOfFile`'s traversal counts 1 attached-file spec; after the exact fix runs, `collectGarbage` removes **0 objects**, the file size is unchanged (1,086 → 1,078 bytes, re-save noise only), and on reload the annotation still carries `/AF`, the file-spec dict survives, and the embedded stream decodes to the **intact marker payload**. The button's promise ("up to X") included those bytes; the toast then reports the file barely shrank, with the attachment still in it and still listed when the Size panel re-renders.

**Distinct from:** hunters6/ai-mcp.md W06 ("Size 'Attached files' on the XFA W-9; 'up to 47 kB', saved 7 kB; XFA parts marked `/EmbeddedFile`") — that is XFA dataset streams counted as attachments but not removable at all (they are the form); this is `/AF`-associated files on non-page objects, removable by the one loop `secureClean`'s own attachments branch already has (delete `/AF` from every indirect object, `clean.ts:313-317`). A fix written against W06 does not touch `dropFileNotes`; a fix here (same loop) does not touch XFA. Not T35-2's direct-dict `/AF` note either — that is about `secureClean` missing a direct dict; here the cleaner is not involved and the miss is a fix that only looks at pages.

**Severity — ML, not M:** the file that survives is one the user explicitly asked to remove and was told was removed (the button names it, the saving counts it); it is not a crafted-file security hole — the association is a normal PDF 2.0 shape, and the surviving bytes are the user's own attachment, not a leak to a third party.

### T37-2 — [ML] PDF → Word / PowerPoint silently drop every internal link, and web links inside tables too — `uriLinks` only carries http/https/mailto, and `findTables` keeps cell text only — CHECKED IN CODE

**Files:** `src/rebuild/extract.ts:466-482` (`uriLinks`), `:483-491` (`linkRuns`), `:196-213` (`findTables` → `cells`), `src/rebuild/docx.ts:16` (`run`), `src/rebuild/pptx.ts:22-24` (`rPr`), `src/rebuild/docx.ts:39` / `src/rebuild/pptx.ts:37` (table cells)

**Mechanism:** the rebuild carries links in exactly one place: `uriLinks` reads each page's `/Link` annotations and keeps only those whose `/A /URI` matches `/^(https?:|mailto:)/i`. A link whose action is `/GoTo` (an internal cross-reference — the table of contents of any Word-generated PDF, "see §3" links, index entries) or whose destination is a `/Dest` array instead of an `/A` is skipped outright, so `linkRuns` never sets `Span.link` and `docx.ts`'s `run()` / `pptx.ts`'s `rPr()` emit plain text. There is no note anywhere in the flow that links were dropped — the docx writer's own comment says "a link on the page stays a link (its web or mail address)", which is true only for the two schemes it carries. Second, independent mechanism on the same surface: `findTables` reduces every cell to a plain string (`cells()` returns `{x, x2, text}`), so a web link inside a table cell is dropped even though `uriLinks` carried it — the table writers (`docx.ts:39`, `pptx.ts:37`) build cells from those strings with no span and no link.

**Distinct from:** T13-4/T14-1/T20-14..19 (links dropped or left dead by `placeLinks`/`fixPageRefs`/`copyPages` in extract/split/merge/collate) — different functions, different outputs: this is the conversion output (a new Word/PowerPoint file), not a page operation, and the fix location is the rebuild extractor, not `carry.ts`. Not T22-5 (scanPage never visits annotation appearance streams, so Rebuild misses pictures that live only in an appearance) — that is about pictures in appearances; this is about link annotations the extractor does read and then filters. Not H2-7 (redaction's elsewhere sweep missing link URIs) — a different tool, a different direction (redaction *finding* vs conversion *carrying*).

**Severity — ML, not M:** the document's text survives whole; what is lost silently is its navigation — the contents page of a long document becomes dead text in the Word/PowerPoint file, with nothing telling the user the links were there.

### T37-3 — [L] PDF → Markdown drops all links, including the web links the extractor already carries — `toMarkdown` never emits `Span.link` — CHECKED IN CODE

**Files:** `src/rebuild/markdown.ts:5-11` (`inline`), `src/tools/convert/pdf-to-markdown.ts:4,27-31`

**Mechanism:** `extract()` attaches `link` to every run under a web/mail link annotation (`extract.ts:483-491`), and the Word/PowerPoint writers use it. `toMarkdown`'s `inline()` builds each span from `esc(s.text)` plus bold/italic markers only — `s.link` is never read, in paragraphs or in table cells (which are plain strings by then anyway). The `.md` output therefore has no `[text](url)` anywhere, even though the data is one line away and Markdown natively expresses it. The tool's own label promises "headings, lists and tables kept" and says nothing about links, so this is a silent fidelity loss rather than a broken promise.

**Distinct from:** T37-2 (the extractor's own gate — internal links never reach any writer). This is the Markdown writer discarding what the extractor *did* carry; a fix written against T37-2 (carry GoTo links, or resolve them to headings) would still leave the `.md` output link-free, and a fix here (emit `[text](url)`) does not touch the extractor. Not hunters7/h10-core-data.md:88 (`toMarkdown` drops `pic` blocks) — that is about pictures; this is about links on text the writer does emit.

**Severity — L:** the `.md` mode is text-first (notes, wikis, AI tools), and the tool never claims links survive; the loss is real but the output is still usable as text.

### T37-4 — [ML] "Extract pictures" exports wrong colours for any Flate image with a PNG predictor — it reads predictor-encoded bytes as straight RGB — VERIFIED IN NODE

**Files:** `src/tools/optimize/extract-images.ts:41-46` (decode + RGBA loop), pdf-lib `decodePDFRawStream` (no predictor undo)

**Mechanism:** pdf-lib's `decodePDFRawStream` inflates Flate data but never undoes the PNG predictors (`/DecodeParms /Predictor` 10–15): the decoded bytes still carry one filter byte per row plus delta-encoded samples. `extract-images.ts` reads those bytes as plain row-major RGB (`rgba[o] = raw[s]` …), so every pixel is wrong — shifted by the filter byte and un-differenced. A Flate RGB image with `/Predictor 12` (PNG optimum, the spelling Ghostscript, ImageMagick and many scanners write) exports as a PNG whose colours are garbled, with no warning: the tool reports "Saved N pictures" as if the export were faithful.

**Verification** (`/tmp/t37check/verify-predictor.cjs`, pdf-lib 1.17.1): a 2×2 RGB Flate image, `/Predictor 12`, rows `[filter 0] red,green` and `[filter 2 (Up)] blue,white`. `decodePDFRawStream` returns 14 bytes (the predictor encoding, not 12 plain bytes); reading them as straight RGB gives pixels `[0,255,0], [0,0,255], [0,2,1], [0,255,255]` where the true pixels are `[255,0,0], [0,255,0], [0,0,255], [255,255,255]`. (First run of the script double-compressed the fixture by passing already-deflated bytes to `flateStream`; corrected to pass raw bytes — the corrected run is the one quoted.)

**Distinct from:** hunters6/ai-mcp.md:98-100 (`xfaParts` throws on Flate-with-predictor parts; `decodeCapped`'s `grows` gate throws for predictor streams) — those are about *reading* predictor streams throwing in the XFA/stream path; this is about a tool that reads them successfully and then *misinterprets* the bytes as pixels, in a different file. Not T18-7 (compress re-encodes an ICCBased Flate image as DeviceRGB without converting samples — a colour-space mismatch in the compressor, different tool, different root cause). The fix here is to undo the predictor (or refuse predictor images with the existing "skipped" count), not a colour-space conversion.

**Severity — ML, not M:** silently wrong output (garbled colours) from an export whose whole job is faithful extraction; the damage is confined to the exported copy, and predictor-less Flate images (the majority in the wild) are unaffected.

### T37-5 — [L] "Extract pictures" skips a JPEG or JPEG 2000 behind a filter array instead of exporting it — the fast paths match the filter string exactly — CHECKED IN CODE + VERIFIED IN NODE

**Files:** `src/tools/optimize/extract-images.ts:22-24` (`f === '/DCTDecode'` / `'/JPXDecode'`)

**Mechanism:** the filter is read as `d.get(PDFName.of('Filter'))?.toString()` and compared exactly to `'/DCTDecode'` / `'/JPXDecode'`. A bare name stringifies to `/DCTDecode` and matches; a filter *array* — e.g. `[/ASCII85Decode /DCTDecode]`, which real producers write — stringifies to `"[ /ASCII85Decode /DCTDecode ]"` and matches neither, so the picture falls through to the generic decode path, which requires `bpc === 8`. A JPEG image dict normally carries no `/BitsPerComponent` at all (it lives in the JPEG data), so `bpc` is `undefined`, the picture is counted in `skipped`, and the toast reports it as "in unusual formats" — a JPEG is not an unusual format, and the export simply loses a picture it could have saved byte-for-byte.

**Verification** (`/tmp/t37check/verify-filter-array.cjs`, pdf-lib 1.17.1): a filter array's `.toString()` is `"[ /ASCII85Decode /DCTDecode ]"` (≠ `'/DCTDecode'`); a bare name's is `'/DCTDecode'`. The `bpc !== 8 → skipped` step is read directly from `extract-images.ts:38`.

**Distinct from:** T17-10 (`secureClean`'s JPEG EXIF strip only for a bare DCTDecode — a JPEG behind a filter array keeps its camera details) — same *spelling* (exact filter match), different function, different consequence: there a privacy strip is missed, here an export is lost. A fix written against T17-10 (match arrays in the cleaner) does not touch the extractor. Not T37-4 (predictor misread in the same file — a different branch, wrong pixels vs skipped picture).

**Severity — L:** the picture is skipped, not corrupted, and the toast does say something was skipped (though it misnames the reason); the loss is one picture per affected file.

## Checked and dropped (this sweep)

- **`secureClean` scripts branch — remaining direct-dict containers re-checked, no new container.** After T35-2 (direct `/Annots`) and T36-1 (outline tree): direct *field* dicts in `/Fields` carrying `/AA` are already named in T35-2's fix note (not re-filed); a direct *page* dict carrying `/AA` has no writer evidence in the hunt's record (unlike annotations, where hunters1 ML16 / hunters5 ML3 attest the direct spelling); article-thread beads carry no actions per the spec; the catalog's `/OpenAction` and `/AA` are dropped wholesale regardless of spelling; `/Names /JavaScript` is deleted wholesale; a direct *action* dict under an indirect annotation is already caught (`riskyAction` resolves dicts directly). The metadata branch has no reachable direct-dict gap either: a stream dict (image/form XObject) is always an indirect object in pdf-lib, so its `/Metadata`/`/PieceInfo` is enumerated; a direct non-stream dict's `/Metadata` is not a carrier any writer produces.
- **`iccProfile` multi-chunk ICC reassembly without a completeness check — thin, not filed.** Chunks are sorted by sequence number and concatenated with no check that 1..total are all present or that no sequence repeats (`photo-meta.ts`, `iccProfile`). A truncated or duplicated profile would be embedded as ICCBased; readers fall back to the `/Alternate` colour space, so the consequence is a colour fallback, not wrong pixels or a crash. No evidence any producer emits incomplete ICC chunk sets.
- **`checkCms` checks only the first signer in a multi-signer CMS — not filed.** `sign-pdf.ts` (`checkCms`) takes `kids(sd[sd.length-1])[0]` — the first SignerInfo only. PDF signatures carry one signer in practice; a second signer in the same CMS would be neither verified nor reported. A limitation, not a defect in the common case, and the ByteRange-level reporting is per-signature.
- **`numberOf` Indian-grouped amounts stay text — safe direction, not filed.** `src/rebuild/xlsx.ts:14-26`: "1,23,456" matches no branch and returns null (stays text), unlike T5-1's `readAmount`, which returns a *wrong* value (1.23). A missed number, not a wrong one; the same recall-limitation class the hunt has repeatedly dropped.
- **H3-15 already covers `csvCell` — re-verified, not re-filed.** The leading-space / `|` / `%` CSV-injection guard gap is filed at `src/rebuild/xlsx.ts:60` (and `src/office/delimited.ts:77`) as H3-15; the Tables-to-Excel CSV path shares it by citation, not as a new instance.
- **T22-5 already covers Rebuild's appearance-stream pictures — not re-filed.** `scanPage` never visits annotation appearance streams, so `extract()` misses pictures that live only in an appearance; filed as T22-5 with Rebuild named as a consumer.
- **`textToPdf` / `workflow/inputs.ts` — no new gap beyond T13-3/T14-8.** The character-count wrap (CJK full-width lines run off the edge) and tab stops counting characters are filed; the page-count guards, `asText` binary detection, and the shaped writer's `done()` wait all hold on re-read.
- **`sign-pdf.ts`, `certs.ts`, `sig-words.ts`, `protect.ts`, `unlock.ts`, `a11y.ts`, `photo-meta.ts`, `redact-text.ts`, `paper-to-data.ts`, `photo-map.ts`, `photo-details.ts`, `pdf-to-images.ts`, `images-to-pdf.ts`, `compare.ts`, `accessibility.ts` — read end to end, no finding.** Notes: `protect.ts`'s 6-character minimum password is a deliberate policy floor, not a defect; `a11y.ts`'s inherited-`/Tabs` case is already on record (hunters1 M38 / data.md ML17); `redact-text.ts`'s `/ActualText`-by-reference case is T18's drop, which stands (see below); `photo-meta.ts`'s `stripJpegMeta`/`cleanPicture` segment handling holds, including the EOI truncation and the minimal-EXIF rebuild for orientation.

## Drop re-check (t1–t36 "checked and dropped" sections, second pair of eyes)

- **T35/T36's drop re-checks stand; nothing overturned this sweep.** In particular: T36's direct-OCG identity argument (a direct dict in `/OFF` cannot hide content — no leak) stands; T36's direct struct-element `/Alt` thin drop stands (no writer evidence); T35-2's reasoning overturn of T28/T29 stands and is now extended only by T37-1's different function, not by a further `secureClean` container.
- **T18's redaction `/ActualText`-by-reference drop — stands.** `redact-text.ts`'s `wordsIn` handles only inline `(…)` / `<…>` strings in the property list; an `/ActualText` held by reference would survive the letter-level redaction. No new evidence this sweep that any writer emits it that way, and the raster fallback still covers the page.
- **T20's XLM-macro drop — stands** (AutomationSecurity=3 on the Excel path). **T24's RTF BOM/uppercase drop — stands** (no Word grounding). **T22's `.rels` leading-control-char / `./`-prefix / above-root-target / XXE drops — stand.** **T28-2 dupe (hunters7 H2-3) — stands as resolved by T35.**
- **T33/T34/T35's PDF/A dict-key exhaustion claim — stands.** No new bar found this sweep; the new findings here are save-path and export-path gaps, not `pdfaProblems` bars.

## Other files read end-to-end with no finding

- `src/rebuild/ooxml.ts` (the `x()` escaper covers `&<>\"` and strips XML-1.0-illegal characters; `imageSize` JPEG segment walk holds), `src/rebuild/join.ts` (heading-row dedup, `goesOn` width checks hold), `src/rebuild/run.ts` (mode/form flow, `tablesToExcel` CSV path — the `csvCell` guard gap is H3-15, already filed)
- `src/tools/convert/pdf-to-markdown.ts` (except T37-3; the empty-output guard holds), `src/tools/convert/html-to-pdf.ts` (delegation to `office-to-pdf`), `src/tools/convert/dark-copy.ts` (delegation to `pages-tools.darkCopy`, T36-2's flatten leg)
- `src/core/pages-tools.ts` (full — except T36-2; `darkCopy`'s MediaBox-sized paper/difference rects cover the visible area as a superset, `bakeAnnotations` keeps links/popups/widgets, `addToc`/`cropTo`/`stamp`/`fillForm` hold)
- `src/secure/find-elsewhere.ts` (full — H2-7's elsewhere gaps already filed in this round; `everyDict` descends into direct dicts, `eachPlace` visits bookmark titles, comments, fields, file names, XMP and inline alt text)
- `src/inspect/size.ts` (full — except T37-1's counting side; the `specs` traversal, thumbnail/mask accounting, earlier-saves scan and estimate scaling hold)

## Areas covered this sweep

- All landed round-3 tables re-read (h1–h9, t1–t36, gate-round3.md) plus the prior-round exclusion set.
- `secureClean` indirect-only enumeration, third layer past T35-2/T36-1: every remaining container dispositioned (fields named in T35-2's note, page dicts, threads, name tree, catalog keys) — no new container; the one new cleaner-adjacent gap is in a different tool (`size.ts` attach fix, T37-1, verified in node).
- `flatten()` caller coverage re-enumerated: exactly the 5 sites T36 lists (no new caller); `collectGarbage` callers unchanged (`ops.ts`/`pdfa.ts` still the filed exceptions).
- Rebuild end to end — the one area with zero prior-round mentions at the tool level (`pdf-to-word`/`pdf-to-ppt` delegating to `src/rebuild/*`): link carriage (T37-2, T37-3), table finding, docx/pptx/xlsx writers, Markdown writer, OOXML escaper/zipper — 2 findings, both silent link loss.
- Extract-pictures end to end: predictor handling (T37-4, verified in node against pdf-lib's actual decode behaviour) and filter-array matching (T37-5, verified in node).
- Signing boundary (`sign-pdf.ts`, `certs.ts`, `sig-words.ts`) and password tools (`protect.ts`, `unlock.ts`) re-read: no High-or-above gap; the closest calls (multi-signer CMS, ICC chunk completeness) are thin and dropped with reasons.
- High-or-above sweep: **no High found** — the strongest items are T37-1 (a removal that does not remove, ML) and T37-4 (silently wrong exported pixels, ML). No Critical found.

## Count

- Critical: 0
- High: 0
- Medium: 0
- Medium-Low: 3 (T37-1, T37-2, T37-4)
- Low: 2 (T37-3, T37-5)
- **Total new: 5**
