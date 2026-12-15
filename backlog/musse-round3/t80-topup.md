# T80 top-up — PDFBrick 1.1 round-3 bug hunt

- **Hunter:** T80
- **Pin:** dev-1.1 @ **26b671a** (verified `git rev-parse HEAD` = `26b671a4e6aef31578a428f130ca049a0b50cbf1` before starting)
- **Scope:** read-only; nothing pushed, fixed, or filed. No live runs (no Windows box); node v24.22.1 used only to run verbatim copies of app code, labelled below.
- **Result: 25 new findings — 0 C, 0 H, 0 M, 4 ML, 21 L.** Running round-3 total: 959 + 25 = **984 (0 C, 20 H, 18 M, 258 ML, 688 L)** — using the before-total supplied with this task (959 = 0 C, 20 H, 18 M, 254 ML, 667 L).
- **Headline:** 25 more L/ML in the still-producing Ask veins: 16 more `asksFor` money words, 16 more `counts()` nouns plus its spelled-out magnitudes, 15 more `SAME` pairs, 26 more `ABBR` entries, 9 more `idsOf` labels, 13 more `docAsk` go-verbs + 8 summary words, a `whenSaid` since-last misread plus last-night/morning gaps, 12 more `totalOf` labels, `partiesOf` mangling &-names and titled/initialled names, 8 non-numbered `chapters()` headings, the WORDNUM twenty-one misread (chapter twenty-one lands on chapter 20), 12 more calc units, 10 more `NEG` words, 14 more `STAMPS`, 8 more `aboutMe` shapes, 8 more `compare` kinds, 37 more book-ask nouns, 21 more Ask `ASKING` nouns, 12 more `askOf` kinds, 11 more Vault determiners, trailing symbols in Vault `amountsIn`, trailing currency words and space-grouped/decimal-comma misreads in evidence `money()`.

## Method

Re-read all landed `hunters8/` tables (h1–h9, t1–t79, gate-round3.md — t77/t78/t79 in full, finding headers of the rest plus their drop ledgers) plus prior-round reports and hunters1–hunters7 / workflow-studio tables for dedupe. Then swept `src/agent/` (ontology, when, find, here, compare, evidence, calc, words, understand, book-ask) and `src/library/vault.ts`.

Verification harnesses (all under `/tmp/t80/`, a copy of T79's `/tmp/t79/` re-verified verbatim against this pin apart from `.ts` import suffixes, the T71/T72 `memory.ts` parameter-property rewrite, and import-only stubs: `office/formula.ts` Calc stub, `bricks/registry.ts` + `builders.ts`, `database/model.ts` localOrder `'mdy'`, `office/formula-book.ts` + `office/book-stubs.ts` with a FakeCalc whose `evaluate()` throws, so a `null` return proves the question dies at a rule gate): `runT80.mjs` (ontology/when/evidence/find/here/calc/understand/vault/compare/book-ask) and `runT80b.mjs` (titled-name parties, WORDNUM on a 25-chapter outline, book-ask tail). Unique paths per probe doc throughout (T78's `factsOf` cache lesson). Note: the ABBR probe's first-pass "ok" labels for ft./sq./tsp./etc. were a case-sensitive detector bug — the printed sentence arrays show all 26 split after the abbreviation.

---

### T80-1 — [L] `asksFor` has no "subsidy", "bursary", "scholarship", "annuity", "severance", "alimony", "postage", "shipping", "freight", "handling", "courier", "endowment", "fellowship", "upkeep", "maintenance" or "brokerage" — sixteen more money words whose disagreements are never checked — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:20` (money alternative — none of the sixteen).
- **Mechanism:** none is a money word, so `asksFor` returns null, `disagree()` returns false without looking, and the contradiction check never runs.
- **Verification (node, real `evidence.ts`):** `asksFor('what is the X')` for all sixteen → `null` (16/16); control `asksFor('what is the fee')` → `"money"`.
- **Fix hint:** extend the money alternative with the sixteen (same shape as the T79-5 fix).
- **Distinct from** T68-19, T71-1, T73-4, T74-1, T75-2, T76-1, T78-10 and T79-5 — different words in the same list; the T75-drop thing-words (mortgage, escrow, collateral, capital, funding, credit, debit, offer, quote, rate, advance, overdraft, sponsorship) are not re-filed.

### T80-2 — [L] `counts()` reads no books, chapters, sections, paragraphs, sentences, tables, figures, questions, answers, rooms, seats, cars, houses, bags, bottles or appointments — sixteen more count nouns whose disagreements are never flagged — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:15` (`counts()` noun list — none of the sixteen).
- **Mechanism:** the noun is not in the list, so `counts()` yields no values on either side and `disagree()` stays silent when two files give different counts.
- **Verification (node, real `evidence.ts` via `disagree('how many X are there', …)`):** "There are 3 X." vs "There are 5 X." for all sixteen → `false` (16/16 unflagged); control pages → `true`.
- **Fix hint:** extend the `counts()` noun list with the sixteen (same shape as the T79-6 fix).
- **Distinct from** T62-14 (physical quantities), T60-7 (minutes/seconds), T78-11 and T79-6 — different nouns in the same list.

