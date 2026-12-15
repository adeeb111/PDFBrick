# T130 top-up — PDFBrick 1.1 round-3 bug hunt

- Pin: dev-1.1 @ `26b671a` (HEAD `26b671a4e6aef31578a428f130ca049a0b50cbf1`, verified by `git rev-parse` this run)
- Read-only: nothing pushed, fixed, or filed.
- Scope: weak-note re-verification from T129 (office/check-package whole(), phone/scan toast) + top-up sweep of lightly swept siblings (inspect/a11y + cmp-report + doc-tests + consistency + structure-tree + font-doctor + fusion + across + preflight, reader/board, notes/interop + notebook, research/add + check-cites + cite-field + compile + formats + library + styles + write-cite).
- Count: **1 finding — 0 C, 0 H, 0 M, 0 ML, 1 L**
- Running round-3 total after T130: **1234 = 0 C, 20 H, 19 M, 285 ML, 910 L** (was 1233 before this run)

### T130-1 [L] — Harvard bibliography repeats the title for a work with no author (article/chapter/conference) (src/research/styles.ts:harvard) — verified in node with the real code: `head` falls back to the italic title when there is no author, but the article/chapter body still prints the quoted title, so the entry reads `<i>Climate Policy After 2020</i> (2020) ‘Climate Policy After 2020’, <i>Nature Climate</i>, 10, pp. 100–110.` (book/thesis/web are saved only because the `body.replace(I(r.title), '')` strip matches their italic title; the no-author thesis leaves a stray `. .` instead) — fix: in harvard(), when there is no author, drop the title from the body the same way the italic-title strip does for books (or build the head from the body), so the title appears once.

## Drop ledger — checked and dropped this run

### Weak notes re-examined (T129 carry-forwards)
- `office/check-package.ts` `whole()` false positives/negatives — re-read: UTF-16 BOM returns true unconditionally, root regex on first 64 KB, trailing 4 KB endsWith check. Still no real-Office trigger (Office writes UTF-8; a >8 MB part truncated mid-way would not end with `</root>`; a >64 KB leading comment or a BOM-less UTF-16 part is not something Office produces). Still weak, not filed. Carried forward as open.
- `phone/scan.ts` collapsed-quad toast — wording nit only; T93-2 files the real defect. Not filed.

