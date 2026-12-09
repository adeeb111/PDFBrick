# T81 top-up — PDFBrick 1.1 round-3 bug hunt

- **Hunter:** T81
- **Pin:** dev-1.1 @ **26b671a** (verified `git rev-parse HEAD` = `26b671a4e6aef31578a428f130ca049a0b50cbf1` before starting)
- **Scope:** read-only; nothing pushed, fixed, or filed. No live runs (no Windows box); node v24.22.1 used only to run verbatim copies of app code, labelled below.
- **Result: 25 new findings — 0 C, 0 H, 0 M, 3 ML, 22 L.** Running round-3 total: 984 + 25 = **1009 (0 C, 20 H, 18 M, 261 ML, 710 L)** — using the before-total supplied with this task (984 = 0 C, 20 H, 18 M, 258 ML, 688 L).
- **Headline:** T80's carried-forward sum phrases filed first as T81-1; then 24 more L/ML in the still-producing Ask veins: 15 more `asksFor` money words (incl. "payment" and "bill"), 7 more `asksFor` date words, 16 more `counts()` nouns plus its dozen gap, 17 more `SAME` pairs (mostly the reverse direction of T79-7), 16 more `ABBR` entries (initials and times), 10 more `idsOf` labels, 22 more `docAsk` go-verbs + 11 summary words, a `whenSaid` since-yesterday misread, 7 more `datesIn` shapes, 8 more `totalOf` labels, 7 more `compare` kinds, 17 more book-ask nouns, 26 more Ask `ASKING` nouns, 8 more `askOf` kinds, 12 more calc units, 9 more `NEG` words, 8 more `STAMPS`, 10 more `aboutMe` shapes, 16 more `chapters()` headings, WORDNUM ordinals past tenth plus the "one hundred" misread, 12 more Vault determiners, trailing currency words in Vault `amountsIn`, and the `partiesOf` filter that throws away "The/Our"-prefixed company names.

## Method

Re-read all landed `hunters8/` tables (h1–h9, t1–t80, gate-round3.md — t79/t80 in full, finding headers of the rest plus their drop ledgers) plus prior-round reports and hunters1–hunters7 / workflow-studio tables for dedupe. Then swept `src/agent/` (ontology, when, find, here, compare, evidence, calc, words, understand, book-ask, chat) and `src/library/vault.ts`.

Verification harness `/tmp/t81/runT81.mjs` (a copy of T80's `/tmp/t80/`, re-verified verbatim against this pin apart from `.ts` import suffixes, the T71/T72 `memory.ts` parameter-property rewrite, and import-only stubs: `office/formula.ts` Calc stub, `bricks/registry.ts` + `builders.ts`, `database/model.ts` localOrder `'mdy'`, `office/formula-book.ts` + `office/book-stubs.ts` with a FakeCalc whose `evaluate()` throws, so a `null` return proves the question dies at a rule gate). Unique paths per probe doc throughout (T78's `factsOf` cache lesson).

---

### T81-1 — [L] `askOf`'s sum list has no bare "add", "count up", "figure out" or "reckon" — "add the Acme invoices" sums nothing, "figure out the Acme invoices" is refused outright — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:143` (`sum`: `how much|total|sum|spent|spend|paid|pay|owe|owed|add up` — "add up" only, no bare "add" or "count up"); `:158-161` (`ASKING` — no "figure", "out", "reckon").
- **Mechanism:** "add"/"count up" pass `restOf` but are not sum words, so the Ask comes back with `sum: false` and no total is worked out; "figure out"/"reckon" fail `restOf` outright, so `askOf` returns null.
- **Verification (node, real `ontology.ts`, one Acme invoice doc):** `askOf('add the Acme invoices')` → `{kind: "invoice", party: "Acme Ltd", sum: false}`; `('count up the Acme invoices')` → same `sum: false`; `('figure out the Acme invoices')` → `null`; `('reckon the Acme invoices')` → `null`; control `('what is the total for Acme invoices')` → `{sum: true}`.
- **Fix hint:** add bare "add" and "count up" to the sum regex and "figure"/"reckon" to `ASKING` (same shape as the T79-11 fix).
- **Distinct from** T74-8, T75-12, T77-1, T78-16 and T79-11 — different words; this is T80's carried-forward open item (T80 drop ledger), verified again this round.

