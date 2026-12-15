# T65 top-up — PDFBrick 1.1 round-3 bug hunt

- **Pin:** dev-1.1 @ `26b671a4e6aef31578a428f130ca049a0b50cbf1` (verified `git rev-parse HEAD` before starting). Read-only; nothing pushed, fixed, or filed.
- **Date:** 2026-12-09
- **Method:** re-read all landed tables in `hunters8/` (h1–h9, t1-topup.md through t64-topup.md, gate-round3.md) — t64 in full, all finding headers of the rest plus their dropped sections; re-read `src/agent/calc.ts`, `src/agent/ontology.ts`, `src/agent/compare.ts`, `src/agent/when.ts`, `src/agent/evidence.ts`, `src/agent/book-ask.ts`, `src/agent/here.ts`, `src/agent/chat.ts` (respond routing, time/date branch, find-in-file, tools search), `src/agent/find.ts` (`intent`), `src/agent/words.ts`, `src/agent/understand.ts`, `src/library/sort.ts`, `src/library/vault.ts`, `src/draw/mermaid.ts` end to end. Verified all twenty-nine findings in node against verbatim copies of the app code run through Node 24's type stripping (`/tmp/t65/agent/*.ts`, `/tmp/t65/library/*.ts`, `/tmp/t65/draw/*.ts`; `office/formula`, `office/book-calc`, `office/sheet-io`, `office/delimited`, `office/sheet-table`, `database/model` stubbed; `book-ask.ts` copied with `askGrid` exported, no app logic touched; `/tmp/t65/run1.mjs`, `/tmp/t65/run1b.mjs`, `/tmp/t65/run1c.mjs`, `/tmp/t65/run2.mjs`, `/tmp/t65/run3.mjs`). The sheet findings (T65-15–T65-19) were verified end to end through the real `gridOf` + `askGrid` with a hand-built fake `Calc` (real formulas, real gates; the fake only evaluates SUM/SUMIFS/COUNTIFS/AVERAGEIFS/MAXIFS/MINIFS/MEDIAN/ROWS). No live runs (no node_modules in the clone, no Windows box); the formula engine itself was not run, so CONVERT/arithmetic *values* are stated as the arithmetic of the verified formula string, not as engine output.
- **Count: 29 new — 0 C, 0 H, 4 ML, 25 L.** Running total on record: 2,703 (per T64) + 29 (T65) = **2,732**.
- **No High or above found.**

## Findings

### T65-1 — [L] "15 percent of 4820" gets no answer — the `% of` branch needs a literal `%` — VERIFIED IN NODE — OVERTURNS T64's DROP

