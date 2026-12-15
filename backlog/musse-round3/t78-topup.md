# T78 top-up — PDFBrick 1.1 round-3 bug hunt

- **Hunter:** T78
- **Pin:** dev-1.1 @ **26b671a** (verified `git rev-parse HEAD` = `26b671a4e6aef31578a428f130ca049a0b50cbf1` before starting)
- **Scope:** read-only; nothing pushed, fixed, or filed. No live runs (no Windows box); node v24.22.1 used only to run verbatim copies of app code, labelled below.
- **Result: 25 new findings — 0 C, 0 H, 0 M, 0 ML, 25 L.** Running round-3 total: 909 + 25 = **934 (0 C, 20 H, 18 M, 252 ML, 644 L)** — using the before-total supplied with this task (909 = 0 C, 20 H, 18 M, 252 ML, 619 L).
- **Headline:** 25 more L in the still-producing Ask veins: 44 more `totalOf` currency mislabels, the `totalOf` prefix/trailing-currency misses, `US$`/`R$`/`NZ$`/`HK$` and six more over/under symbols, fiscal years and seasons in `whenSaid`, two `datesIn` shapes, three `docAsk` go-verbs and eight summary words, eight more `asksFor` money words, two `counts()` gaps, trailing-symbol and 42 more codes in evidence `money()`, eight more `idsOf` abbreviations, four more sum phrases, eight more `SAME` pairs, sixteen more `ABBR` entries, a `quotesHold` comma sibling, the page-range-of-chapter sibling, fluid-ounce/cubic calc units, eight more Vault determiners, fifteen more `STAMPS`, four last registry formats in `KIND_WORDS`, and nine more book-ask nouns.

## Method

Re-read all landed `hunters8/` tables (h1–h9, t1–t77, gate-round3.md — t76/t77 in full, finding headers of the rest plus their drop ledgers) plus prior-round reports and hunters1–hunters7 / workflow-studio tables for dedupe. Then swept `src/agent/` (ontology, when, find, here, compare, evidence, calc, words, understand, book-ask) and `src/library/vault.ts`, plus a systematic registry-exts vs `KIND_WORDS` remainder check.

Verification harnesses (all under `/tmp/t78h2/`, real files copied fresh from the repo at this pin, only `.ts` import suffixes added, stub redirects, T76's `memory.ts` constructor rewrite and `office/formula.ts` Calc/numText stub, and T72's book-ask harness — all verified verbatim apart from those): `runT78.mjs` (ontology/when/find/here/evidence/calc/understand/vault), `runT78b.mjs` (stamps remainder-2, book-ask gate test). One harness lesson recorded: `factsOf` caches by path, so every probe doc got a unique path — the first run's shared `a.pdf` poisoned its own sections and was discarded, not filed from.

---

### T78-1 — [L] `totalOf` mislabels totals in 44 more currencies as "$" (ARS as "₹") — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:30` (`CUR` — only `$|USD|CAD`, `€|EUR`, `£|GBP`, `৳|BDT`, `₹|INR`); `:58` (fallback: any `$` in the file → `'$'`).
- **Mechanism:** the code is not in `CUR`, so a stray "$" elsewhere hijacks the currency — a BGN 500 total is summed as $500.00. ARS is worse: CUR's `rs\.?` matches inside "ARS", so it is summed as ₹500.00.
- **Verification (node, real `ontology.ts`):** `"Total: CODE 500.00. Paid $1."` → `{currency: "$"}` for 43/44 codes (ARS, BGN, BHD, BOB, BSD, CLP, COP, CRC, CUP, CVE, DOP, GIP, GMD, GNF, GTQ, HNL, HTG, IRR, KMF, KPW, LRD, LSL, MGA, MRU, MUR, MWK, NAD, NGN, NIO, PAB, PEN, PYG, PKR, SCR, SHP, SLE, SLL, SSP, STN, SZL, UYU, VED, VES, ZWL) and `{currency: "₹"}` for ARS (44/44 wrong); control `"Total: EUR 500.00. Paid $1."` → `€`.
- **Fix hint:** extend `CUR` with the 44 codes (same shape as the T77-7 fix) and anchor `rs` so it cannot match inside ARS.
- **Distinct from** T77-7 (30 codes), T76-13 (8 codes), T60-5 (JPY/AUD) — zero overlap with all three; T62-13/T74-2/T75-3/T76-5 are evidence `money()`, a different function.

