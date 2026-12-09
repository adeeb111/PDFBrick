# T77 top-up — PDFBrick 1.1 round-3 bug hunt (retry)

- **Hunter:** T77 (retry; first attempt produced no file)
- **Pin:** dev-1.1 @ **26b671a** (verified `git rev-parse HEAD` = `26b671a4e6aef31578a428f130ca049a0b50cbf1` before starting)
- **Scope:** read-only; nothing pushed, fixed, or filed. No live runs (no Windows box); node v24.22.1 used only to run verbatim copies of app code, labelled below.
- **Result: 23 new findings — 0 C, 0 H, 0 M, 1 ML, 22 L.** Running round-3 total: 886 + 23 = **909 (0 C, 20 H, 18 M, 252 ML, 619 L)** — using the before-total supplied with this task (886 = 0 C, 20 H, 18 M, 251 ML, 597 L).
- **Headline:** 23 more L/ML in the still-producing Ask veins: askOf's sum list and over/under magnitudes, whenSaid quarters and month+day, three totalOf labels plus the Ask-side apostrophe misread plus 30 more mislabelled currencies, four more idsOf labels, eight more sentencesOf abbreviations, a quotesHold false rejection, a SAME gap (buy/bought), page-of-chapter, two docAsk gaps, compare's KIND list, aboutMe language/cost, five missing document kinds, trailing-currency amounts in the contradiction check, two parts() gaps, a datesIn single-digit dash gap, area units in the calculator, and a verified askOf dual-path divergence where a mixed question+request gets neither a sum nor a flow.

## Method

Re-read all landed `hunters8/` tables (h1–h9, t1–t76, gate-round3.md — t74/t75/t76 in full, finding headers of the rest plus their drop ledgers) plus prior-round reports and hunters1–hunters7 / workflow-studio tables for dedupe. Then swept `src/agent/` (evidence, words, when, understand, here, calc, chat regexes verbatim, ontology, find, compare, meaning, hidden, book-ask at gate level) and the `open-more.ts` raw-error funnel (`open.ts` `friendly()` vs `open-more.ts` `fail()`).

Verification harnesses (all under `/tmp/t77/`, real files from T76's `/tmp/t76/h2/` — verified verbatim against this pin apart from `.ts` import suffixes): `v1.mjs`/`v1b.mjs` (askOf, whenSaid, totalOf, idsOf), `v2.mjs` (sentencesOf, quotesHold, retrieve, partOf, docAsk, compare, aboutMe regex verbatim), `v3.mjs` (quoteAnswer, docAsk, compare with proper invoice docs), `v4.mjs` (askOf kinds, evidence money, parts, datesIn, formulaOf), `v5.mjs`/`v6.mjs` (dual-path, with chat.ts:224's doing callback reconstructed verbatim).

---

### T77-1 — [L] `askOf`'s sum list has no "altogether", "overall", "combined" or "aggregate" — "what did Acme invoices come to altogether" lists files instead of summing — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:143` (`sum`: `how much|total|sum|spent|spend|paid|pay|owe|owed|add up`); `:152-154` (`ASKING` — no "aggregate" or "combined").
- **Mechanism:** none of the four is a sum word, so the Ask has `sum: false` ("altogether", "overall") or is null outright ("aggregate", "combined" also fail `restOf`). Book-ask's `OPS` sum list already has all three of altogether/overall/combined.
- **Verification (node, real `ontology.ts`):** `askOf('what did Acme invoices come to altogether')` → `{kind: invoice, party: Acme Ltd, sum: false}`; `('what is the overall amount for Acme invoices')` → `sum: false`; `('what is the aggregate of Acme invoices')` → `null`; `('what is the combined amount for Acme invoices')` → `null`; controls `('how much did we pay Acme altogether')` → `sum: true`, `('what is the total for Acme invoices')` → `sum: true`.
- **Fix hint:** add the four to the sum regex and "aggregate"/"combined" to `ASKING` (same shape as the T74-8 fix).
- **Distinct from** T74-8 ("charge", "cost", "fee", "amount", "value", "price" — different words; a fix adding those six leaves all four failing).