### T80-3 — [L] `counts()` reads no spelled-out magnitude — "1.5 thousand pages" / "2 million people" / "1.5bn pages" / "2 billion pages" are never compared — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:15` (`counts()` number pattern `\d+(?:\.\d+)?` followed by `\s+` — no magnitude word or suffix letter after the number).
- **Mechanism:** "1.5 thousand pages" yields no count at all (the word sits between the number and the noun), so `disagree()` sees values on one side only and stays silent.
- **Verification (node, real `evidence.ts` via `disagree`):** "There are 1.5 thousand pages." vs "There are 1500 pages." → `false`; "There are 2 million people." vs "There are 2000000 people." → `false`; "There are 1.5bn pages." vs "There are 1500000000 pages." → `false`; "There are 2 billion pages." vs "There are 2000000000 pages." → `false`; control plain pages → `true`.
- **Fix hint:** scale a trailing "thousand"/"million"/"billion"/"bn" in the `counts()` number pattern (same shape as the T78-12 k/m fix).
- **Distinct from** T78-12 (k/m suffixes — different suffixes), T77-2 (spelled-out magnitudes in over/under thresholds — a different function) and T74-17/T75-23 (`grounded()` magnitudes — a different function).

### T80-4 — [L] `retrieve`'s `SAME` has no completed/finished, approved/accepted, rejected/declined, postponed/delayed, rescheduled/postponed, amended/changed, updated/revised, founded/established, built/constructed, published/issued, elected/appointed, awarded/granted, shipped/dispatched, returned/sent-back or refunded/repaid — fifteen more word pairs whose questions find nothing — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:185-191` (`SAME` — none of these stems).
- **Mechanism:** the question word matches no word in the file (not by spelling), so it lands in `absent` and `quoteAnswer` reports not found.
- **Verification (node, real `find.ts`, no meaning model):** "when was the project completed" vs a "finished" file → `absent: ["complet"]`; likewise approved/accepted → `["approv"]`, rejected/declined → `["reject"]`, postponed/delayed → `["postpon"]`, rescheduled/postponed → `["reschedul"]`, amended/changed → `["amend"]`, updated/revised → `["updat"]`, founded/established → `["found"]`, built/constructed → `["built"]`, published/issued → `["publish"]`, elected/appointed → `["elect"]`, awarded/granted → `["award"]`, shipped/dispatched → `["shipp"]`, returned/sent-back → `["return"]`, refunded/repaid → `["refund"]` (15/15); control purchased → `absent: []`.
- **Fix hint:** add the fifteen pairs to `SAME` with stemmed keys (same shape as the T79-7 fix).
- **Distinct from** T77-11, T78-17 and T79-7 — different word families in the same list.

### T80-5 — [L] `sentencesOf` cuts after twenty-six more abbreviations — "dept.", "univ.", "govt.", "assoc.", "est.", "ave.", "blvd.", "rd.", "apt.", "ste.", "fl.", "bldg.", "dist.", "mt.", "ft.", "sq.", "tsp.", "tbsp.", "pt.", "hrs.", "mins.", "secs.", "yrs.", "mos.", "wks." and "ca." — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:215` (`ABBR` — none of the twenty-six).
- **Mechanism:** a cited sentence is cut into fragments ("See Dept." / "X."), so `quoteAnswer` can pick the fragment as the answer line and a summary can lose the sentence.
- **Verification (node, real `find.ts`):** "See Dept. X. He signed." → `["See Dept.", "X.", …]`; likewise Univ., Govt., Assoc., "Est. 1990.", "Main Ave.", "Sunset Blvd.", "High Rd.", "Apt. 4", "Ste. 200", "Fl. 2", "Bldg. 3", "Dist. 9", "Mt. Fuji", "10 ft.", "10 sq.", "2 tsp.", "2 tbsp.", "1 pt.", "2 hrs.", "5 mins.", "30 secs.", "2 yrs.", "2 mos.", "2 wks." and "Built ca. 1900." each split (26/26); control "Mr." does not split.
- **Fix hint:** add the twenty-six to `ABBR` (same shape as the T79-8 fix).
- **Distinct from** T66-7, T71-2, T73-3, T74-3, T75-6, T76-38, T77-9, T78-18 and T79-8 — all different abbreviations; "al." was checked and does not split (a lower-case word follows), so it is not filed.