### T78-2 — [L] `totalOf` reads no kr/zł/Kč/Ft/kn/Fr-prefixed or ฿/₿-prefixed total, and a trailing €/£/kr leaves the total currency-less — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:39-45` (`totalOf` figure regex — prefix `(?:[A-Z]{3}|US\$|C\$|[$€£৳₹]|Tk\.?|Rs\.?)?`, suffix `(?:[A-Z]{3}\b)?`).
- **Mechanism:** two-letter spellings and unlisted symbols cannot be a prefix, so the total is null — the file lands in `totals()`' `without` list. A trailing symbol/spelling is not a suffix either, so the value is read but the currency is `''` and the amount is summed under no currency.
- **Verification (node, real `ontology.ts`):** `"Total: kr 500."` / `"Total: zł 500."` / `"Total: Kč 500."` / `"Total: Ft 500."` / `"Total: kn 500."` / `"Total: Fr 500."` / `"Total: ฿500."` / `"Total: ₿500."` → all `total: null`; `"Total: 500 €."` / `"Total: 500 £."` / `"Total: 500 kr."` / `"Total: lei 500."` → `{value: 500, currency: ""}`; control `"Total: €500."` → `{value: 500, currency: "€"}`.
- **Fix hint:** admit the two-letter spellings and the symbols as prefixes, and the symbols as suffixes (same shape as the T77-6 apostrophe fix).
- **Distinct from** T77-6 (apostrophe grouping — the value is read wrong, not missed) and T78-1 (three-letter codes — read, mislabelled).

### T78-3 — [L] Over/under thresholds read no US$, R$, NZ$ or HK$ and no ฿, ₿, ₤, ₣, ₧ or ƒ — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:141-142` (over/under regexes — symbol class `[$€£৳₹]` only).
- **Mechanism:** US$/R$ and the six symbols leave the threshold unset, so the question is answered as an unfiltered list; NZ$/HK$ leave "nz"/"hk" in `restOf`, so the whole question returns null.
- **Verification (node, real `ontology.ts`):** `askOf('invoices from Acme over US$500')` / `('… over R$500')` / `('… over ฿500')` / `₿` / `₤` / `₣` / `₧` / `ƒ` → Ask with `over: undefined`; `('… over NZ$500')` / `('… over HK$500')` → `null`; control `('… over $500')` → `{over: 500}`.
- **Fix hint:** extend the symbol class the way T76-14 did, and strip the `X$` forms in `restOf` (same shape as the T60-5 fix).
- **Distinct from** T60-5 (¥/A$/CA$/JPY in the same reader), T76-14 (eighteen other leading symbols) and T65-6 (trailing codes — different shape).

### T78-4 — [L] `whenSaid` has no fiscal-year branch — "invoices from fiscal year 2025" / "in FY2025" have no span — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:33-58` (no fiscal branch); `src/agent/ontology.ts:158-161` (`ASKING` — no "fiscal", "fy", "fy2025").
- **Mechanism:** no branch matches and the words are not in `ASKING`, so `restOf` leaves `["fiscal"]`/`["fy2025"]` and `askOf` returns null outright.
- **Verification (node, real `when.ts` + `ontology.ts`, now Dec 8, 2026):** `whenSaid('invoices from fiscal year 2025')` / `('invoices in FY2025')` / `('invoices from FY 2025')` / `('invoices in fiscal 2025')` → all `null`; `askOf` for the first two → `null`; control `('invoices from last quarter')` → `null` too (T77-3, still open).
- **Fix hint:** add a fiscal-year branch returning the year span (same shape as the bare-year branch).
- **Distinct from** T62-4 (quarters and half-years — different time shapes) and T77-3 (relative quarters).

### T78-5 — [L] `whenSaid` has no season branch — "invoices from spring/summer/autumn/winter/fall 2025" have no span — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:33-58` (month/year branches only — no season word anywhere).
- **Mechanism:** no branch matches, so the question gets no span and no narrowing; the season word is not in `ASKING` either, so `askOf` returns null outright.
- **Verification (node, real `when.ts`, now Dec 8, 2026):** `whenSaid('invoices from spring 2025')` / `summer` / `autumn` / `winter` / `fall` → all `null`; control `('invoices from March 2025')` → Mar 2025 span.
- **Fix hint:** add a season branch (Mar–May / Jun–Aug / Sep–Nov / Dec–Feb, same shape as the month branch).
- **Distinct from** T62-4 (quarters/halves) and T78-4 (fiscal year) — different words, no prior filing mentions seasons.

