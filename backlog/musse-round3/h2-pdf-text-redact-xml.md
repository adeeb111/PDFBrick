# H2 — PDF engine, text, OCR, redaction, XML parsing (round 3)

Pin: `dev-1.1` @ `26b671a` (verified: `git rev-parse HEAD` = `26b671a4e6aef31578a428f130ca049a0b50cbf1`). Read-only; nothing pushed, fixed, or filed. No live runs (no node_modules, no Windows box); test-dependent claims are labelled from code reading.

Every finding is checked in code at the pin unless marked guessing. Line numbers are at the pin.

## Checked first — the ODT billion-laughs does NOT hold at this pin

The task's must-check item (`odtToHtml` parses ODT `content.xml` with a raw DOMParser and no `<!ENTITY` guard, `src/formats/documents.ts:82`) is **already fixed**: `src/formats/documents.ts:90-95` — `read()` tests `/<!ENTITY/i` on the whole decoded string and throws before parsing, for both `content.xml` and `styles.xml`, and `odsToRows` goes through the same `parts()`/`read()`. It is therefore **not filed as H2-1**. (The workflow-studio review flagged it at `415fb36` for routing to this hunt; the guard landed between that pin and this one.) The guard itself was checked for bypasses: `<!ENTITY` must appear literally in the file for the parser to see it, so the regex on the same decoded string the parser receives cannot be dodged by case, spacing, or parameter entities (`<!ENTITY % …>` still contains `<!ENTITY`); a UTF-16 part decodes to mojibake for the parser too. `parseSafeXml` (`src/formats/zip.ts:42-56`) and `xmlite` (`src/formats/xmlite.ts`) are likewise guarded/safe and were not re-filed. What follows are the XML sites that still have **no** guard, plus the redaction/text/OCR/core findings.

## Medium

### H2-1 — [M] draw.io import parses untrusted XML with a raw DOMParser twice, no entity guard — billion-laughs on open
`src/formats/diagrams.ts:93,101` (`readDrawio`) — CHECKED.
Both parses are unguarded: `:93` parses the whole `.drawio`/`.dio`/`.xml`/`.drawio.svg` file as `application/xml`, and `:101` parses each diagram's decoded inner XML the same way. No `<!ENTITY` refusal anywhere in the file (contrast `parseSafeXml`, `documents.ts:90`). The entry point is live: `src/formats/open-more.ts:40` calls `readDrawio(mx)` on any file with those extensions. A small diagram file with a nested-entity DOCTYPE expands inside the browser's XML parser before any app limit sees it, hanging the tab on open. (Round-1 ML12 listed docx/pptx/visio/epub/map XML only; draw.io was not among them. Round-2 H1 entries on this file are about `<use>`, transforms, and decode failures, not entities.)

### H2-2 — [M] SVG import parses untrusted SVG with a raw DOMParser, no entity guard — expansion happens before the part cap
`src/formats/svg-shapes.ts:49` (`readSvgShapes`) — CHECKED.
`new DOMParser().parseFromString(text, 'image/svg+xml')` with no `<!ENTITY` check, on the whole decoded file (`src/formats/open-more.ts:45` passes the entire file; there is no size cap before the parse). The file's own defence, `MAX_PARTS = 50_000` (`svg-shapes.ts:47`), counts elements only *after* the parse returns, so a billion-laughs SVG expands first and the cap never gets a chance to bind. Same class as H2-1, different reader; not in any prior round's entity list.

### H2-3 — [M] The Office pre-save check parses every XML part with a raw DOMParser, no entity guard — and it is live, not dead code
`src/office/check-package.ts:29` (`brokenPart`) — CHECKED.
For every `.xml`/`.rels` part up to 8 MB, `brokenPart` runs `parser.parseFromString(text, 'application/xml')` with no `<!ENTITY` refusal, while every other Office reader goes through guarded `parseSafeXml`. The workflow-studio review (`workflow-studio/h4-security.md:215`) recorded this exact gap but as latent-only, on the claim that it has "no callers anywhere in `src/`". That premise is wrong at this pin: it is called on the save path twice — `src/office/origin.ts:200` (`saveOffice`, the over-the-original gate) and `src/office/saveas.ts:211` (`saveOfficeAt`). So a `.docx` that opens fine (its main parts parse safely) but carries a billion-laughs part the app never reads — e.g. `word/comments.xml`, a `customXml` part — hangs the tab at the moment of saving, and the save is refused only after the hang. The >8 MB blind spot in the same function was already reported (round-2 H2); this is the entity-expansion hole in the parts it *does* read.