### T80-6 — [L] Ask's `idsOf` has no "delivery note", "mortgage", "warrant", "bond", "debenture", "promissory note", "bill of exchange", "letter of credit" or "pension" — nine more document numbers Ask never reads — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:68-71` (`idsOf` — none of the nine; "delivery" is listed but only when "No." follows it directly, so "Delivery Note No." misses too).
- **Mechanism:** the label is not in the list (or an intervening word breaks it), so no id is recorded and files sharing one never link in `linked()`.
- **Verification (node, real `ontology.ts`):** `"Delivery Note No. D-123."` / `"Mortgage No. M-123."` / `"Warrant No. W-123."` / `"Bond No. B-123."` / `"Debenture No. D-123."` / `"Promissory Note No. P-123."` / `"Bill of Exchange No. B-123."` / `"Letter of Credit No. L-123."` / `"Pension No. P-123."` → `ids` adds nothing beyond the filename's own INV-1 (9/9 missed); control `"PO No. PO-123."` → `["PO-123"]`.
- **Fix hint:** add the nine labels to the `idsOf` label list (same shape as the T79-9 fix).
- **Distinct from** T74-22, T75-11, T76-17, T77-8, T78-15 and T79-9 — different labels; "Purchase Order No." / "Sales Order No." / "Work Order No." were checked and work via "order", so they are not filed.

### T80-7 — [L] `docAsk` has no "slide", "pop", "zip", "dart", "dash", "run", "carry on", "take a look at", "have a look at", "pull up", "bring up", "load" or "present" go-verbs, and no "at a glance", "bird's-eye view", "one-liner", "quick version", "brief version", "condensed version", "cheat sheet" or "cliff notes" — twenty-one more ways of asking are searched in the files instead — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:74` (go-verb list and summary list — none of the twenty-one).
- **Mechanism:** none matches, so `docAsk` returns null and the request is searched in the folder index instead of going there or summarising the open file's part.
- **Verification (node, real `here.ts`):** `docAsk('slide to page 5')` / `('pop to page 5')` / `('zip to page 5')` / `('dart to page 5')` / `('dash to page 5')` / `('run to page 5')` / `('carry on to page 5')` / `('take a look at page 5')` / `('have a look at page 5')` / `('pull up page 5')` / `('bring up page 5')` / `('load page 5')` / `('present page 5')` → all `null`; `docAsk('at a glance, chapter 2')` / `('the bird's-eye view of chapter 2')` / `('a one-liner for chapter 2')` / `('the quick version of chapter 2')` / `('the brief version of chapter 2')` / `('the condensed version of chapter 2')` / `('a cheat sheet for chapter 2')` / `('the cliff notes for chapter 2')` → all `null`; controls `('go to page 5')` → `{kind: "go"}`, `('give me a summary of chapter 2')` → `{kind: "summary"}`.
- **Fix hint:** add the thirteen verbs and eight summary words to the two lists (same shape as the T79-10 fix).
- **Distinct from** T68-12, T75-21, T76-33, T77-13, T78-8, T79-10 (go-verbs) and T76-34, T77-14, T78-9, T79-10 (summary words) — different words in both lists; "move on to page 5" was checked and works via "move", so it is not filed.