### T78-6 — [L] `datesIn` reads no month-day date without a year — "March 4" and "4 March" are no date at all — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:55-58` (`datesIn` — both name branches require `(\d{4})` after the month and day).
- **Mechanism:** a date written without a year is never read, so `disagree()` never compares it and `fromThen` falls back to the file's modified date.
- **Verification (node, real `when.ts`):** `datesIn('Dated March 4.')` / `('Dated 4 March.')` / `('Dated March 4th.')` → all `[]`; control `datesIn('Dated March 4, 2026.')` → `[Mar 4 2026]`.
- **Fix hint:** make the year optional in both name branches, defaulting to the current year (same shape as the T77-21 dashed-branch fix).
- **Distinct from** T77-21 (dashed `2026-3-4` — a different separator/order) and T74-4 (year-first dotted/slashed).

### T78-7 — [L] `datesIn` has no day-first dotted branch — "04.03.2026" is no date in Ask at all — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:55-58` (`datesIn` — the dashed branch is year-first only; no dotted branch at all).
- **Mechanism:** the common European day-first dotted date is missed, so `disagree()` never compares it and `fromThen` falls back to the file's modified date.
- **Verification (node, real `when.ts`):** `datesIn('Dated 04.03.2026.')` / `('Dated 4.3.2026.')` → both `[]`; control `datesIn('Dated 2026-03-04.')` → `[Mar 4 2026]`.
- **Fix hint:** add a `\d{1,2}\.\d{1,2}\.\d{4}` branch (same shape as the slashed branch on the next line, which already allows single digits).
- **Distinct from** T74-4 (year-first dotted/slashed — a different order) and T73-5 (dash DD-MM-YYYY — a different separator).

### T78-8 — [L] `docAsk` has no "show", "display" or "view" go-verb — "show page 5" is searched in the files — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:74` (go-verb list `go|jump|take me|skip|turn|move|show me|open|bring me|navigate` — "show" only with "me").
- **Mechanism:** none of the three verbs matches, so `docAsk` returns null and the request is searched in the folder index instead of going there.
- **Verification (node, real `here.ts`):** `docAsk('show page 5')` / `('display page 5')` / `('view page 5')` / `('show chapter 2')` / `('display chapter 2')` → all `null`; control `docAsk('show me page 5')` → `{kind: "go"}`.
- **Fix hint:** add "show", "display" and "view" to the go-verb list (same shape as the T77-13 fix).
- **Distinct from** T68-12 ("head to", "flip to"), T75-21 ("scroll"), T76-33 ("return to", "switch to", …) and T77-13 ("hop to", "fast-forward to") — different verbs.

### T78-9 — [L] `docAsk` has no "highlights", "takeaways", "elevator pitch", "lowdown", "short version", "in a few words" or "wrap-up" — eight more ways of asking for a summary are not a "summary" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:74` (summary list `summari[sz]e|sum up|summary|…|gist|overview|recap|in short|in brief`).
- **Mechanism:** `docAsk` returns null, so the request is searched in the files instead of summarising the open file's part.
- **Verification (node, real `here.ts`):** `docAsk('give me the highlights of chapter 2')` / `('key takeaways of chapter 2')` / `('takeaways from chapter 2')` / `('the elevator pitch for chapter 2')` / `('the lowdown on chapter 2')` / `('the short version of chapter 2')` / `('in a few words, chapter 2')` / `('wrap-up of chapter 2')` → all `null`; control `('give me a summary of chapter 2')` → `{kind: "summary"}`.
- **Fix hint:** add the eight to the summary list (same shape as the T77-14 fix).
- **Distinct from** T76-34 ("synopsis", "outline", "abstract", "digest", "condense") and T77-14 ("rundown", "briefing", "precis", "in a nutshell") — different words. "in summary" works via "summary" and is not claimed here.