### T77-2 — [L] Over/under thresholds read no "m" suffix and no spelled-out thousand/million — "invoices over $1.5m" / "over 500 thousand" / "under 2 million" all return null — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:141-142` (over/under regexes — `(k)?` only); `:168-171` (`restOf` — the number strip is `\d[\d,.]*k?`, so "1.5m" leaves "5m", "thousand"/"million" are left whole).
- **Mechanism:** the threshold is never set and `restOf` leaves a word, so `askOf` returns null and the question is answered as a plain word search with no amount filter at all.
- **Verification (node, real `ontology.ts`):** `askOf('invoices from Acme over $1.5m')` → `null` (`restOf ["acme","5m"]`); `('invoices from Acme over 500 thousand')` → `null` (`restOf ["acme","thousand"]`); `('invoices from Acme under 2 million')` → `null`; controls `('invoices from Acme over $500')` → `{over: 500}`, `('over $1.5k')` → `{over: 1500}`.
- **Fix hint:** scale an "m" suffix (×1,000,000) and the words thousand/million/billion in the over/under regexes, and strip them in `restOf`.
- **Distinct from** T60-5 (currency codes in thresholds — a different word class) and T74-17/T75-23 (`grounded()` magnitude suffixes — a different function).

### T77-3 — [L] `whenSaid` has no quarter branch — "invoices from last quarter" / "this quarter" have no span — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:33-36` (`(this|last|past|previous) (week|month|year)` — no `quarter`).
- **Mechanism:** no branch matches, so the question gets no span and no narrowing; "quarter" is not in `ASKING` either, so `askOf` returns null outright.
- **Verification (node, real `when.ts`, now Dec 8, 2026):** `whenSaid('invoices from last quarter')` → `null`; `('invoices this quarter')` → `null`; control `('invoices from last month')` → Nov 2026 span.
- **Fix hint:** add a `(this|last|past|previous) quarter` branch (same shape as the week/month/year branch).
- **Distinct from** T62-4 ("Q1 2025" / "first quarter of 2025" — a named quarter, not a relative one).

### T77-4 — [L] `whenSaid` drops the day from "March 4" — even "March 4, 2026" narrows to the whole month — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:47-52` (month branch — matches the month and an optional year, never the day).
- **Mechanism:** "from March 4" matches "from march" and returns Mar 1–31, so files from March 1–3 and 5–31 are wrongly included in "what is due on March 4".
- **Verification (node, real `when.ts`, now Dec 8, 2026):** `whenSaid('invoices from March 4')` → `Mar 1..Mar 31 2026, said="from march"`; `('invoices from March 4, 2026')` → same whole-month span.
- **Fix hint:** when a day number follows the month, return that single day (same shape as the today/yesterday branches).
- **Distinct from** T74-5 ("March of 2025" — a year written after "of"; here the year is read and the day is the part dropped).

### T77-5 — [L] `totalOf` has no "Amount outstanding", "Sum outstanding" or "Outstanding balance" — three more total labels Ask never reads — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:39` (`TOTAL_LABELS` — no outstanding form for Amount/Sum, no reversed "Outstanding balance").
- **Mechanism:** `totalOf` is undefined, so the file lands in `totals()`' `without` list and is left out of a sum.
- **Verification (node, real `ontology.ts`):** `"Amount outstanding: $500.00."` / `"Sum outstanding: $500.00."` / `"Outstanding balance: $500.00."` → all `total: null`; control `"Total: $500.00."` → `{value: 500, currency: "$"}`.
- **Fix hint:** add the three to `TOTAL_LABELS` (same shape as the T76-12 fix).
- **Distinct from** T76-12 ("Total … outstanding", "Balance … outstanding" — different labels; a fix adding those leaves these three) and T62-6 ("Amount owing", "Balance owing" — different words).