### Areas swept with no new finding
- `src/inspect/a11y.ts` — tagged/language/title/real-text/pictures/fields/tab-order/fonts/manual rows; the all-pages-empty double-negative wording is T115-4, already filed; `walk()` has no seen-set but the depth-60 cap terminates it; `fontSets` seen-set + depth 8 hold.
- `src/inspect/cmp-report.ts` — RTL set matches the app's six languages (ar is the only RTL, `src/i18n/i18n.ts:11`); the 5,000-row cap with full tally is T2-8, already filed.
- `src/inspect/doc-tests.ts` — `condition`/`valid`/`readTests` (5000-read vs 200-write cap, UNREADABLE shaping), `valuesIn` last-cell value, `compared`/`compare` unit/word/date branches, `readingTests` totals/dates/refs/section/value, `isSigned` ByteRange fallback; no concrete new defect (the `compared()` word/unit tangle has no established wrong answer).
- `src/inspect/consistency.ts` — TOTAL/SUB/PLAIN/ASIDE/NOT_ADDED guards, `tableTotals` rounding/whole-number rule, DATE/KIND/own-sentence date gating, PAGE_REF/LABEL_REF `elsewhere` and caption guards, `joinBroken` carry/rowPages bookkeeping; no new finding.
- `src/inspect/structure-tree.ts` — `outlineTree`/`tagTree`/`pageTree` seen-set cycle guards and DEEP 60 cap (T103 re-check stands); no finding.
- `src/inspect/font-doctor.ts` — `bare()`/STANDARD/CID skip/same-name worst-of merge/`tally` position-key dedup/`shares()` (T99 re-check stands); the indirect-enumeration filter requires `Type === '/Font'`, but a font dict without Type is still reached via page Resources when inline, and no producer case was established — not filed.
- `src/inspect/fusion.ts` — `rowKeys` telling-value matching and the 200-hit window, `fuseBook` column/row stability and failed-file retention, formula-as-text guard, `liveSpan`/`parseLive` escaping; no finding.
- `src/inspect/across.ts` — `norm` amount-vs-words, OWN-label suppression, majority/odd and two-thirds missing rules; no finding.
- `src/inspect/preflight.ts` — `tokens()` ID/EI scan, `csKind` depth-4 cap, `walk()` form/pattern memoisation and depth cap, `placed` DPI math, lowres `worst` guard, archive intent/LZW/XFA/attachments checks (T99/T115 re-checks stand); no finding.
- `src/reader/board.ts` — `collect` 2000-char slice is T9, already filed; `goTo` fid-then-name fallback, `showClips` grouping, `wrapLines` 42/7 truncation, `toBoard` column layout and per-card source/page; no new finding.
- `src/notes/interop.ts` — `fromEnex` MD5 dedup and resource caps, `checklists` mark trimming, `fromMarkdown` front-matter/task lists, `fromKeep` trashed/attachment handling, `importNotes` zip section mapping and keep-notes twin skip, `exportMarkdown`/`exportEnex` (ENML allowlist, `]]>` escape); `exportEnex` `stamp(p.at)` is safe because `newPage` always sets `at` (`src/notes/store.ts:23`); no finding beyond T121-2.
- `src/notes/notebook.ts` — open/double-open guard, draft flush on pagehide/beforeunload, delete page/section buttons hidden at 1 (so the `sec.pages[0]`/`page` fallbacks are unreachable), ink 4000-point split and LIMITS caps, `asPicture` 1600 px cap, `selectedBlocks` edge trimming, checklist click zone, `importNotebook`/`importFromApps` flows; no finding.
- `src/research/add.ts` — `addPdf` damaged-file fallback and known-file dedup, `addText` DOI-title sources and dedup key; no finding.
- `src/research/check-cites.ts` — `broken`/`needs`/`nolist`/`unlisted`/`uncited`/`noyear`/`stale` logic; `needMark` is always the non-empty `[needs a source]` at both callers, so the `split(needMark)` edge is unreachable; no finding.
- `src/research/cite-field.ts` — `citeField`/`readCiteField` `\m`/`\p`/`\l` ordering; all callers pass non-empty items (assemble.ts guards `items.length`), so the empty-items crash is unreachable; no finding.
- `src/research/compile.ts` — `compile` item/value/chart/claim/book/file states, `updateText` counted-first guard, `rebuild` ordering; the `clip((it as {text}).text)` path on a pic looks like a crash, but every constructor of a pic `live` ref carries a chart (`src/office/sheet.ts:1726` via viz `ref` at `src/viz/studio.ts:119`, `src/workspaces/draw.ts:899` via `insertChart`), so the no-chart pic is unproven — not filed.
- `src/research/formats.ts` — `readRis` continuation lines and 20,000 cap (finish() can add one past it: 20,001 at most, too trivial to file), `fromCsl`/`readCsl` id/tag handling, `findDois`/`validIsbn`/`findIsbns`/`findArxiv`/`sniffRefs`; no finding.
- `src/research/library.ts` — `cleanSource`/`cleanFinding` validators, `removeSource` shared-fid guard, `citeCounts`/`matchSources`/`shortName`/`namesLine`; `stateOf` entirely-against → 'needs' is H9, already filed.
- `src/research/styles.ts` — APA/IEEE/MLA/Chicago letter/ord/dateParts/`cite` IEEE ranges (T87 re-check stands) — except T130-1 above.
- `src/research/write-cite.ts` — `pickCitation` search/paging/passage fill, `citationHtml`, `refreshCitations` IEEE reordering, `bibParagraphs`, `evidenceCard` positioning; no finding.

### Do-not-refile re-checks
- T115-4 (a11y all-pages-empty wording), T2-8 (cmp-report 5,000-row cap), T9 (collect 2000-char truncation), T93-2 (phone/scan real defect), H9 (research/library stateOf entirely-against), T121-2 (interop), T99/T103 (font-doctor, structure-tree, preflight, consistency, doc-tests, fusion re-checks), T87 (styles.ts read, no finding — T130-1 is the no-author path it missed).

## Open items carried forward
- T89-2 track.ts Backspace coalescing: stands, needs one live-browser confirmation — do NOT re-file.
- `office/check-package.ts` `whole()` false positives/negatives: still weak, no real-Office trigger found by T122–T130.
- `phone/scan.ts` collapsed-quad toast wording: wording nit only; T93-2 files the real defect.