### T78-10 — [L] `asksFor` has no "tariff", "duty", "royalty", "installment", "instalment", "budget", "valuation" or "chargeback" — eight more money words whose disagreements are never checked — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:20` (money alternative: `/\b(how much|cost|price|amount|total|rent|fee|pay|paid|salary|charge)\b/i`).
- **Mechanism:** none of the eight is a money word, so `asksFor` returns null for them, `disagree()` returns false without looking, and the contradiction check never runs.
- **Verification (node, real `evidence.ts`):** `asksFor('what is the tariff')` / `('what is the duty')` / `('what is the royalty')` / `('what is the installment')` / `('what is the instalment')` / `('what is the budget')` / `('what is the valuation')` / `('what is the chargeback')` → all `null`; control `asksFor('what is the fee')` → `"money"`.
- **Fix hint:** extend the money alternative with the eight (same one-line shape as the T76-1 fix).
- **Distinct from** T76-1 ("due", "owing", "outstanding", "payable", "receivable", "arrears"), T75-2 (twenty-seven more), T74-1, T73-4, T71-1 and T68-19 — different words in the same list. "subscription", "membership" and "investment" are not filed: T75's drop ("ask for the thing, not the amount") stands.

### T78-11 — [L] `counts()` reads no invoices, copies, units, files, documents, orders, tickets or boxes — eight more count nouns whose disagreements are never flagged — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:15` (`counts()` noun list `days?|weeks?|months?|years?|hours?|people|employees|pages|items|percent|%`).
- **Mechanism:** the noun is not in the list, so `counts()` yields no values on either side and `disagree()` stays silent when two files give different counts.
- **Verification (node, real `evidence.ts` via `disagree('how many X are there', …)`):** "There are 3 invoices." vs "There are 5 invoices." — and likewise copies, units, files, documents, orders, tickets, boxes — → all `false` (8/8 unflagged); control "There are 1000 pages." vs "There are 999 pages." → `true`.
- **Fix hint:** extend the `counts()` noun list with the eight (same shape as the T62-14 fix).
- **Distinct from** T62-14 (physical quantities — kg/litres/metres), T60-7 (minutes/seconds) and T76-2 (grouped/decimal-comma figures — the nouns there are already listed).

### T78-12 — [L] `counts()` reads no "k"/"m"-suffixed count — "1.5k pages" vs "1500 pages" is never compared — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:15` (`counts()` number pattern `\d+(?:\.\d+)?` followed by `\s+` — no suffix letter).
- **Mechanism:** "1.5k pages" yields no count at all (the "k" sits between the number and the noun), so `disagree()` sees values on one side only and stays silent.
- **Verification (node, real `evidence.ts` via `disagree`):** "There are 1.5k pages." vs "There are 1500 pages." → `false`; "There are 2m people." vs "There are 2000000 people." → `false`; control "There are 1000 pages." vs "There are 999 pages." → `true`.
- **Fix hint:** scale a trailing "k"/"m" in the `counts()` number pattern (same shape as the T77-2 over/under fix).
- **Distinct from** T74-17/T75-23 (`grounded()` magnitude suffixes — a different function) and T76-2 (grouped figures — the number shape, not the suffix).

### T78-13 — [L] The contradiction check's amount reader reads no trailing currency symbol — "The rent is 500€" vs "600€" is never flagged — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:14` (`money()` — the symbol must come *before* the number; nothing is read after it).
- **Mechanism:** both files yield no values, so `disagree()` returns false without looking and the check stays silent.
- **Verification (node, real `evidence.ts`):** `disagree('how much is the rent', ['The rent is 500€', 'The rent is 600€'])` → `false`; likewise `500£` vs `600£` and `500$` vs `600$` → `false`; control prefix `('$500' vs '$600')` → `true`.
- **Fix hint:** admit an optional trailing symbol in `money()` (same shape as the T77-18 fix, which did the trailing code).
- **Distinct from** T77-18 (trailing *codes* — USD/EUR; here the symbol follows the number) and T62-13/T74-2/T75-3/T76-5 (codes/symbols missing *entirely* from this reader).