### T81-2 — [L] `asksFor` has no "payment", "bill", "excise", "repayment", "tithe", "contribution", "gift", "bequest", "inheritance", "legacy", "bail", "ransom", "deposit", "child support" or "down payment" — fifteen more money words whose disagreements are never checked — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:20` (money alternative — none of the fifteen; note `\bpay\b` does not match inside "payment").
- **Mechanism:** none is a money word, so `asksFor` returns null, `disagree()` returns false without looking, and the contradiction check never runs.
- **Verification (node, real `evidence.ts`):** `asksFor('what is the payment')` and the other fourteen → all `null` (15/15); control `asksFor('what is the fee')` → `"money"`.
- **Fix hint:** extend the money alternative with the fifteen (same shape as the T80-1 fix).
- **Distinct from** T68-19, T71-1, T73-4, T74-1, T75-2, T76-1, T78-10, T79-5 and T80-1 — different words in the same list; "commission", "surcharge", "fine", "penalty", "toll", "levy" are T75-2's and "tariff", "duty", "royalty", "installment" are T78-10's, not re-filed.

### T81-3 — [L] `asksFor` has no "delivery date", "signing date", "issue date", "payment date", "completion date", "what day" or "what time" — seven more date questions the contradiction check never runs — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:20` (date alternative: `when|what date|which date|deadline|until when|expire|expiry|end date|start date` — no delivery/signing/issue/payment/completion date, no bare "day" or "time").
- **Mechanism:** none matches, so `asksFor` returns null and `disagree()` returns false without looking, even when two files give different dates.
- **Verification (node, real `evidence.ts`):** `asksFor('what is the delivery date')` / `('what is the signing date')` / `('what is the issue date')` / `('what is the payment date')` / `('what is the completion date')` / `('what day is the meeting')` / `('what time is the meeting')` → all `null` (7/7); control `asksFor('when does it end')` → `"date"`.
- **Fix hint:** extend the date alternative with the five date phrases and a "what day"/"what time" form (same shape as the T66-3 "due date" fix, which is a different word).
- **Distinct from** T66-3 ("due date" — a different phrase in the same regex) and T68-6/T75-20 (clock-branch "what time/day is it" questions — a different function); "Completion date:" as a due *label* is T76-15, not this.

### T81-4 — [L] `counts()` reads no calls, visits, meetings, events, tasks, jobs, projects, users, clients, patients, guests, voters, followers, subscribers, flights or trains — sixteen more count nouns whose disagreements are never flagged — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:15` (`counts()` noun list — none of the sixteen).
- **Mechanism:** the noun is not in the list, so `counts()` yields no values on either side and `disagree()` stays silent when two files give different counts.
- **Verification (node, real `evidence.ts` via `disagree('how many X are there', …)`):** "There are 3 X." vs "There are 5 X." for all sixteen → `false` (16/16 unflagged); control pages → `true`.
- **Fix hint:** extend the `counts()` noun list with the sixteen (same shape as the T80-2 fix).
- **Distinct from** T62-14 (physical quantities), T60-7 (minutes/seconds), T78-11, T79-6 and T80-2 — different nouns in the same list.

### T81-5 — [L] `counts()` reads no dozen — "2 dozen pages" is never compared with "24 pages" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:15` (`counts()` number pattern `\d+(?:\.\d+)?` followed by `\s+` + noun — a "dozen" between the number and the noun yields no count).
- **Mechanism:** "2 dozen pages" yields no count at all, so `disagree()` sees values on one side only and stays silent.
- **Verification (node, real `evidence.ts` via `disagree`):** "There are 2 dozen pages." vs "There are 24 pages." → `false`; "There are 1.5 dozen pages." vs "There are 18 pages." → `false`; control plain pages → `true`.
- **Fix hint:** scale a trailing "dozen" (×12) in the `counts()` number pattern (same shape as the T80-3 magnitude fix).
- **Distinct from** T80-3 (thousand/million/billion — different magnitude words) and T79-21 ("dozen" in `grounded()` — a different function).

### T81-6 — [L] `retrieve`'s `SAME` has no mailed/posted, fired, quit, shut, left, reached, launched, extended, consented, relocated, resided, begin, close, marry, retire or join — seventeen more word pairs whose questions find nothing, mostly the reverse of T79-7 — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:185-191` (`SAME` — the keys run one way only: `sent`, `dismiss`, `resign`, `open`, `renew`, `agre`, `move`, `live` exist, but no key for the word on the other side).
- **Mechanism:** the question word matches no word in the file (not by spelling), so it lands in `absent` and `quoteAnswer` reports not found.
- **Verification (node, real `find.ts`, no meaning model):** "when was the parcel mailed" vs a "sent" file → `absent: ["mail"]`; "posted" vs "sent" → `["post"]`; "fired" vs "dismissed" → `["fir"]`; "quit" vs "resigned" → `["quit"]`; "shut" vs "closed" → `["shut"]`; "left" vs "departed" → `["left"]`; "reached" vs "arrived" → `["reach"]`; "launched" vs "opened" → `["launch"]`; "extended" vs "renewed" → `["extend"]`; "consented" vs "agreed" → `["consent"]`; "relocated" vs "moved" → `["relocat"]`; "resided" vs "lived" → `["resid"]`; "begin" vs "commenced" → `["begin"]`; "close" vs "ended" → `["close"]`; "marry" vs "wed" → `["marry"]`; "retire" vs "left" → `["retir"]`; "join" vs "started" → `["join"]` (17/17); control purchased → `absent: []`.
- **Fix hint:** add the reverse pairs to `SAME` with stemmed keys (same shape as the T79-7 fix).
- **Distinct from** T77-11, T78-17, T79-7 and T80-4 — the twelve T79-7 pairs are the same word families in the *opposite* direction (T79-7 filed sent→dispatched, dismissed→fired, resigned→quit, closed→shut, departed→left, arrived→reached, opened→launched, renewed→extended, agreed→consented, moved→relocated, lived→resided); "begin"/"close"/"marry"/"retire"/"join" are new families.

