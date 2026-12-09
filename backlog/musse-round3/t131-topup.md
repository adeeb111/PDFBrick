# T131 top-up — PDFBrick 1.1 round-3 bug hunt

- Pin: dev-1.1 @ `26b671a` (HEAD `26b671a4e6aef31578a428f130ca049a0b50cbf1`, verified by `git rev-parse` this run)
- Read-only: nothing pushed, fixed, or filed.
- Scope: weak-note re-verification from T130 (whole() trigger, phone/scan toast) + top-up sweep of lightly swept siblings (research/analyze + meta + ref + search, inspect/amount + canonical + collect + detective + hash + linediff + simulate + size + stream + structure-scan + twin-match, notes/draft + store).
- Count: **4 findings — 0 C, 0 H, 0 M, 1 ML, 3 L**
- Running round-3 total after T131: **1238 = 0 C, 20 H, 19 M, 286 ML, 913 L** (was 1234 before this run)

### T131-1 [ML] — Collect treats a plain number and a percent as the same value, so a file giving both is never flagged "needs checking" (src/inspect/collect.ts:same) — verified in node with the real code: harvest() on "Discount: 100" + "Discount: 100%" yields one pair with no `others`, while "$50" vs "€50" correctly flags `others: ["€50"]`; readNumber("100%") returns unit '%' but currencyOf("100%") is null (% is not a currency sign), so same() compares only value + currency and the unit is ignored — fix: in same(), also require the readNumber units to match (or treat '%' as a unit in currencyOf's comparison).
### T131-2 [L] — Compare shows "-0.0 KB" for a HAR entry whose size was never recorded (src/inspect/canonical.ts:har) — checked in code: readHar sets size -1 when bodySize/content.size is missing (src/formats/cheap.ts:36, comment "-1 not known"), and the canonical line formats `(e.size / 1024).toFixed(1)` unguarded, which is "-0.0" in node, while the sibling table view guards it (cheap.ts:48 `e.size >= 0 ? … : ''`) — fix: blank the size when e.size < 0, as the table does.
### T131-3 [L] — Compare prints "Infinity to -Infinity" bounds for a mesh with no vertices (src/inspect/canonical.ts:mesh xs) — verified in node with the verbatim xs(): an empty Float32Array (a 0-triangle STL, an OBJ with no `v` lines, a GLB with no POSITION accessor — all reachable through mesh.ts) leaves lo=Infinity/hi=-Infinity, so the line reads `x Infinity to -Infinity` — fix: emit "no vertices" (or omit the bounds) when m.pos.length is 0.
### T131-4 [L] — PRISMA screening counts reason-less exclusions under a blank reason (src/research/analyze.ts:screening) — verified in node with the real code: sources excluded with no `why` are tallied under the key `""`, so the reasons list shows `["", 1]` beside the real reasons (T102/T129 reviewed screening counts generally but did not name this) — fix: skip empty reasons or label them "(no reason given)".

## Drop ledger — checked and dropped this run

### Weak notes re-examined (T130 carry-forwards)
- `office/check-package.ts` `whole()` false positives/negatives — re-read again: UTF-16 BOM returns true unconditionally, root regex on first 64 KB, trailing 4 KB endsWith check. Still no real-Office trigger (Office writes UTF-8; a >8 MB part truncated mid-way would not end with `</root>`; a BOM-less UTF-16 part is not something Office produces). Still weak, not filed. Carried forward as open.
- `phone/scan.ts` collapsed-quad toast — wording nit only; T93-2 files the real defect. Not filed.