### T78-14 — [L] The contradiction check's amount reader has no ARS, BGN, BHD, BOB, BSD, CLP, COP, CRC, CUP, CVE, DOP, GIP, GMD, GNF, GTQ, HNL, HTG, IRR, KMF, KPW, LRD, LSL, MGA, MRU, MUR, MWK, NAD, NIO, PAB, PEN, PYG, SCR, SHP, SLE, SLL, SSP, STN, SZL, UYU, VED, VES or ZWL codes — disagreements in those currencies are never flagged — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:14` (`money()` — `(?:[$€£৳₹]|\b(?:USD|CAD|EUR|GBP|BDT)\s?)\s?(…)`).
- **Mechanism:** `money()` reads no amount at all without a listed symbol or code, so `disagree()` sees no values on either side (`byFile.size < 2` → false) and stays silent.
- **Verification (node, real `evidence.ts` via `disagree('how much is the rent', …)`):** all 42 codes (as "`CODE` 500" vs "`CODE` 600") → all `false` (42/42 unread); control `$500`/`$600` → `true`.
- **Fix hint:** extend the `money()` currency alternative with the 42 codes (same shape as the T76-5 fix).
- **Distinct from** T61-12 (¥/JPY/INR/Rs.), T62-13 (AUD/CHF/CNY/KRW/NZD/₩/₽), T74-2 (HKD/SGD/ZAR), T75-3 (30 codes + "Tk" + 16 symbols) and T76-5 (68 codes + 7 spellings + 6 symbols): different codes in the same regex — zero overlap with all five; a fix adding only those leaves all forty-two.

### T78-15 — [L] Ask's `idsOf` has no "AWB", "RMA", "SO", "WO", "GRN", "CN", "DN" or "BL" — eight more document numbers Ask never reads — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:68-71` (`idsOf` — `(invoice|order|po|contract|policy|account|reference|ref)` only).
- **Mechanism:** the abbreviation is not a label, so no id is recorded and files sharing an air-waybill/RMA/sales-order/work-order/goods-received/credit-note/debit-note/bill-of-lading number never link in `linked()`.
- **Verification (node, real `ontology.ts`):** `"AWB No. 123456."` / `"RMA No. R-123."` / `"SO No. SO-123."` / `"WO No. WO-123."` / `"GRN No. G-123."` / `"CN No. C-123."` / `"DN No. D-123."` / `"BL No. B-123."` → `ids` adds nothing beyond the filename's own INV-1 (8/8 missed); controls `"PO No. PO-123."` → `["PO-123"]`, `"Invoice No. INV-9."` → `["INV-9"]`.
- **Fix hint:** add the eight abbreviations to the `idsOf` label list (same shape as the T77-8 fix).
- **Distinct from** T75-11 (seventeen full-word labels), T76-17 (twenty-six more), T77-8 ("docket", "manifest", "batch", "lot") and T74-22 ("receipt", "quote", "claim") — different labels; "bill of lading"/"credit note"/"debit note" as full words are T76-17, these are their abbreviations.

