# T66 top-up — PDFBrick 1.1 round-3 bug hunt

- **Pin:** dev-1.1 @ 26b671a, verified with `git rev-parse HEAD` before starting. Read-only; nothing pushed, fixed, or filed.
- **Method:** re-read ALL landed tables in `hunters8/` (h1–h9, t1–t65, gate-round3.md — 688 finding headers); re-read every file in `src/agent/` end to end (calc, when, compare, ontology, understand, words, evidence, book-ask, here, chat, find, meaning, agent, app-knows, commands, memory, packs, hidden, guide, en, ask-settings, ask-ui, chat-ui, memory-ui); re-read `src/draw/mermaid.ts` end to end; verified 8 findings in node with verbatim copies of the app code (`/tmp/t66/verify.cjs`); the other 6 are direct code reads with exact line references. No live runs (no node_modules in the clone, no Windows box).
- **Count: 14 new — 0 C, 0 H, 0 M, 0 ML, 14 L.** Running total on record: 2,732 (per T55's 2,580 + T56–T65's 152) + 14 (T66) = **2,746** (2,745 if T28-2 is dropped per T35's note that it duplicates hunters7 H2-3).
- **No High or above found.** Every path swept here is a pure reader or question router: the worst case is a wrong, missing or misrouted answer, and the strongest items are T66-5 (a "first fifteen files" limit silently ignored, so a flow runs on all files) and T66-12 (a comparison misreporting wrong-currency files as having no total).

## Findings

### T66-1 — [L] No "% off" branch — "what is 10% off 500" gets no answer — VERIFIED IN NODE

- **Files:** `src/agent/calc.ts:35` (`formulaOf`, the `% of` branch).
- **Mechanism:** the only percent branch is `/^([\d.,]+)\s*%\s*of\s+(-?[\d.,]+)$/` — it needs the literal word `of`. "10% off 500" and "15 percent off 4820" match no branch: the arithmetic branch then fails its character-class test (`of`/`off` are letters), so `formulaOf` returns null and the question is searched in the files instead of computed. A discount is one of the commonest percent sums ("10% off $500" is the shape of every sale question).
- **Verification** (`/tmp/t66/verify.cjs`, verbatim `formulaOf`): `formulaOf('what is 10% off 500')` → null; `formulaOf('what is 15 percent off 4820')` → null; controls `formulaOf('what is 15% of 4820')` → `=15%*4820`, `formulaOf('what is 10% of 500')` → `=10%*500`.
- **Distinct from T65-1** ("15 percent of 4820" needs a literal `%`): different missing piece — T65-1 is the `percent` *word* in the existing `% of` branch; this is the `off` *operator*, a branch that does not exist at all. **Checked in code** (branch shape) + verified in node.

### T66-2 — [L] A negative percent gets no answer — "what is -15% of 4820" returns null — VERIFIED IN NODE

- **Files:** `src/agent/calc.ts:35` (same `% of` branch).
- **Mechanism:** the percent group is `([\d.,]+)` — no leading minus, unlike the amount group which is `(-?[\d.,]+)`. "-15% of 4820" fails the branch (it starts with `-`), and the arithmetic branch rejects it for the letters in `of`, so `formulaOf` returns null. A negative percent is the shape of a price fall or a loss ("down 15% of 4820").
- **Verification** (`/tmp/t66/verify.cjs`, verbatim `formulaOf`): `formulaOf('what is -15% of 4820')` → null; control `formulaOf('what is 15% of 4820')` → `=15%*4820`.
- **Distinct from T66-1:** same line, the other half of the same regex — a missing sign on the percent, not a missing operator word. **Checked in code** + verified in node.

### T66-3 — [L] `asksFor` has no "due date" — the contradiction check is blind to due-date questions — VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:18-24` (`asksFor`, date list), `:26-27` (`disagree` returns false when `asksFor` returns null).
- **Mechanism:** the date list is `when|what date|which date|deadline|until when|expire|expiry|end date|start date`. "What is the due date?" matches none of them — "due date" is not in the list and "what date" needs the two words adjacent — so `asksFor` returns null and `disagree()` returns false without ever reading the files. Two files giving different due dates (March 4 vs March 5) are never flagged contradictory, and the answer is judged `verified`. The same hole covers "payment date", "invoice date", "signing date" and "delivery date" — every `<noun> date` phrasing.
- **Verification** (`/tmp/t66/verify.cjs`, verbatim `asksFor`/`datesIn`/`disagree`): `asksFor('what is the due date?')` → null; `asksFor('what is the payment date?')` → null; `disagree('what is the due date?', [{due Mar 4}, {due Mar 5}])` → false; control `disagree('when is it due?', …same lines…)` → true.
- **Distinct from T59-7 / T60-7 / T61-12 / T62-13 / T62-14 / T64-7** (the contradiction check's money and count readers): those are about what the *value* readers can see; this is the *routing* step before any reader runs — the question is never classified as a date question at all. **Checked in code** + verified in node.

### T66-4 — [L] The contradiction check's amount reader needs a currency marker — two files with bare totals never disagree — VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:14` (`money`, the regex requires `[$€£৳₹]` or `USD|CAD|EUR|GBP|BDT` before the number).
- **Mechanism:** `money()` matches only amounts with a currency symbol or code in front. A file that writes its total bare — "Total 500", "Rent: 600", the shape of many invoices and rent clauses — contributes no value, so `disagree()` finds nothing in either file and returns false. Two files disagreeing 500 vs 600 are never flagged, and the answer is judged `verified`.
- **Verification** (`/tmp/t66/verify.cjs`, verbatim `money`/`disagree`): `money('Total 500')` → `[]`; `money('Total $500')` → `[500]`; `disagree('how much is the rent?', [{Rent: 500}, {Rent: 600}])` → false; control with `$500`/`$600` → true.
- **Distinct from T59-7** (the same reader misreads decimal-comma, Indian, one-decimal and suffix-currency amounts): T59-7 is about amounts the reader *sees but misvalues*, all of which carry a currency marker; this is about amounts it never sees at all because there is no marker. **Checked in code** + verified in node.

### T66-5 — [L] Word-numbers above ten are not understood for page and file counts — "keep the first fifteen pages" drops the page choice, "first fifteen files" runs on all files — VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:32` (`NUM` stops at ten, then twenty/fifty/hundred), `:47-57` (`pagesSaid`, first branch allows only one–ten), `:112` (`if (has('numbers') || !pages) drop('pages')`), `:157-158` (the `first … files` regex allows one–ten plus twenty/fifty/hundred).
- **Mechanism:** two word lists, both short. `pagesSaid`'s first branch is `(\d+|one|two|…|ten)` — "first fifteen pages", "first eleven pages" and even "first twenty pages" (a word `NUM` itself knows) match no branch, so `pagesSaid` returns null and the `pages` step is dropped outright: "keep the first fifteen pages" keeps every page, with no question asked. The file-count regex has the same shape with twenty/fifty/hundred added but still no eleven–nineteen, thirty or forty — "compress the first fifteen files" matches nothing, `s.first` is never set, and the flow runs on *all* files instead of fifteen. Digits work in both places ("first 15 pages" → `1-15`), so the failure is word-numbers only.
- **Verification** (`/tmp/t66/verify.cjs`, verbatim `NUM`/`pagesSaid`/first-regex): `pagesSaid('keep the first fifteen pages')` → null; `pagesSaid('keep the first twenty pages')` → null; `pagesSaid('keep the first eleven pages')` → null; controls `pagesSaid('keep the first ten pages')` → `1-10`, `pagesSaid('keep the first 15 pages')` → `1-15`; first-regex on "compress the first fifteen files" → null, on "compress the first twenty files" → matches.
- **Distinct from T64-11** ("Summarize pages 3 and 5" names no part): that is `partOf` in `here.ts` and a non-contiguous page *list*; this is `pagesSaid`/`first` in `understand.ts` and a *count* said in words. Note `here.ts`'s own `WORDNUM` already knows eleven–twenty — the two word-number tables in the same agent disagree. **Checked in code** + verified in node.

### T66-6 — [L] A bare "letter" paper size is never heard — "set the paper to letter" makes no paper step — VERIFIED IN NODE

- **Files:** `src/agent/words.ts:31` (`BRICK_PHRASES` `paper`: `['fit to', 'paper size', 'a4', 'letter size', 'legal size', 'a3', 'a5', 'us letter']`).
- **Mechanism:** `letter` on its own is not a phrase — it only matches as `letter size` or `us letter`. "Set the paper to letter", "make it letter" and "change the paper to letter" match no paper phrase at all, so no `paper` brick is proposed, even though `understand.ts`'s `paper` case already knows how to set `params.paper = 'letter'` (its regex lists `a4|a3|a5|letter|legal`). The paper size the user named is silently dropped from the flow.
- **Verification** (`/tmp/t66/verify.cjs`, verbatim `findPhrase` + the paper phrase list): "set the paper to letter" → no phrase; "make it letter" → no phrase; "change the paper to letter" → no phrase; controls "set the paper to a4" → `a4`, "fit to letter" → `fit to`, "make it letter size" → `letter size`.
- **Distinct from T64-13** (missing units in the chat calculator): different surface (the workflow agent's brick phrases, not `calc.ts`) and a different list. **Checked in code** + verified in node.

### T66-7 — [L] `sentencesOf` cuts a sentence after "Fig." — a cited sentence can be a fragment — VERIFIED IN NODE

- **Files:** `src/agent/find.ts:215` (`ABBR`, the do-not-cut list), `:216-224` (`sentencesOf`).
- **Mechanism:** the abbreviation guard lists `inc|ltd|co|corp|llc|mr|mrs|ms|dr|st|no|nos|vs|etc|e.g|i.e` and the month abbreviations — but not `fig`. "See Fig. 2 for the layout." splits after "Fig." (the stop is followed by a space and a digit, which the split lookahead accepts), giving the fragments "See Fig." and "2 for the layout." Both `quoteAnswer` (which picks the best-scoring sentence as the answer line) and `summarize` (which drops sentences under 40 characters) then work on fragments: the answer can show "2 for the layout." as the line, and a short sentence split by "Fig." can vanish from a summary entirely. "Fig." is the commonest such abbreviation in technical documents.
- **Verification** (`/tmp/t66/verify.cjs`, verbatim `sentencesOf`): `sentencesOf('See Fig. 2 for the layout. The valve must be closed.')` → `["See Fig.", "2 for the layout.", "The valve must be closed."]`; `sentencesOf('As shown in Fig. 3, the pump runs daily. Check it weekly.')` → `["As shown in Fig.", "3, the pump runs daily.", "Check it weekly."]`; control `sentencesOf('See Mr. Smith for details. He knows.')` → `["See Mr. Smith for details.", "He knows."]`.
- **Distinct from any prior finding:** no earlier table files a `sentencesOf`/`ABBR` gap. **Checked in code** + verified in node.

### T66-8 — [L] "Rotate 270 degrees" turns the pages 90 — VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:139` (`case 'rotate'`: `left|anti-clockwise|counter-clockwise` → 270, `upside|180` → 180, else 90).
- **Mechanism:** the degree number itself is never read. "Rotate 270 degrees" and "turn 270 degrees" match neither the left branch nor the 180 branch, so they fall through to the default 90 — the exact opposite of what was asked, on a value the brick supports (`spot`/`by` takes 270; the brick's own field offers it). "Rotate 180" works, "rotate left" works; only the numeric 270 is silently executed as 90.
- **Verification** (`/tmp/t66/verify.cjs`, verbatim rotate regexes): `rotBy('rotate 270 degrees')` → 90; `rotBy('rotate 90 degrees')` → 90; control `rotBy('rotate left')` → 270.
- **Distinct from any prior finding:** no earlier table files a rotate-degree gap. **Checked in code** + verified in node.

### T66-9 — [L] Median and "how many different" can never be filtered or grouped — "median price for North" gets no answer — CHECKED IN CODE

- **Files:** `src/agent/book-ask.ts:207` (`one()`: `if (o === 'median' || o === 'unique') { … return ws.length || !x ? null : … }`).
- **Mechanism:** `one()` returns null for `median`/`unique` whenever the where-clause list is non-empty. Every filter (a picked value, a time span, an amount limit, a subtotal exclusion) and every grouping (the group's own `more` clauses, passed through `full(o, x.more)`) makes `ws` non-empty, so `full()` returns null and `askGrid` returns null. "Median price for North", "median salary by department" and "how many different products in March" all get no rule answer — while sum, average, max, min and count all work with the same filters, because only the median/unique arm has the `ws.length` guard. The question falls through to the model path if a model is chosen, and to nothing if none is.
- **Distinct from T64-8** ("average price for North and South" returns null): that is the `sets.length > 1 && op !== 'sum' && op !== 'count'` guard for *two* values of one column; this fires for a *single* filter on median/unique, in `one()`, a different line and a different guard. **Checked in code** (the guard is unconditional on `ws.length`; `askGrid` is not exported, so no node run — the trace through `full()` → `one()` is the evidence).

### T66-10 — [L] Grouping by a column with over 2,000 distinct values returns no answer at all — CHECKED IN CODE

- **Files:** `src/agent/book-ask.ts:236` (`if (keys.size > 2000) return null;`, inside the `groupBy` loop of `askGrid`).
- **Mechanism:** once the grouping pass has collected more than 2,000 distinct keys it abandons the whole answer — not a capped list. The grouped path already caps its display at 24 rows with an `of` count (`cap = label ? … : 24`, `of: rows.length > cap ? rows.length : undefined`), so a 2,500-customer "total sales by customer" could have been answered with the top 24; instead it returns null with no note, the same as a question the rules cannot read at all.
- **Distinct from H1-17** (workbook grids read from a 300-row sample, a 30-row heading scan and a 200-column cap): different cap, different function, different cliff — H1-17's caps shape the grid; this one discards a finished grouping. **Checked in code.**

### T66-11 — [L] The model fallback only ever sees a sheet's first 30 columns — CHECKED IN CODE

- **Files:** `src/agent/book-ask.ts:336` (`fromModel`: `g.cols.slice(0, 30).map(…)` builds the workbook description the model is given).
- **Mechanism:** when the rules cannot read a question and a model is chosen, the model is handed the headings and sample values of the first 30 columns only. A question about column 31 or later ("total of the Q4 adjustment" in a 40-column sheet) cannot be answered by the model either — not because the workbook lacks the answer, but because the description never mentions the column. The grid itself holds all 200 columns (`gridOf` caps width at 200), so the rule path can see them; only the model path is cut at 30.
- **Distinct from T62-20** (a workbook with more than 20 sheets is only ever asked about its first 20, and the model fallback only ever sees the first 8): that is the *sheet* cap in `askBooks`/`fromModel` (`grids.slice(0, 8)`); this is the *column* cap in the same function, one line further down. **Checked in code.**

### T66-12 — [L] Compare counts a file in the wrong currency as "without a readable total" — and says the left-out files were "named" when they are only counted — CHECKED IN CODE

- **Files:** `src/agent/compare.ts:33` (`side()`: `without: rows.length - mine.length`, where `mine` is the counted rows whose total's currency equals the majority currency), `src/agent/chat-ui.ts:113` (the check line: `` `${L.without + R.without} file(s) without a readable total left out` ``), `src/agent/chat.ts:251` (the note: "file(s) without a readable total were left out and named").
- **Mechanism:** `without` mixes two different populations — files with no total at all, and files whose total was read perfectly well but in the minority currency (a € invoice in a $ comparison). Both the UI check and the chat note label the whole count "without a readable total", so a user told "2 files without a readable total left out" may go and "fix" files whose totals are fine; the real reason (currency) is never stated. And the chat note's "and named" is false for every left-out file: the `Comparison` object carries no list of them (`Side` has `files` for the counted ones and only a `without` number), so no left-out file is named anywhere in the reply — unlike the `sum` reply, which does name its without-files (`chat-ui.ts:152`).
- **Distinct from H1-18** (mixed-currency totals are added together with no warning): that is about totals being *added* across currencies; this is about files being *excluded* by currency and the exclusion being misreported. The exclusion itself is by design (currencies are never mixed); the reporting is the bug. **Checked in code.**

### T66-13 — [L] A whole-book summary covers only the first 20 chapters — CHECKED IN CODE

- **Files:** `src/agent/here.ts:102` (`summarize`, whole-book branch: `const top = list.filter(m => m.level === Math.min(...)).slice(0, 20)`).
- **Mechanism:** for a whole-file summary the code takes the best sentence of each top-level chapter — but only the first 20 top-level chapters. A book with 25 chapters gets a "summary of the book" drawn from chapters 1–20; chapters 21–25 contribute nothing, with no note that the summary stops early. The per-part sentence cap (`most`, default 7) is a different limit for a single part; this one truncates the book's coverage.
- **Distinct from H1-15** (summaries stop at 400,000 characters): different cap, different line — H1-15 is the character budget in the page loop (`chars < 400_000`); this is the chapter count in the whole-book branch. **Checked in code.**

### T66-14 — [L] "Across" is not a grouping joiner — "total sales across regions" gets no answer — CHECKED IN CODE

- **Files:** `src/agent/book-ask.ts:126` (the `by` regex: `/\b(?:by|per|for each|in each|for every|each) ([\p{L}\p{N} ]+?)(?= …)/u`).
- **Mechanism:** "across" is not in the joiner list, so "total sales across regions" parses no grouping. "Regions" is still recognised as the Region column (`named()` matches it), but the leftover word "across" is not in the `ASKING` set, so the `rest` check at the end of `askGrid` finds an unexplained word and returns null. "Total sales by region" and "total sales per region" both work; the equally ordinary "across regions" does not.
- **Distinct from T65-18** ("total sales by region per month" answers by region only): that is `per` as a *second* grouping joiner inside an already-parsed `by` clause; this is `across` as the *first* (and only) joiner, which never starts a grouping at all. **Checked in code** (regex level + a trace of `askGrid`'s `rest` check, per the T63-20/21 precedent).

## Checked and dropped (not findings)

- **Stamp "top right"** — dropped: the stamp brick's default `spot` is already `'tr'` (`src/workflow/steps.ts:88`), so "stamp it top right" lands top-right by default. No bug.
- **Mermaid `&apos;` shown literally** — dropped, same class as T58-10: T58-10 already files "a named entity other than `&quot;`/`&amp;` is shown literally" (`src/draw/mermaid.ts:21`, `unquote` decodes only those two). Filing `&apos;` separately would be padding on that finding.
- **"Summarize pages 3, 5" (comma-joined page list)** — dropped, same missing branch as T64-11 ("pages 3 and 5"): `partOf` (`src/agent/here.ts`) has no branch for a non-contiguous page list in either spelling.
- **Trailing currency codes other than INR (AUD, CHF, JPY…)** — dropped, same mechanism as T65-6: `restOf`'s currency-word list (`src/agent/ontology.ts`) holds only usd/cad/eur/gbp/bdt, so any other code voids the question the same way INR does.
- **"Dozen"/"copies" and other count nouns in the contradiction check** — dropped, same family as T60-7, T62-14 and T64-7: `counts()` (`src/agent/evidence.ts:15`) knows a fixed noun list and each filed gap is one more noun; no new mechanism was found.
- **Mermaid direction lines, `direction LR` at top level** — dropped, same mechanism as T1-20: the line loop in `src/draw/mermaid.ts` skips every `direction` line, subgraph or not, and only the header direction is used.
- **The 12-combination cap in `askGrid`** (`sets.length > 12` → null) and the `records * keys.size > 20_000_000` product cap — dropped: combinatorial guards with no observed wrong answer, not a silent cliff in ordinary use.
- **T19–T65 drops re-verified:** the overturn pattern held — no further drop was found to be wrong on re-reading. In particular T64's "41+ character token" drop stands (dupe of H1-5), and the sanitizer element/content-type claims re-checked by T55 stand (no new element or content type turned up in this sweep).

## Areas covered this sweep

- **Ask/question surfaces, end to end:** `src/agent/calc.ts` (every branch: convert, `% of`, arithmetic), `when.ts` (`whenSaid`, `datesIn`, `fromThen`), `compare.ts` (`sidesOf`, `rowsOf`, `side`, `compare`), `ontology.ts` (SIGNS, KIND_WORDS, CUR, `money`, `totalOf`, `partiesOf`, `idsOf`, `dueOf`, `kindOf`, `askOf`, `restOf`, `filterBy`, `totals`, `sameName`, `linked`), `understand.ts` (every brick-setting branch, `pagesSaid`, `nameSaid`, `targetsSaid`, `watermarkText`, follow-up and ordering logic), `words.ts` (KIND_WORDS, BRICK_PHRASES, TARGET_WORDS, STAMPS, GLUE, VOCAB, `plain`, `distance`, `tokens`, `findPhrase`), `evidence.ts` (`asksFor`, `money`, `counts`, `disagree`, `judge`, `parts`), `book-ask.ts` (`gridOf`, `askGrid`, `askCell`, `overview`, `errors`, `fromModel`, `askBooks`), `here.ts` (`chapters`, `spanOf`, `partOf`, `docAsk`, `summarize`, `inOwnWords`), `chat.ts` (the full `respond` routing, clock branch, `toolsFor`, `aboutMe`, `intent` via `find.ts`), `find.ts` (`terms`, `stem`, `chunks`, `match`, `retrieve`, `answers`, `filesAbout`, `headingsApart`, `sentencesOf`, `quoteAnswer`, `quotesHold`, `grounded`, `answer`, `intent`, `subjectOf`), `meaning.ts` (`tokenizer`, `pieces`, `loadMeaning`, `nearestIntent`), `agent.ts` (`remember`, `learn`, `recall`, `hint`, `resolveBrick`, `fromModel`, `propose`), `app-knows.ts` (`named`, `counted`, `askApp`), `commands.ts` (`commandsFor`), `memory.ts` (`store`, `spelledOut`, `teaching`, `usedFor`, `learnRephrase`, `Capped`), `packs.ts`, `hidden.ts` (`aimedAtAI`, `hiddenPages`), `guide.ts`, `en.ts`, `ask-settings.ts`, `ask-ui.ts`, `chat-ui.ts` (including the compare rendering), `memory-ui.ts`.
- **Mermaid/draw paths:** `src/draw/mermaid.ts` end to end (`looksLikeMermaid`, `parseMermaid`, `layers`, `mermaidClip`); the only live gaps are the entity class already filed at T58-10 and the direction handling already filed at T1-20.
- **Cross-feature interactions:** compare's `without` against its two wordings (chat.ts note vs chat-ui.ts check); the `sum` reply's without-list (names files, so not the same bug); the open-workbook vs named-workbook ordering (H1-4, stands); the model fallback's sheet cap (T62-20) vs its column cap (new, T66-11).
- **High-or-above sweep — nothing found.** No silent data loss, crash/hang, or security-boundary hole beyond what is already on record in the veins covered. Every path swept here is a pure reader or question router; the worst case is a wrong, missing or misrouted answer.