### Areas swept with no new finding
- `src/research/meta.ts` — `namesFrom` family-first ("Smith, Ann; Lee, Bo" → "") and single-name authors are missed, but T129 explicitly dropped Last-First lines as out of `namesFrom`'s documented scope ("Ann Smith, Bo Lee", "A. Smith, B. Lee"); the single-name case is the same function's same scope, so not re-filed. H9-36 (lowercase particles) already filed. Title/author/year/abstract/keywords/container guessing otherwise held on re-read.
- `src/research/ref.ts` — `flipName` particle walk, `isOrg` (all-caps test is full-string anchored, so "JOHN SMITH" is not misread as an org), `initials`, `refTag`, `cleanRef`, `normDoi` trailing-punctuation strip; no finding.
- `src/research/search.ts` — `fromOpenAlex` page range / OA link guard, `merge` DOI + title/year dedup (same-title-different-paper merge is contrived), `findPapers`/`byDoi` timeout and failure paths; no finding.
- `src/research/analyze.ts` — `quantities` unit alternation, `disagreements` 5% rule, `byYear` 60-year span rule, `questions`/`setQuestions` 12-cap — except T131-4 above.
- `src/inspect/amount.ts` — `readNumber` separator/decimal/thousands logic, `grouped` (Indian grouping is T42-4, already filed), `sameUnit` C$/A$ prefix rule, `ascii` non-ASCII digit folding; "5 m" reading as 5 million is the documented million scale, not filed.
- `src/inspect/hash.ts` — `md5` verified in node against Node's crypto for lengths 0, 3, 43, 55, 56, 64, 1000 (padding boundary cases included): all OK.
- `src/inspect/linediff.ts` — `lineRows` pre/suffix matching, `anchored` patience LIS (unique j per pair, depth-8 fallback), `inLine` word diff; no finding.
- `src/inspect/stream.ts` — re-checked the `decodeWhole` non-Flate path: a single LZW (or other non-Flate) stream is decoded whole by pdf-lib with no cap check, while `decodeCapped`'s own table says LZW grows 4096×. Not filed: no pdf-lib in node here so no live demonstration was possible, LZW streams are rare in real PDFs, the doc comment promises the cap only for Flate ("a chain of filters is unpacked as it is"), and T99/T129 both reviewed this file and passed it. Weak note, carried as open for a run that can build an LZW bomb.
- `src/inspect/detective.ts` — `countActions` seen-set, JS/URI/fileLink/media counting, `own()` media-action folding, version max-pick, XFA script count, invisible/white/off-page tallies, font embed rows, low-res picture rows; no finding.
- `src/inspect/size.ts` — reachability BFS, thumbnail/mask marking, `earlier` copy accounting (all-but-last copies), `freed`/`fast` handling, loose-estimate scaling; no finding.
- `src/inspect/structure-scan.ts` — `xrefStream` W/Index parsing, `unpack` 8 MB cap, `unPng` Paeth, `savedAt` date parsing, classic-table subsection walk, linearized first-section skip, `versions` end rule; no finding (T39-5 TIFF predictor is the filed item in this file).
- `src/inspect/twin-match.ts` — `numbers` decimal conflation is H9-27, already filed, not re-filed; `alike` weights, `align` cap fallback to in-order pairing, heading-mode stretches; no new finding.
- `src/inspect/simulate.ts` — `model` products/totals detection, `groups` since/every/totals accumulation, `simulate` recompute + total re-derivation, `formatLike` separator/negative handling, `asFormulas` SUM ranges, `mentions` boundary check; no finding (`formatLike` ≥1e21 exponential output needs an absurd table value).
- `src/inspect/collect.ts` — `keyOf`, `pairsIn` (PAIR sticky loop, time/address guards), `tableKind`, `harvest` total-row handling / numbered-run filter / 80-pair cap, `columns`/`table` currency-doubt pass, `sideBySide` band/height/bare-number guards — except T131-1 above. (T129 reviewed `same`/`currencyOf` generally for bogus 3-letter codes; the `%`-unit hole is the new, node-verified sub-case.)
- `src/inspect/canonical.ts` — `drawingLines` box/link naming, `canonical` MAX/cut reporting, xlsx/vsdx/dicom/psd/stats/parquet/mobi/cbz/graphml/ged/camt/png-exif branches — except T131-2 and T131-3 above.
- `src/notes/draft.ts` — `putDraft` ink/files fallback to words-only, `takeDrafts` newer-than check + `cleanNotebook` validation of ink/files; no finding.
- `src/notes/store.ts` — `cleanNotebook` id dedup/caps/sanitize, `packNotebook`/`unpackNotebook` fresh ids + missing count + fileBytes cap, `searchNotebook` accent-folded snippet mapping, `uid`, backends; no finding.

### Do-not-refile re-checks
- T129's `namesFrom` Last-First drop (same function/scope), H9-27 (twin-match decimal conflation), H9-36 (namesFrom particles), T42-4 (Indian grouping), T39-5 (TIFF predictor in structure-scan), T93-2 (phone/scan real defect), T101-1 (redact predictor — different file/site), T99/T129 stream.ts reviews.

## Open items carried forward
- T89-2 track.ts Backspace coalescing: stands, needs one live-browser confirmation — do NOT re-file.
- `office/check-package.ts` `whole()` false positives/negatives: still weak, no real-Office trigger found by T122–T131.
- `phone/scan.ts` collapsed-quad toast wording: wording nit only; T93-2 files the real defect.
- `inspect/stream.ts` `decodeWhole` uncapped single-LZW path: weak, needs an LZW-bomb demonstration (no pdf-lib in node here) before filing.