### T80-8 — [ML] `whenSaid` ignores "since" in "since last week/month/year" — the span ends at last week, not now — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:33-36` (the `(this|last|past|previous) (week|month|year)` branch returns the past period only, with no `since` handling — unlike the month-name branch at `:50`, which extends "since March" to now).
- **Mechanism:** "invoices since last month" returns Nov 1–30, so files from Dec 1–8 are silently excluded from a question that asks for everything since last month — worse than no span, it narrows to the wrong range.
- **Verification (node, real `when.ts`, now Dec 8, 2026):** `whenSaid('invoices since last week')` → Nov 29..Dec 5; `('invoices since last month')` → Nov 1..Nov 30; `('invoices since last year')` → Jan 1..Dec 31 2025 (all three end before now); control `('invoices from last month')` → the same November span (correct for that question).
- **Fix hint:** when "since" precedes the relative period, extend `to` to now (same shape as the month-name branch's `since` handling).
- **Distinct from** T77-3 (relative quarters — no span at all) and T62-2 ("since last Monday" — a different branch, filed) — a misread, not a miss.

### T80-9 — [L] `whenSaid` has no last-night / this-morning / this-afternoon / this-evening / tonight branch — "invoices from last night" / "from this morning" have no span — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:33-58` (today/yesterday branches only — no night/morning/afternoon/evening/tonight word anywhere).
- **Mechanism:** no branch matches, so the question gets no span and no narrowing.
- **Verification (node, real `when.ts`, now Dec 8, 2026):** `whenSaid('invoices from last night')` / `('invoices from this morning')` / `('invoices from this afternoon')` / `('invoices from this evening')` / `('invoices tonight')` → all `null`; control `('invoices from last month')` → Nov 2026 span.
- **Fix hint:** add night/morning/afternoon/evening/tonight branches (same shape as the today/yesterday branches).
- **Distinct from** T61-15 ("tomorrow" — no span at all; "tonight" is a different word) and T77-3/T78-4/T78-5/T79-13 — different time words; "good night" as a greeting is T68-4, not this.

### T80-10 — [L] `totalOf` has no "Total charges", "Total cost", "Total price", "Total billed", "Amount billed", "Amount charged", "Balance payable", "Outstanding amount", "Total invoiced", "Amount invoiced", "Total fees" or "Total value" — twelve more total labels Ask never reads — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:39` (`TOTAL_LABELS` — none of the twelve).
- **Mechanism:** no label matches — "Total cost" fails because "total" is followed by "cost", not a figure — so `totalOf` is undefined and the file lands in `totals()`' `without` list.
- **Verification (node, real `ontology.ts`):** `"Total charges: $500.00."` / `"Total cost: $500.00."` / `"Total price: $500.00."` / `"Total billed: $500.00."` / `"Amount billed: $500.00."` / `"Amount charged: $500.00."` / `"Balance payable: $500.00."` / `"Outstanding amount: $500.00."` / `"Total invoiced: $500.00."` / `"Amount invoiced: $500.00."` / `"Total fees: $500.00."` / `"Total value: $500.00."` → all `total: undefined`; control `"Total: $500.00."` → `{value: 500, currency: "$"}`.
- **Fix hint:** add the twelve to `TOTAL_LABELS` (same shape as the T79-16 fix).
- **Distinct from** T76-12, T77-5, T79-16 and T62-6 — different labels; "Total payable"/"Total to pay" are T62-6, not re-filed.

### T80-11 — [ML] `partiesOf` records a spurious party for "&" names and nothing at all for titled or initialled names — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:61-64` (the suffix regex matches the last word + suffix, so "Sons Ltd" is recorded alongside the full name; the from-label capture `[A-Z][^\n,.;:]{1,60}` stops at the first dot, so a title or initial leaves a fragment too short to keep).
- **Mechanism:** "Acme & Sons Ltd" records the spurious party "Sons Ltd", which can false-link files from a different "Sons Ltd" company; "From: Dr. John Smith" / "Mr. John Smith" / "Ms. Jane Smith" / "A. B. Jones" / "J. R. R. Tolkien" record no party at all, so the files never link on the sender.
- **Verification (node, real `ontology.ts`):** `factsOf('Invoice. From: Acme & Sons Ltd. Total: $500.00.')` → `parties: ["Sons Ltd", "Acme & Sons Ltd"]`; "Smith & Jones LLP" → `["Jones LLP", "Smith & Jones LLP"]`; "Mrs. Jane Smith" → `["Mrs"]` (spurious); "From: Dr. John Smith" / "Mr. John Smith" / "Ms. Jane Smith" / "A. B. Jones" / "J. R. R. Tolkien" → `parties: []` (5/5 empty); controls "Acme Ltd" → `["Acme Ltd"]`, "Acme & Co." → `["Acme & Co"]`, "St. John Ltd" → `["St. John Ltd"]`.
- **Fix hint:** let the suffix regex's name part start after "&" only as part of the full name (or drop a party that is a trailing substring of another party in the same file), and admit title/initial prefixes in the from-label capture (same shape as the T79-25 fix).
- **Distinct from** T79-25 (dotted suffixes — the name recorded is *wrong*; here an extra wrong party is added, and titled/initialled names are *missing*) and T76-18 (undotted suffixes — a missing-suffix gap).

### T80-12 — [L] `chapters()` has no "appendix", "preface", "introduction", "conclusion", "foreword", "epilogue", "prologue" or "acknowledgements" heading — a file whose pages open with "Appendix A" has no parts at all — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:24` (heading scan — `/^(chapter|part|section)\s+…/i` only); `:43-44` (`partOf`'s kind regex is the same three words).
- **Mechanism:** a file without bookmarks whose pages open with "Appendix A" / "Preface" / "Introduction" / "Conclusion" / "Foreword" / "Epilogue" / "Prologue" / "Acknowledgements" yields no chapters, so `partOf` names no part for it at all — even though `docAsk`'s go list already names appendix/introduction/conclusion as places to go.
- **Verification (node, real `here.ts`, stub `Here` with no outline and page 10 opening with each heading):** `chapters()` → `[]` for all eight (8/8); control "Chapter 3" → `[{title: "Chapter 3 The Railway.", page: 10}]`.
- **Fix hint:** add appendix/preface/introduction/conclusion/foreword/epilogue/prologue/acknowledgements to the heading scan and the kind regex (same shape as the T79-20 fix).
- **Distinct from** T71-9 (mid-page headings — a different gap in the same scan) and T79-20 (unit/lesson/module/Ch./Chap. — different headings).

### T80-13 — [ML] `WORDNUM` stops at twenty, so "chapter twenty-one" lands on chapter 20 and "page twenty-one" names nothing — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:11` (`WORDNUM` — one..twenty only, no twenty-one..ninety-nine); `:44-45` (the chapter regex's `[a-z]+` matches "twenty" out of "twenty-one", so `numberOf("twenty")` = 20).
- **Mechanism:** the hyphenated compound is read as its first word, so "go to chapter twenty-one" silently lands on chapter 20; "go to page twenty-one" / "go to page thirty" match neither page branch (digits only) and name no part.
- **Verification (node, real `here.ts`, stub `Here` with a 25-chapter outline, 30 pages):** `partOf('go to chapter twenty-one')` → `{title: "Chapter 20", from: 19, to: 19}`; `('go to chapter twenty-five')` → same chapter 20; `('go to chapter thirty')` → `null`; `('go to page twenty-one')` → `null`; `('go to page thirty')` → `null`; controls `('go to chapter two')` → Chapter 2, `('go to page 21')` → Page 21, `('go to chapter 21')` → Chapter 21.
- **Fix hint:** teach `numberOf` hyphenated compounds (twenty-one..ninety-nine) and run the page number through it (same shape as the T79-19 fix).
- **Distinct from** T79-19 (word-number pages one..twenty — a different range; a fix there leaves twenty-one still landing on chapter 20) — a misread, not a miss, for chapters.

### T80-14 — [L] The chat calculator has no months, fortnights, decades, centuries, millennia, milligrams, micrograms, nanoseconds, carats, grains, barrels or centilitres — "convert 3 months to weeks" gets no answer — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/calc.ts:6-13` (`UNITS` — no `month|fortnight|decade|century|millennium|mg|mcg|nanosecond|carat|grain|barrel|cl`); `:28-31` (`formulaOf` returns null when either unit is unknown).
- **Mechanism:** `unit()` returns undefined for the unknown end, so the message falls through to a file search instead of a conversion.
- **Verification (node, real `calc.ts`):** `formulaOf('convert 3 months to weeks')` / `('convert 1 fortnight to days')` / `('convert 1 decade to years')` / `('convert 1 century to years')` / `('convert 1 millennium to years')` / `('convert 500 mg to g')` / `('convert 5 mcg to mg')` / `('convert 1 nanosecond to seconds')` / `('convert 1 carat to grams')` / `('convert 1 grain to grams')` / `('convert 1 barrel to litres')` / `('convert 10 cl to ml')` → all `null` (12/12); control `('convert 5 km to miles')` → `=CONVERT(5,"km","mi")`.
- **Fix hint:** add the twelve units to `UNITS` (same shape as the T79-24 fix) — but note T76's drop: month/fortnight/decade/century/millennium, mg/mcg, carat, barrel and cl have no CONVERT code, so like `TEMP` they need a written-out conversion, not just a `UNITS` entry; whether the engine accepts the emitted codes needs its own check.
- **Distinct from** T64-13, T73-1, T76-39, T77-22, T78-21 and T79-24 — different units; "bushels" is T79-24's, not re-filed.

### T80-15 — [L] `NEG` has no "omit", "exclude", "eliminate", "forgo", "withdraw", "retract", "rescind", "discontinue", "leave off" or "suppress" — ten more ways of saying "not the watermark" still propose the watermark — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:27` (`NEG` — none of the ten).
- **Mechanism:** the brick-found check looks at the words before the brick word for a `NEG` member; none of these ten is one, so "omit the watermark" still proposes the watermark instead of removing it.
- **Verification (node, real `understand()`):** `"omit the watermark"` / `"exclude the watermark"` / `"eliminate the watermark"` / `"forgo the watermark"` / `"withdraw the watermark"` / `"retract the watermark"` / `"rescind the watermark"` / `"discontinue watermarking these"` / `"leave off the watermark"` / `"suppress the watermark"` → `steps: ["watermark"]` (10/10 still proposed); controls `"remove the watermark"` → `steps: []`.
- **Fix hint:** add the ten to `NEG` (same shape as the T79-22 fix).
- **Distinct from** T74-12 ("avoid"), T75-17, T75-18, T76-27 and T79-22 — different words in the same set; "leave out" is T76-27, "leave off" is a different phrase.

### T80-16 — [L] `STAMPS` has no "executed", "witnessed", "countersigned", "authenticated", "validated", "legalised", "apostilled", "attested", "sworn", "affirmed", "dispatched", "shipped", "delivered" or "collected" — fourteen more stamp words stamp "Approved" instead — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/words.ts:49` (`STAMPS` — none of these fourteen), `src/agent/understand.ts:141` (the `stamp` case: no match leaves the default).
- **Mechanism:** no match leaves the registry default `Approved` — the user asked for SHIPPED and gets APPROVED, with nothing on the flow card saying so. "collected" has a second failure: `plain()` leaves "collect", a combine phrase, so "stamp these collected" also invents a `combine` step.
- **Verification (node, real `understand()`):** `"stamp these executed"` and the other thirteen → `stamp:Approved` (14/14); "collected" → `stamp:Approved` + a `combine` step; controls `"stamp these approved"` → `stamp:Approved` (correct), `"stamp these rejected"` → `stamp:Rejected`.
- **Fix hint:** add the fourteen to `STAMPS` (same shape as the T78-23 fix); and keep "collected" from inventing `combine` (same shape as the T78-23 "noted" wrinkle).
- **Distinct from** T74-11, T75-16, T76-26 and T78-23 — different words in the same list.

### T80-17 — [L] `aboutMe` has no "who owns/runs you", "who is your creator", "what company made you", "where do you work" or "do you have feelings / are you happy / can you think" — eight more questions about Ask itself are searched in the files — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/chat.ts:401` (`aboutMe` — "who (made|built|are|is) (you|this)" but no "owns"/"runs"/"creator"; no "what company", no "where do you work", no feelings/happiness/thinking alternative).
- **Mechanism:** the question is not recognised as about-Ask itself, so it is searched in the folder index instead of answered plainly.
- **Verification (node, verbatim `aboutMe` regex from `chat.ts:401`):** `aboutMe('who owns you?')` / `('who runs you?')` / `('who is your creator?')` / `('what company made you?')` / `('where do you work?')` / `('do you have feelings?')` / `('are you happy?')` / `('can you think?')` → all `false` (8/8); controls `('who made you?')` → `true`, `('are you human?')` → `true`.
- **Fix hint:** add an owns/runs/creator alternative, a company/work alternative and a feelings/thinking alternative to `aboutMe` (same shape as the T79-23 fix).
- **Distinct from** T68-5, T72-6, T74-15, T76-32, T77-16 and T79-23 — different questions.

### T80-18 — [L] `compare`'s `KIND` has no taxes, wages, salaries, rents, interest, dividends, bonuses or premiums — "compare December taxes with November taxes" is silently a word search — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/compare.ts:10` (`KIND` — none of the eight); `:24-27` (`rowsOf` — `askOf('how much December taxes')` is null and the span-only fallback fails because `restOf` leaves "taxes").
- **Mechanism:** `sidesOf` splits correctly but `compare` returns null, so `respond` falls through to an ordinary word search with no totals and no difference.
- **Verification (node, real `compare.ts`, two Acme invoices Dec $500 / Nov $400):** `compare('compare December taxes with November taxes')` / `('… wages …')` / `('… salaries …')` / `('… rents …')` / `('… interest …')` / `('… dividends …')` / `('… bonuses …')` / `('… premiums …')` → all `null` (8/8); control `('compare December invoices with November invoices')` → `left 500 vs right 400`.
- **Fix hint:** add the eight to `KIND` (same shape as the T79-17 fix).
- **Distinct from** T77-15 and T79-17 — different kinds; "subscriptions" is not claimed here (T73's drop stands).

### T80-19 — [L] The book-ask `ASKING` has no "landlords", "homeowners", "residents", "guests", "attendees", "participants", "volunteers", "sponsors", "advertisers", "publishers", "authors", "teachers", "drivers", "passengers", "shoppers", "contractors", "freelancers", "franchisees", "lenders", "insurers", "owners", "managers", "staff", "workers", "profits", "losses", "revenues", "taxes", "wages", "salaries", "assets", "stocks", "shares", "bonds", "rents", "mortgages" or "debts" — thirty-seven more record nouns whose book questions are never answered — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/book-ask.ts:87-90` (`ASKING` — none of these thirty-seven), `:168` (the `rest` filter — a leftover word not in `ASKING` returns null).
- **Mechanism:** `askGrid`'s `rest` filter returns null when a leftover word is not in `ASKING` (and not a column term), so "total landlords by region" / "total profits by region" / … never reaches the calc engine — the user gets "I couldn't find that" instead of a sum.
- **Verification (node, real `book-ask.ts` at gate level — T72's harness, FakeCalc whose `evaluate()` throws, so reaching it proves the question passes the gates; 2-column Region/Amount sheet):** `"total X by region"` for all thirty-seven → `null` (37/37, none reaches the engine); controls `"total sales by region"` → reaches the engine, `"total orders by region"` → `null` (T72-10, still open).
- **Fix hint:** add the thirty-seven to the book-ask `ASKING` (same shape as the T79-18 fix).
- **Distinct from** T72-10 ("orders"), T74-18 ("customers"), T75-14 (twelve entity nouns), T76-22 (twenty-nine record nouns), T78-25 (nine record nouns) and T79-18 (seventeen record nouns) — different nouns in the same list.

### T80-20 — [L] Ask's `ASKING` has no "owners", "managers", "directors", "staff", "workers", "lenders", "insurers", "taxes", "wages", "salaries", "bonuses", "profits", "losses", "revenues", "assets", "stocks", "shares", "bonds", "rents", "mortgages" or "debts" — twenty-one more nouns whose questions are never answered — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:158-161` (`ASKING` — none of these twenty-one), `:149` (`restOf` gate in `askOf`).
- **Mechanism:** none of the twenty-one is in `ASKING`, so `restOf` leaves the noun and `askOf` returns null outright on the facts path.
- **Verification (node, real `ontology.ts`, one Acme invoice doc):** `askOf('total amount for Acme X', docs)` for all twenty-one → `null` (21/21); control `('total amount for Acme')` → `{party: "Acme Ltd", sum: true}`.
- **Fix hint:** add the twenty-one to `ASKING` (same shape as the T76-20/T76-21 fixes).
- **Distinct from** T75-13 (sixteen entity nouns), T76-20 (twenty-four entity nouns) and T76-21 (twenty-seven record nouns) — different nouns in the same list; the same words in the *book-ask* list are T80-19, a different function and file.

### T80-21 — [L] `askOf` knows no waybill, certificate, permit, licence, application, voucher, memo, notice, booking, reservation, ticket or warrant as a kind — "all waybills" is refused outright — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:25-27` (`KIND_WORDS` — none of the twelve; `kindOf`'s `SIGNS` have no sign for these either).
- **Mechanism:** no kind matches and no party is named, so `askOf` returns null and the question is answered by word search, with no list/sum/filter accounting.
- **Verification (node, real `ontology.ts`):** `askOf('all waybills')` / `('all certificates')` / `('all permits')` / `('all licences')` / `('all applications')` / `('all vouchers')` / `('all memos')` / `('all notices')` / `('all bookings')` / `('all reservations')` / `('all tickets')` / `('all warrants')` → all `null` (12/12); control `('all invoices')` → `{kind: "invoice"}`.
- **Fix hint:** add the twelve kinds (a `Kind` entry plus `KIND_WORDS` and a `SIGNS` line each, same shape as the T77-17 fix).
- **Distinct from** T77-17 (credit note, debit note, delivery note, purchase order, packing list — different kinds; "delivery notes" and "purchase orders" were probed this round, still return null, and are T77-17's, not re-filed here).

### T80-22 — [L] The Vault's `FILLER` has no "this", "these", "those", "such", "same", "whole", "entire", "specific", "particular", "separate" or "individual" — those determiners become required search words — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/vault.ts:24` (`FILLER` — none of the eleven).
- **Mechanism:** `parseQuery` drops only listed filler words from the word list. The eleven survive, so "this invoice" requires files containing the word "this" — a file that is an invoice but never says "this" does not match.
- **Verification (node, real `vault.ts` `parseQuery`):** `"this invoice"` → `{words: ["this"], cats: ["invoice"]}`, and likewise "these", "those", "such", "same", "whole", "entire", "specific", "particular", "separate", "individual" (11/11); controls `"every invoice"` → `{words: [], cats: ["invoice"]}`, `"that invoice"` → `{words: [], …}` (FILLER already has "that").
- **Fix hint:** add the eleven determiners to `FILLER` (same shape as the T78-22 fix).
- **Distinct from** T76-7 ("some", "each", "both", "only", "just"), T78-22 ("several", "many", "few", "most", "other", "another", "various", "certain") and T64-3 ("any") — different words in the same list.

### T80-23 — [L] The Vault's amount reader reads no trailing currency symbol — "Charge 500€" yields no amount, so "charge above" filters miss it — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/vault.ts:83-86` (`amountsIn` — the symbol must come *before* the number; nothing is read after it).
- **Mechanism:** `amountsIn` yields no amount for a trailing-symbol figure, so an `any>500` / "charge above" filter misses a file whose only amounts are written that way.
- **Verification (node, real `vault.ts`):** `amountsIn('Charge 500€')` / `('Charge 500£')` / `('Charge 500$')` / `('Charge 500¥')` / `('Charge 500₹')` / `('Charge 500৳')` → all `[]` (6/6 unread); control `amountsIn('Charge $500')` → `[500]`.
- **Fix hint:** admit an optional trailing symbol in `amountsIn` (same shape as the T79-4 fix for Vault `MONEY`).
- **Distinct from** T79-4 (trailing symbols in Vault `MONEY` — the `parseQuery` reader, a different function), T59-9 (trailing *codes* in `amountsIn` — a different position) and T78-13 (trailing symbols in evidence `money()` — a different reader).

### T80-24 — [L] The contradiction check's amount reader reads no trailing currency word — "The rent is 500 dollars" vs "600 dollars" is never flagged — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:14` (`money()` — the symbol/code must come *before* the number; no spelled-out currency word is read after it).
- **Mechanism:** both files yield no values, so `disagree()` returns false without looking and the check stays silent.
- **Verification (node, real `evidence.ts`):** `disagree('how much is the rent', ['The rent is 500 dollars', 'The rent is 600 dollars'])` → `false`; likewise euros, pounds, rupees, yen, taka, francs, kronor (8/8 unflagged); control `(['The rent is USD 500', 'The rent is USD 600'])` → `true`.
- **Fix hint:** admit an optional trailing currency word in `money()` (same shape as the T77-18 fix, which did the trailing code).
- **Distinct from** T77-18 (trailing *codes* — USD/EUR; here the word follows the number) and T78-13 (trailing *symbols* — a different form in the same regex); "over 500 rupees/yen/pounds" thresholds are T61-14, a different reader.

### T80-25 — [ML] The contradiction check's amount reader reads a space-grouped amount as 1 and a decimal-comma amount as 1 — "€1 500" vs "€1" and "€1,50" vs "€1" are never flagged — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:14` (`money()` — `(\d{1,3}(?:,\d{3})*(?:\.\d{2})?|\d+(?:\.\d{2})?)` — no space grouping, and `,50` cannot be decimals, so the match stops at `1`).
- **Mechanism:** "€1 500" is read as 1 and "€1,50" is read as 1, so two files saying €1 500 and €1 (or €1,50 and €1) look equal and `disagree()` stays silent about a 1500× / 1.5× difference.
- **Verification (node, real `evidence.ts`):** `disagree('how much is the rent', ['The rent is €1 500', 'The rent is €1'])` → `false`; `(['The rent is €1,50', 'The rent is €1'])` → `false`; control `(['The rent is €1500.00', 'The rent is €1.50'])` → `true`.
- **Fix hint:** read space-grouped and decimal-comma figures the way `ontology.ts`'s `money()` already does (same shape as the T79-15 fix for the dotted European grouping).
- **Distinct from** T79-15 ("€1.500,00" — the dotted grouping, a different shape in the same regex) and T76-2 (grouped figures in `counts()` — a different function).

---

## Drop ledger (checked, not filed — one line each)

- Sum phrases "add" / "count up" / "figure out" / "reckon" — verified failing in node (`askOf('add the Acme invoices')` → `sum: false`; "figure out"/"reckon" → `null`), but cut to stay within the 25-finding cap; carry to a later top-up, do not lose.
- "Purchase Order No." / "Sales Order No." / "Work Order No." in `idsOf` — work via "order" in the label list; controls, not filed.
- "all delivery notes" / "all purchase orders" as `askOf` kinds — T77-17, still open; probed again this round, still null, not re-filed.
- Calc month/fortnight/decade/century/millennium units — T76 dropped these for lack of a verifiable CONVERT code; filed here as T80-14 only with the TEMP-style written-out fix noted, following the T77-22/T78-21/T79-24 precedent of filing with that caveat.
- "move on to page 5" in `docAsk` — works via "move" in the go-verb list; control, not filed.
- "that invoice" in Vault `FILLER` — works, FILLER already has "that"; control, not filed.
- "al." in `sentencesOf` `ABBR` — does not split (a lower-case word follows); not filed.
- "in." in `sentencesOf` `ABBR` — T79 drop stands (would join "He logged in. The system…"); not filed.
- "go to chapter five" on a 3-chapter book — null because chapter 5 does not exist, not a gap; control re-checked.
- `dueOf` label gaps (settlement/maturity/closing/completion dates) — latent: `Facts.due` is never read in `src/agent/` (T70 drop stands); not filed.
- Currency codes — exhausted per task; supranational/metal codes deliberately not filed (T79 drop stands).
- "the day before" / "yesterday morning" — ambiguous which span is meant; not filed.
- "go to page 5 of section 2" — T77-12/T78-20 class; not filed separately.
- "Total: CHF …" apostrophe currency, "invoices from the 15th", "over 500 rupees/yen/pounds" thresholds, "total orders by region" (book-ask), "bushels" (calc) — prior findings stand, not re-filed.
- Relay funnel / recursion: no new instance surfaced in this sweep's Ask-surface work; T74-20/T75-24/T76-40 (relay) and T72-1/T73-2 (recursion) stand, not re-filed; no fresh relay/recursion sweep was run this round (kept small per task).

## Open item (not a finding)

- Sum phrases carried forward: `askOf`'s sum list has no bare "add", "count up", "figure out" or "reckon" — verified failing in node this round (T80 drop ledger), cut only for the 25-finding cap. Next top-up should file it first.
