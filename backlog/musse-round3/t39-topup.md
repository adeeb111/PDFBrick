# T39 top-up — PDFBrick 1.1 round-3 bug hunt

Hunter T39. Read-only; nothing pushed, fixed, or filed. Repo `~/workspace/pdfbrick-review/repo`, detached at dev-1.1 @ `26b671a4e6aef31578a428f130ca049a0b50cbf1` (verified with `git rev-parse HEAD` before starting). No live runs (no node_modules in the clone, no Windows box); node verification below runs the exact function logic copied from the source against pdf-lib 1.17.1 (in `/tmp/t33check/node_modules`).

**Result: 5 new findings — 0 C, 0 H, 0 M, 1 ML, 4 L.**

Re-read all landed round-3 tables in full (h1–h9, t1–t38, gate-round3.md) plus the prior-round exclusion set. The new ground this sweep is one layer past T38 in three directions: the format readers nobody had swept end to end (DXF, PSD, DICOM, EXIF, CBZ, RAW, MD5, the agent's word list), the rebuild picture fast path next to T38-3, and the Size signed-file warning next to hunters6 #15 — plus the requested re-verification of all `decodePDFRawStream` sites and of the "checked and dropped" ledgers.

## Findings

### T39-1 — [ML] DXF: a partial ELLIPSE whose end parameter is smaller than its start draws the complement arc — VERIFIED IN NODE

**Files:** `src/formats/dxf.ts` ELLIPSE branch (the `case 'ELLIPSE'` block) vs `arcPts` (ARC/CIRCLE, same file)

**Mechanism:** DXF ELLIPSE group 41/42 are the start/end parameters in radians, and an arc that crosses 0° is written start > end (e.g. start 300°, end 60° — a 120° sweep through 0°). The ARC case handles exactly this: `arcPts` does `if (a1 <= a0) a1 += 360` before stepping. The ELLIPSE case does not: it steps `a = a0 + ((a1 - a0) * k) / n` straight from a0 down to a1, so it draws the arc clockwise from 300° to 60° — the 240° complement, through 180°, and never touches the 120° the file describes. The shape comes out as the wrong three-quarters of an ellipse: the intended arc is missing and the opposite side is drawn instead. A full ellipse (0 to 2π) is unaffected, which is why this survives casual testing — only partial ellipses crossing 0° trigger it, and they are ordinary in CAD output (an elliptical arch, a rounded slot).

**Verification** (`/tmp/t39check/verify-dxf-ellipse.cjs`, the exact ELLIPSE loop and the exact `arcPts` copied from source): start 300°, end 60°, R=100, ratio 0.5. The ELLIPSE points span param angles 60°–300° with the midpoint at 180° — the complement side is drawn and angle ~0° (the true arc) is never reached. `arcPts` on the same angles spans 0°–354° and never touches 180° — the correct 120° sweep. Full-ellipse control (0 to 2π) closes exactly.

**Distinct from:** nothing in any round touches `readDxf`'s ellipse handling; the ARC wraparound fix in the same file is the control that shows the ELLIPSE branch was simply missed. Not T38's predictor work (different file, different data).

**Severity — ML, not L:** the drawing is visibly wrong (a majority of the ellipse on the wrong side), not a cosmetic rounding; it stays ML because the trigger is partial ellipses crossing 0° only, and the rest of the drawing is unaffected.

### T39-2 — [L] PSD: a PackBits row that unpacks short is silently accepted as black pixels instead of "damaged" — VERIFIED IN NODE

**Files:** `src/formats/psd.ts` (`comp === 1` branch, the row loop)

**Mechanism:** the PackBits row loop checks overflow only: `if (o + (n >= 0 ? n + 1 : 1 - n) > (y + 1) * w * bpc) throw new Error('the picture data is damaged')`. It never checks that the row actually filled: a row whose packed data runs out (`at` reaches `end`) with `o` still short of the row's end exits the `while (at < end)` loop silently, and the remaining pixels stay at their initialised 0 — black. So a corrupt or truncated PackBits stream renders as a picture with black bands/blocks instead of the error the neighbouring code promises: the uncompressed path in the same function throws "the file is cut short inside its picture", and the file's own comment says "a file cut short inside the picture is damage, not black rows". The PackBits path violates that stated principle in the underflow direction (the overflow direction is guarded).

**Verification** (`/tmp/t39check/verify-psd-packbits.cjs`, the exact row loop copied from source): a 2×2 single-channel image whose second row supplies one literal byte where two are needed unpacks with no error and row 1 = `[204, 0]` — the second pixel silently black.

**Distinct from:** nothing in any round touches `readPsd`'s PackBits path. Not the file-length check in the same branch (`end > b.length` throws) — that catches a row cut short by the end of the *file*; this is a row cut short inside its own declared packed length.

**Severity — L:** the trigger is a corrupt/truncated PSD (well-formed files always fill their rows); the damage is confined to the displayed picture, and the picture is shown rather than refused.

### T39-3 — [L] Rebuild takes a colour-keyed (`/Mask`) or Decode-inverted JPEG as raw bytes, so the cut-out / inversion is lost in the Word/PowerPoint — CHECKED IN CODE

**Files:** `src/rebuild/extract.ts:391` (the JPEG fast path in `extract()`)

**Mechanism:** the fast path takes a JPEG's bytes as they are — `if (upright && im.filter === 'DCTDecode' && obj instanceof PDFRawStream && !obj.dict.get(PDFName.of('SMask'))) jpg = obj.contents` — and the comment just above it shows the author knew masks matter ("a JPEG with a transparency mask would come out with a black box: use the rendered look instead"). It checks `/SMask` only. Two sibling keys in the same dict are never read: `/Mask`, the explicit colour-key mask (pixels whose samples fall inside the keyed ranges are transparent), and `/Decode`, which remaps sample values (a JPEG with `/Decode [1 0 1 0 1 0]` is stored inverted). The rendered path would apply both; the raw bytes carry neither — Word/PowerPoint have no notion of a PDF `/Mask` or `/Decode`, so the rebuilt document shows the cut-out logo as a solid rectangle and the inverted picture un-inverted. Both keys are part of the image dict the code already holds (`obj.dict`), and the sibling gate in `shrinkable.ts:8` shows the codebase knows both matter — Compress refuses images carrying either precisely because re-encoding them raw would be wrong.

**Distinct from:** T38-5 (the same two keys ignored on the *generic* path in `extract-images.ts:38-46` — a different file, a different tool, a different code path: a fix to the extractor's RGBA loop does not touch this fast path, and vice versa). Not T38-3 (the `/SMask` half of this same fast-path family — the check T38-3's fix would add is for `/SMask`, which this line already has; `/Mask` and `/Decode` are the two keys the SMask check does not cover). Not T37-2 (links in rebuild, not pictures).

**Severity — L:** silently wrong picture in the rebuilt output, but both triggers are narrow (`/Mask` on a JPEG and inverted `/Decode` on a JPEG are uncommon spellings; the common JPEG-with-soft-mask case is already routed through the renderer).

### T39-4 — [L] Size's signed-file warning only scans the last 8 MB for `/ByteRange`, so a signature added in an earlier update with 8 MB+ appended after it shows no warning — CHECKED IN CODE

**Files:** `src/workspaces/size.ts:47` (`signed`)

**Mechanism:** the warning that "any of these changes breaks its signature" is computed from a raw-bytes scan of the last 8 MB only: `/\/ByteRange\s*\[/.test(new TextDecoder('latin1').decode(rev.bytes.subarray(Math.max(0, rev.bytes.length - (8 << 20)))))`. A signature dictionary lives in the incremental update that added the signature; every later edit appends further updates after it. On a file signed and then edited further — pages added, a large attachment attached, annotations saved — with more than 8 MB appended after the signing update, the `/ByteRange` text sits before the scanned window, `signed` is false, no warning shows, and any Size fix (Shrink pictures, tidy, thumbs, attach) re-saves the file and breaks the signature with no disclosure. The codebase has the correct check one file over: `src/inspect/doc-tests.ts:174` `isSigned()` reads the signature fields from the parsed document model (with a full-file `has(bytes, '/ByteRange')` fallback, no window).

**Distinct from:** hunters6/ai-mcp.md #15 (ML) — the *other* blind spot in this same warning: a signature dictionary packed in an object stream is Flate-compressed, so `/ByteRange` never appears as plain text at all. Different mechanism (scan window vs compression): extending the window to the whole file fixes this item and not #15; making the scan decompression-aware fixes #15 and not this one. The two are independent holes in the same one-line check.

**Severity — L:** the warning is disclosure, not the fix itself — every Size fix breaks signatures by construction, and the miss needs a signed file with 8 MB+ appended after signing; the common case (signature in the last update) is caught.

### T39-5 — [L] Structure scan silently misreads xref streams with a TIFF predictor (`/Predictor 2`) — the one predictor value `unPng` never handles — CHECKED IN CODE

**Files:** `src/inspect/structure-scan.ts:36` (`xrefStream`)

**Mechanism:** `xrefStream` undoes predictors only for PNG predictors: `const pred = +(/\/Predictor\s+(\d+)/.exec(dict)?.[1] ?? 1); if (pred >= 10) data = unPng(...)`. A `/Predictor 2` (TIFF horizontal differencing — a legal Flate predictor for any stream, including xref streams) falls through with the predictor bytes still in place, and the entry numbers are then read from delta-encoded bytes as if they were plain: the free/used map, and with it the "deleted objects", "changed objects" and "earlier saves" the Structure view reports, are wrong for that file. The code's own sibling helper (`src/inspect/stream.ts:14-19` `predicted()`) treats any predictor > 1 as predicted, and `decodeCapped` refuses to hand predicted bytes out as plain — this is the one decoder that neither undoes nor refuses the TIFF case; it silently misreads it.

**Distinct from:** T37-4/T38-1/T38-2 (predictor misreads in the *image* pixel paths — different files, different decoders, different consequences). Not T38's `decodeCapped` note (that function flags predicted bytes; this one does not).

**Severity — L:** wrong Structure report only (no file is changed, nothing is lost); the trigger is rare — no producer could be named that writes TIFF-predictor xref streams (Ghostscript, qpdf, iText and Acrobat write them predictor-less or PNG-predicted) — so this is filed as the one unhandled value in an otherwise careful decoder, not as a live user-facing defect.

## Checked and dropped (this sweep)

- **Compress re-encoding CalRGB/CalGray as DeviceRGB — checked, NOT a finding (my own first read was wrong; node proves it).** `colorComponents` (`src/core/shrinkable.ts`) does map the bare names `/CalRGB` → 3 and `/CalGray` → 1, and a bare-name image would be re-encoded as DeviceRGB with no conversion. But a real CalRGB/CalGray colour space is *always* an array — `[/CalRGB << /WhitePoint … /Gamma … /Matrix … >>]` — the calibration dict has nowhere else to live, and the spec requires the array form. The bare-name branch can only fire for a malformed file, where treating samples as sRGB is as good a fallback as any. Verified in node (`/tmp/t39check/verify-calrgb-gate.cjs`, the exact `colorComponents` + `shrinkable` copied from source, hand-built dicts): array-form CalRGB → null, array-form CalGray → null, bare-name `/CalRGB` → admitted, DeviceRGB control → admitted. T18-7 (ICCBased, the array form that *does* occur) stands untouched; T38-4's note that shrinkable "already maps both" is about the same bare-name branches and does not change its substance (extract still skips real CalRGB).
- **MD5 implementation — verified correct, no finding.** The hand-rolled MD5 in `src/inspect/hash.ts` was run against node crypto on eight inputs including the 55/56/57/64-byte padding boundaries (`/tmp/t39check/md5-plain.cjs`): all match.
- **ODF text-document formulas (`text:formula` on `text:expression` / `text:variable-set` / `text:sequence`) — element names are real, trigger NOT established, not filed.** The elements exist (ODF 1.3 part 3, ch. 7–8; confirmed by search), and `cleanLinks` never touches them, so they survive exactly as T19-2's `table:formula` does. But the fetch does not follow: LibreOffice Writer fields are updated on F9/manual, and on print/export only Author/Sender/Chapter/Date/Time/References/Last-printed update — formula/variable fields are not among them (LibreOffice Help, Writer ▸ General ▸ Update); and Writer's formula evaluator is the small-group evaluator, which does not implement a fetching function such as WEBSERVICE. Same standard as T23's pivot-`calculatedItem` drop — not filed without an established evaluation on open.
- **Predictor-encoded streams evading `secureClean` — checked, no evasion.** The scripts branch (`src/secure/clean.ts:283-360`) works purely at dict level: it deletes `/A`, `/AA`, `/JS`, `/OpenAction`, the `JavaScript` name tree, XFA and `/OnInstantiate` by key, and orphans the stream objects for `collectGarbage`. A predictor-encoded JavaScript stream is deleted along with its action dict regardless of how its bytes are packed — there is no stream-content scan for the predictor to defeat.
- **`decodePDFRawStream` re-verification — all 13 sites re-enumerated, no new finding.** Call sites in `src/`: `pdf-lib-limits.ts:33` (a synthetic probe stream, not file data), `content.ts:54` (`readStream`, content streams), `draw/pdf.ts:37,48` (JSON draw data PDFBrick itself writes, plain Flate), `inspect/stream.ts:25,28` (`decodeWhole`/`decodeCapped` — predicted streams are flagged/refused, the in-repo correct handling), `project/manifest.ts:305` (embedded files) and `:383` (PDFBrick-written brick JSON), `secure/clean.ts:413,430,449` (hidden-text cleaning, content streams), `secure/redact-text.ts:20` (`streamBytes`, content streams), `text/glyph-map.ts:28` (ToUnicode CMaps), `tools/optimize/extract-images.ts:38,44` (T37-4/T38-2), `tools/optimize/compress.ts:41` (T38-1). The three image sites were the only real predictor exposure: content streams, ToUnicode CMaps and embedded-file streams carry no predictor in practice (no producer writes one; the encoding is chosen by the writer, and writers use plain Flate there), and PDFBrick's own JSON streams are written without one. `find-elsewhere.ts` and `redact.ts:215` use `decodeWhole`, which inherits the same content-stream-only exposure.
- **CBZ, EXIF, RAW, DICOM, agent words, SmartArt, PPTX timing — read end to end, no finding.** CBZ size/count guards hold (non-page entries are filtered before unpacking, so a zip bomb of non-pages never unpacks; duplicate exact names collapse in fflate, rare and unestablished as a loss). EXIF segment walk, TIFF IFD recursion (depth 3, 200-entry cap), GPS rational handling and the PNG `eXIf` chunk walk hold. RAW `jpegEnd` handles fill bytes, stuffed bytes and restart markers. DICOM explicit/implicit VR, undefined-length sequences and the 100,000-tag cap hold; 12-bit-signed sign extension and preamble-less files are guessing-grade and not filed. `agent/words.ts` plural/stemming/correction rules hold on re-read. SmartArt `find`/`paras`/`put` fail closed on line breaks/fields and on word mismatches. PPTX timing preset IDs (1/2/10/53) and fly subtypes round-trip identically between `timingXml` and `pptx-io.ts:776`; the explicit child nodes carry the animation in any case.
- **Size panel otherwise — no further finding.** `inspect/size.ts` reachability walk, mask/thumbnail accounting, earlier-saves arithmetic and the parts-reconciliation hold; `workspaces/size.ts` fix wiring (shrink/tidy/thumbs/attach) matches the report, and the attach fix's remaining AF gap is T37-1, already filed.

## Drop re-check

Re-read the "checked and dropped" sections of t1–t38. **Stand as recorded, no overturn:** T19's ODF DDE drop (DDE updates are governed by the LibreOffice link-update setting, which the throwaway profile sets to "never"); T23's pivot-`calculatedItem` drop (same unestablished-evaluation standard applied above to ODF text formulas); T20's XLM-macro, PowerPoint linked-media type-16 and `offlineHtml` `<template>` drops; T22's `.rels` leading-control-char / `./`-prefixed part-name / above-root-relative-target drops; T18's redaction `/ActualText`-by-reference and tiling-pattern-text drops; T17's PDF/A sweep notes; T10/T12/T13's sign-pdf exotic-path drops (no new evidence); T38's drops (FreeText-appearance text in Rebuild still unestablished either way; `when.ts`/`commands.ts`/`structure-tree.ts` reads stand). T18's single-element filter-array drop stays retired (T38, outcome filed as T37-5). T19-1's `<tableFormula>` correction stays as T23-1 filed it (`calculatedColumnFormula`/`totalsRowFormula` verified again against the real table-part schema this sweep).

## Other files read end-to-end with no finding

- `src/formats/dxf.ts` (except T39-1), `src/formats/psd.ts` (except T39-2), `src/formats/dicom.ts`, `src/formats/exif.ts`, `src/formats/cbz.ts`, `src/formats/raw.ts`, `src/inspect/hash.ts`, `src/inspect/size.ts`, `src/workspaces/size.ts` (except T39-4), `src/inspect/structure-scan.ts` (except T39-5), `src/inspect/doc-tests.ts` (`isSigned` only), `src/agent/words.ts`, `src/office/smartart.ts`, `src/office/pptx-timing.ts` (plus `src/office/pptx-io.ts:755-800` for the round-trip), `src/tools/edit/watermark.ts`, `src/tools/edit/flatten-forms.ts`, `src/tools/edit/auto-crop.ts`, `src/tools/protect/check-signatures.ts`, `src/tools/optimize/compress.ts`, `src/core/shrinkable.ts`, `src/tools/optimize/extract-images.ts`, `src/secure/clean.ts:280-470`, `src/core/content.ts`, `src/secure/redact-text.ts`, `src/text/glyph-map.ts`, `src/project/manifest.ts:280-400`, `src/draw/pdf.ts:20-60`, `src/rebuild/extract.ts` (except T39-3).

## Areas covered this sweep

- All landed round-3 tables re-read (h1–h9, t1–t38, gate-round3.md) plus the prior-round exclusion set (including hunters6/ai-mcp.md #15, whose Size-warning blind spot T39-4 is distinct from).
- Pixel paths, next layer past T38: every `decodePDFRawStream` site re-enumerated (13 sites, 11 files) and dispositioned; the CalRGB compress hypothesis tested in node and disproved (array form never admitted); rebuild's picture fast path checked against `/SMask`, `/Mask` and `/Decode` (T39-3).
- Optimize/compress paths: `compress.ts`, `shrinkable.ts`, Size "Shrink pictures" fix and estimate, `inspect/size.ts` accounting, `workspaces/size.ts` fixes and the signed-file warning (T39-4).
- Rebuild/extract paths: `rebuild/extract.ts` end to end (picture fast path, link attachment, table finding, Indic repair) — one new item (T39-3).
- Format readers nobody had swept end to end: DXF (T39-1), PSD (T39-2), DICOM, EXIF, CBZ, RAW, MD5, `agent/words.ts`, SmartArt, PPTX timing.
- Sanitizer element names/content types re-verified against the real formats: ODF `text:formula` elements are real but their evaluation-on-open trigger is not established (dropped, grounded in LibreOffice's own field-update documentation); T23-1's table-part element names re-confirmed.
- High-or-above sweep: **no High found** — the strongest item is T39-1 (visibly wrong drawing, ML). No Critical found.

## Count

- Critical: 0
- High: 0
- Medium: 0
- Medium-Low: 1 (T39-1)
- Low: 4 (T39-2, T39-3, T39-4, T39-5)
- **Total new: 5**