### T78-16 — [L] `askOf`'s sum list has no "come to", "run to", "tally" or "add together" — "what did Acme invoices come to" lists files instead of summing — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:143` (`sum`: `how much|total|sum|spent|spend|paid|pay|owe|owed|add up`); `:158-161` (`ASKING` — no "run", "tally", "come" as a sum phrase).
- **Mechanism:** none of the four is a sum word, so the Ask has `sum: false` ("come to", "add together") or is null outright ("run to", "tally" are not in `ASKING` either).
- **Verification (node, real `ontology.ts`):** `askOf('what did Acme invoices come to')` → `{sum: false}`; `('add the Acme invoices together')` → `{sum: false}`; `('what do Acme invoices run to')` → `null`; `('what is the tally for Acme invoices')` → `null`; control `('what is the total for Acme invoices')` → `{sum: true}`.
- **Fix hint:** add the four to the sum regex and "run"/"tally" to `ASKING` (same shape as the T77-1 fix).
- **Distinct from** T77-1 ("altogether", "overall", "combined", "aggregate" — different words; a fix adding those four leaves all four of these, including the bare "come to" in T77-1's own example sentence).

### T78-17 — [L] `retrieve`'s `SAME` has no sold, rented/leased, borrowed/lent, signed, hired or received — eight more word pairs whose questions find nothing — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:185-191` (`SAME` — `pay`, `cost`, `price`, `due`, `cancel`, `salary`, `vacation`, `leave`, `boss`, `address`, `phone`; no sold/rent/lease/borrow/lend/sign/hire/receive).
- **Mechanism:** the question word matches no word in the file (not by spelling — e.g. distance("sold","purchas") is far), so it lands in `absent` and `quoteAnswer` reports not found.
- **Verification (node, real `find.ts`, no meaning model):** file "The car was purchased on March 4, 2026 for $5000." — `retrieve('when was the car sold')` → `absent: ["sold"]`, `quoteAnswer` found `false`; likewise "when was the flat rented" vs a "leased" file → `absent: ["rent"]`, "when was the flat leased" vs "rented" → `["lea"]`, "when was the money borrowed" vs "lent" → `["borrow"]`, "when was the money lent" vs "borrowed" → `["lent"]`, "when was the deal signed" vs "agreed" → `["sign"]`, "when was she hired" vs "employed" → `["hir"]`, "when was the parcel received" vs "sent" → `["receiv"]` (8/8); control `('when was the car purchased')` → `absent: []`, found `true`.
- **Fix hint:** add the eight pairs to `SAME` (same shape as the T77-11 buy/bought/purchase fix).
- **Distinct from** T77-11 (buy/bought/purchase — a different word family in the same list).

### T78-18 — [L] `sentencesOf` cuts after sixteen more abbreviations — "incl.", "excl.", "ff.", "edn.", "ser.", "pts.", "bk.", "bks.", "n.", "nn.", "tel.", "min.", "hr.", "yr.", "ext." and "ph." — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:215` (`ABBR` — no `incl|excl|ff|edn|ser|pts|bk|bks|n|nn|tel|min|hr|yr|ext|ph`).
- **Mechanism:** a cited sentence is cut into fragments ("Prices incl." / "VAT are shown."), so `quoteAnswer` can pick the fragment as the answer line and a summary can lose the sentence.
- **Verification (node, real `find.ts`):** `"Prices incl. VAT are shown. …"` → `["Prices incl.", "VAT are shown.", …]`; likewise "excl.", "ff. 12", "Edn. 2", "Ser. 3", "pts. 4", "bk. 2", "bks. 2", "n. 4", "nn. 4", "tel. 5551234", "min. 5", "hr. 2", "yr. 2026", "ext. 12", "ph. 12" each split (16/16); controls "Mr.", "Dr." do not split.
- **Fix hint:** add the sixteen to `ABBR` (same shape as the T77-9 fix).
- **Distinct from** T66-7 ("Fig."), T71-2 ("Vol.", "Prof.", "Sr.", "Jr.", "Ch.", "Sec.", "Art.", "pp.", "approx."), T73-3, T74-3, T75-6, T76-38 and T77-9 — all different abbreviations. "op. cit.", "loc. cit." and "misc." were checked and do not split (a lower-case word follows), so they are not filed.

### T78-19 — [L] `quotesHold` falsely rejects a quote ending in a comma — a model answer quoting "Acme Ltd.," is discarded — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:252-256` (`quotesHold` — `flat()` strips quotes and whitespace but not commas, so the quoted "acme ltd.," is not found in "acme ltd signed").
- **Mechanism:** the model's answer fails the check and `answer()` falls back to the quoted lines, even though every word is in the cited passage.
- **Verification (node, real `find.ts`):** `quotesHold('"Acme Ltd.,"', [{text: 'Acme Ltd signed the deal.'}])` → `false`; control `quotesHold('"Acme Ltd signed the deal"', …)` → `true`.
- **Fix hint:** strip trailing punctuation, not just a trailing period, in `flat()` before comparing (same shape as the T77-10 fix).
- **Distinct from** T77-10 (trailing period — a different punctuation mark; a fix stripping only periods leaves commas failing).

### T78-20 — [L] `partOf` ignores the chapter in "go to pages 3 to 7 of chapter 2" — it lands on file pages 3–7, not chapter 2's pages 3–7 — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:40` (page-range branch returns at once, never looking at the chapter named after it).
- **Mechanism:** chapter 2 starts on file page 11, so its pages 3–7 are file pages 13–17; the user is taken to file pages 3–7 instead, with no note.
- **Verification (node, real `here.ts`, stub `Here` with chapters at pages 0/10/20, 30 pages):** `partOf('go to pages 3 to 7 of chapter 2', …)` → `{title: "Pages 3–7", from: 2, to: 6}`; control `partOf('go to pages 3 to 7', …)` → same (correct for that question).
- **Fix hint:** when a chapter is named after the range, offset by that chapter's first page (same shape as the T77-12 fix, for ranges).
- **Distinct from** T77-12 ("page 5 of chapter 2" — the singular-page branch, a different regex at `:41`; a fix there leaves the range branch).

### T78-21 — [L] The chat calculator has no fluid-ounce or cubic units — "convert 5 fl oz to ml" / "convert 10 cubic feet to cubic metres" get no answer — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/calc.ts:6-13` (`UNITS` — length/weight/volume/time, no `fl oz|fluid ounce|cu ft|cu m|cubic foot|cubic metre|…`); `:28-31` (`formulaOf` returns null when either unit is unknown).
- **Mechanism:** `unit()` returns undefined for both ends, so the message falls through to a file search instead of a conversion.
- **Verification (node, real `calc.ts`):** `formulaOf('convert 5 fl oz to ml')` → `null`; `('convert 5 fluid ounces to ml')` → `null`; `('convert 10 cu ft to cu m')` → `null`; `('convert 10 cubic feet to cubic metres')` → `null`; `('convert 10 cubic feet to cubic meters')` → `null`; control `('convert 5 km to miles')` → `=CONVERT(5,"km","mi")`.
- **Fix hint:** add the fluid-ounce and cubic units to `UNITS` (same shape as the T77-22 area-units fix; whether the engine accepts the emitted codes needs its own check).
- **Distinct from** T77-22 (area units — sq ft/sq m) and T64-13 (stone/pint/quart/acre/hectare) — different units.

### T78-22 — [L] The Vault's `FILLER` has no "several", "many", "few", "most", "other", "another", "various" or "certain" — those determiners become required search words — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/vault.ts:24` (`FILLER` — `every|all|my|the|a|an|find|show|me|with|that|which|containing|contains|has|have|of|and|files|documents|docs|tous|les|des|todos|los|las` — no determiners).
- **Mechanism:** `parseQuery` drops only listed filler words from the word list. The eight survive, so "several invoices" requires files containing the word "several" — a file that is an invoice but never says "several" does not match.
- **Verification (node, real `vault.ts` `parseQuery`):** `"several invoices"` → `{words: ["several"], cats: ["invoice"]}`, and likewise "many", "few", "most", "other", "another", "various", "certain" (8/8); controls `"every invoice"` → `{words: [], cats: ["invoice"]}`, `"any invoices"` → `{words: ["any"], …}` (T64-3, still open).
- **Fix hint:** add the eight determiners to `FILLER` (same shape as the T76-7 fix).
- **Distinct from** T76-7 ("some", "each", "both", "only", "just"), T65-20 (command verbs) and T64-3 ("any") — different words in the same list.

### T78-23 — [L] `STAMPS` has no "endorsed", "acknowledged", "accepted", "declined", "denied", "refused", "granted", "ratified", "noted", "agreed", "initialled", "initialed", "sanctioned", "confirmed" or "submitted" — fifteen more stamp words stamp "Approved" instead — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/words.ts:49` (`STAMPS` — `['approved', 'paid', 'received', 'draft', 'copy', 'confidential', 'rejected', 'void']` — none of these fifteen), `src/agent/understand.ts:141` (the `stamp` case: no match leaves the default).
- **Mechanism:** no match leaves the registry default `Approved` — the user asked for DECLINED and gets APPROVED, with nothing on the flow card saying so. "noted" has a second failure: `plain()` leaves "note", a `KIND_WORDS` key, so "stamp these noted" also invents a `topdf` step.
- **Verification (node, real `understand()`):** `"stamp these endorsed"` and the other fourteen → `stamp:Approved` (15/15); "noted" → `topdf + stamp:Approved`; controls `"stamp these approved"` → `stamp:Approved` (correct), `"stamp these rejected"` → `stamp:Rejected`.
- **Fix hint:** add the fifteen to `STAMPS` (same shape as the T76-26 fix); and keep "noted" from inventing `topdf` (same shape as the T76-24 "properties" wrinkle).
- **Distinct from** T74-11 (six words), T75-16 (thirty-four words) and T76-26 (fifty-one words) — different words in the same list; a fix adding only those leaves all fifteen.

### T78-24 — [L] `KIND_WORDS` has no "go", "c", "h" or "r" — the last four formats the app opens are invisible to "rotate these X files" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/words.ts:6-13` (`KIND_WORDS` — none of these four keys), `src/agent/understand.ts:200-201` (`saidOthers`), `src/formats/registry.ts:29-80` (`FORMATS` — the text/code format lists `go`, `c`, `h`, `r` as extensions the app opens).
- **Mechanism:** `understand()` adds the `topdf` step only when a plain word is a `KIND_WORDS` key with a non-pdf kind. None of these four is a key, so "rotate these go files" / "… c files" / "… h files" / "… r files" returns only the `rotate` step — the `topdf` half is silently dropped. Checked systematically: every other registry extension is either a `KIND_WORDS` key or in T74-9/T75-15/T76-23/T76-24/T76-25.
- **Verification (node, real `understand()`):** `"rotate these go files"` and the other three → `rotate` only, no `topdf` (4/4); control `"rotate these markdown files"` → `topdf` + `rotate`.
- **Fix hint:** add the four to `KIND_WORDS` (same shape as the T76-23/24/25 fixes).
- **Distinct from** T74-9, T75-15, T76-23, T76-24 and T76-25 (146 formats in the same list) — this is the remainder after all five; a fix adding only those leaves these four.

### T78-25 — [L] The book-ask `ASKING` has no "invoices", "bills", "receipts", "customers", "clients", "products", "items", "units" or "quantities" — nine more record nouns whose book questions are never answered — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/book-ask.ts:87-90` (`ASKING` — it contains "sales", "record", "records" but none of these nine), `:168` (the `rest` filter — a leftover word not in `ASKING` returns null).
- **Mechanism:** `askGrid`'s `rest` filter returns null when a leftover word is not in `ASKING` (and not a column term), so "total invoices by region" / "total customers by region" / … never reaches the calc engine — the user gets "I couldn't find that" instead of a sum.
- **Verification (node, real `book-ask.ts` at gate level — T72's harness, FakeCalc whose `evaluate()` throws, so reaching it proves the question passes the gates):** `"total invoices by region"` / `"total bills by region"` / `"total receipts by region"` / `"total customers by region"` / `"total clients by region"` / `"total products by region"` / `"total items by region"` / `"total units by region"` / `"total quantities by region"` → all `null` (9/9, none reaches the engine); controls `"total sales by region"` → reaches the engine, `"total orders by region"` → `null` (T72-10, still open).
- **Fix hint:** add the nine to the book-ask `ASKING` (same shape as the T76-22 fix).
- **Distinct from** T72-10 ("orders") and T76-22 (twenty-nine record nouns) — different nouns in the same list; a fix adding only those leaves all nine.

---

## Drop ledger (checked, not filed — one line each)

- "op. cit." / "loc. cit." / "misc." in `sentencesOf` — no split (a lower-case word follows), untestable by this check, not filed.
- "in summary" — works via "summary" in the docAsk list.
- "show me page 5" / "over $500" / "Total: €500." / "every invoice" — controls, all work.
- "any invoices" (Vault) — T64-3, still open; "total orders by region" (book-ask) — T72-10, still open; "invoices from last quarter" — T77-3, still open; "invoices from the 15th" — T77 drop stands.
- "what is the subscription/membership/investment" — T75 drop ("ask for the thing, not the amount") stands.
- STAMPS "signed", "sealed", "certified", "verified", "final", "official", "original", "duplicate", "urgent", "registered", "closed", "pending", "processed", "completed", "reviewed", "authorised", "notarised", "notarized", "restricted", "preliminary", "superseded", "issued", "checked", "personal", "internal", "classified", "controlled", "uncontrolled", "recorded", "filed", "entered", "posted", "archived", "obsolete", "cancelled", "expired" (35 words) — T74-11/T75-16, not re-filed; the other 15 are T78-23.
- "over USD 500" leading-code thresholds — T60-5's class; "over 500 USD" trailing-code — T65-6 (works for USD).
- "over 2 billion" — T77-2's fix hint names billion; not filed separately.
- "next quarter" — T59-3 future-span class; "Q1"/half-years — T62-4; "in FY2025" is T78-4, fiscal only.
- "Sept", "No.", "vs." — already in `ABBR` in code; "2 billion" in `grounded()` — T75-23.
- "Total: ₩50000" / "Total: ₽50000" — total missed entirely, T60-5's yen-total class, not filed.
- "come to altogether" — T77-1; bare "come to" is T78-16.
- "Total: ARS …" reading ₹ — part of T78-1 (CUR's `rs` matching inside ARS), not a separate finding.
- Relay funnel / recursion: no new instance surfaced in this sweep's Ask-surface work; T74-20/T75-24/T76-40 (relay) and T72-1/T73-2 (recursion) stand, not re-filed; no fresh relay/recursion sweep was run this round (kept small per task).
- First harness run's shared-`a.pdf` `factsOf` cache poisoning — discarded, re-run with unique paths; nothing filed from it.

## Open item (not a finding)

- None carried forward. The Ask word-list veins still produce at L level; the relay and recursion veins were not re-swept this round.