### H2-4 — [ML] A Word file's bibliography parts are parsed with a raw DOMParser, no entity guard
`src/office/sources.ts:40` (`readSources`) — CHECKED.
Every `customXml/item*.xml` part whose text contains the bibliography namespace is fed to `new DOMParser().parseFromString(src, 'application/xml')` with no `<!ENTITY` check and no size cap on the part. Called from `src/office/docx-io.ts:1289` on every `.docx` open that carries sources. Same class as H2-1/H2-2, narrower reach (only files with bibliography parts); not in ML12's list or any later round.

### H2-5 — [ML] A stored equation's XML is parsed with a raw DOMParser inside a 60,000-character cap that does not bound expansion
`src/office/omml.ts:147-151` (`storedOmml`) — CHECKED.
`storedOmml` base64-decodes the equation stored with a Write document (at most 60,000 characters, `:148`) and parses it with a raw `DOMParser` (`:151`), with no `<!ENTITY` refusal. The 60k cap bounds the *input*, not the *expansion*: a nested-entity DOCTYPE of a few kilobytes expands exponentially inside the parser before the namespace/allow-list checks at `:152-159` ever run. Reach is narrower than H2-1–H2-3 (the payload must ride in a crafted Write document's stored equation), hence ML. (`ommlElement`, `latex-math.ts:122`, is not filed: its only caller passes XML generated by `latexToOmml` from typed LaTeX, not file input.)

### H2-6 — [M] Redaction never looks inside annotation appearance streams, so a stamp's drawn words survive — and verification cannot see them either
`src/secure/find-elsewhere.ts` (`eachPlace`, `blankElsewhere`, `leftElsewhere`), `src/secure/redact.ts:277` — CHECKED.
`eachPlace` visits dictionary entries (`Alt`, `ActualText`, `E`, `Contents`, `RC`, `T`, `Subj`, form `V`/`DV`/`Opt`, …) but never an annotation's `/AP` appearance stream, and `eachContent` visits only page `Contents` and `/Form` XObject streams. An annotation whose words live only in its appearance — a rubber stamp drawing "CONFIDENTIAL — Project Falcon", a button whose caption is drawn rather than stored as a value — is therefore never searched, never blanked, and never reported. The only `/AP` handling in redaction is `redact.ts:277`, which deletes the appearance of a comment/field that was *already* changed for another reason; an untouched annotation keeps its appearance whole. The post-redaction check has the same blind spot: `leftUnder` (`redact.ts:170-186`) reads PDFium page text runs and glyphs, and `leftElsewhere` reuses `eachPlace`/`eachContent`, so neither visits `/AP` — the report can say "Gone" while the words are still drawn in the file. (Round-2 H7-5 covered option *values* never being blanked; appearance streams are a different place. Round-2 H7-1/H7-2 on redaction pictures are the coordinator's gate and are not re-counted here.)

### H2-7 — [M] Redaction's elsewhere sweep misses JavaScript actions, link URIs, named destinations, layer names, page labels, XFA data, and article-thread info — and the check shares the blind spot
`src/secure/find-elsewhere.ts:52-108` (`eachPlace`), `:283-303` (`blankElsewhere`, `leftElsewhere`) — CHECKED.
`eachPlace`'s kind list is closed: `properties`, `bookmarks`, `alt`, `comments`, `form`, `fileNames`. None of these places is ever visited, searched, or blanked, though each can hold the exact words being redacted:
- JavaScript: `/OpenAction /JS`, `/AA` entries, and the `/Names /JavaScript` name tree (e.g. `app.alert("…John Smith…")`);
- link actions: a link annotation's `/A /URI` (e.g. `https://…?q=John+Smith`) — annotations are only removed when their *rect* overlaps a mark (`redact.ts:216-231`), and `/A` is never blanked;
- named destinations: the keys of the `/Names /Dests` tree;
- optional-content-group names: `/OCProperties /OCGs /Name` (layer names);
- `/PageLabels` strings;
- XFA datasets in `/AcroForm /XFA` (form answers stored as XML, not in field `V`);
- article threads: a `/Thread /I` dict's `/Title` and `/Author` (the bookmark rule at `:72` requires `Parent`/`Dest`/`A` on the same dict, which the info dict does not have).
`leftElsewhere` uses the same `eachPlace`, so the verification step passes while these words remain — the "Outside the page text" check row can report success with the words still in the file. (Secure Export's `clean.ts` strips JS/URIs in its own pass; Redact's `blankElsewhere` does not.)

