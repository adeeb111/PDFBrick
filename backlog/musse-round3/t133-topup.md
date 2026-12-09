# T133 top-up — PDFBrick 1.1 round-3 bug hunt

- Pin: dev-1.1 @ `26b671a` (HEAD `26b671a4e6aef31578a428f130ca049a0b50cbf1`, verified by `git rev-parse` this run)
- Read-only: nothing pushed, fixed, or filed.
- Scope: weak-note re-verification from T132 (whole() trigger; phone/scan toast) + top-up sweep of lightly swept siblings (inspect/amount + canonical + collect + detective + hash + linediff + simulate + size + structure-scan + twin-match; research/analyze + meta + search; notes/draft + store; phone/link).
- Count: **3 findings — 0 C, 0 H, 0 M, 0 ML, 3 L**
- Running round-3 total after T133: **1242 = 0 C, 20 H, 19 M, 287 ML, 916 L** (was 1239 before this run)

### T133-1 [L] — readNumber rejects a space-grouped amount that also groups with a comma or dot, so "1 234,567" stays text while "1 234 567" and "1,234,567" both read as 1,234,567 (src/inspect/amount.ts:67-68) — verified in node with the verbatim readNumber: "1 234,567" → null and "1 234.567" → null, because the body has its spaces stripped before the single-separator branch, leaving int "1234" (4 digits) which the frac-length-3 rule rejects, even though the later space-group check would pass "1 234" — fix: run the space-group validation on the int part before the length check, or strip spaces after deciding thousands-vs-decimal.
### T133-2 [L] — quantities() never sees a currency written after the number or as €, so a cost disagreement written "1,200 EUR" vs "900 EUR" (or "€1,200" vs "€900") is never flagged (src/research/analyze.ts:10-11) — verified in node with the verbatim quantities/disagreements: "costs were 1,200 EUR in 2020 and 900 EUR in 2021" → [] and "the price was €1,200 and €900" → [] with disagreements [] while "$1,200 and $900" → two USD quantities and the ms control pair does disagree, because the regex only accepts $, USD, EUR or CAD as a prefix and the UNIT set's USD/EUR/CAD are never matched as a suffix — fix: accept an optional trailing currency code/sign in the quantity regex (distinct from T4-11 decimal-comma, T46-3 grouping and T51-6 sign, all different branches of the same regex).
### T133-3 [L] — mentions() flags a changed total inside a longer number, so simulating "1,234" → "2,000" reports the sentence "The total due is 1,234.00 including tax" as also saying the old value (src/inspect/simulate.ts:154-155) — verified in node with the verbatim mentions: the 1,234.00 page is flagged alongside the genuine "Total due: 1,234 as agreed" page, because the after-boundary check rejects only a following digit, not "." or ",", so the integer part of a decimal is treated as a whole-number mention — fix: reject a following "." or "," that is itself followed by a digit, the same way a preceding digit is rejected.

## Drop ledger — checked and dropped this run

