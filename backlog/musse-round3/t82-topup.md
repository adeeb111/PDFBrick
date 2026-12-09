# PDFBrick 1.1 round-3 top-up — hunter T82

- **Pin:** dev-1.1 @ `26b671a4e6aef31578a428f130ca049a0b50cbf1` (verified `git rev-parse HEAD` before starting).
- **Count:** **25 findings — 0 C, 0 H, 0 M, 4 ML, 21 L.**
- **Running round-3 total:** **1034 = 0 C, 20 H, 18 M, 265 ML, 731 L** (before T82: 1009 = 0 C, 20 H, 18 M, 261 ML, 710 L).
- **Method:** read-only, node probes against real files copied to `/tmp/t82` (T81's harness re-verified: only `.ts` import-suffix differences; book-ask cells are raw strings, `Map<string, string>` — an early N-section run with `{v: …}` objects threw inside the FakeCalc stub and was discarded and re-run correctly). Every finding below is checked in code and verified in node unless marked otherwise. No finding is from h1–t81 or prior rounds; the drop ledger records every candidate checked and dropped.

### T82-1 — [ML] `counts()` reads no spelled-out number — "three pages" vs "five pages" is never a disagreement — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:15` (`counts()` number pattern `\d+(?:\.\d+)?` — digits only, no word-numbers).
- **Mechanism:** "There are three pages." yields no count at all, so `disagree()` sees values on one side only and stays silent — the same hole as the digit+dozen case (T81-5) but for plain cardinals and word-dozens, which no round filed (T80-3 is digit+magnitude, "1.5 thousand pages"; T79-21 is "dozen" in `grounded()`, a different reader).
- **Verification (node, real `evidence.ts` via `disagree`):** "three pages" vs "five pages" → `false`; "twenty pages" vs "20 pages" → `false`; "one page" vs "1 page" → `false`; "a dozen pages" vs "12 pages" → `false`; "half a dozen pages" vs "6 pages" → `false`; control "3 pages" vs "5 pages" → `true`.
- **Fix hint:** teach `counts()` the word-numbers one–twenty (and "a dozen"/"half a dozen") before the digit pattern.
- **Sibling:** T81-5 (digit+dozen), T80-3 (digit+magnitude).

### T82-2 — [L] `asksFor` has no "benefit", "compensation", "award", "prize", "winnings" or "overtime" — six more money words whose disagreements are never checked — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:18` (`asksFor` money regex — none of these six).
- **Mechanism:** "what is the benefit?" returns `null` instead of `money`, so no disagreement is ever checked for it. Distinct from T73-4 (revenue, income, earnings, profit), T74-1 (refund, interest), T75-2 (wage, bonus, pension, dividend, tip, gratuity, fare, tuition, stipend, allowance, grant, donation, settlement) and T76-1 (arrears) — all of those were re-probed and are still open, not re-filed here.
- **Verification (node, real `evidence.ts`):** `asksFor('what is the benefit/compensation/award/prize/winnings/overtime')` → `null` (6/6); control "what is the fee" → `money`.
- **Fix hint:** add the six words to the money alternation.
- **Sibling:** T81-2, T80-1, T79-5, T78-10, T76-1, T75-2, T74-1, T73-4.

### T82-3 — [L] `asksFor` has no closing/opening/filing/renewal/maturity/settlement/handover/launch/publication/registration/submission/cancellation/termination/effective date, "anniversary", "birthday", "wedding date", "what is the date", "which day/time is the meeting" or "what year/month is it" — twenty-two more date questions are never read as dates — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:18` (`asksFor` date regex — only `when|what date|which date|deadline|until when|expire|expiry|end date|start date`).
- **Mechanism:** "what is the closing date?" returns `null` instead of `date`, so no disagreement is ever checked for it. Distinct from T66-3 ("due date") and T81-3 (delivery/signing/issue/payment/completion date, "what day"/"what time") — all re-probed, still open, not re-filed; "which day/time is the meeting" and "what year/month is it" are different forms from T81-3's "what day/time".
- **Verification (node, real `evidence.ts`):** all 22 → `null`; control "when does it end" → `date`.
- **Fix hint:** add the `X date` family plus anniversary/birthday/wedding-date and the "what is the date"/"which day|time"/"what year|month" forms to the date alternation.
- **Sibling:** T81-3, T66-3.

### T82-4 — [L] `counts()` reads no errors, issues, problems, shops, stores, schools, banks, offices, teams, groups, families, dogs, cats, trees, flowers, folders, links, images, videos or songs — twenty more count nouns whose disagreements are never flagged — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:15` (`counts()` fixed noun list — none of these twenty).
- **Mechanism:** "There are 3 errors." vs "There are 5 errors." is never a disagreement, because `counts()` only knows its listed nouns. Distinct from T78-11, T79-6, T80-2 and T81-4 (none of these twenty in any of them; "photos" is T79-6's, not "images").
- **Verification (node, real `evidence.ts` via `disagree`):** "how many X are there" with 3 vs 5 → `false` (20/20); control pages → `true`.
- **Fix hint:** add the twenty nouns to the `counts()` noun list.
- **Sibling:** T81-4, T80-2, T79-6, T78-11.

### T82-5 — [L] `SAME` has no reverse of fourteen T80-4 pairs and no confirmed/verified, announced/declared, transferred/shifted, assessed/evaluated, measured/weighed, calculated/computed, estimated/projected, designed/planned, created/established, developed/built, invented/discovered, invested/funded, applied/registered, booked/reserved, ordered/purchased, promoted/advanced, nominated/selected, attended/participated, visited/toured, inspected/examined, found/located, lost/misplaced, won/earned or spent/saved — thirty-eight more word pairs whose questions never find the file — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:185` (`SAME` map — no entry for any of these 36 question stems).
- **Mechanism:** `retrieve()` reports the question word absent, so "when was the project accepted" never matches a file saying it was "approved" — and likewise for the 24 new families, one direction each. The fourteen reverses are the mirror of T80-4 (question word first: accepted vs approved, declined vs rejected, delayed vs postponed, postponed vs rescheduled, changed vs amended, revised vs updated, established vs founded, constructed vs built, issued vs published, appointed vs elected, granted vs awarded, dispatched vs shipped, repaid vs refunded, "sent back" vs returned). "finished → completed" is NOT filed: it works via `SAME.finish = ['end','complet']` (verified `absent=[]`).
- **Verification (node, real `find.ts` via `retrieve`):** all 38 → question stem in `absent` (e.g. accepted → `["accept"]`, sent back → `["sent","back"]`); controls "finished" vs "completed" and "purchased" vs "purchased" → `absent=[]`.
- **Fix hint:** add the 36 pairs to `SAME` (both directions where the reverse is already filed, one direction for the new families).
- **Sibling:** T81-6 (reverses of T79-7), T80-4, T79-7, T78-17.

### T82-6 — [L] `sentencesOf` cuts after twenty-eight more abbreviations — "Rt.", "Mons.", "Drs.", "J.D.", "M.B.A.", "M.S.", "B.S.", "B.Sc.", "M.Sc.", "Ed.D.", "D.D.S.", "U.S.A.", "U.N.", "N.A.S.A.", "F.B.I.", "C.I.A.", "B.B.C.", "mm.", "km.", "cc.", "L.", "doz.", "pk.", "qty.", "amt.", "bal.", "acct." and "attn." — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:215-216` (`ABBR` — none of these twenty-eight).
- **Mechanism:** "Rev. Smith arrived. He spoke." is split after "Rev." (and likewise for the rest), so a cited sentence can be a fragment. Distinct from T71-2 ("Art."), T73-3 ("Hon.", "Rev."), T74-3 ("Cmdr.", "Gov.", "Sen.", "Rep.", "Atty."), T75-6 ("Bro.", "Div."), T76-38 ("para.", "ref."), T78-18 ("tel.") and T81-7 ("U.S." — "U.S.A." is a different string and needs its own entry) — all re-probed, still open, not re-filed here.
- **Verification (node, real `find.ts` via `sentencesOf`):** all 28 split (e.g. "She holds an M.B.A. She manages." → `["She holds an M.B.A.","She manages."]`, "Cut 10 mm. He left." → `["Cut 10 mm.","He left."]`); control "Mr." does not split; "in." and "al." do not split (lowercase follows — deliberately not filed).
- **Fix hint:** add the twenty-eight to `ABBR`.
- **Sibling:** T81-7, T80-5, T79-8, T78-18, T76-38, T75-6, T74-3, T73-3, T71-2, T66-7.

### T82-7 — [L] Ask's `idsOf` has no "deed", "title", "patent", "trademark", "part", "product", "stock", "asset", "donor", "sponsor", "volunteer", "candidate", "applicant", "voter", "citizen", "resident", "tenant", "landlord", "driver", "vehicle", "flight", "container", "pallet", "parcel", "package", "visa", "boarding pass", "power of attorney", "will", "trust", "estate", "probate", "judgment" or "summons" — thirty-four more document numbers Ask never reads — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:68-71` (`idsOf` label list is only `invoice|order|po|contract|policy|account|reference|ref` — none of these thirty-four).
- **Mechanism:** "Deed No. D-123" records no id, so files sharing one never link in `linked()`. Distinct from T74-22 (receipt/quote/claim), T75-11 (incl. waybill — so "Air Waybill No." is T75-11's class, dropped, see ledger), T76-17 (loan, lease, agreement, employee, bill of lading — all re-probed, still open, not re-filed), T77-8 (batch, lot — dropped here), T78-15 (AWB/RMA/SO/WO/GRN/CN/DN/BL), T79-9, T80-6 and T81-8.
- **Verification (node, real `ontology.ts` via `factsOf`):** all 34 → `ids` is only the filename's own `["INV-1"]`; control "PO No. PO-123" → `["INV-1","PO-123"]`.
- **Fix hint:** add the thirty-four labels to the `idsOf` alternation.
- **Sibling:** T81-8, T80-6, T79-9, T78-15, T77-8, T76-17, T75-11, T74-22.

### T82-8 — [L] The Vault's `idsOf` has no "notice", "file", "project", "task", "grant", "credit", "debit", "shipping", "tax", "docket", "licence", "quotation", "authorisation", "authorization", "approval", "request", "requisition", "declaration", "advice", "remittance", "payslip", "coupon", "membership", "subscription", "card", "freight", "customs", "goods received note", "dispatch note", "packing list", "mortgage", "warrant", "bond", "debenture", "promissory note", "bill of exchange", "letter of credit", "pension", "donor", "visa", "boarding pass", "power of attorney", "will" or "trust" — forty-four more document numbers record no id in the Vault, so files sharing one never link — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/vault.ts:121` (`idsOf` label list — none of these forty-four; "Bill of Lading No." is T76-11's, dropped, see ledger).
- **Mechanism:** "Notice No. N-123" records no id in the Vault, so two files sharing a notice number never link. The first ten are T81-8's ontology labels, the next twenty are T79-9's ontology labels, the next eight are T80-6's ontology labels, and the last six (donor, visa, boarding pass, power of attorney, will, trust) are new to both readers — all four sets are new to the Vault (only T76-11 ever filed Vault labels); "licence" differs from T76-11's filed "license", and bare "credit"/"debit" differ from T76-11's "credit note"/"debit note".
- **Verification (node, real `vault.ts` via `idsOf`):** all 44 → `[]`; control "Invoice No. INV-204" → `["INV-204"]`, "Receipt No. R-123" → `[]` (T76-11, still open).
- **Fix hint:** add the forty-four labels to the Vault's `idsOf` alternation.
- **Sibling:** T76-11 (Vault), T81-8 / T79-9 / T80-6 (same labels, ontology side).

### T82-9 — [L] `docAsk` has no "reach", "view", "display", "switch", "shift", "browse", "fast forward", "press on", "push on", "get to", "land on", "drop to", "fall back", "circle back", "double back", "retreat", "hurry", "rush", "sprint", "race", "march", "stroll", "jog", "crawl", "climb", "sneak", "arrive at", "make for", "set off", "set out", "lead me to", "direct me to", "point me to", "guide me to", "peek at", "glance at", "leaf through", "progress to", "march on", "plough on" or "soldier on" go-verbs, and no "in sum", "in a word", "the takeaway(s)", "the take-home", "the headlines", "the essentials", "the basics", "the crux", "the abridged/shortened/abbreviated/compressed/trimmed/cut-down/pocket/mini/five-minute version", "the quick read", "the elevator pitch", "the salient points", "the core", "the heart of it", "the long and short of it", "the short of it", "the meat", "the pith", "the nub", "the kernel" or "the top/main/key lines" summary words — seventy-three more ways of asking are searched in the files instead — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:73` (`docAsk` go-verb and summary-word lists — none of these seventy-three).
- **Mechanism:** "reach page 5" and "in sum, chapter 2" both return `null` instead of a `{kind:"go"}` / `{kind:"summary"}` answer. Distinct from T79-10 ("main takeaway"), T80-7 ("quick version", "present") and T81-9 ("head", "drive", "sail", "key takeaways", "short version") — all re-probed, still open, not re-filed; bare "the takeaway(s)" differs from T79-10's "main takeaway" and T81-9's "key takeaways", and "the core" differs from T79-10's "core points".
- **Verification (node, real `here.ts` via `docAsk`):** all 41 go-verbs → `null`, all 32 summary words → `null`; controls "go to page 5" → `{kind:"go"}`, "in summary, chapter 2" → `{kind:"summary"}`.
- **Fix hint:** add the 41 go-verbs and 32 summary words to the `docAsk` lists.
- **Sibling:** T81-9, T80-7, T79-10, T78-8, T77-13, T76-33, T75-21, T68-12.

### T82-10 — [ML] `whenSaid` misreads "after/before March" and "from 2026-03-04", and has no weekday, bare-year or holiday span — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:15` (`whenSaid` — the month branch matches a bare month name whatever precedes it; the year branch swallows a full date; no weekday branch without "since", no bare-year prepositions, no holiday branch).
- **Mechanism:** "invoices after March" and "invoices before March" both return the March 2026 span only (the preposition is ignored, so an open-ended span is silently narrowed to one month); "invoices from 2026-03-04" returns the whole 2026 year span (the year branch matches "2026" and the day is dropped); "invoices on Monday", "since 2025", "after 2025", "before 2025", "from Christmas", "from last/this Christmas", "from New Year", "from Easter", "from Thanksgiving" and "from Halloween" all return `null` (no span at all). Distinct from T62-2 ("since last Monday" and "from last Friday" have no span — re-probed, still open, not re-filed; "from this Monday"/"from this Tuesday" are the same T62-2 mechanism and are not filed here either), T59-3 ("next month"), T80-8 (since+last week/month/year) and T81-10 ("since yesterday").
- **Verification (node, real `when.ts` via `whenSaid`, now = 8 Dec 2026):** "after March" → Mar 1–Mar 31 2026; "before March" → Mar 1–Mar 31 2026; "from 2026-03-04" → Jan 1–Dec 31 2026; the 11 misses → `null`; controls "from March" → Mar 2026, "from 2026" → 2026, "from last month" → Nov 2026, "since last Monday" → `null` (T62-2, still open).
- **Fix hint:** make the month branch honour after/before (open-ended span), make the year branch yield to a full date, and add weekday (last/this/on), bare-year (since/after/before YYYY) and holiday spans.
- **Sibling:** T81-10, T80-8, T80-9, T79-12, T79-13, T78-4, T78-5, T77-3, T77-4, T62-2, T62-4, T62-5, T59-2, T59-3.

### T82-11 — [L] `datesIn` reads no day-first dashed date and no spelled-out ordinal-word date — "4-3-2026", "the fourth of March, 2026", "March the fourth, 2026", "fourth March 2026", "the fourth of March", "March the fourth" and "2026, 4 March" are all unread — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:50` (`datesIn` — the dashed branch is year-first only; the month-name branch needs digit ordinals, not words).
- **Mechanism:** "Dated 4-3-2026." yields no date (the dashed branch only matches `YYYY-M-D`), and "the fourth of March, 2026" yields none (the ordinal branch only matches digits like "4th"). Distinct from T77-21 ("2026-3-4", still open), T79-14 ("4th of March 2026", "2026 March 4", "March the 4th, 2026" — digit ordinals, re-probed, still open) and T81-11 (dashed month-name dates, two-digit-year month-name dates).
- **Verification (node, real `when.ts` via `datesIn`):** all 10 shapes → `[]`; control "4 March 2026" → Mar 4 2026.
- **Fix hint:** add a day-first dashed numeric branch and a word-ordinal branch (first–thirty-first) to `datesIn`.
- **Sibling:** T81-11, T79-14, T78-6, T78-7, T77-21, T74-4, T60-9, T58-3.

### T82-12 — [L] `totalOf` has no "Total net", "Total gross", "Total before tax", "Total after tax", "Total ex VAT", "Total with tax", "Total without tax", "Total including VAT", "Total excluding VAT", "Total due now", "Amount due now", "Balance due now", "Total to be paid", "Sum to be paid", "Amount payable now" or "Total payable now", and no "Gross amount" — seventeen more total labels Ask never reads — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:39` (`TOTAL_LABELS` — `amount due|balance due|total due|grand total|total amount|invoice total|amount payable|total` — none of these seventeen).
- **Mechanism:** "Total net: $500.00" gives Ask no total, so the file lands in `totals()`' `without` list and is left out of a sum. Distinct from T62-6 ("Total payable"), T76-12 ("Balance outstanding", "Total outstanding", "Total owed", "Total incl. VAT" — all re-probed, still open, not re-filed), T77-5 ("Amount outstanding", "Sum outstanding", "Outstanding balance" — re-probed, still open), T79-16 ("Amount to be paid", "Sum due" — "Total to be paid"/"Sum to be paid" differ) and T81-12 (whose claim that "Balance outstanding" is already in the list does not hold in code — but T76-12 already filed it, so it is not filed here either).
- **Verification (node, real `ontology.ts` via `factsOf`):** all 17 → `total` `undefined`; controls "Total amount due" and "Net total" → `{value:500,currency:"$"}`.
- **Fix hint:** add the seventeen labels to `TOTAL_LABELS` (and note T81-12's claim about "Balance outstanding" is wrong in code — it is T76-12's, still open).
- **Sibling:** T81-12, T80-10, T79-16, T77-5, T76-12, T62-6.

### T82-13 — [L] `compare` has no tickets, deliveries, shipments, returns, bookings, reservations, appointments, visits, calls, meetings, events, sessions, cases, projects, tasks, jobs, hours, products, goods, units, items, services, repairs, maintenance, installations, consulting, training, support, assets, liabilities, savings, investments, withdrawals, deposits, transfers, transactions, tips, allowances, stipends, pensions, benefits, settlements, awards, tuition or fares — forty-five more kinds that never compare — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/compare.ts:37` (`compare` kind list — only invoices/bills/receipts/quotes/quotations/statements/expenses/spending/costs/purchases/payments, plus the filed T77-15/T79-17/T80-18/T81-13 kinds — none of these forty-five).
- **Mechanism:** "compare December tickets with November tickets" returns `null`: the kind word is not in Ask's `ASKING` set, so `restOf` leaves it and the span-only fallback in `rowsOf` fails. Distinct from T77-15 (sales/orders/donations), T79-17 (refunds/fees/grants/loans/revenue/income/profits/turnover), T80-18 (taxes/wages/salaries/rents/interest/dividends/bonuses/premiums) and T81-13 (credits/debits/penalties/fines/claims/discounts/rebates) — none of these forty-five in any of them.
- **Verification (node, real `compare.ts`, Dec $500 vs Nov $400 invoices):** all 45 → `null`; controls invoices → `{left:500,right:400,delta:100}`, charges → works via the span-only fallback, refunds → `null` (T79-17, still open).
- **Fix hint:** add the forty-four kinds to the compare kind list (or to Ask's `ASKING` set so the fallback can carry them).
- **Sibling:** T81-13, T80-18, T79-17, T77-15.

### T82-14 — [L] Book-ask's `ASKING` has no officers, investors, creditors, debtors, guarantors, trustees, executors, beneficiaries, payers, payees, incomes, earnings, discounts, rebates, penalties, fines, subscriptions, memberships, miles, kilometres, litres, kilos, goods, services, repairs, maintenance, installations, consulting, training, support, margins, liabilities, equity, savings, investments, secretaries, recipients, players, doctors, nurses, engineers, lawyers, judges, chefs, waiters, guards, senators, governors, mayors, founders, presidents, executives, supervisors, cashiers, clerks or assistants — fifty-six more nouns that die at the gate — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/book-ask.ts:87` (`ASKING` set); `:170-173` (rest check — any leftover word returns `null`).
- **Mechanism:** "total officers by region" returns `null` at the gate: "officers" is not in `ASKING`, not a column, and not a value, so it survives into `rest`. Distinct from T72-10 (orders), T75-14, T76-22, T78-25, T79-18 (hours — not in this batch) and T80-19 and T81-14 — none of these fifty-six in any of them. (An early run of this section stored cells as `{v: …}` objects and threw inside the FakeCalc stub at `gridOf`; the section was re-run with raw string cells, `Map<string, string>`, as T81 did.)
- **Verification (node, real `book-ask.ts` via `askBooks`, Region/Amount sheet, gate level):** all 56 → `null`; controls "total sales by region" → engine reached, "total amount for orders" → `null` (T72-10, still open), "total amount for North" → engine reached.
- **Fix hint:** add the fifty-six nouns to book-ask's `ASKING` set.
- **Sibling:** T81-14, T80-19, T79-18, T78-25, T76-22, T75-14, T74-18, T72-10.

### T82-15 — [L] Ask's `ASKING` has no officers, investors, creditors, debtors, guarantors, trustees, executors, beneficiaries, payers, payees, incomes, earnings, hours, units, items, products, goods, installations, margins, liabilities, equity, savings, investments, discounts, rebates, penalties, fines, subscriptions, memberships, miles, kilometres, litres, kilos, secretaries, recipients, players, doctors, nurses, engineers, lawyers, judges, chefs, waiters, guards, senators, governors, mayors, founders, presidents, executives, supervisors, cashiers, clerks or assistants — fifty-four more nouns that die at the gate — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:158-161` (`ASKING` set — exact-match, no stemming, so the plural "installations" differs from T81-15's filed singular "installation").
- **Mechanism:** `askOf('total amount for Acme officers', …)` returns `null`: "officers" survives `restOf` (not in `ASKING`, not a party), so the question is rejected. Distinct from T75-13, T76-20, T76-21, T80-20 and T81-15 — the six service words in this batch that T81-15 already filed (services, repairs, maintenance, consulting, training, support) were re-probed, are still open, and are NOT filed here; "installations" is filed because the exact-match set would still reject the plural after the singular is added.
- **Verification (node, real `ontology.ts` via `askOf`):** all 54 → `null`; control `askOf('total amount for Acme', …)` returns an Ask.
- **Fix hint:** add the fifty-four nouns to Ask's `ASKING` set (both "installation" and "installations").
- **Sibling:** T81-15, T80-20, T76-21, T76-20, T75-13.

### T82-16 — [L] `askOf` has no loans, grants, donations, refunds, credits, debits, fines, penalties, fees, charges, payments, orders, deliveries, shipments, returns, purchases, sales, expenses, costs, transactions, transfers, deposits, withdrawals, taxes, wages, salaries, bonuses, dividends, rents, premiums, discounts, rebates, proposals, tenders, bids, offers, enquiries, complaints, minutes, agendas, notes, records, manuals, guides, handbooks, catalogues, newsletters, brochures, flyers, questionnaires, surveys, exams, assignments, essays, theses, articles, papers, journals, magazines, newspapers or books — sixty-one more kinds that "all X" never finds — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/words.ts:6` (`KIND_WORDS` — none of these sixty-one; bare "credits"/"debits" differ from T77-17's "credit note"/"debit note", and bare "notes" differs from T77-17's "delivery note").
- **Mechanism:** `askOf('all loans', …)` returns `null`: the kind is not in `KIND_WORDS`, so the question is not a kind question at all. Distinct from T62-19 (slides, spreadsheets), T68-21 (leases, memos, policies), T77-17 (credit/debit/delivery note, purchase order, packing list), T80-21 and T81-16 (cheque, account, claim, case, docket, subscription, membership, payslip) — none of these sixty-one in any of them.
- **Verification (node, real `ontology.ts` via `askOf`):** all 61 → `null`; controls "all invoices" → kind `invoice`, "all purchase orders" → `null` (T77-17, still open), "all leases" → `null` (T68-21, still open).
- **Fix hint:** add the sixty-one kinds to `KIND_WORDS`.
- **Sibling:** T81-16, T80-21, T77-17, T68-21, T62-19.

### T82-17 — [L] `formulaOf` knows no gigawatt, terawatt, milliwatt, ohm, farad, microfarad, henry, millihenry, tesla, gauss, lumen, lux, hertz, kilohertz, newton, dyne, atmosphere, torr, mmHg, kilopascal, millibar, radian, degree, rpm, astronomical unit, nautical mile, angstrom, nm, nanometre, micrometre, zettabyte, yottabyte, kibibyte, mebibyte, kilobyte, megabyte, gigabyte, terabyte, kilobit, gigabit, picosecond, femtosecond, erg, therm, BTU, electronvolt, foot-pound, miles per hour, metres per second, mach, fathom, chain, rod or baud — fifty-four more units that never convert — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/calc.ts:6-15` (`UNITS` map — none of these fifty-four, nor their `s`/`es`-stripped forms; the map has only km/m/cm/mm/mi/ft/in/yd, kg/g/lb/oz/ton, l/ml/gal/cup/tbsp/tsp, C/F/K, km/h/kph/mph/m/s, sec/min/hr/day/week/yr, kb/mb/gb/tb/byte/bit).
- **Mechanism:** `unit()` returns `undefined` for each, so `formulaOf` returns `null` instead of a `=CONVERT(…)` formula. Each source unit was proven against a known-good target (km, mm, bytes, bits, sec, mph, km/h), so the failure is on the source side, not the target: "convert 1 gigawatt to km", "convert 1 kilobyte to bytes", "convert 1 radian to km", "convert 1 angstrom to mm", "convert 1 nm to mm" and 43 more all return `null`. Distinct from T79-24 (watts, joules, calories, horsepower — used here only as already-filed targets), T80-14 and T81-17 (petabytes, exabytes, kilowatts, megawatts, bars — used only as already-filed targets); "kilobyte"/"megabyte"/"gigabyte"/"terabyte" are the words, not the filed abbreviations kb/mb/gb/tb, and "nm"/"mmHg"/"degree" were never filed.
- **Verification (node, real `calc.ts` via `formulaOf`):** 47 conversions with natural targets → `null`, 48 cross-checks against known-good targets → `null`; controls "convert 5 km to miles" → `=CONVERT(5,"km","mi")`, "convert 1 km to mm" and "convert 1 byte to bits" → formulas.
- **Fix hint:** add the fifty-four units (with their `CONVERT` codes) to `UNITS`.
- **Sibling:** T81-17, T80-14, T79-24, T78-21, T77-22, T76-39, T73-1, T64-13.

### T82-18 — [L] `NEG` has no cross out, strike out, rub out, black out, hide, cover up, block, refuse, decline, reject, deny, prohibit, disallow, discard, throw away, throw out, dump, bin, trash, junk, forsake, call off, put off, dispose of, refrain from, abstain from, shun, bypass, dodge, evade, suspend, pause, shelve, revoke, annul, void, waive, forfeit, surrender, relinquish, renounce, spare, hold off, back off, lay off, write off, cross off, tick off, strike off, pull out, stand down, eschew, freeze, overturn, quash, give up, miss out, pass over, mothball, repeal, nullify, invalidate, abdicate, resign, unmark or chuck out — sixty-six more ways of saying "don't" that still propose the brick — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:27` (`NEG` set — none of these sixty-six; the check looks only at the 3 words before the brick phrase, so multi-word phrases must have their operative word inside that window).
- **Mechanism:** "block the watermark" still proposes the watermark step, because no `NEG` word is found — the user asked for the brick to go, and Ask proposes adding it. "void" is an in-code `STAMPS` word but not a `NEG` word (different list, different purpose); "decline"/"deny"/"refuse" are T78-23's `STAMPS` adjectives, not `NEG` verbs. Distinct from T69-5 (never), T72-7 (stop), T74-12 (avoid), T75-17/18, T76-27 (prevent, forbid, ban, erase, eliminate, strip, cancel, exclude, omit, clear, take off, leave out, leave off, wipe out), T79-22, T80-15 and T81-18 — none of these sixty-six in any of them. ("block" was probed by T81 but neither filed nor dropped; it is unfiled.)
- **Verification (node, real `understand.ts` via `understand`):** all 66 → steps `["watermark"]` (still proposed); controls "remove the watermark" → `[]`, "no longer watermark these" → `[]` (works via "no"), "prevent/forbid the watermark" → `["watermark"]` (T76-27, still open).
- **Fix hint:** add the sixty-six words/phrases to `NEG` (and note the 3-word window drops the operative word of longer phrases — "opt out of the watermark" and "let go of the watermark" fail the same way).
- **Sibling:** T81-18, T80-15, T79-22, T76-27, T75-18, T75-17, T74-12, T72-7, T69-5.

### T82-19 — [L] `STAMPS` has no legalized, declared, announced, published, circulated, distributed, mailed, emailed, presented, proposed, requested, directed, advised, recommended, supported, backed, sponsored, funded, cleared, handled, supervised, monitored, investigated, examined, audited, assessed, evaluated, appraised, valued, rated, graded, scored, ranked, labelled, tagged, flagged, booked, enrolled, listed, stored, saved, kept, retained, preserved, secured, opened, started, finished, ended, concluded, finalised, finalized, done, ready, prepared, written, typed, printed, duplicated, licensed, permitted, allowed, awarded, conferred, honoured, honored, accredited, qualified, entitled, eligible, consented, recognised, recognized or admitted — seventy-four more stamp words that stamp with no word — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/words.ts:49` (`STAMPS` — only `approved, paid, received, draft, copy, confidential, rejected, void`); `src/agent/understand.ts:141` (the stamp step's `params.word` is set only when the word is in `STAMPS` — otherwise the step carries no word).
- **Mechanism:** "stamp these legalized" proposes a stamp step with `word: null` — the word the user asked for is silently dropped. Distinct from T75-16 (cancelled, issued), T76-26 (settled), T78-23 (accepted, declined, denied, refused, confirmed) and T80-16 (legalised — the British spelling; "legalized" here is the American spelling, filed separately per the authorised/authorized precedent) and T81-19 (stamped, logged) — all re-probed, still open, not re-filed. "secured"/"started"/"ended" are rewritten by `plain()` to "secure"/"start"/"end" and "cleared" stays "cleared", but in the stamp probe all four still return `word: null`.
- **Verification (node, real `understand.ts` via `understand`):** all 74 → `[["stamp",null]]`; control "stamp these rejected" → `[["stamp","Rejected"]]`; "cancelled"/"issued"/"settled"/"accepted" → `[["stamp",null]]` (T75-16/T76-26/T78-23, still open).
- **Fix hint:** add the seventy-four words to `STAMPS`.
- **Sibling:** T81-19, T80-16, T78-23, T76-26, T75-16.

### T82-20 — [L] `aboutMe` has no "are you a person/computer/software/artificial intelligence/Siri/Alexa/Google/Meta AI/a virtual assistant", "who programmed/wrote/invented you", "where/when were you made/born", "why were you made", "what is your purpose/job", "what do you do", "do you sleep/eat", "are you tired/bored/lonely", "do you love/hate me", "are you my friend", "can you be my friend", "do you have a boyfriend/children/parents/a home", "are you single", "what do you eat", "what is your favourite colour", "do you like music", "can you sing/dance/laugh/cry", "are you afraid/scared/angry/sad", "do you get bored", "do you need sleep", "how many languages do you speak", "can I trust you", "do you lie", "are you honest/smart", "how smart are you", "do you understand/know me", "do you know my name", "what is my name", "who am I", "are you watching me", "how are you", "how are you doing", "how do you feel", "are you okay", "what's up", "what do you think", "do you have opinions", "do you have a soul/heart/body/hands/eyes", "can you see/speak/talk" or "are you talking to me" — seventy-five more questions about Ask itself are searched in the files — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/chat.ts:401` (`aboutMe` regex — no branch for any of these seventy-five).
- **Mechanism:** the question is not recognised as about-Ask itself, so it is searched in the folder index instead of answered plainly. Distinct from T68-5 (what is your name), T72-6 (are you a machine/alive/chatbot), T74-15 (how were you made), T76-32, T77-16 ("what languages do you speak?", "how much do you cost?", "are you free?" — "are you free" was re-probed and is T77-16's, not filed here; "do you cost money" is the same question in other words and is not filed either), T79-23 ("who created/designed you", "can you see me" — bare "can you see" differs), T80-17 (who owns/runs you, do you have feelings) and T81-20 (where are you based, who pays for you, do you have a family/friends, are you married, do you like me, do you dream, are you conscious, can you hear me, what do you look like).
- **Verification (node, verbatim `aboutMe` regex from `chat.ts:401`):** 75 shapes → `false` (all named in the title); controls "who made you?" → `true`, "are you human?" → `true`, "are you a robot?" → `true`, "what are you doing?" → `true` and "what are you thinking?" → `true` (both match via the in-code "what are you" branch).
- **Fix hint:** add identity/origin/purpose/body/feeling branches to the `aboutMe` regex.
- **Sibling:** T81-20, T80-17, T79-23, T77-16, T76-32, T74-15, T72-6, T68-5.

### T82-21 — [L] `chapters()` has no annex, addendum, supplement, dedication, afterword, postscript, errata, session, topic, assignment, quiz, exam, lab, workshop, seminar or tutorial — sixteen more headings that never become chapters — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:17` (`chapters()` heading alternation — none of these sixteen).
- **Mechanism:** a page opening "Annex A" (or "Dedication", "Session 3", "Lab 4"…) yields no chapter, so "go to annex A" names nothing. Distinct from T71-9 (mid-page headings), T79-20 (unit, lesson, module, Ch., Chap.), T80-12 (appendix, preface, introduction, conclusion, foreword, epilogue, prologue, acknowledgements) and T81-21 (index, bibliography, references, glossary, contents, act, scene, volume, book, lecture, exercise, step, week, day, phase, stage) — none of these sixteen in any of them. Unnumbered headings ("Dedication", "Afterword", "Postscript", "Errata") fail the same way as T80-12's, but they are different words, not the same finding.
- **Verification (node, real `here.ts` via `chapters`, no-outline stub, page 10 opens with the heading):** all 16 → `[]`; control "Chapter 3" → `[{title:"Chapter 3 Some text here.",page:10}]`.
- **Fix hint:** add the sixteen headings to the `chapters()` alternation.
- **Sibling:** T81-21, T80-12, T79-20, T71-9.

### T82-22 — [ML] `partOf` names nothing for ordinal-suffixed digits — "go to chapter 21st", "chapter 2nd", "chapter 3rd", "chapter 1st", "go to page 21st", "page 2nd" and "the 21st chapter" all miss — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:37` (`partOf` — the chapter regex needs `\b` right after the digits, so "21st" never matches; the page branches are digits-only).
- **Mechanism:** "go to chapter 21st" names nothing even though chapter 21 is in the outline — the ordinal suffix breaks the match. Distinct from T79-19 (word-number pages), T80-13 (twenty-one..ninety-nine cardinals) and T81-22 (ordinals past tenth, hyphenated ordinal compounds, "chapter one hundred" landing on chapter 1) — "21st" is a digit+suffix, not a word ordinal.
- **Verification (node, real `here.ts` via `partOf`, 25-chapter outline, 120 pages):** all 7 → `null`; controls "go to chapter 21" → Chapter 21, "go to page 21" → Page 21, "go to chapter two" → Chapter 2.
- **Fix hint:** allow an optional ordinal suffix (`st|nd|rd|th`) after the digits in the chapter and page branches of `partOf`.
- **Sibling:** T81-22, T80-13, T79-19.

### T82-23 — [L] The Vault's `FILLER` has no former, previous, primary, principal, general, overall, full, complete, numerous, assorted, diverse, common, usual, normal, regular, standard, typical, ordinary, special, important, significant, corresponding, relevant, related, available, possible, potential, exact, precise, actual, genuine, official or formal — thirty-three more adjectives that become required search words — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/vault.ts:24` (`FILLER` set — none of these thirty-three).
- **Mechanism:** "my former invoice" parses with `words: ["former"]`, so the Vault requires a file to contain the word "former" instead of ignoring the adjective. Distinct from T64-3 (any), T76-7, T78-22, T80-22 and T81-23 (own, different, following, respective, new, old, latest, recent, current, original, main, single) — none of these thirty-three in any of them. ("official" is T75-16's `STAMPS` word and "principal" is T79-5's `asksFor` money word — different lists, different readers.)
- **Verification (node, real `vault.ts` via `parseQuery`):** all 33 → `words` contains the adjective; control "every invoice" → `words: []`.
- **Fix hint:** add the thirty-three adjectives to `FILLER`.
- **Sibling:** T81-23, T80-22, T78-22, T76-7, T64-3.

### T82-24 — [L] The Vault's `amountsIn` reads no trailing cents, pence, dinar, dirham, riyal, peso, rand, lira, zloty, koruna, forint, shekel, baht, ringgit, rupiah, dong, won, yuan, ruble or hryvnia — twenty more currency words after an amount are unread — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/vault.ts:83` (`amountsIn` — no trailing currency-word list beyond T81-24's eight).
- **Mechanism:** "Charge 500 dinar" yields no amount (`[]`), so the figure is invisible to amount filters. Distinct from T81-24 (dollars, euros, pounds, rupees, yen, taka, francs, kronor — the singulars dollar/euro/pound/rupee/yen/taka/franc/krona were re-probed, also unread, but are T81-24's class and are not filed here), T80-23 (trailing symbols) and T59-9 (trailing codes).
- **Verification (node, real `vault.ts` via `amountsIn`):** all 20 → `[]`; control "Charge $500" → `[500]`.
- **Fix hint:** add the twenty currency words (and the singulars of T81-24's eight) to the trailing-word list in `amountsIn`.
- **Sibling:** T81-24, T80-23, T59-9.

### T82-25 — [ML] `partiesOf` records no party for digit-leading names, records a spurious extra party for parenthetical names, and records no party for fifteen "by:" labels — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:60-66` (`partiesOf` — the suffix regex and the from-label capture both require a leading `[A-Z]`; the from-label list has no `signed/prepared/issued/written/sent/approved/authorised/submitted/presented/delivered/paid by`, `payable to`, `attn`, `attention` or `care of`).
- **Mechanism, three shapes:** (a) "From: 3M Ltd" and "From: 8x8 Inc" record no party at all, and "From: 7-Eleven Inc" records the mangled "Eleven Inc" (the "7-" is dropped); (b) "From: Acme Ltd (UK)" records `["Acme Ltd", "Acme Ltd (UK)"]` and "From: Acme Ltd (trading as Acme Supplies)" records both forms too — the parenthetical tail matches as a second, spurious party; (c) "Signed by: John Smith", "Prepared by: Jane Smith", "Issued by: John Smith", "Written by: John Smith", "Sent by: John Smith", "Approved by: Jane Smith", "Authorised by: John Smith", "Submitted by: Jane Smith", "Presented by: John Smith", "Delivered by: John Smith", "Paid by: John Smith", "Payable to: John Smith", "Attn: John Smith", "Attention: John Smith" and "Care of: John Smith" all record no party. Distinct from T76-18 (undotted suffixes), T79-25 (dotted suffixes truncated), T80-11 (`&` names, titled/initialled names) and T81-25 (The/Our-prefixed names dropped) — none of these shapes in any of them.
- **Verification (node, real `ontology.ts` via `factsOf`):** as above (3M/8x8 → `[]`, 7-Eleven → `["Eleven Inc"]`, parentheticals → two parties, 15 by-labels → `[]`); controls "From: Acme Ltd" → `["Acme Ltd"]`, "From: John Smith" → `["John Smith"]`, "Received from: John Smith" → `["John Smith"]` (works via "from" — not filed).
- **Fix hint:** allow a leading digit in the company-name patterns, strip parenthetical tails before the suffix match, and add the fifteen by-labels to the from-label list.
- **Sibling:** T81-25, T80-11, T79-25, T76-18.

## Checked and dropped (with the re-verification that killed them)

- **"finished → completed" SAME reverse — dropped, works** (`retrieve` `absent=[]` via `SAME.finish = ['end','complet']`); "purchased" control also works.
- **"Balance outstanding" totalOf — dropped, T76-12's** (its "Balance to pay/charged/billed/owed/outstanding" family); "Total outstanding", "Total owed" and "Total incl. VAT" likewise T76-12's; "Amount outstanding" is T77-5's. T81-12's claim that "Balance outstanding" is already in the `TOTAL_LABELS` list does not hold in code (the list at `ontology.ts:39` has no outstanding form) — but it is already on record via T76-12, so it is not filed here.
- **"Air Waybill No." ontology idsOf — dropped, T75-11's** ("waybill" filed there); "Loan/Lease/Agreement/Employee/Bill of Lading No." are T76-17's, "Batch/Lot No." are T77-8's — all re-probed, still open, not re-filed.
- **"Bill of Lading No." Vault idsOf — dropped, T76-11's.**
- **"head on/drive on/sail on to page 5" docAsk — dropped, T81-9's** ("head"/"drive"/"sail" filed there; all three return `null`, still open).
- **"in." / "al." ABBR — dropped, do not split** (lowercase follows; T79's drop stands); "Art.", "Hon.", "Rev." (T73-3), "Cmdr.", "Gov.", "Sen.", "Rep.", "Atty." (T74-3), "Bro.", "Div." (T75-6), "para.", "ref." (T76-38), "tel." (T78-18) all re-probed, still open, not re-filed.
- **"since last Monday" / "from last Friday" / "from this Monday" / "from this Tuesday" whenSaid — dropped, T62-2's** (last/this + weekday has no span); "invoices from the 15th" and "the day before"/"yesterday morning" remain ambiguous, not filed (T77/T80 drops stand).
- **"are you free" aboutMe — dropped, T77-16's** ("do you cost money" is the same question in other words, not filed); "what are you doing/thinking" match via the in-code "what are you" branch (controls).
- **"what is the fee / back pay" asksFor, "Total amount due" / "Net total" totalOf, "Total: $500" amountsIn, "every invoice" FILLER, "Chapter 3" chapters, "chapter 21 / page 21 / chapter two" partOf, "go to page 5" / "in summary" docAsk, "PO No." idsOf, "Invoice No." Vault idsOf, "total sales by region" / "total amount for North" book-ask, "compare December invoices/charges" — all controls, work as expected.**
- **Singulars of T81-24's eight currency words (dollar/euro/pound/rupee/yen/taka/franc/krona) in Vault amountsIn — dropped, T81-24's class** (also unread, but the same finding).
- **"4 March 2026" datesIn, "04/03/26" (T58-3), "2026-3-4" (T77-21), "Total payable" (T62-6), "refunds" compare (T79-17), "purchase orders" askOf (T77-17), "leases" askOf (T68-21), "orders" book-ask (T72-10), "due date" asksFor (T66-3), "prevent/forbid" NEG (T76-27), "cancelled/issued/settled/accepted" STAMPS (T75-16/T76-26/T78-23), "Receipt No." Vault idsOf (T76-11), "main takeaway" (T79-10) / "key takeaways" (T81-9) docAsk, "no longer watermark these" NEG (works via "no") — all re-probed, still open, not re-filed.**
- **Currency codes — not re-filed, exhausted per T79** (supranational/metal codes deliberately dropped); see the open item below for the one unfiled member of the family.

## Open item carried forward

- **Vault `MONEY` eats trailing currency codes (carry-forward, NOT filed — cap reached).** `parseQuery('amount>500USD')` (and EUR/GBP/INR/JPY/AUD/CHF) returns `{"words":[],"phrases":[],"cats":[]}` — the whole query is swallowed, no `min` is set — because the `MONEY` regex at `src/library/vault.ts:25` allows only an optional trailing `k`. Plain words fare little better: `parseQuery('invoices over 500 USD')` sets `min: 500` but leaves `"usd"` as a required search word. Same family as T79-4 (trailing symbols in `MONEY`); T75-5 filed leading codes in `MONEY`. Verified in node this run (`/tmp/t82/runT82.mjs` §Z); needs a finder to file it next round.