## Medium-Low

### H2-8 — [ML] A PDF nested inside an attached Office file is silently skipped — neither "holding" nor "not checked"
`src/secure/find-elsewhere.ts:147-163` (`attachedText`) — CHECKED.
For a zip/Office attachment (`office === true`), a nested entry is only marked `unread` when it is itself a zip (`latin(…) === 'PK'`): `if (x.unread && (!office || latin(z[n].subarray(0, 2)) === 'PK')) unread = true;`. A PDF nested inside an attached `.docx` decodes to `{ text: '', unread: true }` via `plainText` (`%PDF-` → null), but the `office` branch then drops the `unread` flag, contributes no text, and nothing reports it. The user is told neither that the words are in the attachment nor that it could not be checked. Distinct from round-2 H7-30 (a word in a zip nested in an attached zip, which *is* reported as "not checked" via the depth cap) — this one is silent. Adjacent: H7-41 (Filespec without `/EF`) is a different skip.

### H2-9 — [ML] `scanPage` stops descending into Form XObjects at depth 4, so an image nested deeper is invisible to redaction
`src/core/content.ts:133-140` (`scanPage`, `Do` / `/Form` branch) — CHECKED.
`run()` recurses into a Form XObject only `if (sub === '/Form' && within.length < 4 && stream)`. An image drawn inside a fifth (or deeper) nested form is never listed in `scan.images`, so `redact()` (`src/secure/redact.ts:238-256`, step 3) never blackens it and never falls back to rasterising the page — it does not know the image is there. The verification cannot catch it either: `leftUnder` reads text runs, not pixels, so words baked into that image under a mark pass as redacted. Five-deep form nesting is unusual in ordinary files (hence ML, and the cap itself is a reasonable recursion guard), but it is reachable in generated/template-heavy PDFs and trivially constructible in a hostile one.

### H2-10 — [ML] The save check exempts any page whose words cannot be extracted, so a save that destroys extractable text while keeping pixels passes
`src/core/verify.ts:4-10` (`wordsOf`), `:13` (`lost`), `:21-34` (`checkPairs`), `:55-72` (`checkCandidate`) — CHECKED.
`wordsOf` returns `null` when extraction throws, and `lost()` only compares entries where *both* sides are non-null (`w !== null && now[i] !== null && w !== now[i]`). A page whose text extraction fails on the new file is therefore exempt from the words comparison on both sides. A save that keeps every pixel identical but destroys extractable text (e.g. strips the ToUnicode maps, so the words are no longer searchable, copyable, or readable aloud) passes both `checkPairs` and `checkCandidate` — the pixel comparison sees nothing wrong and the words comparison sees nothing at all. Adjacent to round-1 M4 (`checkPairs` returning null when the renderer cannot draw the result), which is a different mechanism (whole-`withDoc` failure vs per-page extraction failure).

