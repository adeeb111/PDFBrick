# T30 top-up — PDFBrick 1.1 round-3 bug hunt

Hunter T30. Read-only; nothing pushed, fixed, or filed. Repo `~/workspace/pdfbrick-review/repo`, detached at dev-1.1 @ `26b671a4e6aef31578a428f130ca049a0b50cbf1` (verified with `git rev-parse HEAD` before starting). No live runs (no node_modules in the clone, no Windows box); node verification below runs the exact function logic copied from the source, and reader/spec behaviour is grounded by web search where stated. Read-only; nothing pushed, fixed, or filed.

**Result: 3 new findings — 0 C, 0 H, 0 M, 3 ML, 0 L.**

Re-read all 39 landed round-3 tables in full (h1–h9, t1–t29, gate-round3.md) plus the prior-round exclusion set, and re-read in full `src/tools/convert/office-to-pdf.ts`, `src-tauri/src/office.rs`, `src/secure/clean.ts`, `src/bricks/builders.ts:206-345`, `src/tools/convert/pdfa.ts`, `src/bricks/workbook.ts`, and `src/secure/find-elsewhere.ts` (`inAttached`/`attachedText`).

## Findings

### T30-1 — [ML] RTF `\bin` binary data with more `{` than `}` makes `offlineRtf` delete the rest of the document — the brace counter over-counts in the opposite direction from T23-3 — VERIFIED IN NODE

**Files:** `src/tools/convert/office-to-pdf.ts:120-130` (`close()`), `:139-149` (object branch), `:138` (fldinst/template branch)

**Mechanism:** `close()` counts braces literally and knows nothing about `\binN` — the RTF control word after which the next N bytes are binary data, not RTF. T23-3 filed the under-count direction (a `}` byte in binary data ends the count early, so a linked object survives). The over-count direction is the mirror image and was never tested: a `{` byte in binary data raises the depth, and the group's own closers no longer bring it back to zero, so `close()` keeps scanning past the end of the group until it finds enough extra `}`s in the following document — deleting everything in between:

```ts
const close = (at: number) => {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') { i++; continue; }   // skips 'b' of \bin only; the N binary bytes are counted as RTF
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i + 1;
  }
  return text.length;
};
```

- **Object leg (whole-document loss):** `{\object\objautlink{\*\objclass Excel.Sheet}{\*\objdata\bin3{ab}{\result shown text}}KEEP-ME trailing text}` — the binary payload is `{ab` (net +1 open brace). `close()` on the object group never returns to zero inside the group; it runs through the result group, the object closer, and the `KEEP-ME` text, returning only at the RTF root's closing brace. The main loop then sets `i = end` past everything, so the output is `{\rtf1\ansi{\result shown text}` — the shown result survives, but **every word after the object is silently gone from the converted PDF**. Binary object data is arbitrary bytes; a net `{` surplus is the common case for random binary (roughly half of all payloads end positive, and any positive surplus eats exactly that many following closers).
- **Field leg (result loss):** `{\field{\*\fldinst {INCLUDEPICTURE "http://x/y.png" \bin2{a\d}{\fldrslt pic}}AFTER-TEXT}` — the binary payload is `{a` (net +1). `close()` on the fldinst group over-runs into the `{\fldrslt pic}` group and only returns at the field group's closer, so the output is `{\rtf1\ansi{\fieldAFTER-TEXT}` — the field's instruction is stripped as intended, but **its shown result ("pic") is deleted with it**, while the text after the field survives. Same counter, smaller blast radius.

**Verification** (`/tmp/t30check/rtf2.js`, the exact `offlineRtf` logic): the object form with `\bin3{ab` deletes `KEEP-ME trailing text` (output ends at the result group); the balanced control (`\bin4{ab}`, net 0) keeps `KEEP-ME`; the fldinst form deletes the `pic` result while `AFTER-TEXT` survives. A first run with a malformed test string (an extra `}` after the binary payload, supplying the missing closer) passed cleanly — the corrected, exactly-balanced strings are what fail, and the difference between the two runs is itself the proof that the counter, not the input, decides the outcome.

**Severity — ML, not M:** the loss is silent and the output is handed on as the converted document, but the trigger needs a `\bin` payload with a brace surplus inside a group the sanitizer strips — a linked object or a field instruction — so an ordinary benign document without linked objects or `\bin` data is unaffected. No fetch results (the stripped groups stay stripped); this is pure data loss in the sanitizer.

