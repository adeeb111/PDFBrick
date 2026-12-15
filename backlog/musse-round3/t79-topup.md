# T79 top-up — PDFBrick 1.1 round-3 bug hunt

- **Hunter:** T79
- **Pin:** dev-1.1 @ **26b671a** (verified `git rev-parse HEAD` = `26b671a4e6aef31578a428f130ca049a0b50cbf1` before starting)
- **Scope:** read-only; nothing pushed, fixed, or filed. No live runs (no Windows box); node v24.22.1 used only to run verbatim copies of app code, labelled below.
- **Result: 25 new findings — 0 C, 0 H, 0 M, 2 ML, 23 L.** Running round-3 total: 934 + 25 = **959 (0 C, 20 H, 18 M, 254 ML, 667 L)** — using the before-total supplied with this task (934 = 0 C, 20 H, 18 M, 252 ML, 644 L).
- **Headline:** 25 more L/ML in the still-producing Ask veins: the systematic ISO remainders — 75 more `totalOf` currency mislabels (RSD as ₹), 12 more codes in evidence `money()`, 54 more codes in the Vault's `amountsIn`, and the Vault `MONEY` trailing-symbol gap; 16 more `asksFor` money words, 12 more `counts()` nouns, 12 more `SAME` pairs, 17 more `ABBR` entries, 20 more `idsOf` labels, 8 more `docAsk` go-verbs and 8 more summary words, 4 more sum phrases, a `whenSaid` day-before-yesterday misread plus weekend/fortnight gaps, 4 more `datesIn` shapes, a European-grouping misread in evidence `money()`, 9 more `totalOf` labels, 8 more `compare` kinds, 17 more book-ask nouns, word-number pages, 5 more `chapters()` heading forms, a `grounded()` dozen gap, 8 more `NEG` words, 8 more `aboutMe` shapes, 8 more calc units, and dotted company suffixes truncated to a wrong party name.

## Method

Re-read all landed `hunters8/` tables (h1–h9, t1–t78, gate-round3.md — t77/t78 in full, finding headers of the rest plus their drop ledgers) plus prior-round reports and hunters1–hunters7 / workflow-studio tables for dedupe. Then swept `src/agent/` (ontology, when, find, here, compare, evidence, calc, words, understand, book-ask) and `src/library/vault.ts`, computing the ISO-4217 remainders against every filed currency list.