### Weak notes re-examined (T132 carry-forwards)
- `office/check-package.ts` `whole()` false positives/negatives — re-read again: UTF-16 BOM returns true unconditionally, root regex on first 64 KB, trailing 4 KB endsWith check (trailing whitespace/comments stripped). Still no real-Office trigger (Office writes UTF-8; a >8 MB UTF-16 part, a >64 KB prolog, or a giant trailing comment is contrived; the `</root>`-after-comment case is handled by the trailing strip). Still weak, not filed. Carried forward as open.
- `phone/scan.ts` collapsed-quad toast — wording nit only; the real defect is T93-2 (degenerate quad divides by zero, solid-black page), and the W/H = 0 ImageData edge was explicitly noted-but-not-filed by T93 (throws inside render's existing try/catch as a "could not be made" toast, not silent corruption). Not filed. Carried forward as open.

### Areas swept with no new finding
- `src/inspect/canonical.ts` — HAR "-0.0 KB" is T131-2, mesh "Infinity to -Infinity" is T131-3; DICOM 64-bit HMAC tokens, xlsx sort, CBZ sha, ged/camt header skip, png/jpg EXIF fallback otherwise held.
- `src/inspect/collect.ts` — `keyOf` inv/number normalisation, `pairsIn` sticky PAIR loop, `tableKind` 2-col/grid/list rules, `same` is T131-1, `currencyOf`, `harvest` total-row and 80-pair cap, `sideBySide` RTL swap and bare-number gating; no new finding.
- `src/inspect/detective.ts` — `countActions` JS/launch/URI/fileLink/remote/media counting (a /GoTo with /F is not a spec action — remote go-to is /GoToR), media-own Next/AA pruning, version max(header, catalog), XFA script counting, hidden-text OCR-vs-plain split, font/font-descriptor handling, V>=4 encryption wording; no new finding.
- `src/inspect/hash.ts` — md5 verified in node against Node crypto on 10 vectors including the 55/56/64-byte padding boundaries: all OK. Not a finding.
- `src/inspect/linediff.ts` — prefix/suffix trim, patience-diff anchors, `settle` del/add pairing, `inLine` word merge; no new finding.
- `src/inspect/simulate.ts` — `model` start/products/totals inference, `groups` since/every/totals accumulation with grand reset, `formatLike` grouping preservation, `asFormulas` SUM ranges and bijective column names; no new finding beyond T133-3.
- `src/inspect/size.ts` — `sizeOf` estimates, reachability marking, thumbnail/SMask handling, earlier-saves counting (first-copy-adds rule), loose-estimate scaling and largest-part give-way; T98-4 (streams counted as earlier copies) stands, not re-filed.
- `src/inspect/structure-scan.ts` — xref-stream W/Predictor/unPng handling, 8 MB unpack cap, `savedAt` timezone handling, classic-xref subsection parsing, linearized first-page-section skip, versions-vs-saves design (final save deliberately not in `versions`); T98-3 (trailing-junk phantom save) and T129-1 (freed-check O(n²)) stand, not re-filed.
- `src/inspect/twin-match.ts` — `numbers` separator stripping is H9-27 (do not re-file), `alike` length/number/heading weighting, `align` 4M-cell cap fallback, heading-mode stretches; no new finding.
- `src/research/analyze.ts` — `disagreements` 5% rule and settled/against skips, `byYear` 60-year span rule, `screening` (blank reason is T131-4), questions localStorage cap; no new finding beyond T133-2.
- `src/research/meta.ts` — `guessMeta` title/author/year/abstract/keywords/container heuristics, `JUNK_TITLE`/`JUNK_AUTHOR` guards, title case-folding; `namesFrom` lowercase-particle gap is H9-36, already filed — not re-filed (verified: it is the same regex, not a new sub-case).
- `src/research/search.ts` — `fromOpenAlex`/`merge`/`findPapers`/`byDoi`; the OpenAlex DOI URL uses `encodeURIComponent(doi)` where the docs show the DOI unencoded, but whether the live API rejects %2F could not be verified from here (no live check available to this run), so it is NOT filed — needs one live-API check, not a guess.
- `src/notes/draft.ts` — `putDraft` quota fallback to words-only, `takeDrafts` newer-only guard and `cleanNotebook` re-validation of ink/files; no new finding.
- `src/notes/store.ts` — `cleanNotebook` caps/ID rules/sanitising, `unpackNotebook` fresh-ids and missing-file accounting, `packNotebook` stored-not-packed files, `searchNotebook` accent-folded snippet mapping; T98-2 (inkChars unenforced) stands, not re-filed.
- `src/phone/link.ts` — QR auto-version, `WEB_APP` constant matching the printed "pdfbrick.com/app", copy-link fallback, Escape/backdrop close; no new finding.

### Do-not-refile re-checks
- T131-2 (canonical HAR -0.0 KB); T131-3 (canonical mesh Infinity bounds); T131-1 (collect `same` percent); T131-4 (analyze blank screening reason); T98-2 (store inkChars); T98-3 (structure-scan trailing-junk phantom save); T98-4 (size earlier-saves stream text); T129-1 (structure-scan freed-check hang); T99-1 (amount sub-one comma-decimal flag); H9-27 (twin-match decimal conflation); H9-36 (namesFrom lowercase particles); T87-1 (flipName capitalised particles); T4-11/T46-3/T51-6 (quantities decimal-comma/grouping/sign — T133-2 is the new trailing-currency sub-case, not a re-read); T89-2 track.ts Backspace coalescing (stands, needs live-browser confirmation — do NOT re-file).

## Open items carried forward
- T89-2 track.ts Backspace coalescing: stands, needs one live-browser confirmation — do NOT re-file.
- `office/check-package.ts` `whole()` false positives/negatives: still weak, no real-Office trigger found by T122–T133.
- `phone/scan.ts` collapsed-quad toast wording: wording nit only; T93-2 files the real defect.
- `research/search.ts` OpenAlex DOI lookup: `encodeURIComponent(doi)` in the `/works/https://doi.org/…` path vs the docs' unencoded form — needs one live-API check to confirm or clear; not filed as a guess.