### T81-7 — [L] `sentencesOf` cuts after sixteen more abbreviations — "U.S.", "U.K.", "E.U.", "D.C.", "P.O.", "a.m.", "p.m.", "Ph.D.", "M.D.", "B.A.", "M.A.", "Esq.", "Maj.", "Adm.", "Pres." and "Fr." — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:215` (`ABBR` — none of the sixteen; dotted initials and a.m./p.m. are nowhere in it).
- **Mechanism:** a cited sentence is cut into fragments ("He lives in the U.S." / "He works there."), so `quoteAnswer` can pick the fragment as the answer line and a summary can lose the sentence.
- **Verification (node, real `find.ts`):** "He lives in the U.S. He works there." → split after "U.S."; likewise U.K., E.U., D.C., "At P.O. Box 4.", "Meet at 5 a.m.", "Meet at 5 p.m.", "Jane Smith, Ph.D.", "Dr. Jones, M.D.", "He holds a B.A.", "She holds an M.A.", "John Smith, Esq.", "Maj. Smith arrived.", "Adm. Smith arrived.", "Pres. Smith arrived." and "Fr. Smith arrived." each split (16/16); control "Mr." does not split.
- **Fix hint:** add the sixteen to `ABBR` (same shape as the T80-5 fix).
- **Distinct from** T66-7 ("Fig."), T71-2, T73-3, T74-3, T75-6, T76-38, T77-9, T78-18, T79-8 and T80-5 — all different abbreviations; "Capt.", "Lt.", "Col.", "Gen.", "Sgt.", "Prof.", "Sr.", "Jr.", "Ch.", "Sec.", "Vol.", "pp.", "approx.", "ed." and "Eq." are prior rounds', not re-filed.

### T81-8 — [L] Ask's `idsOf` has no "docket", "notice", "file", "project", "task", "grant", "credit", "debit", "shipping" or "tax" — ten more document numbers Ask never reads — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:68-71` (`idsOf` — none of the ten).
- **Mechanism:** the label is not in the list, so no id is recorded and files sharing a docket/notice/file/project/task/grant/credit/debit/shipping/tax number never link in `linked()`.
- **Verification (node, real `ontology.ts`):** `"Docket No. D-123."` / `"Notice No. N-123."` / `"File No. F-123."` / `"Project No. P-123."` / `"Task No. T-123."` / `"Grant No. G-123."` / `"Credit No. C-123."` / `"Debit No. D-123."` / `"Shipping No. S-123."` / `"Tax No. T-123."` → `ids` adds nothing beyond the filename's own INV-1 (10/10 missed); control `"PO No. PO-123."` → `["PO-123"]`.
- **Fix hint:** add the ten labels to the `idsOf` label list (same shape as the T80-6 fix).
- **Distinct from** T74-22, T75-11, T76-17, T77-8, T78-15, T79-9 and T80-6 — different labels; "receipt", "claim", "delivery", "shipment", "ticket", "case", "booking", "memo", "voucher", "license", "permit", "application", "job", "serial", "certificate", "warranty", "waybill", "consignment", "tracking", "passport", "cheque", "confirmation", "reservation", "registration" and "statement" are prior rounds', not re-filed.