### H2-11 — [ML] `stripText` leaves text drawn by Type 3 glyph programs and tiling-pattern streams — "a copy where pages draw no text" still draws it
`src/core/content.ts:155-181` (`stripText`, `withoutTextBlocks`) — CHECKED.
`stripText` removes `BT…ET` blocks only from page content streams and `/Form` XObject streams. A Type 3 font's CharProc programs (which draw their glyphs with ordinary text operators, including `Tj`/`TJ`) and tiling-pattern (`/Pattern`) content streams are never visited, so text drawn through them survives in the "look-alike background" copy — searchable and copyable, contrary to the function's header ("A copy of the PDF where pages (and their form XObjects) draw no text"). Adjacent to round-2 H7-18 (Secure Export's `clean.ts` never cleans tiling patterns or Type 3 programs) — same blind spot, different code path and feature; not a dupe.

### H2-12 — [ML] "Build from picture" OCR is English-only, so a diagram in any other language is misread
`src/draw/compute.ts:15-27` (`ocrOpen`) — CHECKED.
`computePicture` opens its Tesseract worker with `createWorker(['eng'], …)` hardcoded. A diagram whose labels are in Bengali, Hindi, Arabic, or any other script is read by the English model: its words come back wrong or not at all, and the rebuilt boxes/lines are then named with those wrong words (the close-up re-read at `compute.ts:75-90` uses the same English worker). The Indic OCR machinery that knows these languages (`src/text/indic-ocr.ts`, `ocrLangOf`, 20+ scripts) exists in the same codebase and is used by the read-by-eye path, but `compute.ts` never consults it and the feature offers no language choice. Prior `computePicture` findings are about cost (round-1 ML7) and Y-mapping (round-1 M14); the language is not among them.

## Low

### H2-13 — [L] The font prover refuses any word over 60 glyphs, so a very long word is never proved
`src/text/prove.ts:125` (`word`) — CHECKED.
`if (ids.length > 60) return null;` — a word of more than 60 glyphs is never proved from the font's shaping tables, whatever the font knows. Long Indic compounds can reach this on dense pages; the word then falls back to mending or to read-by-eye, with no signal that the prover declined it. Narrow reach (most words are far shorter), hence L.

### H2-14 — [L] Redaction's verification counts only glyphs whose centre is under a mark, so a surviving wide glyph straddling a mark's edge passes
`src/secure/redact.ts:177-186` (`leftUnder`, `under`) — CHECKED.
The check flags a glyph only when its centre (`tightOrigin`/`origin` + half size) lies inside a mark, while the removal step uses overlap (`redact-text.ts:172-178`, 40% of width and part of height). A wide glyph straddling a mark's edge — a ligature, a long dash, a large display letter — whose centre sits just outside the mark but whose ink extends under it is not counted by the verification, even if the removal path left it in place. The black box drawn over the mark hides it visually, but its text remains extractable and the check reports "Gone". Edge-case geometry, hence L.

## Checked and not filed (in addition to the ODT guard above)

- `src/formats/zip.ts:42` `parseSafeXml`, `src/formats/xmlite.ts`, `src/draw/visio.ts`, `src/forms/data.ts` (XFDF), `src/forms/xfa.ts`, `src/notes/interop.ts`, `src/formats/epub.ts` (OPF/container) and `src/formats/parse.ts` (GPX/KML) all refuse or never expand custom entities — no finding.
- `src/office/docx-io.ts:682,696` — the Word theme is now read through `parseSafeXml`; round-1 attack-perf #16 (raw-DOMParser theme parse) is **fixed** at this pin.
- `src/office/latex-math.ts:122` `ommlElement` — raw DOMParser, but its only caller passes XML generated by `latexToOmml` from typed LaTeX, not file input.
- `src/formats/epub.ts:33` — chapter HTML is parsed as `text/html` (no entity expansion) and the result passes through `styleHtml` → `sanitizeHtml` (`src/office/markdown.ts:61`, `src/text/sanitize.ts:15`), which drops scripts, styles, iframes, objects, embeds, handlers, and non-http(s)/mailto links.
- `src/secure/redact.ts` black-out paths: `blackOutImage` now enforces the 100M-pixel cap on both DCT and Flate paths and drops the soft mask (round-2 H7-3/H7-16 addressed); `plainJpeg` strips EXIF and the re-encode drops other metadata; `separateShared`/`ownWithin` copy shared XObjects per marked page (round-2 H7-6 addressed). No new finding there.
- Round-1 M6 (`lettersOfCodes` own-font fallback keyed by glyph id but looked up by character code, `src/text/glyph-map.ts:390-400`) was re-checked: **still open** at this pin — the own-font path still does `adv(c)` vs `f.width(c)` and `out.set(c, s)` with `c` a glyph id, while the sibling `wholeFont` in the same file correctly maps through `f.gidOf(c)`. Not counted here (prior finding, not new). Round-2 H1-7's empty-map case in the same function *is* fixed (`out.size &&` guard present).
- Round-2 H7-1/H7-2 (redaction pictures) are the coordinator's gate and were not re-counted.

## Counts

- Critical: 0
- High: 0
- Medium: 5 (H2-1, H2-2, H2-3, H2-6, H2-7)
- Medium-Low: 7 (H2-4, H2-5, H2-8, H2-9, H2-10, H2-11, H2-12)
- Low: 2 (H2-13, H2-14)
- **Total new: 14**