### T77-6 — [ML] Ask's `totalOf` reads a Swiss apostrophe-grouped total as 1 — "Total: €1'234.56" has total €1.00 — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:44-45` (`totalOf` figure regex `(\d[\d.,]*…)` — no `'` in the figure class, so the match stops at `1`).
- **Mechanism:** the figure is "1", which passes the bare-number guard (the match contains ": 1"), so the file gets a wrong total of 1 instead of no total — worse than missing, it is summed as €1.00.
- **Verification (node, real `ontology.ts`):** `"Total: €1'234.56."` → `{value: 1, currency: "€"}`; `"Total: CHF 1'234.56."` → `{value: 1, currency: ""}`; control `"Total: $500.00."` → `{value: 500, currency: "$"}`.
- **Fix hint:** admit `'` as a group separator in the figure regex (same shape as T46-2's fix for the other surface).
- **Distinct from** T46-2 (Your Files' `NUM` + the Vault's `amountsIn` — different functions; a fix there leaves Ask's `totalOf` reading 1).

### T77-7 — [L] `totalOf` mislabels totals in 30 more currencies as "$" — AUD, JPY, BRL, SEK, PLN, MXN, ILS, THB, TRY, RUB, EGP, KES, VND, NOK, DKK, CZK, HUF, MYR, IDR, PHP, UAH, RON, SAR, QAR, KWD, NPR, KZT, GEL, AZN, ISK — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:30` (`CUR` — only `$|USD|CAD`, `€|EUR`, `£|GBP`, `৳|BDT`, `₹|INR`); `:58` (fallback: any `$` in the file → `'$'`).
- **Mechanism:** the code is not in `CUR`, so a stray "$" elsewhere in the file hijacks the currency — a ¥50,000 total is summed as $50,000.00.
- **Verification (node, real `ontology.ts`):** `"Total: AUD 500.00. Handling $10."`, `"Total: JPY 50000. A $5 fee applies."`, and the other 28 codes each with a "$1"/"$5"/"$10" line → all `{currency: "$"}` (30/30); controls `"Total: USD 500.00. Handling $10."` → `$` (correct), `"Total: EUR 500.00. Paid $1."` → `€` (correct).
- **Fix hint:** extend `CUR` with the 30 codes (same shape as the T76-13 fix).
- **Distinct from** T76-13 (CHF, CNY, KRW, NZD, HKD, SGD, ZAR, AED — different codes; no overlap) and T62-13 (the same codes in evidence `money()`, a different function).

### T77-8 — [L] Ask's `idsOf` has no "docket", "manifest", "batch" or "lot" — four more document numbers Ask never reads — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:68-71` (`idsOf` — `(invoice|order|po|contract|policy|account|reference|ref)` only).
- **Mechanism:** "Docket No. D-123" records no id, so files sharing a docket/manifest/batch/lot number never link in `linked()`.
- **Verification (node, real `ontology.ts`):** `"Docket No. D-123."` / `"Manifest No. M-456."` / `"Batch No. B-789."` / `"Lot No. L-12."` → all `ids: []`; control `"Invoice No. INV-9."` → `["INV-9"]`.
- **Fix hint:** add the four to the `idsOf` label list (same shape as the T75-11 fix).
- **Distinct from** T75-11 (delivery/shipment/ticket/case/booking/… — different labels), T74-22 ("receipt", "quote", "claim") and T76-17 (estimate/proposal/…/vat/… — different labels). "Receipt No." re-checked: still `[]`, T74-22 still open, not re-filed.

### T77-9 — [L] `sentencesOf` cuts after eight more abbreviations — "ed.", "eds.", "trans.", "cl.", "Figs.", "Vols.", "Chs." and "v." — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:215` (`ABBR` — no `ed|eds|trans|cl|figs|vols|chs|v`).
- **Mechanism:** a cited sentence is cut into fragments ("See Smith, ed." / "Jones."), so `quoteAnswer` can pick the fragment as the answer line and a summary can lose the sentence.
- **Verification (node, real `find.ts`):** `"Edited by Smith, ed. Jones. He wrote it."` → `["Edited by Smith, ed.", "Jones.", …]`; likewise "trans.", "cl.", "Figs.", "Vols.", "Chs.", "v." ("Smith v. Jones was decided in 2020." → `["Smith v.", "Jones was decided in 2020.", …]`), "eds." each split; controls "Mr.", "Dr." do not split.
- **Fix hint:** add the eight to `ABBR` (same shape as the T71-2 fix).
- **Distinct from** T66-7 ("Fig."), T71-2 ("Vol.", "Ch.", "Sec.", "Art.", "pp.", …) and T73-3/T74-3/T75-6/T76-38 — all different abbreviations; the plurals "Figs."/"Vols."/"Chs." are different strings from the filed singulars.

### T77-10 — [L] `quotesHold` falsely rejects a quote ending in a period — a model answer quoting "Acme Ltd." is discarded — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:252-256` (`quotesHold` — `flat()` strips quotes and whitespace but not periods, so the quoted "acme ltd." is not found in "acme ltd signed").
- **Mechanism:** the model's answer fails the check and `answer()` falls back to the quoted lines, even though every word is in the cited passage.
- **Verification (node, real `find.ts`):** `quotesHold('"Acme Ltd."', [{text: 'Acme Ltd signed the deal.'}])` → `false`; control `quotesHold('"Acme Ltd signed the deal"', …)` → `true`.
- **Fix hint:** strip a trailing period from the quoted text in `flat()` before comparing (same shape as the sentence-strip in `judge()`).
- **Distinct from** T72-13 (`grounded()` sign-blind — a different check in the same file). No earlier finding files `quotesHold`.

### T77-11 — [L] `retrieve`'s `SAME` has no buy/bought/purchase — "when was the car bought" finds nothing the file says was "purchased" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:185-191` (`SAME` — `pay`, `cost`, `price`, `due`, `cancel`, `salary`, `vacation`, `leave`, `boss`, `address`, `phone`; no `buy|bought|purchase`).
- **Mechanism:** "bought" matches no word in the file (not by spelling — distance("bought","purchas") is far), so it lands in `absent` and `quoteAnswer` reports not found.
- **Verification (node, real `find.ts`, no meaning model):** file "The car was purchased on March 4, 2026 for $5000." — `retrieve('when was the car bought')` → `absent: ["bought"]`, `quoteAnswer` found `false`; control `('when was the car purchased')` → `absent: []`, found `true`.
- **Fix hint:** add `buy: ['bought','purchase','purchas']` and `bought: ['buy','purchase','purchas']` to `SAME` (same shape as the existing `pay`/`paid` pair).
- **Distinct from** T63/T64/T70 (quoteAnswer sentence-scoring lists — different lists; `SAME` itself has no earlier finding).

### T77-12 — [L] `partOf` ignores the chapter in "go to page 5 of chapter 2" — it lands on file page 5, not chapter 2's page 5 — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:41` (page branch returns at once, never looking at the chapter named after it).
- **Mechanism:** chapter 2 starts on file page 11, so its page 5 is file page 15; the user is taken to file page 5 instead, with no note.
- **Verification (node, real `here.ts`, stub `Here` with chapters at pages 0/10/20, 30 pages):** `partOf('go to page 5 of chapter 2', …)` → `{title: "Page 5", from: 4, to: 4}`; control `partOf('go to page 5', …)` → same (correct for that question).
- **Fix hint:** when a chapter is named after the page, offset by that chapter's first page (same shape as T76-36's second-qualifier fix, for pages).
- **Distinct from** T76-36 ("section 3 of chapter 2" — a part qualifier, not a page qualifier).

### T77-13 — [L] `docAsk` has no "hop to" or "fast-forward to" go-verbs — "hop to page 5" is searched in the files — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:74` (go-verb list `go|jump|take me|skip|turn|move|show me|open|bring me|navigate`).
- **Mechanism:** neither verb matches, so `docAsk` returns null and the request is searched in the folder index instead of going there.
- **Verification (node, real `here.ts`):** `docAsk('hop to page 5')` → `null`; `docAsk('fast-forward to page 5')` → `null`; control `docAsk('go to page 5')` → `{kind: "go"}`.
- **Fix hint:** add "hop to" and "fast-forward to" to the go-verb list (same shape as the T68-12 "head to"/"flip to" fix).
- **Distinct from** T68-12 ("head to", "flip to"), T75-21 ("scroll"), T76-33 ("return to", "switch to", "revisit", "advance to", "proceed to", "continue to", "back to") — different verbs.

### T77-14 — [L] `docAsk` has no "rundown", "briefing", "precis" or "in a nutshell" — four more ways of asking for a summary are not a "summary" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:74` (summary list `summari[sz]e|sum up|summary|…|gist|overview|recap|in short|in brief`).
- **Mechanism:** `docAsk` returns null, so the request is searched in the files instead of summarising the open file's part.
- **Verification (node, real `here.ts`):** `docAsk('give me the rundown of chapter 2')` → `null`; `('give me a briefing on chapter 2')` → `null`; `('give me a precis of chapter 2')` → `null`; `('in a nutshell, what does chapter 2 say')` → `null`; control `('give me a summary of chapter 2')` → `{kind: "summary"}`.
- **Fix hint:** add the four to the summary list (same shape as the T76-34 fix).
- **Distinct from** T76-34 ("synopsis", "outline", "abstract", "digest", "condense" — different words). "summarize in a nutshell" works via "summarize" and is not claimed here.

### T77-15 — [L] `compare`'s `KIND` has no sales, orders or donations — "compare December sales with November sales" is silently a word search — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/compare.ts:10` (`KIND` — invoices/bills/receipts/quotes/quotations/statements/expenses/spending/costs/purchases/payments); `:24-27` (`rowsOf` — `askOf('how much December sales')` is null and the span-only fallback fails because `restOf` leaves "sales").
- **Mechanism:** `sidesOf` splits correctly but `compare` returns null, so `respond` falls through to an ordinary word search with no totals and no difference.
- **Verification (node, real `compare.ts`, two Acme invoices Dec $500 / Nov $400):** `compare('compare December sales with November sales')` → `null`; `('compare December orders with November orders')` → `null`; `('compare December donations with November donations')` → `null`; controls `('compare December invoices with November invoices')` → `left 500 vs right 400`, `('… spending …')` → `left 500 vs right 400`.
- **Fix hint:** add sales/orders/donations (and the same family: refunds, fees, grants, loans) to `KIND` (same shape as the existing entries).
- **Distinct from** T72-14 (`sidesOf` splitting at the first "and" — a different function in the same file).

### T77-16 — [L] `aboutMe` has no language or cost question — "what languages do you speak?" / "how much do you cost?" are searched in the files — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/chat.ts:401` (`aboutMe` — "how do you … speak" but no "what language(s)", no "can you speak X", no cost/free alternative).
- **Mechanism:** the question is not recognised as about-Ask itself, so it is searched in the folder index instead of answered plainly.
- **Verification (node, verbatim `aboutMe` regex from `chat.ts:401`):** `aboutMe('what languages do you speak?')` → `false`; `('can you speak French?')` → `false`; `('how much do you cost?')` → `false`; `('are you free?')` → `false`; control `('who are you?')` → `true`.
- **Fix hint:** add a language alternative and a cost/free alternative to `aboutMe` (same shape as the T72-6 "are you a machine" fix).
- **Distinct from** T68-5 ("what is your name?"), T72-6 ("are you a machine/alive/chatbot") and T76-32 ("how old are you?", "what version are you?", "are you a language model?") — different questions; "what is your name?" re-checked false, T68-5 still open, not re-filed.

### T77-17 — [L] `askOf` knows no credit note, debit note, delivery note, purchase order or packing list as a kind — "all credit notes" is refused outright — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:25-27` (`KIND_WORDS` — invoice/receipt/quote/contract/cv/statement/report/form/letter; `kindOf`'s `SIGNS` have no sign for these either).
- **Mechanism:** no kind matches and no party is named, so `askOf` returns null and the question is answered by word search, with no list/sum/filter accounting.
- **Verification (node, real `ontology.ts`):** `askOf('all credit notes')` / `('all purchase orders')` / `('all delivery notes')` / `('all debit notes')` / `('all packing lists')` → all `null`; control `('all invoices')` → `{kind: "invoice"}`.
- **Fix hint:** add the five kinds (a `Kind` entry plus `KIND_WORDS` and a `SIGNS` line each, same shape as "quote"/"estimate").
- **Distinct from** T52-1 (a credit note's *negative total* flipping in `totalOf` — a different function; the kind itself was never filed).

### T77-18 — [L] The contradiction check's amount reader reads no trailing currency code — "The rent is 500 USD" vs "600 USD" is never flagged — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:14` (`money()` — the code/symbol must come *before* the number; nothing is read after it).
- **Mechanism:** both files yield no values, so `disagree()` returns false without looking and the check stays silent.
- **Verification (node, real `evidence.ts`):** `disagree('how much is the rent', ['The rent is 500 USD', 'The rent is 600 USD'])` → `false`; `('… 500 EUR' vs '600 EUR')` → `false`; control prefix `('USD 500' vs 'USD 600')` → `true`.
- **Fix hint:** admit an optional trailing code in `money()` (same shape as `totalOf`'s `m[4]` suffix capture).
- **Distinct from** T62-13/T74-2/T75-3 (codes missing *entirely* from this reader — here USD/EUR are read in prefix form and missed only trailing) and the sort.ts/Vault trailing-code findings (different functions).

### T77-19 — [L] `parts()` never splits on "!" — "What is the rent! When does the lease end?" is answered as one question — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:55-58` (`parts()` — splits on `\?\s+` and on and/also/plus, never on `!`).
- **Mechanism:** the two questions are answered as one, so the second is at best answered incidentally by the first's passages.
- **Verification (node, real `evidence.ts`):** `parts('What is the rent! When does the lease end?')` → `["What is the rent! When does the lease end?"]` (one part); control with `?` → two parts.
- **Fix hint:** split on `[?!]\s+` (same shape as the T76-4 fix, which added ";" and ",").
- **Distinct from** T76-4 (";" and "," separators — different characters in the same regex).

### T77-20 — [L] `parts()` caps a multi-question at four — a five-question message is answered as one — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:55-58` (`parts()` — `bits.length <= 4`, else returns the whole message as one part).
- **Mechanism:** `respond`'s multi-answer branch never runs, so four of the five questions are never answered on their own.
- **Verification (node, real `evidence.ts`):** `parts('What is the rent? When does the lease end? Who signed it? What is the total? How many pages are there?')` → one part (the whole message); control with four questions → four parts.
- **Fix hint:** raise the cap (or drop it — `respond` already iterates the parts).
- **Distinct from** T76-4 (the separators — a different line in the same function).

### T77-21 — [L] `datesIn` has no single-digit year-first dashed branch — "2026-3-4" is no date in Ask at all — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:55` (dashed branch requires `(\d{4})-(\d{2})-(\d{2})`).
- **Mechanism:** the date is missed, so `disagree()` never compares it and `fromThen` falls back to the file's modified date.
- **Verification (node, real `when.ts`):** `datesIn('Dated 2026-3-4.')` → `[]`; control `datesIn('Dated 2026-03-04.')` → `[Mar 4 2026]`.
- **Fix hint:** allow `\d{1,2}` in the dashed branch (same shape as the slashed branch on the next line, which already allows them).
- **Distinct from** T74-4 (year-first dotted/slashed — different separators) and T73-5 (dash DD-MM-YYYY — a different order).

### T77-22 — [L] The chat calculator has no area units — "convert 100 sq ft to sq m" gets no answer — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/calc.ts:6-13` (`UNITS` — length/weight/volume/time, no `sq ft|sq m|sq in|sq cm|square foot|square metre|…`); `:28-31` (`formulaOf` returns null when either unit is unknown).
- **Mechanism:** `unit()` returns undefined for both ends, so the message falls through to a file search instead of a conversion.
- **Verification (node, real `calc.ts`):** `formulaOf('convert 100 sq ft to sq m')` → `null`; `('convert 100 square feet to square metres')` → `null`; `('convert 10 sq in to sq cm')` → `null`; control `('convert 5 km to miles')` → `=CONVERT(5,"km","mi")`.
- **Fix hint:** add the area units to `UNITS` (same shape as the T64-13 fix; whether the engine accepts the emitted `ft2`/`m2` codes needs its own check).
- **Distinct from** T64-13 (stone/pint/quart/acre/hectare — different units; "convert 5 acres to hectares" re-checked null, still open, not re-filed) and T73-1 (week conversions — a different unit).

### T77-23 — [L] A mixed question+request gets neither — "what is the total for Acme invoices, make them smaller" is null on the facts path but a sum on the act path, and routing takes the facts path — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/chat.ts:224` (act-branch `askOf` with the DOING-based `doing` callback) vs `:286` (facts-branch `askOf`, default `doing: () => false`); `src/agent/find.ts:322-330` (`intent` — question-shaped wins over doing when there is no "can you"/"please").
- **Mechanism:** `intent` routes the message to 'ask' (it starts with "what"), the facts path's `askOf` refuses it at the `doing` gate ("make", "smaller" are not in `ASKING`), and the act path — where the same `askOf` returns a sum — is never reached; no plan is proposed either, so the "make them smaller" half is silently dropped too.
- **Verification (node, real `ontology.ts` + `words.ts` + `find.ts`, chat.ts:224's doing callback reconstructed verbatim):** `askOf('what is the total for Acme invoices, make them smaller', docs)` → `null` (facts path); same call with the act-path callback → `{sum: true}`; `doing('make')` → `true`, `doing('smaller')` → `true`; control `askOf('what is the total for Acme invoices')` → `sum: true`.
- **Fix hint:** route a message with both a question and bricks to the facts path *and* the plan path (or let the facts path use the act path's `doing` callback).
- **Distinct from** T76-19/T76-20/T76-21 (the dual-path *noun/verb* divergences — there the act path silently ignores the noun; here the two paths disagree on the same doing words and routing picks the failing one).

---

## Drop ledger (checked, not filed — one line each)

- "invoices next week/month" future spans — T59-3's class.
- "go to the first/last page", "go to the start/end/beginning" — T68-7/T68-8.
- "what is your name?" — T68-5; "what date is it?" — T72-5; "what's today's date?" — T65-25; "current date"/"right now" clock tails — T76-31's class.
- "15 percent of 4820", "10% off 500" — filed (T60-7 class / T66).
- "over USD 500" leading-code thresholds — T60-5's class; trailing "over 500 USD" works.
- "Total payable"/"Total to pay"/"Payment due"/"Amount owing" — T62-6.
- "Pay by"/"Payable by"/"Deadline:"/"Payment deadline:"/"Due:"/"Renewal:" — T62-18/T63-12/T58-8/T74-7; "Payment date" ambiguous, T75 drop stands.
- "sold by"/"issued by" parties — T61-6; "Prepared by"/"Attn"/"To" 27 labels — T76-16.
- Minutes/seconds in `counts()` — T60-7; kg/litres/metres + "10kg" — T62-14.
- stone/pint/quart/acre/hectare — T64-13; "convert 5 acres to hectares" re-checked null, still open.
- Initials / "U.S." in `sentencesOf` — T67-3; "Fig."/"Vol."/"Sec."/"Ch."/"pp."/"Art." — T66-7/T71-2.
- "ago" forms — T62-3; "since last Monday" — T62-2; 2-digit years — filed shared gap.
- "Renewal date:" due — filed (sort-vs-Ask due split); "Receipt No." idsOf — T74-22.
- `grounded()` "2 thousand"/"1.5 million"/"$2bn" — T75-23; k/m suffixes — T74-17; "12 files" counted exemption — T71-3.
- Whole-book summary >20 chapters — T66-13.
- "summarize in a nutshell" — works via "summarize".
- "Total: CHF …" apostrophe currency — T76-13 (CHF) + T46-2 (other surface); the Ask value-1 is filed as T77-6.
- "invoices from the 15th" (day-only) — checked, ambiguous which month, not filed.
- Raw-error relay, new instances checked and standing: Mermaid `parseMermaid` and ODT/ODS via `safeUnzip` throw only their own friendly messages; SVG `readSvgShapes` likewise; Excalidraw JSON / draw.io PNG / Excalidraw null already T74-20/T75-24/T76-40; `toPng` `createImageBitmap` rejection is browser-only and unverifiable in node, not filed.
- Recursion re-checked: no new uncapped traversal found; T72-1 (Mermaid `layers()`) and T73-2 (SVG `draw()`/`words()`) stand as the only uncapped ones, not re-filed.
- T62-13 currency warning heeded: T77-7's 30 codes exclude T76-13's eight and are for `totalOf`, not evidence `money()`; T77-18 is the trailing form, not the missing-code form.
- T71-9 chapters() mid-page-heading candidate re-checked: still a dupe, not re-filed.

## Open item (not a finding)

- None carried forward. The recursion vein is dry for this sweep (see drop ledger); the Ask word-list veins still produce at L level.