**Distinct from:** T23-3 — that is the *under-count* direction (`}` in binary ends the count early, the linked object *survives* — a security bypass). This is the *over-count* direction (`{` in binary extends the count, trailing content is *deleted* — data loss). A fix written against T23-3 as filed (make the brace counters understand `\bin`) would fix both, but the filed finding names only the survival outcome; no prior table mentions deletion, and T23-3's own verification never ran a net-positive payload. Also distinct from T29-1 (the main loop's escape skip eating a group opener — a different line, `:135`, and a different outcome: a group surviving whole). The sibling counter `closeIn()` (`:157-165`, used for the object's result slice) has the same blind spot — a `\bin` surplus inside a result group would extend the result slice past the group's end — noted here, same fix, not counted separately.

### T30-2 — [ML] `pdfaProblems` misses the PDF/A-2b annotation-flag bar — annotations without the Print flag, or with Hidden/Invisible/NoView set, get a clean "PDFA" name and claim — CHECKED IN CODE + GROUNDED

**File:** `src/tools/convert/pdfa.ts:31-63` (`pdfaProblems`), `makePdfa` `:100-128`, `run` `:65-77`

**Mechanism:** `pdfaProblems` checks exactly three things: encryption (`:32`), unembedded fonts (`:34-52`), and JavaScript (`:53`). It never looks at any annotation's `/F` flag word. ISO 19005-2 §6.3.3 requires every annotation to have the Print flag (bit 3, value 4) set and the Hidden, Invisible, NoView and ToggleNoView flags unset — the HexaPDF PDF/A reference lists it verbatim ("All annotations must have the print flag set and the hidden/invisible/toggle_no_view/no_view flags unset"), DevExpress's PDF/A validator reports it as `AnnotationFlagInvalid` ("the Print flag is not set, or Invisible, Hidden, NoView, or ToggleNoView flags are set"), and PDF/A-2b writers set `/F 4` on every annotation for exactly this reason. The same clause also requires text annotations to carry the NoZoom/NoRotate flags. A comment or highlight with `/F 0` (or with NoView set — a screen-only annotation), or a sticky note with no `/F` key at all, is a veraPDF failure — and `makePdfa` stamps the `pdfaid:part 2` / `conformance B` XMP over it anyway and `run` names the download `<name>-PDFA.pdf` with the report "The copy is saved." whenever `problems` is empty.

**Distinct from:** T29-3 (annotations without *appearance streams* and `/NeedAppearances` — a different clause of the same §6.3.3/§6.4.1, a different check: presence of `/AP` vs value of `/F`; a fix adding an `/AP` check would not read `/F` at all) and T15-5/T16-6 (LZW/XFA/embedded files — different bars in the same function). Same severity (ML) and same family: a missing "Needs attention" row on a file the tool names as PDF/A.

### T30-3 — [ML] `pdfaProblems` misses two more PDF/A-2b bars in the same function: prohibited annotation subtypes (3D/Sound/Screen/Movie/RichMedia) and forbidden actions beyond JavaScript (Launch, ResetForm, ImportData, Hide, Rendition, GoTo3DView, Sound/Movie, and any `/AA`) — CHECKED IN CODE + GROUNDED

**File:** `src/tools/convert/pdfa.ts:31-63` (`pdfaProblems`), `makePdfa` `:100-128`

**Mechanism:** the only action the check recognises is JavaScript (`o.get(S) === '/JavaScript' || o.get('JS')`, `:53`). ISO 19005-2 §6.3/§6.5 forbids considerably more, and none of it is looked at:

- **Prohibited annotation subtypes:** "The 3D, Sound, Screen, and Movie annotations may not be used" (HexaPDF's PDF/A list); a converter's PDF/A pass "removes the 3D, Sound, Screen, Movie and RichMedia annotations" (Meziantou). A PDF carrying a `/Sound` or `/Movie` annotation — or a `/RichMedia` one — sails through `pdfaProblems` with no row, and `makePdfa` stamps it PDF/A-2b. (A `/FileAttachment` annotation is *not* in this list for PDF/A-2 — it is the embedded-file bar, already T16-6.)
- **Forbidden actions:** "the Launch, Sound, Movie, ResetForm, ImportData, Hide, SetOCGState, Rendition, Trans, GoTo3DView and JavaScript actions may not be used" (HexaPDF); "the save refuses a document that has actions that the level does not allow: Launch, Sound, Movie, ResetForm, ImportData, Hide, Rendition, Trans; SetOCGState and GoTo3DView" (Meziantou). Of that list `pdfaProblems` catches exactly one (JavaScript). A `/Launch` action on a link, a `/ResetForm` on a button, or a `/Rendition` media action all pass as clean — and the check never looks at `/AA` additional actions at all, which PDF/A-2 also refuses on the document, pages and fields. Note the asymmetry with the app's own cleaner: `secureClean`'s `RISKY` set (`src/secure/clean.ts:199`) already names `/Launch`, `/GoToE`, `/GoToR`, `/Movie`, `/Sound`, `/RichMediaExecute` and `/Rendition` as the actions to remove — the PDF/A tool that writes the archival claim checks a strict subset of what the app's own Secure Export already knows is dangerous.

**Distinct from:** T29-3 (`/AP` + `/NeedAppearances` — appearance/interactive-form bars, not action/subtype bars), T15-5 (LZW + XFA), T16-6 (embedded files). A fix for any of those adds no subtype or action check. Same severity (ML) and same family.

## Checked and dropped (this sweep)

- **PDF/A ToUnicode — dropped, NOT a 2b bar (checked against the spec's conformance levels).** A ToUnicode CMap for every font is required by levels U and A only ("Includes ToUnicode CMaps for all text (required by levels U and A)"; "Text cannot be mapped to Unicode — this applies to levels u and a"). The tool claims 2b, so an embedded font without ToUnicode passes veraPDF 2b. Not filed.
- **PDF/A DeviceRGB without an OutputIntent — dropped, the tool cures it.** `makePdfa` adds an sRGB OutputIntent with the embedded ICC profile (`pdfa.ts:105-108`) before `pdfaProblems` runs, so the veraPDF 6.2.4.3 device-colour failure does not apply to the stamped output. Not filed.
- **PDF/A transparency / OCGs / Type 3 fonts — drops stand (T17).** Transparency and OCGs are permitted in PDF/A-2b; Type 3 fonts are correctly not flagged. Re-checked, no new bar.
- **PDF/A XMP/Info mismatch, PDF version — dropped.** `makePdfa` writes the same title/dates in Info and XMP (`:110-122`) and pdf-lib saves a 1.7 header; no mismatch to flag.
- **RTF `\bin` before `{` variants beyond T29-1 — no new placement.** `{\bin…` after the opener (head reads "bin", the group is kept, and the `\{` that follows is an escaped brace in Word too, not a group opener); `\bin0` (zero bytes, the `{` is read normally); `\'7b` (a character, not a group delimiter in RTF); `\\{` (escaped backslash, then a real group opener — scanner and Word agree). All checked in node against the exact logic; none hides a group.
- **RTF `head()` spellings — hold.** `{\* \fldinst`, `{\ \fldinst`, `{\fldinst` (no `\*`) all match the head regex; a fldinst group nested inside a `{\field…}` group is still seen (the main loop descends into kept groups). No evasion.
- **`.rels` prefixed attributes (`rel:Target`) — dropped, Office agrees with the scanner.** A namespace-prefixed attribute is a different attribute in XML; OPC readers look for the unqualified `Target`, so the relationship has no target for Office either. Same standard as T25's prefixed-attribute drop.
- **`.rels` tab/newline inside `TargetMode="External"` — dropped.** A literal tab inside an attribute value normalises to a space, so the parsed value is `Exter nal`, which Office does not read as External either. Same family as T22's tab-inside-scheme drop.
- **`offlineBook` shared-formula `si` spellings, `_xlfn.` prefixes, FILTERXML — drops stand (T28/T29).** `FETCHES` (`src/bricks/workbook.ts:5`) already covers `RTD`, `DDE`, `WEBSERVICE`, `IMAGE`, `CUBE*`, `STOCKHISTORY` and the `IMPORT*` family; `_xlfn.`-prefixed names still match via `\b`; FILTERXML takes XML text and does not fetch (T29).
- **XLM macro formulas (`CALL`/`EXEC`) in `offlineBook` — drop stands (T20).** Not in `FETCHES`, but Excel opens with `AutomationSecurity 3` (ForceDisable, `office.rs:113-114`) and LibreOffice with macros disabled, so they do not run during conversion. No new evidence.
- **PPT_UNLINK placeholder-group shape — dropped, not constructible.** A placeholder's `ContainedType` cannot be a group (6) through the UI, so the `$L` function's group check failing on a placeholder-typed shape has no trigger. The nested-group hole itself is T28-2.
- **PPT linked media (type 16, video/audio) — drop stands (T20).** No new evidence that PowerPoint re-reads a linked media file during `SaveAs` PDF export (it draws the poster frame); same unestablished-reader standard as T20's drop.
- **Redaction attached-file check — holds, no new gap.** `inAttached` (`src/secure/find-elsewhere.ts:192-212`) reports a directly attached PDF as "Not checked: open it and look for the words" (`attachedText` returns `unread` for `%PDF-` bytes, `:187`) — disclosed, not silent. The silently-skipped case (a PDF inside an attached Office file) is H2-8, already on record. A PDF inside a *plain zip* attachment is reported unread (`:175`, `office=false`), so that spelling is covered.
- **Combine brick hidden text / metadata / layers — dropped, not promised.** The brick's own comment (`builders.ts:230`) promises only that "what runs by itself (scripts, programs to start, old thumbnails) is not passed on", and `layers:false` keeps `OCProperties` intact so hidden layers stay hidden. The attachment half of the same call is T29-2; hidden text and page-level metadata are outside the stated promise, unlike the H4-1 payload class.
- **Workflow `secure` step options — user choice, not a finding.** `steps.ts:74` starts from `CLEAN_DEFAULTS` and only applies the step's own toggles, each labelled in the UI (`:73`); a user turning a toggle off is choosing it, unlike the Combine brick's hard-coded scripts-only call (T29-2).
- **`secureClean` scripts branch, `/GoTo3DView` — T29's note stands.** Still in `MEDIA_ACTIONS` but not `RISKY`; the 3D model's own script (`/OnInstantiate`) is deleted by the scripts branch, so the surviving action alone does nothing.

## Drop re-check

Re-read the "checked and dropped" sections of t1–t29 (and the t19–t29 drop-re-check ledgers). **One refinement and no overturns:**

- **T23-3's brace-counting finding — refined, not overturned.** T23-3 filed the under-count direction only (binary `}` ends the count early, linked object survives). T30-1 is the over-count direction of the same counter (binary `{` extends the count, trailing content is deleted). The two outcomes are opposite — a fix that makes the counters understand `\bin` closes both, but as filed T23-3 names only the survival outcome and its verification never ran a net-positive payload. T29-1's main-loop finding is a third, distinct line in the same scanner.
- **T17's PDF/A sweep — extended, not overturned.** T17 dropped ToUnicode, transparency, OCGs, `/Lang`/structure as non-2b bars; all four drops stand (ToUnicode re-grounded above against the U/A-only requirement). T30-2/T30-3 add bars T17 never examined (annotation flags, prohibited subtypes, forbidden actions beyond JavaScript).
- The rest stand as recorded, including: T29's `/ >` slave negative, `.rels`/ODF case spellings, NotesMaster, binary-`.ppt` chart links, binary-`.doc` fields/QueryTable, `.rels` tab-inside-scheme; T28's `offlineBook` `si`-spelling, `.rels` attribute-spelling, `cleanLinks`, `offlineHtml` and `offlineRtf` re-checks; T27's binary-formats drop, CSV-on-LO, linked-media-on-LO; T26's OPC `./`-prefix grounding, embedded-workbook drop; T25's MHTML overturn (retired by T26-2), RTF `head()` spacing, SVG data-URI, `.rels` prefixed-attribute and ODF double-encoding checks; T24's probe-wiring, RTF BOM/uppercase, ODF `%2e`/Writer-field/chart-`<c:f>`/OLE/rich-data/duplicate-part/`safeUnzip` drops; T23's pivot `<calculatedItem>`, external-link `<definedName>`, HTML-named-`.docx`/`.rtf`/`.odt` drops; T22's `.rels` leading-control-char, `./`-prefix, above-root-target and XXE drops; T20's XLM-macro, linked-media type-16, `print-files.ts` bare-`copyPages`, fillForm-XFA, `offlineHtml` srcset/`<template>`, `{ \*\fldinst` spacing drops; T19's ODF DDE, compress `/OPI`, `placeFields` `/XFA`, attach-duplicate-names, divide-`keepOn` drops; T18's redaction `/ActualText`-by-reference, tiling-pattern-text, `darkCopy` `/Popup`, extract-images filter-array drops; T17's PDF/A sweep and `placeFields` signature handling; T16's `fixPageRefs` blank-page reasoning as superseded by T20-17. The T18 prefixed-`.rels` drop stays retired (T19-3); the T15/T16 compress image-dict drop stays retired (T17-12, T18-6, T18-7); T21's `destReader` dict-form drop stays retired (T22-3); T20's collate/divide drops stay retired (T20-14/15); T16's `fixPageRefs` blank-page drop stays retired in its reasoning (T20-17).

## Other files read end-to-end with no finding

- `src/tools/convert/office-to-pdf.ts` (full — except T30-1; `.rels` attribute reader, `offlineBook` refresh zeroing and both `<f>` passes, `cleanLinks`/`inside`/`outside`, `offlineRtf` group scanner and `offlineHtml` DOMParser pass re-read line by line, including the `\bin`-after-opener / `\bin0` / `\'7b` / `\\{` negatives above)
- `src-tauri/src/office.rs` (full — Word/Excel/PowerPoint scripts, `PPT_UNLINK`, `PROFILE_SETTINGS`, `libreoffice()`, `ok` list, `ps_quote`, `sweep`/`is_ours`, `TempDir`; the LO Impress gap is T27-2, the binary-`.doc` template gap is T27-3, the nested-group gap is T28-2)
- `src/secure/clean.ts` (full — `RISKY`/`MEDIA_ANNOTS`/`MEDIA_ACTIONS`, `riskyAction`/`mediaAction`, `hiddenLayers`/`isHidden`, `withoutLayers`/`withoutInvisibleText`/`withoutInlineAlt`, EXIF loop, thumbs, attachments, forms, bookmarks, layers/hidden-text, GC, ID rewrite; Combine options are T29-2)
- `src/bricks/builders.ts:206-345` (`combinePdf`, `combineSheet`, `topdf`, `readSection`), `src/bricks/workbook.ts` (full — `FETCHES`, `ELSEWHERE`, `outside()`, `renameTables`)
- `src/tools/convert/pdfa.ts` (full — except T30-2/T30-3), `src/secure/find-elsewhere.ts` (`attachedText`/`inAttached`/`foundElsewhere`)
- Greps: `secureClean` callers (only `secure-export.ts`, `workflow/steps.ts:74`, `builders.ts:232` — stands); `copyPages|embedPages` (no new caller); `NeedAppearances|/AP` (Preflight flags it, pdfa does not — T29-3)

## Areas covered this sweep

- All 39 landed round-3 tables re-read (h1–h9, t1–t29, gate-round3.md) plus the prior-round exclusion set.
- Office convert sanitizers end to end, next layer past T29: the RTF scanner's brace counters vs `\bin` in the over-count direction (T30-1, verified in node with exactly-balanced RTF, including the malformed-string control that first masked it); the `.rels`/`offlineBook`/ODF/HTML branches re-checked for further spelling evasions (prefixed attributes, tabs inside `TargetMode`, `head()` spacings — all dropped with reasons).
- `secureClean` caller coverage re-enumerated (no new caller; Combine hidden-text/metadata dropped as outside the brick's stated promise; workflow `secure` step confirmed user-chosen toggles).
- PDF/A check (`pdfaProblems`) re-read bar by bar against ISO 19005-2 §6.2–§6.6, grounded in the HexaPDF/Meziantou/DevExpress rule lists and the ISO preview text (T30-2, T30-3; ToUnicode and DeviceRGB/OutputIntent checked and dropped with grounding).
- Redaction's attached-file reporting re-checked (`inAttached`/`attachedText` — direct PDF attachments are reported unread, not silently skipped; the silent case is H2-8).
- High-or-above sweep: **no High found** — the RTF item is data loss (ML), not a fetch bypass; the PDF/A items are false clean claims (ML). No Critical found.

## Count

- Critical: 0
- High: 0
- Medium: 0
- Medium-Low: 3 (T30-1, T30-2, T30-3)
- Low: 0
- **Total new: 3**
