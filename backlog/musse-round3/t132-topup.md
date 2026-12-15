# T132 top-up — PDFBrick 1.1 round-3 bug hunt

- Pin: dev-1.1 @ `26b671a` (HEAD `26b671a4e6aef31578a428f130ca049a0b50cbf1`, verified by `git rev-parse` this run)
- Read-only: nothing pushed, fixed, or filed.
- Scope: weak-note re-verification from T131 (decodeWhole LZW path — now demonstrated in node; whole() trigger; phone/scan toast) + top-up sweep of lightly swept siblings (inspect/a11y + across + consistency + doc-tests + font-doctor + fusion + preflight + structure-tree + cmp-report, research/add + check-cites + cite-field + compile + formats + library + styles + write-cite + bibtex + ref, notes/interop + notebook, phone/scan).
- Count: **1 finding — 0 C, 0 H, 0 M, 1 ML, 0 L**
- Running round-3 total after T132: **1239 = 0 C, 20 H, 19 M, 287 ML, 913 L** (was 1238 before this run)

### T132-1 [ML] — decodeWhole decodes a single non-Flate stream with no size cap, so a small LZW stream can fill memory (src/inspect/stream.ts:25) — verified in node with a hand-built PDF-LZW codec (EarlyChange=1, MSB-first, encoder/decoder code streams verified in sync over all 2898 codes): a 3,996-byte LZW stream decodes to 4,194,304 bytes (1050×, round-trip exact), and decodeCapped's own table says LZW grows 4096×, so a 128 KiB stream reaches the 512 MiB cap, yet decodeWhole's only guard is Flate-only and the path returns decodePDFRawStream(o).decode() unchecked, while callers decode untrusted streams through it (find-elsewhere.ts:97 content streams, :125 XMP, :207 embedded files; redact.ts:215 pictures) — fix: apply decodeCapped's worst-case pre-check (raw.length × 4096 for LZW) to the non-Flate path in decodeWhole.

## Drop ledger — checked and dropped this run