Verification harnesses (all under `/tmp/t79/`, real files copied fresh from the repo at this pin, only `.ts` import suffixes added, the T71/T72 `memory.ts` parameter-property rewrite, and import-only stubs: `office/formula.ts` Calc stub, `bricks/registry.ts` + `builders.ts`, `database/model.ts` localOrder `'mdy'`, `office/formula-book.ts` + `office/book-stubs.ts` with a FakeCalc whose `evaluate()` throws, so a `null` return proves the question dies at a rule gate): `runT79a.mjs` (ontology/when/evidence/find/here/calc/understand/vault/compare) and `runT79b.mjs` (book-ask gate level + party extras). Unique paths per probe doc throughout (T78's `factsOf` cache lesson). Note: `/tmp/t78h2` had been cleaned between turns, so this harness was rebuilt fresh from the repo rather than reused.

---

### T79-1 — [L] `totalOf` mislabels totals in 75 more currencies as "$" (RSD as "₹") — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:30` (`CUR` — only `$|USD|CAD`, `€|EUR`, `£|GBP`, `৳|BDT`, `₹|INR`); `:58` (fallback: any `$` in the file → `'$'`).
- **Mechanism:** the code is not in `CUR`, so a stray "$" elsewhere hijacks the currency — a BND 500 total is summed as $500.00. RSD is worse: CUR's `rs\.?` matches inside "RSD", so it is summed as ₹500.00.
- **Verification (node, real `ontology.ts`):** `"Total: CODE 500.00. Paid $1."` → `{currency: "$"}` for 74/75 codes (AFN, ALL, AMD, ANG, AOA, AWG, BAM, BBD, BIF, BMD, BND, BWP, BYN, CDF, CHE, CHW, DJF, DZD, ERN, ETB, FJD, FKP, GHS, GYD, HRK, IQD, JEP, JMD, JOD, KGS, KHR, LAK, LBP, LKR, MAD, MDL, MKD, MMK, MNT, MOP, MZN, OMR, PGK, RWF, SBD, SDG, SOS, SRD, SVC, SYP, TJS, TMT, TND, TOP, TTD, TWD, TZS, UGX, UZS, VUV, WST, XAF, XCD, XOF, XPF, YER, ZMW, ZIG, BOV, COU, MXV, UYI, USN, USS) and `{currency: "₹"}` for RSD (75/75 wrong); control `"Total: EUR 500.00. Paid $1."` → `€`.
- **Fix hint:** extend `CUR` with the 75 codes and anchor `rs` so it cannot match inside RSD (same shape as the T78-1 fix).
- **Distinct from** T78-1 (44 codes), T77-7 (30 codes), T76-13 (8 codes), T60-5 (JPY/AUD) — zero overlap with all four; this is the ISO-4217 remainder for `totalOf` (supranational/metal codes excluded, see drop ledger).

### T79-2 — [L] The contradiction check's amount reader has no CHE, CHW, FKP, JEP, SVC, ZIG, BOV, COU, MXV, UYI, USN or USS codes — disagreements in those currencies are never flagged — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:14` (`money()` — `(?:[$€£৳₹]|\b(?:USD|CAD|EUR|GBP|BDT)\s?)\s?(…)`).
- **Mechanism:** `money()` reads no amount at all without a listed symbol or code, so `disagree()` sees no values on either side (`byFile.size < 2` → false) and stays silent.
- **Verification (node, real `evidence.ts` via `disagree('how much is the rent', …)`):** all 12 codes (as "`CODE` 500" vs "`CODE` 600") → all `false` (12/12 unread); control `USD 500`/`USD 600` → `true`.
- **Fix hint:** extend the `money()` currency alternative with the 12 codes (same shape as the T78-14 fix).
- **Distinct from** T61-12, T62-13, T74-2, T75-3, T76-5 and T78-14 — different codes in the same regex, zero overlap with all six; this is the ISO-4217 remainder for this reader.

### T79-3 — [L] The Vault's amount reader has no ARS, BGN, BHD, BOB, BSD, CLP, COP, CRC, CUP, CVE, DOP, GIP, GMD, GNF, GTQ, HNL, HTG, IRR, KMF, KPW, LRD, LSL, MGA, MRU, MUR, MWK, NAD, NIO, PAB, PEN, PYG, SCR, SHP, SLE, SLL, SSP, STN, SZL, UYU, VED, VES, ZWL, CHE, CHW, FKP, JEP, SVC, ZIG, BOV, COU, MXV, UYI, USN or USS codes — "charge above" filters miss files whose only amounts are written that way — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/vault.ts:83-86` (`amountsIn` — `(?:US\$|CA\$|C\$|\$|€|£|¥|₹|৳|\b(?:CAD|USD|EUR|GBP))`).
- **Mechanism:** `amountsIn` lists four code words and no others, so `"Charge ARS 500"` yields no amount and an `any>500` / "charge above" filter misses a file whose only amounts are written that way.
- **Verification (node, real `vault.ts`):** `amountsIn('Charge CODE 500')` → `[]` for all 54 codes (54/54 unread); controls `Charge USD 500` → `[500]`, `Charge AUD 500` → `[]` (T63-16, still open).
- **Fix hint:** extend the `amountsIn` code alternative with the 54 codes (same shape as the T76-6 fix).
- **Distinct from** T60-6 (INR/BDT/JPY), T63-16 (AUD/CHF/CNY/KRW/NZD/₩/₽), T75-4 (33 codes + 16 symbols) and T76-6 (68 codes + 7 spellings + 6 symbols) — different codes in the same regex, zero overlap with all four; this is the ISO-4217 remainder for this reader.

### T79-4 — [L] The Vault's tag/amount reader reads no trailing currency symbol — "amount>500€" silently eats the whole query — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/vault.ts:25` (`MONEY` — `/^(?:us\$|ca\$|c\$|\$|€|£|¥|₹)?(\d[\d,.\s]*\d|\d)(?:k)?$/i` — symbol only before the digits, nothing after); `:28-29` (tag branch), `:67-72` (plain-words over/under branches).
- **Mechanism:** `money("500€")` is undefined, so the tag is consumed anyway and the query ends with no filter at all; the plain-words path leaves "over" and "500€" as required search words instead of setting a bound.
- **Verification (node, real `vault.ts` `parseQuery`):** `amount>500€` / `500£` / `500$` / `500¥` → `{words: [], phrases: [], cats: []}` (whole query gone); `invoices over 500€` → `{words: ["over", "500€"], cats: ["invoice"]}` (no `min`); control `amount>$500` → `{min: 500}`.
- **Fix hint:** admit an optional trailing symbol in `MONEY` (same shape as the T78-13 fix for evidence `money()`).
- **Distinct from** T75-5 (leading three-letter codes — a different position in the same regex) and T59-9 (trailing codes in `amountsIn`, a different reader).

### T79-5 — [L] `asksFor` has no "rebate", "remittance", "disbursement", "expenditure", "proceeds", "turnover", "honorarium", "retainer", "principal", "cashback", "overpayment", "shortfall", "deficit", "surplus", "payroll" or "bid" — sixteen more money words whose disagreements are never checked — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:20` (money alternative: `/\b(how much|cost|price|amount|total|rent|fee|pay|paid|salary|charge)\b/i`).
- **Mechanism:** none of the sixteen is a money word, so `asksFor` returns null for them, `disagree()` returns false without looking, and the contradiction check never runs.
- **Verification (node, real `evidence.ts`):** `asksFor('what is the rebate')` and the other fifteen → all `null` (16/16); control `asksFor('what is the fee')` → `"money"`.
- **Fix hint:** extend the money alternative with the sixteen (same one-line shape as the T78-10 fix).
- **Distinct from** T68-19, T71-1, T73-4, T74-1, T75-2 (twenty-seven), T76-1 and T78-10 (eight) — different words in the same list.

### T79-6 — [L] `counts()` reads no letters, words, lines, rows, entries, records, customers, students, children, members, photos or emails — twelve more count nouns whose disagreements are never flagged — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:15` (`counts()` noun list `days?|weeks?|months?|years?|hours?|people|employees|pages|items|percent|%`).
- **Mechanism:** the noun is not in the list, so `counts()` yields no values on either side and `disagree()` stays silent when two files give different counts.
- **Verification (node, real `evidence.ts` via `disagree('how many X are there', …)`):** "There are 3 letters." vs "There are 5 letters." — and likewise words, lines, rows, entries, records, customers, students, children, members, photos, emails — → all `false` (12/12 unflagged); control "There are 1000 pages." vs "There are 999 pages." → `true`.
- **Fix hint:** extend the `counts()` noun list with the twelve (same shape as the T78-11 fix).
- **Distinct from** T62-14 (physical quantities), T60-7 (minutes/seconds) and T78-11 (invoices/copies/units/files/documents/orders/tickets/boxes) — different nouns in the same list.

### T79-7 — [L] `retrieve`'s `SAME` has no sent/delivered/arrived/departed/opened/closed/agreed/renewed/dismissed/resigned/moved/lived — twelve more word pairs whose questions find nothing — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:185-191` (`SAME` — `pay`, `cost`, `price`, `due`, `cancel`, `salary`, `vacation`, `leave`, `boss`, `address`, `phone`; no sent/deliver/arriv/depart/open/clo/agre/renew/dismiss/resign/move/live).
- **Mechanism:** the question word matches no word in the file (not by spelling — e.g. distance("sent","dispatch") is far), so it lands in `absent` and `quoteAnswer` reports not found.
- **Verification (node, real `find.ts`, no meaning model):** "when was the parcel sent" vs a "dispatched"/"mailed"/"posted" file → `absent: ["sent"]`; "when was the parcel delivered" vs "shipped" → `["deliver"]`; "when did she arrive" vs "reached" → `["arriv"]`; "when did he depart" vs "left" → `["depart"]`; "when was the shop opened" vs "launched" → `["open"]`; "when was the shop closed" vs "shut" → `["clo"]`; "when was the deal agreed" vs "consented" → `["agre"]`; "when was the contract renewed" vs "extended" → `["renew"]`; "when was she dismissed" vs "fired" → `["dismiss"]`; "when did she resign" vs "quit" → `["resign"]`; "when did she move" vs "relocated" → `["move"]`; "when did she live in Paris" vs "resided" → `["live"]` (12/12); control `('when was the car purchased')` → `absent: []`, found `true`.
- **Fix hint:** add the twelve pairs to `SAME` with stemmed keys — `sent: ['dispatch','mail','post']`, `deliver: ['ship']`, `arriv: ['reach']`, `depart: ['leave']`, `open: ['launch']`, `clo: ['shut']`, `agre: ['consent']`, `renew: ['extend']`, `dismiss: ['fir']`, `resign: ['quit']`, `move: ['reloc']`, `live: ['resid']` (same shape as the T78-17 fix).
- **Distinct from** T77-11 (buy/bought/purchase) and T78-17 (sold/rented/leased/borrowed/lent/signed/hired/received) — different word families in the same list.

### T79-8 — [L] `sentencesOf` cuts after seventeen more abbreviations — "assn.", "inst.", "acad.", "natl.", "intl.", "oz.", "lb.", "gal.", "qt.", "mo.", "wk.", "cm.", "yd.", "mi.", "kg.", "mg." and "ml." — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:215` (`ABBR` — no `assn|inst|acad|natl|intl|oz|lb|gal|qt|mo|wk|cm|yd|mi|kg|mg|ml`).
- **Mechanism:** a cited sentence is cut into fragments ("Add 2 oz." / "Stir well."), so `quoteAnswer` can pick the fragment as the answer line and a summary can lose the sentence.
- **Verification (node, real `find.ts`):** `"See Assn. X. He signed."` → `["See Assn.", "He signed."]`; likewise "Inst.", "Acad.", "Natl.", "Intl.", "2 oz.", "2 lb.", "2 gal.", "2 qt.", "2 mo.", "2 wk.", "10 cm.", "10 yd.", "10 mi.", "10 kg.", "10 mg.", "10 ml." each split (17/17); control "Mr." does not split.
- **Fix hint:** add the seventeen to `ABBR` (same shape as the T78-18 fix).
- **Distinct from** T66-7, T71-2, T73-3, T74-3, T75-6, T76-38, T77-9 and T78-18 — all different abbreviations. "in." was checked and deliberately not filed: adding it would join "He logged in. The system…" into one sentence (see drop ledger).

### T79-9 — [L] Ask's `idsOf` has no "licence", "quotation", "authorisation", "authorization", "approval", "request", "requisition", "declaration", "advice", "remittance", "payslip", "coupon", "membership", "subscription", "card", "freight" or "customs", and no "goods received note", "dispatch note" or "packing list" — twenty more document numbers Ask never reads — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:68-71` (`idsOf` — `(invoice|order|po|contract|policy|account|reference|ref)` only).
- **Mechanism:** the label is not in the list, so no id is recorded and files sharing a licence/quotation/approval/… number never link in `linked()`.
- **Verification (node, real `ontology.ts`):** `"Licence No. L-123."` / `"Quotation No. Q-123."` / `"Authorisation No. A-123."` / `"Authorization No. A-123."` / `"Approval No. A-123."` / `"Request No. R-123."` / `"Requisition No. R-123."` / `"Declaration No. D-123."` / `"Advice No. A-123."` / `"Remittance No. R-123."` / `"Payslip No. P-123."` / `"Coupon No. C-123."` / `"Membership No. M-123."` / `"Subscription No. S-123."` / `"Card No. C-123."` / `"Freight No. F-123."` / `"Customs No. C-123."` / `"Goods Received Note No. G-123."` / `"Dispatch Note No. D-123."` / `"Packing List No. P-123."` → `ids` adds nothing beyond the filename's own INV-1 (20/20 missed); control `"PO No. PO-123."` → `["PO-123"]`.
- **Fix hint:** add the twenty labels to the `idsOf` label list (same shape as the T78-15 fix).
- **Distinct from** T74-22, T75-11, T76-17, T77-8 and T78-15 — different labels; "license" is filed but "licence" (the British spelling) is a different string the regex does not match, and "quote" is filed but "quotation" is a different word the regex does not match.

### T79-10 — [L] `docAsk` has no "start", "begin", "read", "look at", "check", "resume", "pick up" or "head over to" go-verbs, and no "essence", "substance", "bottom line", "upshot", "in a sentence", "in essence", "core points" or "main takeaway" — sixteen more ways of asking are searched in the files instead — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:74` (go-verb list `go|jump|take me|skip|turn|move|show me|open|bring me|navigate`; summary list `summari[sz]e|sum up|summary|…|gist|overview|recap|in short|in brief`).
- **Mechanism:** none of the sixteen matches, so `docAsk` returns null and the request is searched in the folder index instead of going there or summarising the open file's part.
- **Verification (node, real `here.ts`):** `docAsk('start at page 5')` / `('begin at page 5')` / `('read page 5')` / `('look at page 5')` / `('check page 5')` / `('resume on page 5')` / `('pick up at page 5')` / `('head over to page 5')` → all `null`; `docAsk('give me the essence of chapter 2')` / `('the substance of chapter 2')` / `('the bottom line of chapter 2')` / `('the upshot of chapter 2')` / `('in a sentence, chapter 2')` / `('in essence, chapter 2')` / `('the core points of chapter 2')` / `('the main takeaway of chapter 2')` → all `null`; controls `('go to page 5')` → `{kind: "go"}`, `('give me a summary of chapter 2')` → `{kind: "summary"}`.
- **Fix hint:** add the eight verbs and eight summary words to the two lists (same shape as the T78-8/T78-9 fixes).
- **Distinct from** T68-12, T75-21, T76-33, T77-13, T78-8 (go-verbs) and T76-34, T77-14, T78-9 (summary words) — different words in both lists.

### T79-11 — [L] `askOf`'s sum list has no "tot up", "work out", "calculate" or "compute" — "calculate the Acme invoices" is refused outright — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:143` (`sum`: `how much|total|sum|spent|spend|paid|pay|owe|owed|add up`); `:158-161` (`ASKING` — no "tot", "work", "calculate" or "compute").
- **Mechanism:** none of the four is a sum word, so the Ask has `sum: false` or is null outright ("tot up", "work out", "calculate", "compute" also fail `restOf`).
- **Verification (node, real `ontology.ts`):** `askOf('what did Acme invoices tot up to')` → `null`; `('work out the Acme invoices')` → `null`; `('calculate the Acme invoices')` → `null`; `('compute the Acme invoices')` → `null`; control `('what is the total for Acme invoices')` → `{sum: true}`.
- **Fix hint:** add the four to the sum regex and "tot"/"work"/"calculate"/"compute" to `ASKING` (same shape as the T78-16 fix).
- **Distinct from** T74-8, T75-12, T77-1 and T78-16 — different words; "amount to" is not claimed here (T74-8's "amount"), "sum up" works via "sum", and "tally up" is covered by T78-16's "tally" fix.

### T79-12 — [ML] `whenSaid` reads "the day before yesterday" as yesterday — the span is a day late, not missing — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:33` (`/\byesterday\b/` — matches inside "the day before yesterday", with no "day before" branch anywhere).
- **Mechanism:** the yesterday branch fires on the last word of the phrase and returns yesterday's span (Dec 7), so "invoices from the day before yesterday" narrows to the wrong day (Dec 6) with no note — worse than no span, it silently excludes the right files and includes the wrong ones.
- **Verification (node, real `when.ts`, now Dec 8, 2026):** `whenSaid('invoices from the day before yesterday')` → `Dec 7..Dec 7, said="yesterday"`; control `('invoices from yesterday')` → same span (correct for that question).
- **Fix hint:** match a "day before yesterday" branch before the yesterday branch and return the day before (same shape as the today/yesterday branches).
- **Distinct from** T61-15 ("tomorrow" — no span at all; "the day after tomorrow" is that class, not filed here) and T77-3 (relative quarters) — a misread, not a miss.

### T79-13 — [L] `whenSaid` has no weekend or fortnight branch — "invoices from last weekend" / "from the last fortnight" have no span — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:33-36` (`(this|last|past|previous) (week|month|year)` — `week` needs a word boundary, so "weekend" never matches; no `fortnight` anywhere); `src/agent/ontology.ts:158-161` (`ASKING` — no "weekend" or "fortnight").
- **Mechanism:** no branch matches and the words are not in `ASKING`, so `askOf` returns null outright.
- **Verification (node, real `when.ts`, now Dec 8, 2026):** `whenSaid('invoices from this weekend')` / `('invoices from last weekend')` / `('invoices from next weekend')` / `('invoices from the last fortnight')` / `('invoices from the past fortnight')` → all `null`; `askOf('invoices from last weekend', docs)` → `null`; control `('invoices from last month')` → Nov 2026 span.
- **Fix hint:** add weekend (Sat–Sun) and fortnight (14-day) branches (same shape as the week/month/year branch).
- **Distinct from** T62-4 (named quarters/halves), T77-3 (relative quarters), T78-4 (fiscal year) and T78-5 (seasons) — different time words; "next week/month" is T59-3's future-span class, not this.

### T79-14 — [L] `datesIn` reads no month-year-only date, no "4th of March 2026", no "2026 March 4" and no "March the 4th, 2026" — four more date shapes are no date in Ask at all — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:55-58` (`datesIn` — both name branches require day + year; the dashed branch is digits-only year-first).
- **Mechanism:** none of the four shapes matches any branch, so `disagree()` never compares them and `fromThen` falls back to the file's modified date.
- **Verification (node, real `when.ts`):** `datesIn('Dated March 2026.')` / `('Dated 4th of March 2026.')` / `('Dated 2026 March 4.')` / `('Dated March the 4th, 2026.')` → all `[]`; control `datesIn('Dated March 4, 2026.')` → `[Mar 4 2026]`.
- **Fix hint:** add a month-year branch and admit "of"/"the" between the day and the month, and a year-first month-name branch (same shape as the T78-6/T78-7 fixes).
- **Distinct from** T78-6 (no-year month-day), T78-7 (dotted DD.MM.YYYY), T77-21 (single-digit dashed year-first), T74-4 (year-first dotted/slashed) and T60-9 ("March 4th of 2026" — "of" between the day and the year, not between the day and the month).

### T79-15 — [L] The contradiction check's amount reader reads "€1.500,00" as €1.50 — a European-grouped amount is a thousand times too small — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:14` (`money()` — `(\d{1,3}(?:,\d{3})*(?:\.\d{2})?|\d+(?:\.\d{2})?)` — the `.50` of "1.500,00" is taken as the decimals).
- **Mechanism:** "€1.500,00" is read as 1.50, so two files saying €1.500,00 and €1.50 look equal and `disagree()` stays silent about a 1000× difference.
- **Verification (node, real `evidence.ts`):** `disagree('how much is the rent', ['The rent is €1.500,00', 'The rent is €1.50'])` → `false`; control `(['The rent is €1500.00', 'The rent is €1.50'])` → `true`.
- **Fix hint:** read the European `1.500,00` shape the way `ontology.ts`'s `money()` already does (same shape as the T76-2 fix for `counts()`).
- **Distinct from** T76-2 (grouped figures in `counts()` — a different function) and T78-13/T77-18 (trailing symbol/code — a different part of this regex).

### T79-16 — [L] `totalOf` has no "Total remaining", "Total charge", "Amount remaining", "Remaining balance", "Net amount", "Amount to be paid", "Sum due", "Final amount" or "Total sum" — nine more total labels Ask never reads — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:39` (`TOTAL_LABELS` — no remaining/charge/net-amount/to-be-paid/sum-due/final-amount/total-sum form).
- **Mechanism:** no label matches — "Total charge" fails because "total" is followed by "charge", not a figure — so `totalOf` is undefined and the file lands in `totals()`' `without` list.
- **Verification (node, real `ontology.ts`):** `"Total remaining: $500.00."` / `"Total charge: $500.00."` / `"Amount remaining: $500.00."` / `"Remaining balance: $500.00."` / `"Net amount: $500.00."` / `"Amount to be paid: $500.00."` / `"Sum due: $500.00."` / `"Final amount: $500.00."` / `"Total sum: $500.00."` → all `total: null`; control `"Total: $500.00."` → `{value: 500, currency: "$"}`.
- **Fix hint:** add the nine to `TOTAL_LABELS` (same shape as the T77-5 fix).
- **Distinct from** T76-12, T77-5 and T62-6 — different labels; "Net total", "Final total" and "Sum total" work via the bare "total" and are not claimed here.

### T79-17 — [L] `compare`'s `KIND` has no refunds, fees, grants, loans, revenue, income, profits or turnover — "compare December refunds with November refunds" is silently a word search — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/compare.ts:10` (`KIND` — invoices/bills/receipts/quotes/quotations/statements/expenses/spending/costs/purchases/payments); `:24-27` (`rowsOf` — `askOf('how much December refunds')` is null and the span-only fallback fails because `restOf` leaves "refunds").
- **Mechanism:** `sidesOf` splits correctly but `compare` returns null, so `respond` falls through to an ordinary word search with no totals and no difference.
- **Verification (node, real `compare.ts`, two Acme invoices Dec $500 / Nov $400):** `compare('compare December refunds with November refunds')` / `('… fees …')` / `('… grants …')` / `('… loans …')` / `('… revenue …')` / `('… income …')` / `('… profits …')` / `('… turnover …')` → all `null` (8/8); control `('compare December invoices with November invoices')` → `left 500 vs right 400`.
- **Fix hint:** add the eight to `KIND` (same shape as the T77-15 fix).
- **Distinct from** T77-15 (sales/orders/donations — different kinds; refunds/fees/grants/loans were named only in its fix hint, never filed).

### T79-18 — [L] The book-ask `ASKING` has no "suppliers", "vendors", "agents", "brokers", "dealers", "distributors", "retailers", "wholesalers", "accounts", "fees", "charges", "credits", "debits", "rates", "prices", "costs" or "hours" — seventeen more record nouns whose book questions are never answered — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/book-ask.ts:87-90` (`ASKING` — none of these seventeen), `:168` (the `rest` filter — a leftover word not in `ASKING` returns null).
- **Mechanism:** `askGrid`'s `rest` filter returns null when a leftover word is not in `ASKING` (and not a column term), so "total suppliers by region" / "total fees by region" / … never reaches the calc engine — the user gets "I couldn't find that" instead of a sum.
- **Verification (node, real `book-ask.ts` at gate level — T72's harness, FakeCalc whose `evaluate()` throws, so reaching it proves the question passes the gates; 2-column Region/Amount sheet):** `"total suppliers by region"` and the other sixteen → all `null` (17/17, none reaches the engine); controls `"total sales by region"` and `"total records by region"` → reach the engine, `"total orders by region"` → `null` (T72-10, still open).
- **Fix hint:** add the seventeen to the book-ask `ASKING` (same shape as the T78-25 fix).
- **Distinct from** T72-10 ("orders"), T74-18 ("customers"), T75-14 (twelve entity nouns), T76-22 (twenty-nine record nouns) and T78-25 (nine record nouns) — different nouns in the same list.

### T79-19 — [L] `partOf` has no word-number pages — "go to page five" / "go to pages three to seven" name no part — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:40-41` (page and page-range branches take `(\d+)` only — `numberOf` and its `WORDNUM` table are never consulted for pages).
- **Mechanism:** "page five" matches neither branch, so `partOf` returns null and the request is searched in the files instead of going there — while "go to chapter five" works, because the chapter branch does use `numberOf`.
- **Verification (node, real `here.ts`, stub `Here` with chapters at pages 0/10/20, 30 pages):** `partOf('go to page five')` / `('go to pages three to seven')` / `('go to the fifth page')` → all `null`; control `partOf('go to page 5')` → `{title: "Page 5", from: 4, to: 4}`.
- **Fix hint:** run the page number through `numberOf` (same shape as the chapter branch at `:44-45`).
- **Distinct from** T68-7/T68-8 (first/last page), T75-22 (next/previous page), T76-35 (following/preceding), T77-12 and T78-20 (page-of-chapter) — a different branch gap.

### T79-20 — [L] `chapters()` has no "unit", "lesson", "module", "Ch." or "Chap." heading — a file whose pages open with "Unit 3" has no parts at all — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:24` (heading scan — `/^(chapter|part|section)\s+…/i` only); `:43-44` (`partOf`'s kind regex is the same three words).
- **Mechanism:** a file without bookmarks whose pages open with "Unit 3" / "Lesson 2" / "Module 4" / "Ch. 3" / "Chap. 3" yields no chapters, so `partOf` names no part for it at all.
- **Verification (node, real `here.ts`, stub `Here` with no outline and page 10 opening with each heading):** `chapters()` → `[]` for "Unit 3", "Lesson 2", "Module 4", "Ch. 3" and "Chap. 3" (5/5); control "Chapter 3" → `[{title: "Chapter 3 The Railway", page: 10}]`. Note: when the outline *does* have a "Unit 3" mark, the title-word fallback in `partOf` finds it — the gap is only the heading scan.
- **Fix hint:** add unit/lesson/module and the "Ch."/"Chap." short forms to the heading scan and the kind regex (same shape as the T71-9 heading work).
- **Distinct from** T71-9 (mid-page headings — a different gap in the same scan) and T76-36 (second part qualifier).

### T79-21 — [L] `grounded()` has no "dozen" — "2 dozen invoices" is ungrounded against a file saying "24 invoices" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:259-260` (`grounded()` — `nums()` extracts digits only; "2 dozen" yields `["2"]`, the file yields `["24"]`).
- **Mechanism:** a model answer that counts in dozens is rejected as ungrounded even though every number is in the sources, so the answer falls back to the quoted lines.
- **Verification (node, real `find.ts`):** `grounded('There are 2 dozen invoices.', [{text: 'There are 24 invoices.'}])` → `false`; `grounded('There are 1.5 dozen invoices.', [{text: 'There are 18 invoices.'}])` → `false`; control `grounded('There are 24 invoices.', [{text: 'There are 24 invoices.'}])` → `true`.
- **Fix hint:** scale a trailing "dozen" (×12) in `nums()` (same shape as the T76-37 magnitude fix).
- **Distinct from** T74-17 (k/m suffixes), T75-23 (b/bn and spelled-out magnitudes) and T76-37 (trillion/tn/t/crore/lakh) — a different quantity word in the same check.

### T79-22 — [L] `NEG` has no "stop", "halt", "cease", "revert", "take away", "cut out", "never" or "do away with" — eight more ways of saying "not the watermark" still propose the watermark — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:27` (`NEG` — `remove|without|no|dont|skip|drop|not|delete|undo` only).
- **Mechanism:** the brick-found check looks at the words before the brick word for a `NEG` member; none of these eight is one, so "stop watermarking these" still proposes the watermark instead of removing it.
- **Verification (node, real `understand()`):** `"stop watermarking these"` / `"halt watermarking these"` / `"cease watermarking these"` / `"revert the watermark"` / `"take away the watermark"` / `"cut out the watermark"` / `"never watermark these"` / `"do away with the watermark"` → `steps: ["watermark"]` (8/8 still proposed); controls `"remove the watermark"` / `"without the watermark"` → `steps: []`.
- **Fix hint:** add the eight to `NEG` (same shape as the T76-27 fix).
- **Distinct from** T74-12 ("avoid"), T75-17 ("disable", "turn off", "switch off"), T75-18 ("take out", "get rid of") and T76-27 (fourteen more, including "take off" and "leave out") — different words in the same set.

### T79-23 — [L] `aboutMe` has no "who created/designed you", "where are you from/live" or "do you remember me / are you there / are you listening / can you see me" — eight more questions about Ask itself are searched in the files — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/chat.ts:401` (`aboutMe` — "who (made|built|are|is) (you|this)" but no "created"/"designed"; no "where are you from/live", no "do you remember me", no "are you there/listening", no "can you see me").
- **Mechanism:** the question is not recognised as about-Ask itself, so it is searched in the folder index instead of answered plainly.
- **Verification (node, verbatim `aboutMe` regex from `chat.ts:401`):** `aboutMe('who created you?')` / `('who designed you?')` / `('where are you from?')` / `('where do you live?')` / `('do you remember me?')` / `('are you there?')` / `('are you listening?')` / `('can you see me?')` → all `false` (8/8); controls `('who made you?')` → `true`, `('are you human?')` → `true`.
- **Fix hint:** add a created/designed alternative, a where-from/live alternative and a presence/memory alternative to `aboutMe` (same shape as the T77-16 fix).
- **Distinct from** T68-5 ("what is your name?"), T72-6 ("are you a machine/alive/chatbot"), T74-15 ("how were you made?", "how was this built?"), T76-32 (age/version/created/language model) and T77-16 (languages/cost) — different questions; "when were you created?" is T76-32, not re-filed.

### T79-24 — [L] The chat calculator has no knots, light-years, parsecs, furlongs, calories, joules, watts or horsepower — "convert 10 knots to mph" gets no answer — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/calc.ts:6-13` (`UNITS` — length/weight/volume/time, no `knot|light year|parsec|furlong|calorie|joule|watt|horsepower|hp`); `:28-31` (`formulaOf` returns null when either unit is unknown).
- **Mechanism:** `unit()` returns undefined for both ends, so the message falls through to a file search instead of a conversion.
- **Verification (node, real `calc.ts`):** `formulaOf('convert 10 knots to mph')` / `('convert 1 light year to km')` / `('convert 1 parsec to light years')` / `('convert 10 furlongs to metres')` / `('convert 100 calories to joules')` / `('convert 5 watts to horsepower')` / `('convert 5 hp to watts')` / `('convert 10 bushels to litres')` → all `null` (8/8); control `('convert 5 km to miles')` → `=CONVERT(5,"km","mi")`.
- **Fix hint:** add the eight units to `UNITS` (same shape as the T78-21 fix; whether the engine accepts the emitted codes needs its own check).
- **Distinct from** T64-13 (stone/pint/quart/acre/hectare), T73-1 (weeks), T76-39 (tablespoons/teaspoons/fluid ounce), T77-22 (area units) and T78-21 (fluid-ounce/cubic units) — different units.

### T79-25 — [ML] `partiesOf` truncates dotted company suffixes to a single letter — "From: Acme S.A." records the party "Acme S" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:64` (from-label capture `[A-Z][^\n,.;:]{1,60}` — stops at the first dot); `:61` (suffix regex has no dotted form: `S.A.|B.V.|N.V.|A.G.|S.A.R.L.|S.R.L.|K.K.|G.K.`).
- **Mechanism:** the from-label capture stops at the dot in "S.A.", so the file's party is recorded as the wrong name "Acme S" — which never matches the real "Acme S.A." in another file (so the files never link) and can false-link files from different "Acme S…" companies.
- **Verification (node, real `ontology.ts`):** `factsOf('Invoice. From: Acme S.A. Total: $500.00.')` → `parties: ["Acme S"]`; likewise "Acme B.V." → `["Acme B"]`, "Acme N.V." → `["Acme N"]`, "Acme A.G." → `["Acme A"]`, "Acme S.A.R.L." → `["Acme S"]`, "Acme S.R.L." → `["Acme S"]`, "Acme K.K." → `["Acme K"]`, "Acme G.K." → `["Acme G"]`; worse still, "Acme Pte. Ltd." → `["Acme Pte. Ltd", "Acme Pte"]` (a spurious second party) and "Acme Sdn. Bhd." → `["Acme Sdn"]` only; control "Acme Ltd." → `["Acme Ltd"]`.
- **Fix hint:** admit dotted suffixes in the from-label capture (or read the party from the suffix regex first) and add the dotted suffixes to `SUFFIX` (same shape as the T76-18 fix).
- **Distinct from** T76-18 (the undotted suffixes AG/AB/AS/BV/NV/Oy/SA/Sdn Bhd/LP/PLLC/PC — a missing-suffix gap; here the suffix is dotted and the name recorded is *wrong*, not missing).

---

## Drop ledger (checked, not filed — one line each)

- "in." in `sentencesOf` `ABBR` — ambiguous: adding it would join "He logged in. The system…" into one sentence; not filed.
- "amount to" as a sum phrase — T74-8's "amount"; "sum up" works via "sum"; "tally up" is covered by T78-16's "tally" fix.
- "the day after tomorrow" — T61-15's tomorrow class; null, not filed separately.
- `quotesHold` trailing `;` `:` `!` `?` — covered by T78-19's fix hint as written ("strip trailing punctuation"); not filed separately.
- Over/under leading symbols ¢ ₢ ₥ ₯ ₰ ₳ ₠, and the same seven in evidence `money()` — all withdrawn/obsolete signs (drachma, austral, cruzeiro, mill, pfennig, ECU) or prefix-cent, which no amount is written with; not filed.
- XAU/XAG/XPT/XPD/XBA/XBB/XBC/XBD/XTS/XXX in evidence `money()` / Vault `amountsIn` / `totalOf` — supranational/metal codes, not circulating currencies; not filed.
- "total orders by region" (book-ask) — T72-10, still open; "invoices from last quarter" — T77-3; "over 500 rupees/yen/pounds" — T61-14; "over 500 INR/JPY/AUD/CHF/CNY/KRW/NZD" — T65-6; "Net total"/"Final total"/"Sum total" — work via the bare "total".
- `asksFor` thing-words (mortgage, escrow, collateral, capital, funding, credit, debit, offer, quote, rate, advance, overdraft, sponsorship) — T75 drop ("ask for the thing, not the amount") stands.
- "go to page 5 of section 2" — same mechanism as T77-12/T78-20 (chapter), not filed separately.
- "in summary" — works via "summary"; "show me page 5" / "over $500" / "Total: €500." / "who made you?" / "are you human?" — controls, all work.
- "Total: CHF …" apostrophe currency — T76-13 + T77-6, still open; "invoices from the 15th" — T77 drop stands.
- Relay funnel / recursion: no new instance surfaced in this sweep's Ask-surface work; T74-20/T75-24/T76-40 (relay) and T72-1/T73-2 (recursion) stand, not re-filed; no fresh relay/recursion sweep was run this round (kept small per task).
- `/tmp/t78h2` had been cleaned between turns, so the harness was rebuilt fresh from the repo at this pin rather than reused; nothing filed from the rebuild itself.

## Open item (not a finding)

- None carried forward. The ISO-4217 currency-code remainders are now exhausted on all three Ask/Vault readers (only supranational/metal codes remain, see drop ledger); the Ask word-list veins still produce at L level.
