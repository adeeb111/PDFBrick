# T129 top-up — PDFBrick 1.1 round-3 bug hunt

- Pin: dev-1.1 @ `26b671a` (HEAD `26b671a4e6aef31578a428f130ca049a0b50cbf1`, verified by `git rev-parse` this run)
- Read-only: nothing pushed, fixed, or filed.
- Scope: weak-note re-verification from T128 + top-up sweep of lightly swept corners (reader/*, packets/*, database/*, research/search + meta + ref + analyze, inspect/canonical + hash + collect + amount + twin-match + linediff + simulate + size + stream + structure-scan + detective, notes/draft + store, formats/raw + passport + photo-map + map, office/check-package whole()).
- Count: **1 finding — 0 C, 0 H, 0 M, 0 ML, 1 L**
- Running round-3 total after T129: **1233 = 0 C, 20 H, 19 M, 285 ML, 909 L** (was 1232 before this run)

### T129-1 [L] — Inspect / Size / Time Machine hang for seconds on a PDF with many deleted objects: the packed-objects freed check rebuilds the whole head-key list per free entry (src/inspect/structure-scan.ts:135) — verified in node with the verbatim loop shape: 2,000 free entries × 20,000 heads takes ~1.2 s, 5,000 × 50,000 takes ~6.2 s, because `[...heads.keys()].some(k => k.startsWith(`${n} `))` is rebuilt and scanned for every free object in `last`, so the cost is quadratic in file size while scanFile runs on the UI thread — fix: build once a Set of head object numbers (`new Set([...heads.keys()].map(k => +k.split(' ')[0]))`) and test membership in O(1); distinct from T98-3 (versions loop, same file) and T39-5 (xref-stream TIFF predictor), and from T98's correctness check of the same freed/replaced accounting, which stands.

## Drop ledger — checked and dropped this run

### Weak notes re-examined (T128 carry-forwards)
- `office/check-package.ts` `whole()` false positives/negatives — re-read in full: UTF-16 BOM returns true unconditionally; root regex on first 64 KB (BOM stripped by TextDecoder, `<?xml`/`<!DOCTYPE` correctly skipped, comments stripped first); trailing 4 KB endsWith check. Still no real-Office trigger (Office writes UTF-8; a >8 MB part truncated mid-way would not end with `</root>`, and a whole part would not carry 4 KB of trailing whitespace after its close tag). Still weak, not filed. Carried forward as open.
- `phone/scan.ts` collapsed-quad toast — T128 verified the toast at `phone/scan.ts:198` gives guidance ("No page edges stand out from the background here; drag the corners."). Wording nit only, not filed. T93-2 files the real defect.

### Areas swept with no new finding
- `src/reader/links.ts` — `turnedLink` all four rotations check out against the corner-landing comment (r=1: x−h, r=3: y−w, matching the original corner becoming the opposite corner after a quarter turn).
- `src/reader/shelf.ts` — `ago`/`time`/`isReading`/`pct`/`coverHtml`/`bar`/`openBook`/`continueRow`/`showLibrary`; the continueRow-vs-isReading disagreement is T9-4, already filed.
- `src/reader/library.ts` — `session`/`cover`/`remember`/`placeOf`/`update`/`forgetBook`/`progress`; `remember` gap timing, `fitPages` clamping, `change` single-transaction update all hold.
- `src/reader/store.ts` — `keysFor` (ID regex, whole-file + head/tail fingerprints, name|pages fallback), `findBook` strong-vs-`fp:` guard, `placeFrom`, `fitPages`, `change`/`put`/`all` validation.
- `src/reader/aids.ts` — ruler band, spotlight `paragraph()` line grouping, lens sharp-cache eviction (in-flight entries kept, 6 kept), auto-scroll end stop and speed persistence.
- `src/reader/study.ts` — `schedule` SM-2 steps, `hideWords` word-boundary regex, `cardFrom`, `review` grading/focus; `printCards` partial-chunk backs drop stands (T1/T5/T10/T93/T117 — re-counted in node this run: chunk 1 → 2 back pages, 3 → 4, 5 → 6, 9 → 10, matching the recorded analysis; labels are ONE_SIDED, part chunk is always last).
- `src/packets/boxes.ts` — `boxName` (MPLS ` / ` separator matches capread.ts:372's `labs.join(' / ')`, TCP `->` after plain()), `packetBoxes` row wrap, `boxKind`.
- `src/packets/dfilter.ts` — `fieldsOf` (TCP flag names match capread.ts:542/575's space-joined `SYN ACK` form), `matcher` numeric `!=` (the `a === n` slot is correct under compare()'s negation — T8-confirmed drop), `v6`/`v6n`, `lex`, `compileFilter` ranges, `looksLikeFilter`, `readColourRules` splice index shift (name/filter/bg/fg all land right).
- `src/packets/netmap.ts` — `service` port naming, `captureMap` hub/kept/left accounting, `layout` spring + overlap passes, title text.
- `src/database/model.ts` — `amount`/`fromText`/`typed` (currency-unit handling, `typed()` names the unit on first amount), `isoDate`/`dateOrder`/`orderFor`, `guessType`, `passes`/`visible`/`runQuery`/`aggregate` (Kahan compensation sign checked), `duplicates`/`conflicts`/`merge` (self-links repointed after the row filter), `clean`/`retype`/`dropTable`, `tableFrom`/`gridOf`/`linesOf`/`liveGrid`, `sheetText`, `cleanBase` id/type validation.
- `src/database/panels.ts` — `bars`, query/report/dups panels; the report-with-no-groupable-field edge (by='' → ungrouped rows drawn as bars) noted but not filed: it needs every text/select/tags/link/date field removed or converted first, and the panel still shows the records.
- `src/database/store.ts` — `db()` versionchange/onclose reset, `within` closed-connection guard, `saveBase` seen-conflict check, `mirror`/`liveBookId`.
- `src/research/search.ts` — `fromOpenAlex`/`merge`/`findPapers`/`byDoi`; both callers catch (`research.ts:631,654`).
- `src/research/ref.ts` — `flipName` particle walk, `isOrg`, `initials`, `refTag` (NFKD decomposes accented initials before the ASCII strip), `yearOf`, `pageRange`, `normDoi` unbalanced-paren strip; `cleanRef` requiring a tag is deliberate (DSource.tag is required and the sources store keys on it), not the docstring misread.
- `src/research/meta.ts` — `namesFrom`, title/authors/year/abstract/keywords/container guessing; Last-First author lines are out of `namesFrom`'s documented scope.
- `src/research/analyze.ts` — `quantities` regex (thousands vs decimal, currency prefix), `disagreements` 5% rule, `byYear` 60-year span rule, `screening`, `questions`/`setQuestions` 12-cap.
- `src/inspect/canonical.ts` — `drawingLines`, `canonical` MAX/cut reporting, per-format lines (xlsx sort, DICOM HMAC token, CBZ sha, mesh bounds, HAR, graph, GEDCOM, camt, image bytes+hash+EXIF).
- `src/inspect/hash.ts` — MD5 verified in node against `crypto.createHash('md5')` on '', 'a', 'abc', alphabet, and 55/56/64/1000-byte boundaries: all match.
- `src/inspect/collect.ts` — `keyOf`, `pairsIn` (PAIR sticky loop, time/address guards), `tableKind`, `same`/`currencyOf` (gated by readNumber's strict grammar, so no bogus 3-letter code), `harvest` total-row handling, `columns`/`table`, `sideBySide` band/height/bare-number guards.
- `src/inspect/amount.ts` — `readNumber` (1.234 ambiguity rejection, 1,234 thousands, South-Asian grouping, paren negatives, two-currency rejection, k/M/bn scaling), `sameUnit`, `grouped`.
- `src/inspect/twin-match.ts` — `align` DP init/backtrack, cap fallback, heading-mode stretches; `numbers()` decimal conflation (1.5 ≡ 15) is H9-27, already filed — verified again in node this run, not re-filed.
- `src/inspect/linediff.ts` — `lineRows` prefix/suffix trim + index bookkeeping, `anchored` patience LIS + depth cap, `inLine` word diff.
- `src/inspect/simulate.ts` — `model` header/products/totals detection, `groups` running sums, `formatLike`, `simulate` edit→line→total carry-through with re-grouping, `mentions` whole-number guard, `asFormulas` SUM ranges (row arithmetic checked: `prev+2`/`t.r` bounds are correct in 1-based sheet rows).
- `src/inspect/size.ts` — reachability walk, thumbnail/SMask accounting, attachment specs, earlier-saves counting (T98-4's stream-text phantom stands as filed), loose-estimate scaling and the largest-part give-way.
- `src/inspect/stream.ts` — `decodeWhole` 1032× Flate bound, `decodeCapped` sliced inflate with cap, chain worst-case growth table (LZW 4096×, Flate 1032×).
- `src/inspect/structure-scan.ts` — `xrefStream` W/Index/Length/predictor handling, `unpack` 8 MB stop, `unPng` Paeth, `savedAt` ModDate/XMP, classic xref parsing, linearized first-page skip — except T129-1 above. T98-3 (trailing-junk phantom version) and T39-5 (TIFF predictor) stand.
- `src/inspect/detective.ts` — `countActions` (seen-set dedup, inline actions via enumeration, URI scheme normalisation), version/date/XMP findings, `eofs` via scanFile (T98-3), XFA script count, hidden-content page dedup for the 300,000-page hostile file, font/picture/security sections.
- `src/notes/draft.ts` + `src/notes/store.ts` — `putDraft` words-only fallback, `takeDrafts` newer-only + sanitise + cleanNotebook-validated ink/files (the `delete p[k]` path only fires when the newer draft explicitly carries an ink/files array that cleans to empty), `cleanNotebook` PATH/COLOR/size caps, `packNotebook`/`unpackNotebook` (missing-file counting, fresh ids), `searchNotebook` folded-index mapping.
- `src/formats/raw.ts` — `jpegsIn`/`jpegEnd` segment walk and SOS scan; fill-byte (0xFF padding) JPEGs would return -1, noted as too weak to file (real encoders rarely emit them).
- `src/formats/passport.ts` — `keepPassport` 8-newest / 64 MB byte budget, `note`/`passportText`.
- `src/formats/photo-map.ts` — `placeOf` 0,0 rejection, `clock` UTC-first ordering (local-time fallback is the best available without zone info), antimeridian `east` handling, leader-line and overlap rings.
- `src/formats/map.ts` — `unwrap`, `thin` (extrema-preserving, last point kept), `mapClip` date-line handling, bounds loop (no Math.min spread — the 200,000-point comment holds), route summaries and the 8-line cap.

### Do-not-refile re-checks
- T9-4 (continueRow/isReading), H9-27 (twin-match decimal conflation), T98-3 (trailing-junk phantom version), T39-5 (xref TIFF predictor), T98-4 (Size earlier-saves stream-text phantom), T1/T5/T10/T93/T117 (printCards partial-chunk backs), T8 (dfilter `!=` matcher), T93-2 (phone/scan real defect).

## Open items carried forward
- T89-2 track.ts Backspace coalescing: stands, needs one live-browser confirmation — do NOT re-file.
- `office/check-package.ts` `whole()` false positives/negatives: still weak, no real-Office trigger found by T122–T129.
- `phone/scan.ts` collapsed-quad toast wording: wording nit only; T93-2 files the real defect.