### T81-9 — [L] `docAsk` has no "scroll", "flip", "hop", "swing", "head", "proceed", "continue", "advance", "travel", "fly", "shoot", "bounce", "step", "walk", "drive", "sail", "glide", "wander", "return", "revert", "come back" or "head back" go-verbs, and no "in a nutshell", "long story short", "highlights", "rundown", "digest", "synopsis", "abstract", "outline", "bullet points", "short version" or "key takeaways" — thirty-three more ways of asking are searched in the files instead — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:74` (go-verb list and summary list — none of the thirty-three).
- **Mechanism:** none matches, so `docAsk` returns null and the request is searched in the folder index instead of going there or summarising the open file's part.
- **Verification (node, real `here.ts`):** `docAsk('scroll to page 5')` and the other twenty-one go-verbs → all `null` (22/22); `docAsk('in a nutshell, chapter 2')` / `('long story short, chapter 2')` / `('the highlights of chapter 2')` / `('a rundown of chapter 2')` / `('a digest of chapter 2')` / `('a synopsis of chapter 2')` / `('an abstract of chapter 2')` / `('an outline of chapter 2')` / `('the bullet points of chapter 2')` / `('the short version of chapter 2')` / `('the key takeaways of chapter 2')` → all `null` (11/11); controls `('go to page 5')` → `{kind: "go"}`, `('give me a summary of chapter 2')` → `{kind: "summary"}`.
- **Fix hint:** add the twenty-two verbs and eleven summary words to the two lists (same shape as the T80-7 fix).
- **Distinct from** T68-12, T75-21, T76-33, T77-13, T78-8, T79-10 and T80-7 (go-verbs) and T76-34, T77-14, T78-9, T79-10 and T80-7 (summary words) — different words in both lists; "go back to page 5" works via "go", and "a quick/brief summary" and "an executive summary" work via "summary", so they are not filed.

### T81-10 — [ML] `whenSaid` reads "since yesterday" as yesterday — the span ends a day early, not now — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:33` (the yesterday branch fires before any `since` handling — unlike the month-name branch at `:50`, which extends "since March" to now).
- **Mechanism:** "invoices since yesterday" returns Dec 7 only, so files from today (Dec 8) are silently excluded from a question that asks for everything since yesterday — worse than no span, it narrows to the wrong range.
- **Verification (node, real `when.ts`, now Dec 8, 2026):** `whenSaid('invoices since yesterday')` → Dec 7..Dec 7, `said="yesterday"`; control `('invoices since March')` → Mar 1..now (correct for that question).
- **Fix hint:** when "since" precedes yesterday, extend `to` to now (same shape as the T80-8 fix for "since last week/month/year").
- **Distinct from** T80-8 (since + last week/month/year — a different branch) and T79-12 ("the day before yesterday" — a different phrase) — a misread, not a miss; "since today" returns today's span, which already reaches now, so it is not filed.

### T81-11 — [L] `datesIn` reads no dashed month-name date, and no month-name date with a two-digit year — seven more date shapes are no date in Ask at all — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:55-58` (`datesIn` — both name branches require spaces and a four-digit year; the dashed branch is digits-only).
- **Mechanism:** none of the seven shapes matches any branch, so `disagree()` never compares them and `fromThen` falls back to the file's modified date.
- **Verification (node, real `when.ts`):** `datesIn('Dated 4-Mar-2026.')` / `('Dated March-4-2026.')` / `('Dated 2026-Mar-4.')` / `('Dated 4 Mar 26.')` / `('Dated March 4, 26.')` / `("Dated Mar 4 '26.")` / `('Dated 4.3.26.')` → all `[]`; control `datesIn('Dated March 4, 2026.')` → `[Mar 4 2026]`.
- **Fix hint:** admit dashes between day/month/year in the name branches and admit two-digit years there (same shape as the T79-14 fix).
- **Distinct from** T79-14 (month-year-only, "4th of March 2026", "2026 March 4", "March the 4th, 2026"), T78-6 (no-year month-day), T78-7 (dotted DD.MM.YYYY), T77-21 (single-digit dashed year-first), T74-4 (year-first dotted/slashed) and T58-3 ("04/03/26" slashed numeric — a different shape, probed again this round and still `[]`, not re-filed).

### T81-12 — [L] `totalOf` has no "Due amount", "Payable amount", "Outstanding balance", "Total balance", "Amount owing", "Opening balance", "Closing balance" or "Total payable amount" — eight more total labels Ask never reads — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:39` (`TOTAL_LABELS` — none of the eight; the list has "Amount payable" and "Balance outstanding" but not the reversed orders).
- **Mechanism:** no label matches, so `totalOf` is undefined and the file lands in `totals()`' `without` list.
- **Verification (node, real `ontology.ts`):** `"Due amount: $500.00."` / `"Payable amount: $500.00."` / `"Outstanding balance: $500.00."` / `"Total balance: $500.00."` / `"Amount owing: $500.00."` / `"Opening balance: $500.00."` / `"Closing balance: $500.00."` / `"Total payable amount: $500.00."` → all `total: undefined`; control `"Total: $500.00."` → `{value: 500, currency: "$"}`.
- **Fix hint:** add the eight to `TOTAL_LABELS` (same shape as the T80-10 fix).
- **Distinct from** T76-12, T77-5, T79-16, T80-10 and T62-6 — different labels; "Total cost/price", "Amount charged/billed/owed/to pay", "Balance to pay/charged/billed/owed/outstanding", "Sum payable/owed/to pay" and "Total/Amount/Balance remaining" are T76-12's, not re-filed.