### Weak notes re-examined (T131 carry-forwards)
- `inspect/stream.ts` `decodeWhole` uncapped single-LZW path — CLOSED, filed as T132-1 above: demonstrated in node with a from-scratch PDF-LZW codec (the first attempt desynced at the 9→10-bit width change — the encoder must bump when `next` reaches 2^nbits, the decoder one code earlier at `next + 1`, the classic early-change lag; after fixing, all 2898 codes matched and EOD was reached). 3,996 bytes → 4,194,304 bytes, 1050×, round-trip exact. No pdf-lib in node here, so the demonstration is the format's expansion plus the code-reading that decodeWhole passes the raw bytes straight to pdf-lib's decoder with no check; the 4096× worst case is decodeCapped's own documented number.
- `office/check-package.ts` `whole()` false positives/negatives — re-read again: UTF-16 BOM returns true unconditionally, root regex on first 64 KB, trailing 4 KB endsWith check. Still no real-Office trigger (Office writes UTF-8; a >8 MB part truncated mid-way would not end with `</root>`; a BOM-less UTF-16 part is not something Office produces; a >64 KB prolog or a giant trailing comment is contrived). Still weak, not filed. Carried forward as open.
- `phone/scan.ts` collapsed-quad toast — wording nit only; the real defect is T93-2 (degenerate quad divides by zero, solid-black page), and the W/H = 0 ImageData edge was explicitly noted-but-not-filed by T93 (throws inside render's existing try/catch as a "could not be made" toast, not silent corruption). Not filed.

### Areas swept with no new finding
- `src/inspect/a11y.ts` — inherited `/Tabs` on the Pages node would be missed (`p.node.lookup` does not inherit; preflight.ts itself uses `getInheritableAttribute` for Resources, proving lookup is direct) — but already on record (hunters1 M38 / data.md ML17, per T2/T37), not re-filed. Tagged/language/title/text/figure/field/font checks otherwise held.
- `src/inspect/across.ts` — `norm` number-vs-words grouping, OWN-label suppression, all-own rule, missing-label two-thirds rule; no finding.
- `src/inspect/consistency.ts` — TOTAL/PLAIN/ASIDE/NOT_ADDED label rules, `tableTotals` rounding bands, `day()` month validation, KIND/own-sentence date gating, PAGE_REF/LABEL_REF `elsewhere` guard, `joinBroken` carry/column/header handling; no finding.
- `src/inspect/doc-tests.ts` — `condition` op parsing, `valid` regexes, `readTests` UNREADABLE shaping, `valuesIn` last-cell value (T99 and T130 both reviewed and passed it — not re-filed), `compared` unit/word/date branches, `readingTests` totals/dates/refs/section/value, `isSigned` ByteRange fallback; no finding.
- `src/inspect/font-doctor.ts` — `bare` subset/CMap stripping, `fontsOf` CID-descendant handling, `tally` fixed/unsure/order counting, `health`/`shares`; no finding (T99/T103 re-checks stand).
- `src/inspect/fusion.ts` — `rowKeys` greedy matching (old values keyed by label, new by key, but both sides use the label as the match prefix, so it is consistent), `fuseBook` column/row carry-over and failed-file retention, `liveSpan`/`parseLive`, `fusedValues`; no finding.
- `src/inspect/preflight.ts` — `tokens` (the 11 inert mis-corrections are deliberately not filed), `drawnOf` form/pattern recursion and `followed` dedup, `placed` DPI math, profile checks (fonts/lowres/colour/trim/bleed/sizes/intent/lzw/xfa/encrypted/scripts/appearance); no finding.
- `src/inspect/structure-tree.ts` — outline/tag/page trees with `seen` cycle guards, DEEP/max caps; no finding.
- `src/inspect/cmp-report.ts` — RTL is `ar` only, which is correct: the app speaks six languages (en, fr, es, ar, bn, zh) and Arabic is the only RTL one (i18n.ts:7,11). No finding.
- `src/research/add.ts` — `addPdf` damaged-file fallback, `keysFor` dedup, `addText` DOI-placeholder tags and title+year dedup; no finding.
- `src/research/check-cites.ts` — broken/needs/nolist/unlisted/uncited/noyear/stale rules, first-40-letters fallback, exact-then-prefix matching; no finding.
- `src/research/cite-field.ts` — `citeField` NBSP places, `readCiteField` `\l`-before-`\m` Word order, tag filter; no finding.
- `src/research/compile.ts` — `compile` live-item/value/chart/claim/book states, `updateText` counted-first no-touch rule, `rebuild`, `claimChecked`; no finding.
- `src/research/formats.ts` — `readRis` (20,001-cap overshoot is T130's noted trivial), `fromCsl`/`readCsl`, `findDois`/`validIsbn`/`findIsbns`/`findArxiv`, `sniffRefs`; no finding.
- `src/research/library.ts` — `stateOf` entirely-against → 'needs' is H9-30, already filed; `shortName`/`namesLine`/`citeCounts`/`matchSources`/`cleanSource`/`cleanFinding`/`removeSource` shared-fid guard; no new finding.
- `src/research/styles.ts` — APA/IEEE/MLA/Chicago/Harvard entry/cite/bibliography, `letter`/`ord`/`dateParts`/`loc`; the no-author path is T130-1, the rest stands (T87 re-check).
- `src/research/write-cite.ts` — `pickCitation` picker/search/paging/passage fill, `citationHtml`, `refreshCitations` IEEE reordering, `bibParagraphs`, `evidenceCard` positioning; no finding.
- `src/research/bibtex.ts` + `ref.ts` — `parseBib` macro/cutOff handling, `untex` (the `\t`/`\d`/`\b` accents are deliberately not filed), `bibNames` suffix drop is H9-35, braced-org split is T3-25, `writeBib` braced-month is H9-34/T87-3, `flipName` capitalised particles is T87-1, `refTag`/`cleanRef`/`normDoi`/`yearOf`/`pageRange`/`initials`; no new finding.
- `src/notes/interop.ts` — `fromEnex` CDATA escaping, MD5-keyed resources, 20 MB in-page image rule, `fromMarkdown` front-matter/task-list/picture handling, `fromHtml`/`fromKeep`/`onePage`, `importNotes` zip/section/file accounting, `toMarkdown` block/inline conversion, `exportMarkdown`/`exportEnex` (p.at always set by `newPage`, store.ts:23, so `stamp(p.at)` cannot throw on an undefined date); no finding.
- `src/notes/notebook.ts` — `openNotes` double-open guard, `flush`/`keep` autosave, `fillLists` search cap, ink cap toast, `asPicture` JPEG/WebP detection, `delpage`/`delsec` UI-guarded single-item cases, `importNotebook`/`importFromApps`, `toWrite` checklist conversion, tab/Escape/paste wiring; no finding.

### Do-not-refile re-checks
- T93-2 (scan.ts degenerate quad) and its W/H = 0 note; hunters1 M38 / data.md ML17 (a11y inherited `/Tabs`); H9-30 (library `stateOf` entirely-against); H9-34/H9-35/T87-1/T87-3/T3-25 (bibtex/ref); T99/T130 (doc-tests `valuesIn`, stream.ts prior reviews); T99/T129 (stream.ts reviews — T132-1 is the new, demonstrated sub-case, not a re-read); T101-1 (redact predictor — different defect, same file as one T132-1 caller); the 11 inert tokens() mis-corrections (deliberately not filed); T89-2 track.ts Backspace coalescing (stands, needs live-browser confirmation — do NOT re-file).

## Open items carried forward
- T89-2 track.ts Backspace coalescing: stands, needs one live-browser confirmation — do NOT re-file.
- `office/check-package.ts` `whole()` false positives/negatives: still weak, no real-Office trigger found by T122–T132.
- `phone/scan.ts` collapsed-quad toast wording: wording nit only; T93-2 files the real defect.