- **Files:** `src/agent/calc.ts:29` (`% of` branch — `/^([\d.,]+)\s*%\s*of\s+(-?[\d.,]+)$/`); `:31-33` (arithmetic branch — the fallback, which rejects the words).
- **Mechanism:** the percent-of branch matches only a literal `%` sign. "15 percent of 4820" (and "15 per cent of 4820") fails it, and the arithmetic fallback's character class admits no letters, so `formulaOf` returns null and the message falls through to a file search.
- **Verification** (verbatim `formulaOf`): `15 percent of 4820` → `null`; `15 per cent of 4820` → `null`. Controls: `15% of 4820` → `=15%*4820`; `15% of 4,820` → `=15%*4820`.
- **Consequence (checked in code):** the docstring's own example shape ("15% of 4,820") has no answer when the percent is spelled out — the commonest way to say it in a sentence.
- **Overturn:** T64 checked this, verified it, and dropped it as "not cleanly separable" from H3-1/H3-9 (dashboard decimal-comma figures) and T60-7 (`counts()` reading "50 percent"). It is separable: this is a *word* gap in one branch of `formulaOf` in the chat calculator — a different function, file and surface from both. A fix for H3-1/H3-9 (dashboard `toNum`) or for T60-7 (the contradiction check's `counts()`) would not touch this branch. Recorded here as its own item.
- **Distinct from T60-7** (the *contradiction check* reading "50 percent" while this branch does not) and **from H3-1/H3-9** (decimal-comma *figures* on the dashboard): this is the word "percent" in the chat calculator's percent branch.

### T65-2 — [L] "12,5 + 3" gets no answer — the arithmetic branch admits no decimal comma — VERIFIED IN NODE — OVERTURNS T64's DROP

- **Files:** `src/agent/calc.ts:31-33` (arithmetic branch — the thousands-comma strip `(\d),(?=\d{3}\b)` leaves a decimal comma in place, and the character class `/^[\d\s+\-*/^().%]*$/` then rejects the string).
- **Mechanism:** "12,5" is a decimal comma, not a thousands separator: the strip rule only removes a comma followed by exactly three digits, so the comma survives and the whole expression fails the character test. `formulaOf` returns null.
- **Verification** (verbatim `formulaOf`): `12,5 + 3` → `null`; `12,5 + 3,5` → `null`. Controls: `12.5 + 3` → `=12.5+3`; `12,500 + 3` → `=12500+3`.
- **Consequence (checked in code):** a sum written the Continental way — the way a German, French, Spanish or Italian user writes 12.5 — has no answer in the chat calculator, while the thousands form works.
- **Overturn:** T64 checked this, verified it, and dropped it as a sibling of H3-1/H3-9. It is separable: those are the dashboard's `toNum` readers; this is the chat calculator's arithmetic branch, a different function with a different gate (a character class, not a number parser). A fix for either dashboard reader would leave this returning null. Recorded here as its own item.
- **Distinct from T65-3** (same comma, different branches, *wrong* answer rather than none) and **from H3-1/H3-9** (dashboard figures, not the chat calculator).

### T65-3 — [ML] A decimal comma in a conversion or a percent is read as a thousands separator — "convert 12,5 km to miles" converts 125 km — VERIFIED IN NODE

- **Files:** `src/agent/calc.ts:24-27` (convert branch — `r[1].replace(/,/g, '')`); `:29` (`% of` branch — both figures `.replace(/,/g, '')`).
- **Mechanism:** both branches admit `[\d.,]+` and then strip *every* comma unconditionally. "12,5" (twelve and a half) becomes "125"; "15,5%" becomes "155%". The thousands form and the decimal-comma form are indistinguishable after the strip, and the decimal one is silently read as the thousands one.
- **Verification** (verbatim `formulaOf`): `convert 12,5 km to miles` → `=CONVERT(125,"km","mi")`; `convert 1,5 km to miles` → `=CONVERT(15,"km","mi")`; `15,5% of 4820` → `=155%*4820`. Controls: `convert 12.5 km to miles` → `=CONVERT(12.5,"km","mi")`; `convert 1,250 km to miles` → `=CONVERT(1250,"km","mi")`. (The engine itself was not run — no node_modules — so the 10× factor is the arithmetic of the verified formula string.)
- **Consequence (checked in code):** a conversion or a percent written the Continental way is answered with a number ten times too big, with nothing saying the comma was read as a separator — a wrong answer, not a miss.
- **Distinct from T65-2** (the *arithmetic* branch returns null for the same comma — a different branch, a different outcome) and **from H3-1/H3-9** (dashboard `toNum`, not the chat calculator's comma strip).

### T65-4 — [L] Two dates joined by "-" are computed as arithmetic — "2026-03-04 - 2026-03-05" is answered as −15 — VERIFIED IN NODE

- **Files:** `src/agent/calc.ts:23` (date/phone guard — anchored `^(...)$`, matches one date only); `:31-33` (arithmetic branch — `-` and `/` are operators).
- **Mechanism:** the guard that keeps a date from being read as a subtraction matches a *single* date. Two dates joined by " - " do not match it, and the arithmetic branch accepts the string (digits, `-`, `/` only), so `formulaOf` returns it as a formula. As arithmetic, 2026−3−4−2026−3−5 = −15.
- **Verification** (verbatim `formulaOf`): `2026-03-04 - 2026-03-05` → `=2026-03-04-2026-03-05`; `03/04/2026 - 03/05/2026` → `=03/04/2026-03/05/2026`. Controls: `2026-03-04` → `null`; `03/04/2026` → `null` (the guard works for one date). (Engine not run — the −15 is the arithmetic of the verified formula string.)
- **Consequence (checked in code):** a question about a date range is answered as a sum of −15 (or a tiny fraction for the slashed form) instead of being searched or refused.
- **Distinct from T65-2** (a decimal comma in the same branch): here every character is one the branch is *meant* to accept — the failure is the guard's single-date anchor, not the character class.

### T65-5 — [L] "How many km is 5 miles" gets no answer — the converter knows no "how many … is" phrasing — VERIFIED IN NODE

- **Files:** `src/agent/calc.ts:24-25` (convert branches — `^convert\s+…` or `^(-?[\d.,]+)\s*([a-z/° ]+?)\s+(?:to|into|in)\s+…`); `:22` (prefix strip — "what is", "how much is", but not "how many").
- **Mechanism:** the converter is reached only from "convert …" or from a bare "5 miles to km". "How many km is 5 miles" (and "how many miles in 5 km", "how many kg is 5 lb") starts with "how many", which the prefix strip does not remove and neither convert regex accepts; the arithmetic fallback rejects the letters. `formulaOf` returns null and the message is searched in the files.
- **Verification** (verbatim `formulaOf`): `how many km is 5 miles` → `null`; `how many miles in 5 km` → `null`; `how many kg is 5 lb` → `null`. Control: `convert 5 miles to km` → `=CONVERT(5,"mi","km")`.
- **Consequence (checked in code):** the most natural way to ask for a conversion in a question ("how many X is Y") has no answer, while the imperative form works.
- **Distinct from T64-13** (unit *vocabulary* — stone/pint/quart/acre/hectare — in the same function): here both units are ones the table knows; the failure is the *phrasing*, not the words.

### T65-6 — [L] A trailing currency *code* voids the whole question — "invoices from Acme over 500 INR" returns null, "over 500 USD" works — VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:201` (`restOf`, trailing filter — `/^(ltd|limited|inc|corp|llc|llp|gmbh|plc|co|group|pvt|usd|cad|eur|gbp|bdt|dollars?|euros?|taka)$/`).
- **Mechanism:** the threshold regex itself reads "500 INR" fine (`over: 500`), but `restOf` then leaves the code word behind: the filter list has five codes (USD, CAD, EUR, GBP, BDT) plus dollars/euros/taka, and not INR, JPY, AUD, CHF, CNY, KRW or NZD. Any leftover word voids `askOf`, so the question returns null.
- **Verification** (verbatim `askOf` + `restOf`, now = Dec 8, 2026): `invoices from Acme over 500 INR` → `null` (`restOf: ["inr"]`); JPY, AUD, CHF, CNY, KRW, NZD → all `null` with the code as the leftover word. Controls: `over 500 USD` / EUR / GBP / CAD / BDT → `{kind: "invoice", party: "Acme Supplies", over: 500}`.
- **Consequence (checked in code):** a threshold in rupees, yen, Australian dollars, Swiss francs, yuan, won or NZ dollars voids the question entirely, while the same threshold in dollars, euros, pounds, Canadian dollars or taka is answered.
- **Distinct from T60-5** (the *threshold regex* not reading ¥/A$/CA$/JPY — a different regex: there the threshold itself is never set, and "over USD 500" is answered as a plain list; here the threshold *is* set and `restOf` kills the question anyway, so a fix for T60-5 would leave every one of these returning null) **and from T61-14** ("over 500 rupees" — the currency *word*, not the code).

### T65-7 — [L] A three-party "between … and …" clause merges the last two parties and loses the third — VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:62` (`partiesOf`, between regex — first group `([A-Z][^,;()\n]{1,60}?)` cannot cross a comma; second group `([A-Z][^,;()\n.]{1,60})` is greedy and swallows "and").
- **Mechanism, two shapes of one regex:** (a) "between Acme and Beta and Gamma" (no suffixes): the first group takes "Acme", the greedy second takes "Beta and Gamma" as one party — Gamma never appears as its own party. (b) "between Acme, Beta and Gamma": the first group cannot cross the comma, so the regex matches nothing at all and the clause yields no parties. With suffixed names the suffix regex rescues the real parties, but the phantom survives alongside them ("Beta Corp and Gamma Inc" is listed as a fourth party).
- **Verification** (verbatim `factsOf`, distinct paths per doc — see method note on the `factsOf` cache): `between Acme and Beta and Gamma` → `["Acme", "Beta and Gamma"]`; `between Acme, Beta and Gamma` → `[]`; `between Acme Ltd and Beta Corp and Gamma Inc` → `["Acme Ltd", "Beta Corp", "Gamma Inc", "Beta Corp and Gamma Inc"]`. Controls: `between Acme and Beta` → `["Acme", "Beta"]`; `between Acme Ltd (the Supplier) and Beta Corp` → `["Acme Ltd", "Beta Corp"]`.
- **Consequence (checked in code):** a contract between three parties is never linked to the third party's other files (`linked()` keys on `parties`), and "contracts with Gamma" misses it; the phantom merged name can also link files that share nothing but the same three parties in the same order.
- **Distinct from T63-8** (a *lowercase* "between … and …" clause — the first letter must be capital): here the case is right and the failure is the *count* of parties, a different gate in the same regex.

### T65-8 — [L] Ask has no kind for credit notes, debit notes or delivery notes — "all credit notes" returns null — VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:27-30` (`KIND_WORDS` — invoice, receipt, quote, contract, cv, statement, report, form, letter; no credit/debit/delivery note).
- **Mechanism:** `askOf` finds no kind and no party, so it returns null before any file is looked at. `kindOf` has no signals for these documents either, so even a file that says "Credit Note" is kind `other`.
- **Verification** (verbatim `askOf`): `all credit notes` → `null`; `all delivery notes` → `null`; `all debit notes` → `null`. Control: `all invoices` → `{kind: "invoice", …}`.
- **Consequence (checked in code):** the three most ordinary commercial documents after invoices cannot be listed or summed by kind at all.
- **Distinct from T60-11** (expenses, payments, costs, purchases, purchase orders — a different set of kinds in the same list) **and from T62-19** (slides/spreadsheets — file *types*, not document kinds): a fix scoped to either named set would leave these three unaskable.

### T65-9 — [L] Your Files truncates a sender at a lowercase middle word — "from: Acme supplies Ltd" has sender "Acme" — VERIFIED IN NODE

- **Files:** `src/library/sort.ts:134` (`from` regex — every word must start `[A-Z]`); `:135` (`head` fallback — same rule, plus `&|of|and`).
- **Mechanism:** both sender regexes require each word of the name to begin with a capital letter. "supplies" is lowercase, so the chain stops after "Acme" — in the labelled regex and in the head fallback alike.
- **Verification** (verbatim `factsOf`): `from: Acme supplies Ltd` → `{party: "Acme"}`; head `Acme supplies Ltd` → `{party: "Acme"}`. Controls: `from: Acme Supplies Ltd` → `{party: "Acme Supplies Ltd"}`; head `Acme Supplies Ltd` → same.
- **Consequence (checked in code):** a sender whose name is written with a lowercase word is filed under its first word only, so the Vault's sender filter and Ask's party match (which compare full names) miss it.
- **Distinct from T62-10** (the *Ask* side's suffixed-name regex truncating at a lowercase middle word — a different regex in `ontology.ts`) **and from T63-10** (`&`/`and` truncation in the same `from` regex — a different trigger word): a fix for either would leave this truncating.

### T65-10 — [L] Your Files never parses a Polish month name for eleven months of the year — VERIFIED IN NODE

- **Files:** `src/library/sort.ts:92` (`readDate`, `MONTHS` — no Polish: no `stycznia|lutego|kwietnia|maja|czerwca|lipca|sierpnia|września|października|listopada|grudnia`); `:99-101` (month-word class `[A-Za-zéû]` — `ś` and `ź` cannot even be read).
- **Mechanism:** as T64-4/T64-5. Only March works, by accident of its 3-letter prefix (`marca`→`mar`); the other eleven have no matching prefix in the map, and `września`/`października` never reach the map at all — `ś`/`ź` are not in the month-word class.
- **Verification** (verbatim `readDate`, genitive forms as dates are written): `15 stycznia 2026`, `15 lutego 2026`, `15 kwietnia 2026`, `15 maja 2026`, `15 czerwca 2026`, `15 lipca 2026`, `15 sierpnia 2026`, `15 września 2026`, `15 października 2026`, `15 listopada 2026`, `15 grudnia 2026` → all `undefined`; control `15 marca 2026` → `2026-03-15`.
- **Consequence (checked in code):** a Polish invoice dated in any month but March has no date on the Your Files surface — no date shown, no Vault `after:`/`before:` match — while a March one works.
- **Distinct from T57-1/T63-19/T64-4/T64-5** (German, Italian, Portuguese, Dutch in the same map): Polish is its own language class, and a fix scoped to any of the named languages would leave all eleven of these unread.

### T65-11 — [L] "Total words: 1,234" becomes a false total in Your Files — the count-noun guard lists seven nouns and not "words" — VERIFIED IN NODE

- **Files:** `src/library/sort.ts:125` (`totalRe` guard — `(?!…(?:pages?|items?|hours?|qty|quantity|units?|articles?|heures?|páginas?|artículos?|horas?)\b)`).
- **Mechanism:** the guard that stops "Total pages: 5" from becoming a total lists seven count nouns. "words", "files", "characters" and "entries" are not among them, so `totalRe` matches "Total words: 1,234" and `factsOf` records amount 1234 with no currency — and the largest-amount fallback then never runs.
- **Verification** (verbatim `factsOf`): `Total words: 1,234` → `{amount: 1234}`; `Total files: 12` → `{amount: 12}`; `Total characters: 500` → `{amount: 500}`; `Total entries: 9` → `{amount: 9}`. Controls: `Total pages: 5` → `{}`; `Total items: 12` → `{}`; `Total hours: 40` → `{}`.
- **Consequence (checked in code):** a translation quote or manuscript that states its word count files as a $1,234 total (and exports as one), while its real money total — written as "Amount: $123.40", which is not a total label — is never read.
- **Distinct from T61-8** (a *total* with a long parenthetical note, in Ask's `totalOf` — a different function and a different guard): this is Your Files' count-noun list, and the victim is a count that is not a total at all.

### T65-12 — [L] Your Files sorts .xls, .ppt, .odp, .key and .ods as "other" while Ask kinds them slides/spreadsheet — VERIFIED IN NODE

- **Files:** `src/library/sort.ts:31-33` (`BY_TYPE` — `pptx`, `xlsx|xlsm|csv|tsv`, but no `xls`, `ppt`, `odp`, `key`, `ods`); contrast `src/agent/ontology.ts:kindOf` — `/^(pptx?|odp|key)$/` → slides, `/^(xlsx?|xlsm|ods|csv|tsv)$/` → spreadsheet.
- **Mechanism:** `classify` falls through `BY_TYPE` to the word rules, and a deck or sheet with no rule words scores nothing, so it lands in `other`.
- **Verification** (verbatim `classify`, text "Quarterly review deck with figures"): `deck.ppt` → `other`; `deck.odp` → `other`; `deck.key` → `other`; `data.xls` → `other`; `data.ods` → `other`. Controls: `deck.pptx` → `slides`; `data.xlsx` → `sheet`; `data.csv` → `sheet`.
- **Consequence (checked in code):** the two surfaces disagree about the same file's kind — "all spreadsheets" lists the .ods in Ask while Your Files files it under Other — and the Vault's `sheet`/`slides` categories miss it too.
- **Distinct from T62-19** (Ask *asking* for slides/spreadsheets — the question side, `KIND_WORDS`): this is the *sorting* side, `BY_TYPE`, and the five extensions Ask already recognises.

### T65-13 — [ML] Compare completes a missing kind only for half the kinds Ask knows — "compare December contracts with November" compares contracts against everything — VERIFIED IN NODE

- **Files:** `src/agent/compare.ts:11` (`KIND` — invoices, bills, receipts, quotes, quotations, statements, expenses, spending, costs, purchases, payments; no contracts, reports, letters, forms, cv, slides, spreadsheets); `:23-26` (`rowsOf` fallback — `{sum: true, span}` with no kind, so `filterBy` takes every file with a total).
- **Mechanism:** when one side omits the kind, `sidesOf` appends the kind found on the other side — but only if the kind is in its own `KIND` list. "contracts" is not, so the right side stays bare "November", `askOf` returns null for it, and the fallback returns every November file with a total, contracts or not.
- **Verification** (verbatim `compare`, now = Dec 8, 2026; December contract $1,000, November contract $500, November invoice $9,000): `compare December contracts with November` → left `1000`, right `9500` (November contracts alone = 500). Control: `compare December invoices with November` → left `2000`, right `9000` (November invoices alone = 9000).
- **Consequence (checked in code):** the comparison is silently between unlike sets — December contracts against all November files — and the difference it reports is wrong by the November invoices' $9,000, with no note.
- **Distinct from T63-13** ("the November *ones*" — the word "ones" voiding the comparison, returning null): here the question is well-formed and the comparison is *answered*, wrongly, because the kind list is short.

### T65-14 — [L] "How do December invoices compare to November" gets no answer — `sidesOf` knows no "how do … compare" form — VERIFIED IN NODE

- **Files:** `src/agent/compare.ts:14-15` (`sidesOf` — `^(please )?compare … with|to|and|vs|versus|against …` or a bare `… vs …`; no "how do … compare" alternative).
- **Mechanism:** the question starts with "how", so neither regex matches and `compare` returns null; the message falls through to a file search.
- **Verification** (verbatim `sidesOf`): `how do December invoices compare to November invoices` → `null`; `how do December invoices compare with November invoices` → `null`. Controls: `compare December invoices with November invoices` → `["December invoices", "November invoices"]`; `what's the difference between December invoices and November invoices` → same pair.
- **Consequence (checked in code):** the question form a person most naturally uses for a comparison ("how do X compare to Y") has no answer, while the imperative and "difference between" forms work.
- **Distinct from T65-13** (the *kind completion* inside `sidesOf`): this is the *entry* regexes of the same function — a question that never reaches the kind logic at all.

### T65-15 — [L] A sheet with a single column never gets a grid — "total amount" on a one-column sheet has no rule answer — VERIFIED IN NODE

- **Files:** `src/agent/book-ask.ts:53-54` (`gridOf` heading detection — `at.length >= 2`, "headings: two or more cells of words in a row").
- **Mechanism:** a heading row with one filled cell can never be a heading row by this test, so `gridOf` returns null and `askGrid` is never tried — even though the single column ("Amount", then numbers) is a complete table.
- **Verification** (verbatim `gridOf`, fake `Calc` over real sheet data): single-column sheet (`Amount` / 100 / 200 / 300) → `null`. Control: two-column sheet (`Item` / `Amount` …) → grid, and `total amount` on it → `600`.
- **Consequence (checked in code):** a one-column list of amounts — a common shape for a CSV export — cannot be totalled, averaged or counted by the sheet rules at all.
- **Distinct from T60-13** (a heading row holding *year numbers* never gets a grid — the cells are numbers, not words): here the heading is a word and the failure is the *count* of columns, a different gate in the same function.

### T65-16 — [ML] A one-letter value is never a filter — "total sales for grade A" answers with the total of everything; "for grade B" gets no answer — VERIFIED IN NODE, END TO END

- **Files:** `src/agent/book-ask.ts:159` (values loop — `if (v.length < 2 || v.length > 80 …) continue`); `:175-186` (`picked` — the only place a value becomes a filter).
- **Mechanism:** cell values shorter than two characters are skipped before they can be picked, so a Grade column of "A"/"B" never filters anything. The two letters then fail differently: "a" is in `ASKING`, so the rest check passes and the question is answered unfiltered; "b" is not, so the rest check fails and the question returns null.
- **Verification** (verbatim `gridOf` + `askGrid`, fake `Calc`; Region/Grade/Date/Sales, Sales 1000/2000/3000/4000): `total sales for grade A` → `{title: "Total Sales", value: "10,000", formula: "=SUM(Sales!D2:D5)"}` (true A total = 5000); `total sales for grade B` → `null` (true B total = 5000). Control: `total sales for north` → `{value: "4,000", formula: "=SUMIFS(Sales!D2:D5,Sales!A2:A5,\"North\")"}`.
- **Consequence (checked in code):** the worse shape is the "A" one — a total twice the right size, presented as the answer to a filtered question, with no note that the filter was dropped.
- **Distinct from T64-8/T64-9** (the *sets* gate and the *one-grouping* shape — both about values that *were* picked): here the value is never picked at all, and the failure is a length guard in the values loop.

### T65-17 — [L] "Total sales by date" gets no answer — grouping by the date column itself has no period — VERIFIED IN NODE

- **Files:** `src/agent/book-ask.ts:243-246` (`groupBy` — `if (!every && groupBy.kind === 'date') return null`).
- **Mechanism:** "by date" names the Date column, which resolves as the group, but `every` is only set when the question says "month" or "year". With no period word, the guard returns null rather than grouping by day.
- **Verification** (verbatim `askGrid`, fake `Calc`): `total sales by date` → `null`. Controls: `total sales by month` → rows `2026-03: 7,000`, `2026-04: 3,000`; `total sales by region` → rows per region.
- **Consequence (checked in code):** the plainest date grouping a person asks for — one total per day — has no answer, while the month and year groupings work.
- **Distinct from T63-21** (grouping by *quarter* or *week* — the `every` mechanism knowing only month/year): here there is no period word at all, so a fix adding quarter/week to `every` would leave this failing; it needs a day-level default, not a wider vocabulary.

### T65-18 — [L] "Total sales by region per month" answers by region only — "per" is not a second-grouping joiner the `by` regex stops at — VERIFIED IN NODE, END TO END

- **Files:** `src/agent/book-ask.ts:126` (`by` regex — the lookahead stops at `for|in|where|over|under|above|below|with|from|when|and`, but not `per`); `:243-246` (`groupBy` — exactly one grouping is ever used).
- **Mechanism:** "per" is not in the lookahead list, so the capture swallows "region per month" whole; `named()` resolves it to the Region column alone, the phrase is removed from `left`, and the month grouping is never seen — unlike the "and" form, where the second grouping at least survives into `left`.
- **Verification** (verbatim `askGrid`, fake `Calc`): `total sales by region per month` → `{title: "Total Sales by Region", rows: [["East", "4,000"], ["North", "4,000"], ["South", "2,000"]]}` — byte-identical to `total sales by region`. Control: `total sales by month` → per-month rows.
- **Consequence (checked in code):** a question asking for sales by region *and* month is answered as if month had never been said, with no note.
- **Distinct from T64-9** (the *two-way* grouping with "and" — one way round null, the other silently dropping a grouping): here the trigger is "per", the mechanism is the lookahead list rather than the one-grouping shape, and a fix for T64-9's "and" handling would leave this failing.

### T65-19 — [L] A sheet question with an M threshold gets no answer — "total sales over $5M" returns null — VERIFIED IN NODE

- **Files:** `src/agent/book-ask.ts:142` (`num` — `[$€£৳₹]?\s?(-?[\d][\d,]*(?:\.\d+)?)\s?(k\b|%)?`, no `M`); `:148-152` (limits regexes — the leftover "5m" trips the rest check).
- **Mechanism:** "5M" matches neither the `k` suffix nor the trailing-whitespace lookahead, so no limit is consumed; "5m" is left in the question, is not in `ASKING`, and voids `askGrid`.
- **Verification** (verbatim `askGrid`, fake `Calc`): `total sales over $5M` → `null`; `total sales between $5M and $10M` → `null`. Controls: `total sales over $5k` → answered ("No rows" — the sheet's largest sale is $4,000); `total sales over 500` → `10,000`.
- **Consequence (checked in code):** a million-scale threshold voids a sheet question that the same threshold in thousands answers.
- **Distinct from T63-7** (Ask's over/under regex — a different regex in `ontology.ts`) **and from T64-1** (the Vault's `MONEY` — a different regex in `vault.ts`): this is the third reader with the same suffix gap, and a fix scoped to either named regex would leave sheets failing.

### T65-20 — [L] The Vault's filler list has no command verbs — "please show me the invoices" searches for the word "please" — VERIFIED IN NODE

- **Files:** `src/library/vault.ts:25` (`FILLER` — `every, all, my, the, a, an, find, show, me, with, that, which, containing, contains, has, have, of, and, files, documents, docs, to, …` — no `please|list|get|give|search|open`).
- **Mechanism:** the plain-words loop pushes every word that is not a category, a tag word, a filter word or in `FILLER`. "please", "list", "get", "give", "search" and "open" are none of those, so they become required search words; `matches()` then requires them in the file's name, party or text.
- **Verification** (verbatim `parseQuery`): `please show me the invoices` → `{words: ["please"], cats: ["invoice"]}`; `list the invoices` → `{words: ["list"]}`; `get me the invoices` → `{words: ["get"]}`; `search for invoices` → `{words: ["search", "for"]}`; `give me the invoices` → `{words: ["give"]}`; `open the invoices` → `{words: ["open"]}`. Controls: `show me the invoices` → `{words: []}`; `find the invoices` → `{words: []}`.
- **Consequence (checked in code):** a politely or plainly phrased Vault search narrows to files that happen to contain the command word — most invoices do not say "please" or "list" — instead of listing the invoices.
- **Distinct from T63-4** (Ask's *kind-alone* stop list missing question words — a different list in `ontology.ts`, and the outcome there is null, not a narrowed word search).

### T65-21 — [L] The Vault has no "due today" or "due tomorrow" — both become word searches with no due filter — VERIFIED IN NODE

- **Files:** `src/library/vault.ts:72` (due branch — `(!next || /^(soon|next)$/i.test(next))`, only "soon" and "next" are accepted).
- **Mechanism:** "today", "tomorrow" and "yesterday" are not "soon" or "next", so the branch does not fire; "due" and the day word both fall through to the word list.
- **Verification** (verbatim `parseQuery`): `invoices due today` → `{words: ["due", "today"]}` (no `due`); `invoices due tomorrow` → `{words: ["due", "tomorrow"]}`; `invoices due yesterday` → `{words: ["due", "yesterday"]}`. Control: `invoices due soon` → `{words: [], due: "soon"}`.
- **Consequence (checked in code):** a search for what is due today matches only files whose text says both "due" and "today", with no due-date filter at all — the 30-day "soon" window is the only due filter, and it is not what was asked.
- **Distinct from T63-17** ("due in N days" / "due this week" — a *count* and a *week*, handled nowhere): here the words are *days* ("today"/"tomorrow"/"yesterday"), and the failure is the `soon|next` list in the due branch itself — a fix adding T63-17's two shapes would leave every one of these failing.

### T65-22 — [L] Italian, Portuguese and Dutch category words are missing on all three surfaces — "fatture" is a word search, a "Fattura" file is "other" — VERIFIED IN NODE

- **Files:** `src/library/vault.ts:17-24` (`CAT_WORDS` — English, French, Spanish only); `src/library/sort.ts:20-30` (`RULES` — English, French, Spanish, German); `src/agent/ontology.ts:27-30` (`KIND_WORDS` — English only).
- **Mechanism:** none of the three category vocabularies has Italian, Portuguese or Dutch words. "fatture"/"fatura"/"factuur" match no Vault category; a file saying "Fattura"/"Fatura"/"Factuur" matches no sorter rule; "all fatture" matches no Ask kind.
- **Verification** (verbatim `parseQuery`, `classify`, `askOf`): Vault `fatture` → `{words: ["fatture"], cats: []}`; `fatura` → same; `factuur` → same; `ricevute` → same; `contratto` → same. Sort `Fattura 123` / `Fatura 123` / `Factuur 123` / `Ricevuta 123` / `Contratto 123` → all `other`. Ask `all fatture` → `null`. Controls: Vault `facturas`/`factures` → `cats: ["invoice"]`; sort `Factura 123` → `invoice`, `Recibo 123` → `receipt`; Spanish `contrato` → Vault `cats: ["contract"]`.
- **Consequence (checked in code):** an Italian, Portuguese or Dutch invoice is unfindable by category on every surface — the Vault, Your Files and Ask all miss it, while a Spanish or French one is found on all three.
- **Distinct from T60-11/T62-19/T65-8** (missing *kinds* in Ask's `KIND_WORDS`): this is missing *languages* for kinds that exist, across three lists at once; and **from T57-1/T63-19/T64-4/T64-5/T65-10** (month names in `readDate`): this is the category vocabulary, not dates.

### T65-23 — [ML] A year range has no span — "invoices from 2025 to 2026" is answered as 2025 only; "between 2025 and 2026" as every year — VERIFIED IN NODE

- **Files:** `src/agent/when.ts:57` (year branch — `/\b(?:in|of|from|during|for)\s+((?:19|20)\d{2})\b`, one year, no range).
- **Mechanism, two shapes of one missing branch:** (a) "from 2025 to 2026": the branch matches "from 2025" and stops — `said` is "from 2025", so the span is 2025 alone and "to 2026" is left over. (b) "between 2025 and 2026": "between" is not in the preposition list, so there is no span at all and the question is answered unfiltered.
- **Verification** (verbatim `whenSaid` and `askOf`, now = Dec 8, 2026): `invoices from 2025 to 2026` → span 2025 only (`said: "from 2025"`); `askOf` on the same question returns the identical 2025-only span as `invoices from 2025` — the second year is gone before any file is filtered. `invoices between 2025 and 2026` → `whenSaid` `null`, `askOf` `null`. Control: `invoices from 2025` → span 2025.
- **Consequence (checked in code):** the first shape is worse than a miss — a two-year sum is computed over one year and presented as the answer, with nothing saying the second year was dropped; the second shape silently lists every invoice ever.
- **Distinct from T63-6** ("Since 2026" has no span — a *single* year with a missing preposition): here the question names *two* years, and the failure is the absence of a range shape, not a preposition.

### T65-24 — [L] A file dated only "March 4" (no year) has no date on any surface — VERIFIED IN NODE

- **Files:** `src/agent/when.ts:60-70` (`datesIn` — every branch requires a 4-digit year); `src/library/sort.ts:99-101` (`readDate` branches c/d — both require `(\d{4})`).
- **Mechanism:** month-first and day-first branches alike end in a year group. "March 4" and "4 March" match nothing in either reader, so the file has no date; `fromThen` then falls back to the file's modified date.
- **Verification** (verbatim `datesIn`, `readDate`, `factsOf`): `datesIn("Dated March 4")` → `[]`; `datesIn("Dated 4 March")` → `[]`; `readDate("Dated March 4")` → `undefined`; `readDate("Dated 4 March")` → `undefined`; `factsOf("Invoice\nDated March 4\nTotal: $100.00")` → `{amount: 100, currency: "$"}` (no `date`). Control: `datesIn("Dated March 4, 2026")` → `[1772582400000]`.
- **Consequence (checked in code):** a file dated by month and day only — common on letters and memos — is undatable on every surface, and a time question about it is answered from its modified date instead.
- **Distinct from T59-4** (month+*year* with no day — the missing piece there is the day) **and from T60-12** (a *due* date with no year — `dueOf`/`dueRe`, not the file-date readers): here the missing piece is the year and the victim is the file's own date.

### T65-25 — [L] The clock branch misses the possessive — "what's today's date?" is searched in the files — VERIFIED IN NODE

- **Files:** `src/agent/chat.ts:116` (time/date branch — `/^(what('s| is) the |whats the )?(time|date|day)( is it| today| now| is today)?\s*\??$|^what time is it\??$|^what day is (it|today)\??$/`).
- **Mechanism:** the branch's alternatives cover "what is the date", "what day is today" and "what time is it", but none covers "today's date" (the possessive after "what's"/"what is") or "what day is it today" (both "it" and "today"). Those fall through to a file search.
- **Verification** (verbatim regex): `what's today's date?` → `false`; `what is today's date?` → `false`; `what day is it today?` → `false`. Controls: `what time is it?` → `true`; `what day is today?` → `true`; `what is the date today?` → `true`; `what's the time?` → `true`; `what is the date?` → `true`.
- **Consequence (checked in code):** three of the commonest ways to ask the clock get "I couldn't find that in your files" instead of the date.
- **Distinct from T61-15** ("tomorrow" has no span in `whenSaid` — a *time span* for files): this is the *clock* branch in `respond`, not a file-time span.

### T65-26 — [L] A leading "please" or "can you" breaks every start-anchored matcher — "please go to chapter 2" is not a go — VERIFIED IN NODE

- **Files:** `src/agent/here.ts:76` (`docAsk` "go" — `/^(go|jump|take me|skip|turn|move|show me|open|bring me|navigate)\b/`); `src/agent/chat.ts:167` (find-in-file `look` — `^(?:find|search|look for|locate|where …|show me where)`); `src/agent/chat.ts:161` (tools search — `/^(find|show|open|where|which|search|look|get|use|i need|is there)/`); `src/agent/chat.ts:116` (time/date branch — `^(what…)`).
- **Mechanism:** `respond` never strips a leading politeness word before its anchored matchers. "please go to chapter 2", "can you go to chapter 2", "please find rent in this file", "please find the tools" and "please, what time is it?" all fail their branch's `^` anchor. The asymmetry is visible inside the same code: `toolsFor` *does* allow an optional `(please|hey|hi)` prefix, and `docAsk`'s *summary* half is unanchored, so "please summarize chapter 2" works while "please go to chapter 2" does not.
- **Verification** (verbatim `docAsk` import; verbatim regexes for the rest): `docAsk("please go to chapter 2")` → `null`; `docAsk("can you go to chapter 2")` → `null`; `docAsk("go to chapter 2")` → `{kind: "go"}`; `docAsk("please summarize chapter 2")` → `{kind: "summary"}`. `look` on "please find rent in this file" → `null`, on "find rent in this file" → match (group "rent"); "please search for rent in this file" → `null`. Tools-start on "please find the tools" → `false`, on "find the tools" → `true`. Time/date on "please, what time is it?" → `false`.
- **Consequence (checked in code):** the politest phrasings of four different requests all miss their branch and are answered as file searches (or not at all).
- **Distinct from T63-4** (Ask's kind-alone stop list missing question words — a *word list* in `askOf`): this is the *anchoring* of four matchers in `respond`/`docAsk`, and the fix is one strip, not a list.

### T65-27 — [L] "Previous chapter" skips one too many when the reader is exactly on a chapter's first page — VERIFIED IN NODE

- **Files:** `src/agent/here.ts:51-52` (previous-chapter branch — `if (m.page < current) k = i`, then `spanOf(list, k - 1)`).
- **Mechanism:** the branch takes the last chapter whose page is *strictly* before the current page, then steps one further back. When the current page *is* a chapter's first page, that chapter is excluded from `k`, so `k` is already the previous chapter and `k - 1` is the one before it. The sibling "this chapter" branch uses `<=` and gets it right.
- **Verification** (verbatim `partOf`, stub `Here` with chapters at pages 0/10/20, 30 pages): `go to the previous chapter` from page 20 (chapter 3's first page) → `{title: "Chapter 1", from: 0, to: 9}` (should be Chapter 2); from page 25 (mid-chapter 3) → `{title: "Chapter 2", from: 10, to: 19}` (correct). Control: `summarize this chapter` from page 20 → Chapter 3 (correct).
- **Consequence (checked in code):** going to chapter 3 and then asking for the previous chapter lands on chapter 1 — the exact sequence a reader follows.
- **Distinct from T64-11** (a *page list* in `partOf`): this is the chapter-navigation arithmetic, a different branch of the same function.

### T65-28 — [L] A Mermaid flowchart with an accessibility description is refused — "accDescr:" throws like "accTitle:" — VERIFIED IN NODE

- **Files:** `src/draw/mermaid.ts:71` (skip list — `subgraph|end|direction|classDef|class|style|linkStyle|click`, no `accTitle|accDescr`); `:106` (leftover-text check — throws "This line could not be read").
- **Mechanism:** an `accDescr:` line is not skipped, and `group()` reads "accDescr" as a node id, leaving ": …" unread — so the line throws, exactly as `accTitle:` does.
- **Verification** (verbatim `parseMermaid`): `graph TD\naccDescr: A flowchart of the process\nA --> B` → throws `This line could not be read: accDescr: A flowchart of the process`. Control: plain `graph TD\nA --> B` parses. (T61-17's `accTitle` case re-verified throwing the same way.)
- **Consequence (checked in code):** a flowchart carrying both Mermaid accessibility lines is refused entirely, although the description is metadata the importer does not need.
- **Distinct from T61-17** (`accTitle:` — the *title* directive): this is the sibling *description* directive, a different word in the same skip list; a fix adding only `accTitle` would leave this throwing.

### T65-29 — [L] A Mermaid label with a decimal numeric entity is shown literally — "A &#60; B" stays "A &#60; B" — VERIFIED IN NODE

- **Files:** `src/draw/mermaid.ts:29` (`unquote` — decodes `&quot;` and `&amp;` only).
- **Mechanism:** `unquote` has no numeric-entity decoding at all, so a decimal character reference survives into the drawn label.
- **Verification** (verbatim `parseMermaid`): `A["A &#60; B"]` → label `"A &#60; B"`. Controls re-verified: hex `&#x3C;` → literal (T59-10 stands); named `&lt;` → literal (T58-10 stands); plain label parses.
- **Consequence (checked in code):** a label written with a decimal entity — the form an XML-escaping writer emits — is drawn with the escape visible.
- **Distinct from T58-10** (named entities other than `&quot;`/`&amp;`) **and from T59-10** (the *hex* numeric form): this is the *decimal* numeric form, the third spelling `unquote` does not decode.

## Checked and dropped

- **T64's two calc drops — OVERTURNED, filed as T65-1 and T65-2** (see the overturn notes on each). Both were verified real by T64 and dropped as inseparable from other findings; each is separable — different branch, different function, different surface — as argued on the findings.
- **A 41+ character token wiped from a question — dupe of H1-5, not filed.** Verified the wipe again in node (a 45-char ID and a 42-letter German compound are both replaced by a space; a 36-char token survives), but H1-5 already files exactly this (`chat.ts:102`, "any token of 41+ characters is silently deleted"). No new mechanism.
- **Indian-grouped amounts in `readAmount`/`NUM` — dupe of T5-1, not filed.** T5-1 files `₹1,23,456.78` → 1.23 in `sort.ts` facts, including the Vault `amountsIn` half. (T43-2 is the CAMT.053 statement reader — a different parser, already filed separately.)
- **"Over USD 500" / "over EUR 500" thresholds — T60-5's class, not filed.** Verified: `askOf("invoices from Acme over 500 USD")` returns `{kind, party, over: 500}` — the threshold *is* set (the trailing-code form, unlike the leading-code "over USD 500"), and the question is answered as a plain list per T60-5's mechanism. The *null* outcome for INR/JPY/AUD/CHF/CNY/KRW/NZD is the separate `restOf` gate, filed as T65-6.
- **"Payable on March 4" — T62-18's class, not filed.** Same label word ("payable"), different preposition; a fix for T62-18's "Payable by"/"Pay by" would be expected to cover the preposition set. Checked by code reading only.
- **"Bank of America" — T62-9/T63-10's class, stands as recorded by T64.** The `head` regex already shows the intended allowance set (`&|of|and`); a fix written against T62-9/T63-10 would be expected to cover it.
- **"Total sales by day" — T63-21's class, stands as recorded by T64.** Same `every` mechanism.
- **Swedish/Danish "maj" (May) — checked by code reading only, not filed.** "maj" is not in `readDate`'s `MONTHS`; "oktober" is T64-5's word and Norwegian "mai" works via French "mai". A single word in two languages, recorded here so a later sweep can take it; not verified in node this sweep.
- **Mermaid single-line `%%{init: …}%%` — silently ignored, not filed.** The comment strip drops the whole line, so the theme is never applied — but the importer does not use themes, so nothing the drawing needs is lost. (Multi-line init refusing is T62-17, which stands.)
- **Mermaid long-label overflow — not filed, guessing.** `size()` caps box width at 220 while a long label needs more; whether the drawing renderer wraps or overflows could not be established from code reading in `mermaid.ts`.
- **"Compare December contracts with November contracts" (both sides named) — works, not filed.** The T65-13 gap bites only when one side omits the kind; with both named, `askOf` reads the kind on each side directly.
- **Sanitizer element/content-type re-verification — T19-3, T23-1, T27-1 all stand.** Re-checked with Python's `xml.etree` (expat) against the real formats: `</f >` is well-formed XML whose `f` text is the intact `WEBSERVICE(...)` (T27-1); a table part's real children of `<tableColumn>` are `<calculatedColumnFormula>` and `<totalsRowFormula>`, and no `<tableFormula>` element exists (T23-1); a `rel:`-prefixed `<Relationship>` parses to `{http://schemas.openxmlformats.org/package/2006/relationships}Relationship` with `TargetMode="External"` (T19-3). No new evidence against T23-1, T19-3, T21-1, T27-1, T22-1, T28-3, T24-1/T26-2, T36/T51/T52/T53; the T63 ledger stands.
- **T63-2, T63-5, T63-7, T63-13, T64-6, T64-7, T64-9, T64-10, T64-11, T64-12, T64-13 stand.** Re-read; no overturn this sweep. In particular: the sheet M finding (T65-19) is a suffix-vocabulary gap in a third regex, not a re-filing of T63-7/T64-1; the "by date" finding (T65-17) is a missing day default, not T63-21's quarter/week vocabulary; the "per" finding (T65-18) is the lookahead list, not T64-9's one-grouping shape.
- **Method note for later hunters:** `ontology.ts` `factsOf` caches by `${path}\u0000${modified}\u0000${units.length}` (`Capped`, 8 MB) — test docs that share a path, modified date and unit count return the *first* doc's facts. Give every test doc a distinct path.

## Areas covered (end to end, no new finding beyond the twenty-nine above)

- **Ask question surfaces:** `src/agent/calc.ts` (`UNITS`/`unit`/`TEMP`/`formulaOf`/`calculate` — five new items, T65-1–T65-5), `src/agent/ontology.ts` (`money`/`totalOf`/`partiesOf`/`idsOf`/`dueOf`/`kindOf`/`factsOf`/`sameName`/`linked`/`askOf`/`restOf`/`filterBy`/`totals` — four new items, T65-6–T65-9), `src/agent/compare.ts` (`sidesOf`/`rowsOf`/`side`/`compare` — two new items, T65-13–T65-14), `src/agent/when.ts` (`whenSaid`/`datesIn`/`fromThen` — two new items, T65-23–T65-24), `src/agent/evidence.ts` (`money`/`counts`/`disagree`/`asksFor`/`parts`/`judge` — re-read, no new item; T64-7/T64-10 stand), `src/agent/chat.ts` (`respond` routing, time/date branch, find-in-file, tools search, `docAsk` call site — two new items, T65-25–T65-26), `src/agent/find.ts` (`intent` — re-read, T64-12 stands; no new greeting gap found), `src/agent/here.ts` (`chapters`/`partOf`/`docAsk`/`summarize` — one new item, T65-27), `src/agent/words.ts` (`KIND_WORDS`/`BRICK_PHRASES`/`TARGET_WORDS`/`STAMPS`/`GLUE`/`VOCAB`/`plain`/`tokens`/`findPhrase` — re-read, no new item), `src/agent/understand.ts` (`pagesSaid`/`nameSaid`/`targetsSaid`/`watermarkText`/`understand` — re-read, no new item; the `BRICK_PHRASES`/`STAMPS` lists were checked against the "secure this PDF" shape and the missing-stamp shape and both rest on deliberate scoping/defaults, not a verifiable gap).
- **Your Files facts:** `src/library/sort.ts` (`RULES`/`BY_TYPE`/`classify`/`MONTHS`/`readDate`/`readAmount`/`factsOf` — four new items, T65-9–T65-12; T5-1's Indian-grouping dupe checked and not re-filed).
- **Vault/query paths:** `src/library/vault.ts` (`CAT_WORDS`/`FILLER`/`MONEY`/`parseQuery`/`matches`/`amountsIn`/`idsOf`/`related`/`comingUp` — three new items, T65-20–T65-22; T64-1/T64-2/T64-3 stand).
- **Sheet questions:** `src/agent/book-ask.ts` (`gridOf`/`askGrid`/`askCell`/`overview`/`errors`/`fromModel`/`askBooks` — five new items, T65-15–T65-19, verified end to end through the real `gridOf` + `askGrid`).
- **Mermaid/draw paths:** `src/draw/mermaid.ts` end to end (`looksLikeMermaid`/`parseMermaid`/`layers`/`mermaidClip` — two new items, T65-28–T65-29). T45-8, T57-8, T58-10, T59-10, T60-8, T61-17, T62-17 stand as filed; single-line `%%{init}` and long-label overflow checked and dropped above.
- **High-or-above sweep — nothing found.** No silent data loss, crash/hang, or security-boundary hole beyond what is already on record in the veins covered. Every path swept here is a pure reader or a question router: the worst case is a wrong, missing or misrouted answer, and the strongest items are T65-3 (ML, a conversion answered 10× too big), T65-13 (ML, a comparison against the wrong set), T65-16 (ML, a total twice the right size) and T65-23 (ML, a two-year sum over one year).