### T81-13 — [L] `compare`'s `KIND` has no credits, debits, penalties, fines, claims, discounts or rebates — "compare December credits with November credits" is silently a word search — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/compare.ts:10` (`KIND` — none of the seven); `:24-27` (`rowsOf` — `askOf('how much December credits')` is null and the span-only fallback fails because `restOf` leaves "credits").
- **Mechanism:** `sidesOf` splits correctly but `compare` returns null, so `respond` falls through to an ordinary word search with no totals and no difference.
- **Verification (node, real `compare.ts`, two Acme invoices Dec $500 / Nov $400):** `compare('compare December credits with November credits')` / `('… debits …')` / `('… penalties …')` / `('… fines …')` / `('… claims …')` / `('… discounts …')` / `('… rebates …')` → all `null` (7/7); control `('compare December invoices with November invoices')` → `left 500 vs right 400`.
- **Fix hint:** add the seven to `KIND` (same shape as the T80-18 fix).
- **Distinct from** T77-15, T79-17 and T80-18 — different kinds; "charges" was probed this round and works via the span-only fallback, so it is not filed.

### T81-14 — [L] The book-ask `ASKING` has no "clients", "patients", "members", "students", "children", "employees", "visitors", "buyers", "sellers", "borrowers", "tenants", "followers", "subscribers", "viewers", "readers", "guests" or "voters" — seventeen more record nouns whose book questions are never answered — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/book-ask.ts:87-90` (`ASKING` — none of these seventeen), `:168` (the `rest` filter — a leftover word not in `ASKING` returns null).
- **Mechanism:** `askGrid`'s `rest` filter returns null when a leftover word is not in `ASKING` (and not a column term), so "total clients by region" / "total voters by region" / … never reaches the calc engine — the user gets "I couldn't find that" instead of a sum.
- **Verification (node, real `book-ask.ts` at gate level — T72's harness, FakeCalc whose `evaluate()` throws, so reaching it proves the question passes the gates; 2-column Region/Amount sheet):** `"total X by region"` for all seventeen → `null` (17/17, none reaches the engine); control `"total sales by region"` → reaches the engine.
- **Fix hint:** add the seventeen to the book-ask `ASKING` (same shape as the T80-19 fix).
- **Distinct from** T72-10 ("orders"), T74-18 ("customers"), T75-14, T76-22, T78-25, T79-18 and T80-19 — different nouns in the same list; the same words in the *Ask* list are T81-15, a different function and file.

### T81-15 — [L] Ask's `ASKING` has no "clients", "patients", "members", "students", "children", "employees", "visitors", "buyers", "sellers", "borrowers", "tenants", "followers", "subscribers", "viewers", "readers", "guests", "voters", "services", "repairs", "support", "training", "consulting", "installation", "maintenance", "collection" or "shipping" — twenty-six more nouns whose questions are never answered — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:158-161` (`ASKING` — none of these twenty-six), `:149` (`restOf` gate in `askOf`).
- **Mechanism:** none of the twenty-six is in `ASKING`, so `restOf` leaves the noun and `askOf` returns null outright on the facts path.
- **Verification (node, real `ontology.ts`, one Acme invoice doc):** `askOf('total amount for Acme X', docs)` for all twenty-six → `null` (26/26); control `('total amount for Acme')` → `{party: "Acme Ltd", sum: true}`.
- **Fix hint:** add the twenty-six to `ASKING` (same shape as the T80-20 fix).
- **Distinct from** T75-13, T76-20, T76-21 and T80-20 — different nouns in the same list; "deliveries", "shipments", "returns", "refunds", "tickets", "bookings", "reservations", "claims", "cases", "projects", "tasks", "events", "sessions", "visits", "calls", "meetings", "appointments", "transactions", "transfers", "deposits", "withdrawals", "donations", "grants", "loans", "premiums" and "policies" are T76-21's, not re-filed; the same words in the *book-ask* list are T81-14, a different function and file; "shipping" as an `asksFor` money word is T80-1, a different list.

### T81-16 — [L] `askOf` knows no cheque, account, claim, case, docket, subscription, membership or payslip as a kind — "all cheques" is refused outright — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:25-27` (`KIND_WORDS` — none of the eight; `kindOf`'s `SIGNS` have no sign for these either).
- **Mechanism:** no kind matches and no party is named, so `askOf` returns null and the question is answered by word search, with no list/sum/filter accounting.
- **Verification (node, real `ontology.ts`):** `askOf('all cheques')` / `('all accounts')` / `('all claims')` / `('all cases')` / `('all dockets')` / `('all subscriptions')` / `('all memberships')` / `('all payslips')` → all `null` (8/8); control `('all invoices')` → `{kind: "invoice"}`.
- **Fix hint:** add the eight kinds (a `Kind` entry plus `KIND_WORDS` and a `SIGNS` line each, same shape as the T80-21 fix).
- **Distinct from** T77-17, T80-21, T62-19 ("all slides"/"all spreadsheets") and T68-21 ("all leases"/"all memos"/"all policies") — different kinds.

### T81-17 — [L] The chat calculator has no petabytes, exabytes, kilowatts, megawatts, volts, amps, pascals, bars, psi, milliseconds, microseconds, decilitres or hectolitres — "convert 1 petabyte to gigabytes" gets no answer — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/calc.ts:6-13` (`UNITS` — no `petabyte|exabyte|kilowatt|megawatt|volt|amp|pascal|bar|psi|millisecond|microsecond|decilitre|hectolitre`); `:28-31` (`formulaOf` returns null when either unit is unknown).
- **Mechanism:** `unit()` returns undefined for the unknown end, so the message falls through to a file search instead of a conversion.
- **Verification (node, real `calc.ts`):** `formulaOf('convert 1 petabyte to gigabytes')` / `('convert 1 exabyte to petabytes')` / `('convert 1 kilowatt to watts')` / `('convert 1 megawatt to kilowatts')` / `('convert 230 volts to millivolts')` / `('convert 1 amp to milliamps')` / `('convert 1 pascal to bar')` / `('convert 1 bar to psi')` / `('convert 1 millisecond to seconds')` / `('convert 1 microsecond to milliseconds')` / `('convert 1 decilitre to ml')` / `('convert 1 hectolitre to litres')` → all `null` (12/12); control `('convert 5 km to miles')` → `=CONVERT(5,"km","mi")`.
- **Fix hint:** add the twelve units to `UNITS` (same shape as the T80-14 fix) — but note the T76 drop: whether the engine accepts the emitted codes needs its own check.
- **Distinct from** T64-13, T73-1, T76-39, T77-22, T78-21, T79-24 and T80-14 — different units.

### T81-18 — [L] `NEG` has no "abandon", "scrap", "ditch", "axe", "kill", "nix", "veto", "pass on" or "leave alone" — nine more ways of saying "not the watermark" still propose the watermark — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:27` (`NEG` — none of the nine).
- **Mechanism:** the brick-found check looks at the words before the brick word for a `NEG` member; none of these nine is one, so "abandon the watermark" still proposes the watermark instead of removing it.
- **Verification (node, real `understand()`):** `"abandon the watermark"` / `"scrap the watermark"` / `"ditch the watermark"` / `"axe the watermark"` / `"kill the watermark"` / `"nix the watermark"` / `"veto the watermark"` / `"pass on the watermark"` / `"leave alone the watermark"` → `steps: ["watermark"]` (9/9 still proposed); control `"remove the watermark"` → `steps: []`.
- **Fix hint:** add the nine to `NEG` (same shape as the T80-15 fix).
- **Distinct from** T74-12 ("avoid"), T75-17, T75-18, T76-27, T79-22 and T80-15 — different words in the same set; "prevent", "forbid", "ban" and "cancel" are T76-27's, and "omit", "exclude", "eliminate" are T76-27's/T80-15's, not re-filed.

### T81-19 — [L] `STAMPS` has no "endorsed", "initialled", "initialed", "stamped", "logged", "confirmed", "ratified" or "sanctioned" — eight more stamp words stamp "Approved" instead — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/words.ts:49` (`STAMPS` — none of these eight), `src/agent/understand.ts:141` (the `stamp` case: no match leaves the default).
- **Mechanism:** no match leaves the registry default `Approved` — the user asked for SANCTIONED and gets APPROVED, with nothing on the flow card saying so.
- **Verification (node, real `understand()`):** `"stamp these endorsed"` and the other seven → `stamp:Approved` (8/8, `params.word` null); control `"stamp these rejected"` → `stamp:Rejected`.
- **Fix hint:** add the eight to `STAMPS` (same shape as the T80-16 fix).
- **Distinct from** T74-11, T75-16, T76-26, T78-23 and T80-16 — different words in the same list; "urgent", "final", "private", "original", "reviewed" are T74-11's, "cancelled", "certified", "verified", "signed", "checked", "sealed", "authorised", "registered", "filed", "completed" are T75-16's, and "executed", "attested", "witnessed", "countersigned", "sworn", "dispatched", "shipped", "delivered" are T76-26's/T80-16's, not re-filed.

### T81-20 — [L] `aboutMe` has no "where are you based", "who pays for you", "do you have a family/friends", "are you married", "do you like me", "do you dream", "are you conscious", "can you hear me" or "what do you look like" — ten more questions about Ask itself are searched in the files — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/chat.ts:401` (`aboutMe` — no based/pays/family/friends/married/like/dream/conscious/hear/look-like alternative).
- **Mechanism:** the question is not recognised as about-Ask itself, so it is searched in the folder index instead of answered plainly.
- **Verification (node, verbatim `aboutMe` regex from `chat.ts:401`):** `aboutMe('where are you based?')` / `('who pays for you?')` / `('do you have a family?')` / `('do you have friends?')` / `('are you married?')` / `('do you like me?')` / `('do you dream?')` / `('are you conscious?')` / `('can you hear me?')` / `('what do you look like?')` → all `false` (10/10); controls `('who made you?')` → `true`, `('are you human?')` → `true`.
- **Fix hint:** add based/pays/family/married/liking/dreaming/consciousness/hearing/appearance alternatives to `aboutMe` (same shape as the T80-17 fix).
- **Distinct from** T68-5, T72-6, T74-15, T76-32, T77-16, T79-23 and T80-17 — different questions; "are you alive?" is T72-6's and "can you see me?" is T79-23's, not re-filed.

### T81-21 — [L] `chapters()` has no "index", "bibliography", "references", "glossary", "contents", "act", "scene", "volume", "book", "lecture", "exercise", "step", "week", "day", "phase" or "stage" heading — a file whose pages open with "Volume 2" has no parts at all — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:24` (heading scan — `/^(chapter|part|section)\s+…/i` only); `:43-44` (`partOf`'s kind regex is the same three words).
- **Mechanism:** a file without bookmarks whose pages open with "Index" / "Bibliography" / "References" / "Glossary" / "Contents" / "Act 2" / "Scene 3" / "Volume 2" / "Book 1" / "Lecture 4" / "Exercise 5" / "Step 3" / "Week 3" / "Day 1" / "Phase 2" / "Stage 1" yields no chapters, so `partOf` names no part for it at all.
- **Verification (node, real `here.ts`, stub `Here` with no outline and page 10 opening with each heading):** `chapters()` → `[]` for all sixteen (16/16); control "Chapter 3" → `[{title: "Chapter 3 The Railway.", page: 10}]`.
- **Fix hint:** add the sixteen headings to the heading scan and the kind regex (same shape as the T80-12 fix).
- **Distinct from** T71-9 (mid-page headings — a different gap in the same scan), T79-20 (unit/lesson/module/Ch./Chap.) and T80-12 (appendix/preface/introduction/conclusion/foreword/epilogue/prologue/acknowledgements) — different headings.

### T81-22 — [ML] `WORDNUM` has no ordinal past tenth, and "chapter one hundred" lands on chapter 1 — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:11` (`WORDNUM` — ordinals first..tenth only, no eleventh..hundredth); `:44-45` (the chapter regex's `[a-z]+` matches "one" out of "one hundred", so `numberOf("one")` = 1).
- **Mechanism:** "go to the eleventh chapter" / "twelfth" / "twentieth" / "twenty-first" / "thirtieth" / "hundredth" name no part (`numberOf` is NaN), so the request is searched in the files instead of going there; "go to chapter one hundred" silently lands on chapter 1; "go to page one hundred" names nothing.
- **Verification (node, real `here.ts`, stub `Here` with a 25-chapter outline, 120 pages):** `partOf('go to the eleventh chapter')` / `('go to the twelfth chapter')` / `('go to the twentieth chapter')` / `('go to the twenty-first chapter')` / `('go to the thirtieth chapter')` / `('go to the hundredth chapter')` → all `null`; `('go to chapter one hundred')` → `{title: "Chapter 1", from: 0, to: 3}`; `('go to page one hundred')` → `null`; control `('go to the tenth chapter')` → Chapter 10.
- **Fix hint:** extend `WORDNUM` with eleventh..hundredth (and hyphenated ordinal compounds) and teach `numberOf` "one hundred" (same shape as the T80-13 fix).
- **Distinct from** T80-13 (cardinal compounds twenty-one..ninety-nine — a different range; a fix there leaves eleventh still naming nothing and "one hundred" still landing on chapter 1) and T68-11 ("go to the third page" — an ordinal before "page", a different branch) — a misread for "one hundred", a miss for the ordinals.

### T81-23 — [L] The Vault's `FILLER` has no "own", "different", "following", "respective", "new", "old", "latest", "recent", "current", "original", "main" or "single" — those adjectives become required search words — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/vault.ts:24` (`FILLER` — none of the twelve).
- **Mechanism:** `parseQuery` drops only listed filler words from the word list. The twelve survive, so "my own invoice" requires files containing the word "own" — a file that is an invoice but never says "own" does not match.
- **Verification (node, real `vault.ts` `parseQuery`):** `"my own invoice"` → `{words: ["own"], cats: ["invoice"]}`, and likewise "different", "following", "respective", "new", "old", "latest", "recent", "current", "original", "main", "single" (12/12); control `"every invoice"` → `{words: [], cats: ["invoice"]}`.
- **Fix hint:** add the twelve adjectives to `FILLER` (same shape as the T80-22 fix).
- **Distinct from** T76-7 ("some", "each", "both", "only", "just"), T78-22 ("several", "many", "few", "most", "other", "another", "various", "certain"), T80-22 ("this", "these", "those", "such", "same", "whole", "entire", "specific", "particular", "separate", "individual") and T64-3 ("any") — different words in the same list.

### T81-24 — [L] The Vault's amount reader reads no trailing currency word — "Charge 500 dollars" yields no amount, so "charge above" filters miss it — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/vault.ts:83-86` (`amountsIn` — the symbol/code must come *before* the number; no spelled-out currency word is read after it).
- **Mechanism:** `amountsIn` yields no amount for a trailing-word figure, so an `any>500` / "charge above" filter misses a file whose only amounts are written that way.
- **Verification (node, real `vault.ts`):** `amountsIn('Charge 500 dollars')` / `('Charge 500 euros')` / `('Charge 500 pounds')` / `('Charge 500 rupees')` / `('Charge 500 yen')` / `('Charge 500 taka')` / `('Charge 500 francs')` / `('Charge 500 kronor')` → all `[]` (8/8 unread); control `amountsIn('Charge $500')` → `[500]`.
- **Fix hint:** admit an optional trailing currency word in `amountsIn` (same shape as the T80-24 fix, which did the same for evidence `money()` — a different reader).
- **Distinct from** T80-24 (trailing currency words in evidence `money()` — a different reader), T80-23 (trailing *symbols* in this same reader), T59-9 (trailing *codes* in this same reader) and T63-15 (a trailing "dollars" in the `parseQuery` plain-words path — a different function).

### T81-25 — [ML] `partiesOf` throws away "The"- and "Our"-prefixed company names — "From: The Acme Company" records no party at all — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:61` (the suffix regex records "The Acme Company" — the name part allows leading "The"); `:66` (the filter `!/^(the|this|our|your|page|date|total|invoice)\b/i` then drops it).
- **Mechanism:** the name is recorded and then thrown away by a filter meant for stray words, so files from "The Acme Company" never link on the sender — worse than never recording it, the filter actively discards a good name.
- **Verification (node, real `ontology.ts`):** `factsOf('Invoice. From: The Acme Company. Total: $500.00.')` → `parties: []`; `"From: The Acme Ltd."` → `[]`; `"From: Our Acme Ltd."` → `[]`; control `"From: Acme Ltd."` → `["Acme Ltd"]`.
- **Fix hint:** strip a leading "The"/"Our" (and "This"/"Your") from the recorded party instead of dropping it, or let the suffix regex match from the word after the article (same shape as the T79-25 fix).
- **Distinct from** T79-25 (dotted suffixes — the name recorded is *wrong*), T80-11 ("&" names and titled/initialled names) and T76-18 (undotted suffixes) — a different mechanism in the same function; a lowercase "from: acme ltd" *is* recorded (the from-label regex is case-insensitive), so it is not filed.

---

## Drop ledger (checked, not filed — one line each)

- "go back to page 5" in `docAsk` — works via "go" in the go-verb list; control, not filed.
- "a quick/brief summary" and "an executive summary" in `docAsk` — work via "summary"; controls, not filed.
- "no longer/no more watermark" in `NEG` — work via "no" in `NEG`; controls, not filed.
- "prevent", "forbid", "ban", "cancel" in `NEG` — T76-27, still open; probed again this round, still proposed, not re-filed.
- "charges" in `compare`'s `KIND` — works via the span-only fallback in `rowsOf`; control, not filed.
- "04/03/26" in `datesIn` — T58-3, still open; probed again this round, still `[]`, not re-filed.
- "what is the due date" in `asksFor` — T66-3, still open; probed again this round, still null, not re-filed.
- "since today" in `whenSaid` — returns today's span, which already reaches now; not filed.
- Lowercase party names ("from: acme ltd") — recorded via the case-insensitive from-label regex; control, not filed.
- Currency codes — exhausted per task; supranational/metal codes deliberately not filed (T79 drop stands).
- `dueOf` label gaps — latent: `Facts.due` is never read in `src/agent/` (T70 drop stands); not filed.
- Relay funnel / recursion: no new instance surfaced in this sweep's Ask-surface work; T74-20/T75-24/T76-40 (relay) and T72-1/T73-2 (recursion) stand, not re-filed; no fresh relay/recursion sweep was run this round (kept small per task).

## Open item (not a finding)

- None carried forward. T80's sum-phrase item is filed above as T81-1; no new open item was cut for the cap.
