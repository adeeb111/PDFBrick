# T74 top-up — PDFBrick 1.1 round-3 bug hunt

- **Hunter:** T74
- **Pin:** dev-1.1 @ **26b671a** (verified `git rev-parse HEAD` = `26b671a4e6aef31578a428f130ca049a0b50cbf1` before starting)
- **Scope:** read-only; nothing pushed, fixed, or filed. No live runs (no Windows box); node v24.22.1 used only to run verbatim copies of app code with stubs, labelled below.
- **Result: 25 new findings — 0 C, 0 H, 0 M, 0 ML, 25 L.** Running round-3 total: 797 + 25 = **822 (0 C, 20 H, 18 M, 250 ML, 534 L)** — using the before-total supplied with this task (797 = 0 C, 20 H, 18 M, 250 ML, 509 L).
- **Headline:** no new recursion and no High-or-above item — the veins still producing are the Ask word-lists (asksFor, sum gate, ABBR, whenSaid, KIND_WORDS, STAMPS, NEG/FOLLOW, clock, aboutMe), the two due/party readers, and two format-reader edges (draw.io entities, Excalidraw's raw JSON error). The T72-1/T73-2 raw-error relay gains a third instance (T74-20).

## Method

Re-read all landed `hunters8/` tables (h1–h9, t1–t73, gate-round3.md — t72/t73 in full, finding headers of the rest) plus the prior-round reports and hunters1–hunters7 / workflow-studio tables for dedupe. Then swept: `src/agent/` end to end (evidence, when, find, ontology, compare, understand, words, here, calc, chat regexes verbatim, book-ask at gate level, app-knows), `src/library/sort.ts` (factsOf/readDate), `src/draw/mermaid.ts`, `src/formats/diagrams.ts` + `svg-shapes.ts` + `open-more.ts`, and the sibling recursive traversals (`src/draw/visio.ts`, `src/formats/mesh.ts`, `src/formats/cheap.ts`, `src/formats/dxf.ts`).

Verification harnesses (all under `/tmp/t74/`):
- `h2/` — real agent files copied fresh from the repo (T73's `h2/` base, same pin, plus calc/compare/understand/here/app-knows/hidden/meaning/commands/packs/chat with only `.ts` import suffixes added); stubs only for imports (`database/model` → `localOrder 'mdy'`; `draw/model` uid; `i18n` identity `t`; `office/formula` stub Calc; `bricks/registry` + `bricks/builders` — T72's stubs with defaults copied verbatim from `workflow/steps.ts`/`bricks/builders.ts`). `run1.ts`–`run4.ts`, `run7.ts`–`run9.ts`.
- `fmt/` — real `src/formats/diagrams.ts` + `svg-shapes.ts` (fflate + happy-dom from T73's `svg/node_modules`); `run6.ts`.
- `/tmp/t72/run5-t74.mjs` — T72's book-ask harness (same pin), FakeCalc whose `evaluate()` throws, so a `null` proves the question dies at a rule gate.

---

### T74-1 — [L] `asksFor` has no "expense", "deposit", "refund", "tax", "interest", "debt", "loan" or "payment" — eight more money words whose disagreements are never checked — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:20` (money alternative: `/\b(how much|cost|price|amount|total|rent|fee|pay|paid|salary|charge)\b/i`), `:26-28` (`disagree()`).
- **Mechanism:** the money list knows "charge", "cost", "price", "amount", "total" but not the value nouns "expense"/"deposit"/"refund"/"tax"/"interest"/"debt"/"loan"/"payment". `asksFor` returns null for them, so `disagree()` returns false without looking, and the contradiction check never runs.
- **Verification (node, real `evidence.ts`):** `asksFor('what are our expenses')` / `('what is the deposit')` / `('what is the refund')` / `('what is the tax')` / `('what is the interest')` / `('what is the debt')` / `('what is the loan')` / `('what is the payment')` → all `null`; control `asksFor('what is the fee')` → `"money"`.
- **Fix hint:** extend the money alternative with `expense|deposit|refund|tax|interest|debt|loan|payment` (same one-line shape as the T68-19 "balance", T71-1 "bill/spend/owe" and T73-4 seven-word fixes).
- **Distinct from** T68-19 ("balance"), T71-1 ("bill", "spend", "owe") and T73-4 ("invoice", "worth", "value", "revenue", "income", "earnings", "profit"): different words in the same list — a fix adding only those leaves these eight. **Checked in code** + verified in node.

### T74-2 — [L] The contradiction check's amount reader has no AUD, NZD, CHF, CNY, HKD, SGD, KRW or ZAR codes, and no ₩ or ₽ symbols — disagreements in those currencies are never flagged — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:14` (`money()` — `(?:[$€£৳₹]|\b(?:USD|CAD|EUR|GBP|BDT)\s?)\s?(…)`).
- **Mechanism:** `money()` reads no amount at all without a listed symbol or code, so `disagree()` sees no values on either side (`byFile.size < 2` → false) and stays silent.
- **Verification (node, real `evidence.ts` via `disagree('how much is the rent', …)`):** `AUD 500` vs `AUD 600`, `NZD`, `CHF`, `CNY`, `HKD`, `SGD`, `KRW`, `ZAR`, `₩500` vs `₩600`, `₽500` vs `₽600` → all `false`; controls `$500`/`$600` and `€500`/`€600` → `true` (T61-12's controls).
- **Fix hint:** extend the `money()` currency alternative with the codes and symbols (same shape as the T61-12 yen/rupee fix).
- **Distinct from** T61-12 (¥/JPY/INR/Rs. — different currencies in the same regex; a fix adding those four leaves these ten) and from T73's drop of CHF/CNY/KRW/₩/₽/NZD in `totalOf`/`CUR` (that reader's `[A-Z]{3}` alternative *does* match them, so the total is read but currency-less — here nothing is read at all). **Checked in code** + verified in node.
- **Final-dedupe note (2026-12-09, coordinator) — PARTIAL OVERLAP, KEPT:** seven of the ten spellings here (AUD, NZD, CHF, CNY, KRW, ₩, ₽) were already filed in T62-13 (same `money()` reader, same silence). The entry is KEPT, not struck, because the remaining three — HKD, SGD, ZAR — are new, and a fix scoped to T62-13's named spellings would leave them unflagged. Counted once, as one finding.

### T74-3 — [L] `sentencesOf` cuts after twenty-one more abbreviations — "Maj.", "Cpl.", "Pvt.", "Adm.", "Cmdr.", "Gov.", "Sen.", "Rep.", "Pres.", "Fr.", "Atty.", "Esq.", "Supt.", "Blvd.", "Rd.", "Ln.", "Sq.", "Pl.", "Ct.", "Messrs.", "Mme.", "ca." — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:215` (`ABBR`: `inc|ltd|co|corp|llc|mr|mrs|ms|dr|st|no|nos|vs|etc|e\.g|i\.e|` + month names — none of these twenty-one), `:216-228` (`sentencesOf`).
- **Mechanism:** the splitter cuts after any `.` + space + capital/digit unless the text so far ends with a listed abbreviation. None of these is listed, so a cited sentence is cut into fragments ("See ca." / "1990.") and `quoteAnswer` can pick the fragment as the answer line.
- **Verification (node, real `find.ts`):** each of "Maj. Smith retired.", "Cpl. Jones left.", "Pvt. Ryan went.", "Adm. Nelson sailed.", "Cmdr. Data spoke.", "Gov. Brown signed.", "Sen. White voted.", "Rep. Green spoke.", "Pres. Black said so.", "Fr. Thomas prayed.", "Atty. Davis argued.", "Esq. Miller wrote.", "Supt. Hill ordered.", "On Main Blvd. The shop.", "On Oak Rd. The shop.", "On Elm Ln. The house.", "In the Sq. The crowd.", "On King Pl. The shop.", "At County Ct. The trial.", "Messrs. Smith and Co.", "Mme. Dupont left.", "See ca. 1990." splits after the abbreviation. Controls: "Mr.", "Dr." do **not** split.
- **Fix hint:** add the twenty-one to `ABBR` (same shape as the T71-2 eight-entry and T73-3 fifteen-entry fixes).
- **Distinct from** T66-7 ("Fig."), T71-2 (vol/prof/sr/jr/ch/sec/art/pp/approx) and T73-3 (Eq./Assoc./Bros./Capt./Mt./Gen./Ave./Dept./Est./Hon./Rev./Lt./Col./Sgt./Univ.): different entries in the same list — a fix adding only those leaves all twenty-one. **Checked in code** + verified in node.

### T74-4 — [L] `datesIn` has no year-first dotted or slashed branch, so Ask misses a date Your Files reads — "2026.03.04" and "2026/03/04" are no date in Ask at all — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:55` (`datesIn` ISO branch: `/\b(\d{4})-(\d{2})-(\d{2})\b/g` — dashes only); `src/library/sort.ts:109` (`readDate` branch `a`: `/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/` — any separator).
- **Mechanism:** a file dated `2026.03.04` or `2026/03/04` (year-first with dots or slashes) matches no `datesIn` branch, so Ask's `factsOf` records no date for it, while Your Files' `readDate` reads both as `2026-03-04`.
- **Verification (node, real `when.ts` + real `sort.ts`):** `datesIn('dated 2026.03.04 here')` → `[]`, `datesIn('dated 2026/03/04 here')` → `[]`; `readDate` on both → `'2026-03-04'`. Control: `datesIn('dated 2026-03-04 here')` → `['2026-03-04']`.
- **Fix hint:** let the ISO branch take `[-/.]` like `readDate`'s branch `a` (same one-character shape as the T73-5 dash fix).
- **Distinct from** T56-3 (dotted *day-first* `03.04.2026` — a different branch shape) and T73-5 (dash day-first `03-04-2026`): this is the *year-first* separator shape, and a fix for either leaves it. **Checked in code** + verified in node.

### T74-5 — [L] `whenSaid` drops a year written after "of" — "invoices from March of 2025" is answered as March 2026 — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:38` (month regex: `(?:,?\s*(\d{4}))?` — the year is only captured immediately after the month, comma optional).
- **Mechanism:** "March of 2025" matches the month with no year (the `of 2025` after it is not consumed), so the span falls back to the current year.
- **Verification (node, now = 8 Dec 2026):** `whenSaid('invoices from March of 2025')` → March **2026** span (said `"from march"`); controls `in March 2025` / `from March 2025` → March 2025.
- **Fix hint:** allow `(?:,?\s*| of\s+)(\d{4})` after the month in the month branch (same shape as the T72-3 year-before-month fix, opposite side).
- **Distinct from** T72-3 (year *before* the month — a different position in the same regex) and T61-16 (`datesIn` on "2026 March 4" — file dates, where *no* date is returned at all): here the question is parsed as a span with the wrong year. **Checked in code** + verified in node.

### T74-6 — [L] `whenSaid` has no "the year YYYY" form — "invoices in the year 2025" gets no span at all — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:45` (year branch: `/\b(?:in|of|from|during|for)\s+((?:19|20)\d{2})\b/` — the preposition must sit directly before the year).
- **Mechanism:** "in the year 2025" / "from the year 2025" match no branch (the words "the year" intervene), so the question is answered unfiltered instead of narrowed to 2025.
- **Verification (node, now = 8 Dec 2026):** `whenSaid('invoices in the year 2025')` → `null`, `whenSaid('invoices from the year 2025')` → `null`; control `whenSaid('invoices from 2025')` → 2025 span.
- **Fix hint:** allow `(?:the year\s+)?` between the preposition and the year in the year branch.
- **Distinct from** T72-3 (year before a month) and T62-4 (quarters): this is the year-only branch with intervening words. **Checked in code** + verified in node.

### T74-7 — [L] Bare "Renewal:" has no due on either surface, and the file's sender is recorded as "Renewal" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/sort.ts:132` (`dueRe`: `renewal date` only — no bare `renewal`); `src/agent/ontology.ts:74-77` (`dueOf`: no renewal label at all).
- **Mechanism:** both readers need the word "date" after "renewal" (and Ask has no renewal label at all). A bare label followed by a date matches neither, so the date is still read (as a plain date) while the due is missed — and the sender-capture regex then takes the label word as the party.
- **Verification (node, real `sort.ts` `factsOf` + real `ontology.ts` `factsOf`):** `sortFacts('Renewal: March 4, 2026')` → `{date:'2026-03-04', party:'Renewal'}` with **no due**; Ask `factsOf(...).due` → `undefined`. Controls: `'Renewal date: March 4, 2026'` → due on Your Files (Ask still `undefined` — T58-6).
- **Fix hint:** add bare `renewal` to both label lists (same one-word shape as the T72-15 "expiry" and T73-6 "valid"/"expiration" fixes).
- **Distinct from** T58-6 ("renewal date" is an Ask-vs-Your-Files split — this is the *bare* label, missed by *both*) and from T58-8/T62-18/T63-12/T72-15/T73-6 (other bare labels): a fix adding any of those leaves "Renewal:". **Checked in code** + verified in node.

### T74-8 — [L] `askOf`'s sum list misses "charge", "cost", "fee", "amount", "value" and "price" — "what did Acme charge us" gets no answer — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:143` (`sum = /\b(how much|total|sum|spent|spend|paid|pay|owe|owed|add up)\b/i`), `:148` (`if (!kind && !sum && !over && !under) return null`).
- **Mechanism:** with a party found and no kind, the question survives `restOf` (all six words are in `ASKING`) but fails the sum gate, so `askOf` returns null and the question falls back to a word search instead of a sum.
- **Verification (node, real `ontology.ts`, one Acme invoice doc):** `askOf('what did Acme charge us')` → `null`, `('what did Acme cost us')` → `null`, `('what is the fee for Acme')` → `null`, `('what is the amount for Acme')` → `null`, `('what is the value for Acme')` → `null`, `('what is the price for Acme')` → `null`; controls `('how much did we pay Acme')` and `('what is the total for Acme')` → `{party, sum: true}`. ("what did Acme bill us" works only because `bill` is in the invoice *kind* regex, not the sum list.)
- **Fix hint:** extend the sum alternative with `charge|cost|fee|amount|value|price`.
- **Distinct from** T71-1 (`asksFor` "bill"/"spend"/"owe" — the *disagreement* check, `evidence.ts`, a different function) and T62-1 (financial *kinds* missing from `KIND_WORDS` — "all expenses from Acme", a list question, not a sum wording): this is the sum-word list in `askOf`. **Checked in code** + verified in node.

### T74-9 — [L] `KIND_WORDS` has no doc, xls, ppt, tiff, gif, bmp, webp, odt, ods or odp — "rotate these doc files" proposes no Make-PDFs step and the flow silently does nothing — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/words.ts:6-13` (`KIND_WORDS` — `docx`/`xlsx`/`pptx` but no `doc`/`xls`/`ppt`; `jpg`/`jpeg`/`png` but no `tiff`/`gif`/`bmp`/`webp`; no `odt`/`ods`/`odp`); `src/agent/understand.ts:200-201` (`saidOthers`); `src/bricks/run.ts:36` (`could()`).
- **Mechanism:** `saidOthers` compares the `KIND_WORDS` keys against the request's words. These ten extensions are not keys, so `others` is false when no kinds context exists, no `topdf` step is proposed, and rotate — PDF-only — runs over files `could()` passes through, silently doing nothing.
- **Verification (node, end to end via real `understand()`):** "rotate these doc files" / "xls" / "ppt" / "tiff" / "gif" / "bmp" / "webp" / "odt" / "ods" / "odp" → rotate only (no topdf); controls "rotate these png files" → topdf + rotate, "rotate this picture" → topdf + rotate (T72-2's control).
- **Fix hint:** add the ten keys to `KIND_WORDS` (same shape as the T72-2 plural fix is *not* — these are missing keys, not plurals). Note "doc" also needs T74-10's exclusion fix, since `doc` is a `TARGET_WORDS` word.
- **Distinct from** T72-2 (plurals of keys already in the list — these keys are absent entirely) and T74-10 (keys present but excluded by the target-word guard). **Checked in code** + verified in node.

### T74-10 — [L] `saidOthers`' target-word exclusion swallows every Office and web kind that *is* in `KIND_WORDS` — "rotate these docx files" proposes no Make-PDFs step — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:200-201` (`saidOthers`: `… && !TARGET_WORDS.some(([, ps]) => ps.includes(w))`); `src/agent/words.ts:42-46` (`TARGET_WORDS` — `word: [word, docx, document, doc, report]`, `sheet: [sheet, spreadsheet, excel, workbook, xlsx, table, csv]`, `web: […, html, website, …]`).
- **Mechanism:** the exclusion is unconditional: any `KIND_WORDS` key that also names a combine target is never counted as a file kind, even when the request plainly names files ("these docx files"). So `others` is false and no `topdf` step is proposed, exactly as in T74-9 — but the key is present, so adding it (or fixing T74-9) does not help.
- **Verification (node, end to end via real `understand()`):** "rotate these docx files" / "xlsx" / "html" / "sheet" / "table" / "csv" / "word" / "document" → rotate only; controls "rotate these letter files" / "rotate these slide files" → topdf + rotate (keys that are *not* target words).
- **Fix hint:** apply the target-word exclusion only when the word is used as a combine target (e.g. after `into`/`as`), not when it names the files being worked on.
- **Distinct from** T72-2 (plurals) and T74-9 (missing keys): this is the exclusion clause, a different line in the same expression, and a fix for either leaves it. **Checked in code** + verified in node.

### T74-11 — [L] `STAMPS` has no "urgent", "final", "private", "original", "reviewed" or "sample" — "stamp these urgent" stamps APPROVED — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/words.ts:49` (`STAMPS = ['approved', 'paid', 'received', 'draft', 'copy', 'confidential', 'rejected', 'void']`); `src/agent/understand.ts:141` (`case 'stamp': const w = STAMPS.find(…); if (w) params.word = …` — otherwise the registry default stands).
- **Mechanism:** the stamp word comes only from `STAMPS`. None of these six is in it, so the step keeps the registry default `Approved` — the user asked for URGENT and gets APPROVED, with nothing on the flow card saying so.
- **Verification (node, end to end via real `understand()`):** "stamp these urgent" / "mark these as urgent" / "stamp these final" / "stamp these private" / "stamp these original" / "stamp these reviewed" / "stamp these sample" → `stamp:Approved` (and "private" also adds a `secure` step, since `tokens()` corrects "private" to "privacy"); control "stamp these draft" → `stamp:Draft`.
- **Fix hint:** add the six to `STAMPS` (same list shape as the T72-8 "legal" fix is to `BRICK_PHRASES`).
- **Distinct from** T66-6 (bare "letter") and T72-8 (bare "legal"): a different list (`STAMPS`), and a wrong *value* rather than a missing step. **Checked in code** + verified in node.

### T74-12 — [L] `NEG` has no "avoid" — "avoid watermarking these" still proposes the watermark — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:34` (`NEG` set: `remove|without|no|dont|skip|drop|not|delete|undo`).
- **Mechanism:** the negation guard does not fire on "avoid …ing", so the brick is proposed as if the user had asked for it.
- **Verification (node, end to end via real `understand()`):** "avoid watermarking these" → watermark proposed; controls "stop watermarking these" and "never watermark these" also propose it — those are the filed T72-7 and T69-5 bugs, still open, confirming the harness matches the filed state. ("cease"/"halt" also propose it; not filed — rarer than "avoid".)
- **Fix hint:** add `avoid` to `NEG` (same one-word shape as the T69-5 "never" and T72-7 "stop" fixes).
- **Distinct from** T69-5 ("never") and T72-7 ("stop"): different words in the same set — a fix adding those two leaves "avoid". **Checked in code** + verified in node.

### T74-13 — [L] `FOLLOW` has no "delete" or "do" — "do not watermark these" and "delete the watermark" as follow-ups get "There is no earlier flow to take that out of" when there is one — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:35` (`FOLLOW`: `also|and|then|now|plus|add|instead|but|actually|remove|without|no|dont|skip|drop|undo|change|make` — no `delete`, no `do`); `:91` (`followUp` test); `:181` (`else if (dropped.size && !steps.length) questions.push('There is no earlier flow to take that out of.')`).
- **Mechanism:** the brick *is* dropped (NEG has `delete` and `not`), but the request is not recognised as a follow-up, so the follow-up branch that would say "Took out Watermark." never runs and the wrong question is asked instead.
- **Verification (node, end to end via real `understand()`, `ctx.last = [{step:'watermark',…}]`):** "do not watermark these" → `followUp false`, steps `[]`, questions `["There is no earlier flow to take that out of.", "What should happen to the files? …"]`; "delete the watermark" → same; control "remove the watermark" → `followUp true`, notes `["Took out Watermark."]`.
- **Fix hint:** add `delete` and `do` to `FOLLOW` (and, when NEG learns them, `stop`/`never`/`avoid` — T69-5/T72-7/T74-12 — which are currently latent here because the brick is proposed instead of dropped).
- **Distinct from** T69-5/T72-7/T74-12 (the `NEG` set — whether the brick is dropped at all): this is the `FOLLOW` set — whether the drop is applied to the last flow — a different set with a different wrong message. **Checked in code** + verified in node.

### T74-14 — [L] The clock branch has no "day of the week" form and no "which day" form — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/chat.ts:116` (clock regex in `respond()`: `^(what('s| is) the |whats the )?(time|date|day)( is it| today| now| is today)?…|^what time is it\??$|^what day is (it|today)\??$`).
- **Mechanism:** the regex knows "what day is it" and "what day is today" but not "what day of the week is it/today" or "which day is today" — neither starter (`what … the` / `what day is`) reaches them.
- **Verification (node, regex verbatim from `chat.ts:116`):** "what day of the week is it?" → false, "what day of the week is today?" → false, "which day is today?" → false; controls "what day is it?" / "what time is it?" / "what is the date?" → true.
- **Fix hint:** add `day of the week` and a `which day` alternative to the clock regex (same shape as the T72-5 "what date is it" fix).
- **Distinct from** T72-5 ("what date is it / is today" — a different noun in the same regex) and T65-25 ("today's date"): these are the day-of-the-week and which-day shapes. **Checked in code** + verified in node.

### T74-15 — [L] `aboutMe`'s made/built/designed alternative only matches "how are you …" — "how were you made?" and "how was this built?" get no answer — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/chat.ts:401` (`aboutMe`: `how are you (made|built|designed)` — `are` + `you` only).
- **Mechanism:** the past tense ("were") and the thing-form ("was this/it") match no alternative, so the question is not recognised as about-Ask itself and is searched in the files instead.
- **Verification (node, regex verbatim from `chat.ts:401`):** "how were you made?" / "how were you built?" / "how were you designed?" / "how was this built?" / "how was it made?" → all false; controls "how are you made?" / "how are you designed?" → true.
- **Fix hint:** allow `(are|were) you` and `(was|is) (this|it)` in that alternative.
- **Distinct from** T72-6 ("are you a machine/alive/chatbot" — the "are you" alternative) and T68-5 ("what is your name"): this is the tense/subject shape of the *made/built/designed* alternative. **Checked in code** + verified in node.

### T74-16 — [L] One escaped quote in a Mermaid label inverts the line splitter's quote state, so a `;` or `%%` later on the line no longer separates or comments — "This line could not be read" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/draw/mermaid.ts:29-42` (`parseMermaid` line splitter: `"` toggles the in-quote state with no escape awareness; `;` splits only when `!q && !depth`, `%%` comments only when `!q`).
- **Mechanism:** each `\"` toggles the state once. A label with a *single* escaped quote (`"say \"hi there"`) has an odd number of `"` characters, so the state is inverted after the label: a `;` later on the same line is treated as inside quotes and never splits, and a `%%` is never treated as a comment — the merged line then fails the node/edge parse.
- **Verification (node, real `draw/mermaid.ts`):** `parseMermaid('graph TD\n  A["say \\"hi there"] --> B; C["y"] --> D')` → throws `"This line could not be read: {line}"`; same for `… --> B %% a note`. Controls without the escape (`A["say hi there"] --> B; C["y"] --> D`, `… %% a note`) parse fine. (Two escaped quotes parse fine — even count — verified; only the odd count leaks.)
- **Fix hint:** make the splitter escape-aware (`\"` and `\\` do not toggle `q`), the same fix T73-7 names for `unquote`.
- **Distinct from** T73-7 (the *label text* keeps the backslashes — a wrong-text bug in `unquote`, same file): this is the *statement splitting* in the line splitter — a refusal of a valid flowchart, a different failure at a different line. **Checked in code** + verified in node.

### T74-17 — [L] `grounded()` rejects k/m-suffixed answers — "$1.5k" is ungrounded against a file saying "$1,500" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:259-265` (`grounded()`, `nums()`: `s.match(/\d[\d,.]*\d|\d/g)` — no suffix handling).
- **Mechanism:** `nums()` reads "1.5k" as "1.5" and "2m" as "2", so neither matches the file's "1500" / "2000000" and the model answer is rejected as ungrounded even though it is exactly what the file says.
- **Verification (node, real `find.ts`):** `grounded('The total is $1.5k.', [{text:'The total is $1,500.'}])` → `false`, `grounded('The total is $2m.', [{text:'The total is $2,000,000.'}])` → `false`, `grounded('The total is $2.5K.', …'$2,500.'…)` → `false`; control `grounded('The total is $1500.', …'$1,500.'…)` → `true`.
- **Fix hint:** expand a trailing `k`/`m` (×1,000 / ×1,000,000) in `nums()` before comparing, the way commas are already stripped.
- **Distinct from** T72-13 (`grounded()` sign-blind — a different number shape in the same function) and T71-3 (the counted exemption's single-digit limit — a different guard): this is the magnitude-suffix shape. **Checked in code** + verified in node.

### T74-18 — [L] `book-ask`'s `ASKING` set has no entity nouns — "total amount for customers" gets no answer — CHECKED IN CODE, VERIFIED AT GATE LEVEL

- **Files:** `src/agent/book-ask.ts:87` (`ASKING` set); `:168-169` (rest check).
- **Mechanism:** `askGrid` rejects a question when the leftover words after removing known words are non-empty. "customers", "clients", "suppliers", "vendors" are not in `ASKING`, not column values, and not matched by any other gate, so they survive into `rest` and the question is rejected — even though the words carry no filtering information (every row is for a customer).
- **Verification (node, at gate level with real `askGrid` via `askBooks`, 3-column Region/Amount/Date sheet; FakeCalc whose `evaluate()` throws, so reaching it proves the question passes the gates):** "total amount for customers" / "for clients" / "for suppliers" / "for vendors" → `null`; controls "total amount for North" and "total amount for records" / "for entries" reach the stub engine.
- **Fix hint:** add `customers|clients|suppliers|vendors` to `ASKING` (same shape as the T72-10 fix).
- **Distinct from** T72-10 ("orders"/"invoices"/"receipts" — the *record* nouns, i.e. what the rows are): these are the *entity* nouns, i.e. who the rows are about — a fix adding T72-10's three leaves these four. **Checked in code** + verified at gate level.

### T74-19 — [L] A draw.io label with a named entity other than `&lt;`/`&gt;`/`&quot;`/`&amp;`/`&nbsp;` is shown literally — "A &copy; B" stays "A &copy; B" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/formats/diagrams.ts:16` (`plain()`: decodes `<br>`, tags, `&nbsp;`, `&lt;`, `&gt;`, `&quot;`, numeric `&#…;`, `&amp;` — no `&apos;` and no other named entity).
- **Mechanism:** a label whose text itself contains an entity code (stored double-encoded as `&amp;copy;`, as draw.io writes it) reaches `plain()` as `&copy;` and is never decoded, so the box shows the code.
- **Verification (node, real `diagrams.ts` + happy-dom `DOMParser`):** `readDrawio` on a cell with value `A &amp;copy; B` → box text `"A &copy; B"`; `don&amp;apos;t stop` → `"don&apos;t stop"`; `A &amp;reg; B` → `"A &reg; B"`; `A &amp;mdash; B` → `"A &mdash; B"`; controls `A &amp;lt; B` → `"A < B"`, `A &amp;nbsp; B` → spaces. (The same file's `mxfileOf` *does* decode `&apos;` — the inconsistency is inside `diagrams.ts` itself.)
- **Fix hint:** add `&apos;` (and the common named entities, or a general named-entity decode) to `plain()`.
- **Distinct from** T45-8/T58-10/T59-10/T65-29/T73-7 (entity/escape spellings in Mermaid's `unquote` — a different function, different surface): this is draw.io's `plain()`, and a fix there would not touch Mermaid. **Checked in code** + verified in node.

### T74-20 — [L] A malformed Excalidraw file toasts the raw JSON engine error instead of a readable refusal — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/formats/diagrams.ts:180` (`readExcalidraw`: `JSON.parse(json)` with no catch or rewording); `src/formats/open-more.ts:26` (`fail()`: toasts `"{name} could not be opened: {reason}."` with `reason` = `err.message` verbatim).
- **Mechanism:** `JSON.parse` throws a `SyntaxError` whose message is engine text ("Expected property name or '}' in JSON at position 1 (line 1 column 2)"), and `fail()` relays it unchanged into the toast — the same relay T72-1 and T73-2 record for the two stack overflows.
- **Verification (node, real `diagrams.ts`):** `readExcalidraw('{bad json')` → throws `SyntaxError: "Expected property name or '}' in JSON at position 1 (line 1 column 2)"`; control `'{"type":"excalidraw","elements": "nope"}'` → readable `Error: "this is not an Excalidraw scene"`, and a well-formed empty scene opens fine. The relay itself is read in code (`open-more.ts:25`).
- **Fix hint:** throw a plain message in `readExcalidraw` ("this is not an Excalidraw scene") for a `SyntaxError`, the way the wrong-shape case already does — or sanitise `fail()`'s relay once, which would also close the T72-1/T73-2 consequence.
- **Distinct from** T72-1 (Mermaid stack overflow) and T73-2 (SVG stack overflow): a different format, a different throw (`SyntaxError`, not `RangeError`), and a different fix point — but the same relay, recorded here as the third instance rather than a new class. **Checked in code** + verified in node.

### T74-21 — [L] `whenSaid`'s last-N branch takes digits only — "invoices from the last two months" gets no span at all — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:28` (`/\b(?:the )?(?:last|past) (\d{1,3}) (day|week|month)s?\b/` — `\d{1,3}` only).
- **Mechanism:** a word number ("two", "three") matches no branch, so the question is answered unfiltered instead of narrowed to the span.
- **Verification (node, now = 8 Dec 2026):** `whenSaid('invoices from the last two months')` → `null`, `whenSaid('invoices in the last three weeks')` → `null`, `whenSaid('invoices from the past two years')` → `null`; control `whenSaid('invoices from the last 2 months')` → 2026-10-08..2026-12-08.
- **Fix hint:** accept word numbers in the last-N branch (reuse the `NUM` shape `understand.ts` already has, or a small word-number map).
- **Distinct from** T59-2 ("last N years" with digits — no branch for years at all; here the day/week/month branch exists but only for digits) and T66-5 (word numbers for page/file counts — a different function): this is the time-span branch. **Checked in code** + verified in node.

### T74-22 — [L] `idsOf` has no "receipt", "quote" or "claim" — "Receipt No. R-123" records no id, so files sharing a receipt number never link — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:68-71` (`idsOf` second regex: `(?:invoice|order|po|contract|policy|account|reference|ref)\s*(?:#|no\.?|number)\s*…` — no `receipt`, `quote` or `claim`).
- **Mechanism:** the id keyword list omits three ordinary document numbers, so `factsOf().ids` is empty for them and `linked()` can never join two files on a shared receipt/quote/claim number.
- **Verification (node, real `ontology.ts` `factsOf`):** "Receipt No. R-123. Total $50." → `ids []`; "Quote No. Q-456. Total $60." → `ids []`; "Claim No. C-789. Total $70." → `ids []`; control "Order No. O-111. Total $80." → `ids ["O-111"]`.
- **Fix hint:** add `receipt|quote|claim` to the `idsOf` keyword list.
- **Distinct from** the T61 finding on `idsOf` (the *marker* — bare "Order 12345" with no `#`/`No.` records nothing; here the marker is present and the *keyword* is missing). **Checked in code** + verified in node.

### T74-23 — [L] A "Pay to:" / "Remit to:" payee is read by neither surface when they have no company suffix — and Your Files records the label word as the sender — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/ontology.ts:60-64` (`partiesOf` label list: `bill(?:ed)? to|sold to|ship to|from|vendor|supplier|client|customer|payee|landlord|tenant|employer|employee` — no `pay to`, no `remit to`); `src/library/sort.ts:134-135` (`from` regex — same gap; the head fallback then takes the label word).
- **Mechanism:** Ask's label rule never matches, and the company-suffix rule only rescues payees ending Ltd/Inc/Corp/etc. A person's name is missed entirely, and Your Files' head fallback records "Pay" / "Remit" as the sender.
- **Verification (node, real `ontology.ts` + real `sort.ts`):** "Pay to: John Smith. Total $500." → Ask `parties []`, sort `{amount:500, currency:'$', party:'Pay'}`; "Remit to: John Smith. Total $500." → Ask `parties []`, sort `party:'Remit'`; control "Pay to: Acme Supplies Ltd. Total $500." → Ask `parties ["Acme Supplies Ltd"]` (suffix rule), sort still `party:'Pay'`.
- **Fix hint:** add `pay to|remit to` to both label lists (same shape as the T62-7 "Client:" fix).
- **Distinct from** T62-7 ("Client:" — a label Ask reads and Your Files does not) and T73-6 (due-label party misrecording): here the label is in *neither* list, and the misrecording is on the *party* capture, not a due. **Checked in code** + verified in node.

### T74-24 — [L] Your Files' head fallback records the document word as the sender — "Order No. O-111" has sender "Order", "Quote No." has "Quote", and so on — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/sort.ts:135-140` (`head` fallback + `DOCWORD` strip + sender guard `/^(invoice|receipt|statement|page|date|total|tax|bill|facture|reçu)\b/i` — the guard omits `order`, `quote`, `claim`, `delivery`, `shipment`, `ticket`, `case`, `booking`, `memo`; the `TITLE` filter does not cover them either).
- **Mechanism:** for a document that starts with one of these words, `DOCWORD` strips the " No. …" tail but the guard lets the bare document word through as the party, so the file is filed under a sender called "Order" / "Quote" / "Claim" / …
- **Verification (node, real `sort.ts` `factsOf`):** "Order No. O-111. Total $80." → `party:'Order'`; "Quote No. Q-456." → `party:'Quote'`; "Claim No. C-789." → `party:'Claim'`; "Delivery No. D-1." → `party:'Delivery'`; "Shipment No. S-1." → `party:'Shipment'`; "Ticket No. T-1." → `party:'Ticket'`; "Case No. C-1." → `party:'Case'`; "Booking No. B-1." → `party:'Booking'`; "Memo No. M-1." → `party:'Memo'`. Controls: "Receipt No. R-123." → no party (guarded); "Contract No. C-123." → no party (TITLE filter).
- **Fix hint:** add the nine words to the sender guard (the same list `DOCWORD` already strips).
- **Distinct from** T73-6/T74-23 (label words recorded as party after a *due* or *payee* label gap — a different capture path): this is the head fallback's guard list. **Checked in code** + verified in node.

### T74-25 — [L] Your Files never reads a sender introduced by "Bill to:" — Ask reads it and Your Files records nothing — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/sort.ts:134` (`from` regex: `from|sold by|bill(?:ed)? from|issued by|vendor|supplier|de la part de|emisor` — "bill *from*", not "bill *to*"); `src/agent/ontology.ts:64` (`partiesOf`: `bill(?:ed)? to` — present).
- **Mechanism:** the two readers disagree on the most ordinary invoice addressee label: Ask's label rule matches "Bill to:", Your Files' does not, and the head fallback gives "Bill" — which its own guard then rejects — so no party is stored at all.
- **Verification (node, real `ontology.ts` + real `sort.ts`):** "Bill to: John Smith. Total $500." → Ask `parties ["John Smith"]`, sort `{amount:500, currency:'$'}` (no party); control "Bill to: Acme Supplies Ltd. Total $500." → same split.
- **Fix hint:** add `bill(?:ed)? to` to sort's `from` regex (same one-alternative shape as the T62-7 "Client:" fix).
- **Distinct from** T62-7 ("Client:" — a different label in the same split; a fix adding "client" leaves "bill to") and T74-23 ("Pay to:" — absent from *both* lists; here Ask already reads it). **Checked in code** + verified in node.

---

## Areas covered, no new item

- **Ask/question surfaces, end to end:** `src/agent/` — `evidence.ts` (`asksFor`/`money`/`counts`/`disagree`/`judge`/`parts`), `when.ts` (`whenSaid`/`datesIn`/`fromThen`), `find.ts` (`terms`/`stem`/`retrieve`/`sentencesOf`/`grounded`/`quotesHold`/`quoteAnswer`/`intent`/`SAME`), `ontology.ts` (`CUR`/`money`/`totalOf`/`partiesOf`/`idsOf`/`dueOf`/`kindOf`/`askOf`/`restOf`/`filterBy`), `compare.ts` (`sidesOf`/`rowsOf`), `understand.ts` (`pagesSaid`/`nameSaid`/`targetsSaid`/`watermarkText`/`NEG`/`FOLLOW`/`NUM`/`saidOthers`), `words.ts` (`KIND_WORDS`/`BRICK_PHRASES`/`TARGET_WORDS`/`STAMPS`/`GLUE`/`VOCAB`/`plain`/`tokens`/`findPhrase`), `here.ts` (`WORDNUM`/`numberOf`/`chapters`/`partOf`/`docAsk`/`summarize`), `calc.ts` (`UNITS`/`formulaOf`), `chat.ts` (clock/aboutMe regexes verbatim), `book-ask.ts` (`ASKING`/`askGrid` at gate level), `app-knows.ts` (`NAMED`), `meaning.ts` (`nearestIntent` — model-driven, no list gap found), `hidden.ts` (read, no new item). 23 items above from this surface.
- **Mermaid/draw:** `src/draw/mermaid.ts` end to end, `src/formats/diagrams.ts` (`readDrawio`/`readExcalidraw`/`readMermaid`/`fit`/`unpack`/`mxfileOf`/`origin`/`plain`), `src/formats/svg-shapes.ts`, `src/formats/open-more.ts` (all branches incl. the `try`/`fail` wrapper). T74-16, T74-19, T74-20.
- **Your Files facts:** `src/library/sort.ts` (`readDate`/`readAmount`/`factsOf`/`dueRe`/`totalRe`/party capture) — T74-4 (Ask side), T74-7, T74-23, T74-24, T74-25.
- **Recursion-depth family — no new uncapped recursion found.** Checked every recursive traversal in the draw/format/agent paths against the Visio (depth 40, readable error) / mesh (depth 32) / OPML (depth 150) / DXF INSERT (depth 8) pattern: `visio.ts:112` walk (capped 40, throws "its groups are nested too deeply"), `mesh.ts:132` walk (returns past depth 32), `cheap.ts:113` OPML walk (capped at `OPML_DEPTH` 150), `dxf.ts:127` INSERT (capped depth 8), `diagrams.ts:107` `origin()` (iterative with a seen-set), `readDrawio`/`readExcalidraw` (iterative, `getElementsByTagName`), `svg-shapes.ts` `pathPoints` (guarded 20,000 points / 200,000 steps), `find.ts`/`ontology.ts`/`understand.ts` (no recursion). The only uncapped recursions remain the two already filed: Mermaid `layers()` (T72-1) and SVG `draw()`/`words()` walk (T73-2).
- **High-or-above sweep — nothing found.** No silent data loss/corruption, crash/hang, or security-boundary hole beyond what is already on record in the veins covered. The strongest items are T74-10 (a whole family of file kinds silently skipped by the flow builder), T74-16 (a valid Mermaid file refused outright) and T74-8 (a whole class of sum questions returning null); every other path swept here is a pure reader whose worst case is a wrong or missing answer.

## Checked and dropped (with the re-verification that killed them)

- **"debit", "credit", "quote", "rate", "tariff", "budget" in `asksFor` — dropped, too ambiguous to call money questions.** All six return null (verified), but "rate"/"tariff" are schedules, "quote" is the document kind, "budget" is a plan, and "debit"/"credit" are directions rather than amounts. T73 tested the same six in its run1 and filed none of them; not filed.
- **"costs", "prices" (plurals of listed money words) in `asksFor` — dropped, T71-1/T73-4's note.** The regex matches whole words only, so inflections are blind by construction; T71-1 and T73-4 record that without filing. Same mechanism — not filed.
- **"purchase" in `asksFor` — dropped, asks for the thing, not the amount.** "what did we purchase" is not a money question. Not filed.
- **Single-digit ISO dates ("2026-3-4", "2026.3.4") in `datesIn` — dropped, T73-5's fix hint.** T73-5 already names allowing single digits in the ISO branch as part of its fix. Not filed.
- **"Ed." in `sentencesOf` — dropped, ambiguous with the name Ed.** Adding it would also stop real sentence breaks after the name. "p.m." — dropped, T67-3's dotted-initialism class.
- **Stem conflation ("analysis"/"analyses", "crisis"/"crises") — dropped, rescued end to end.** `terms()` stems them differently (`analysi` vs `analys`, `crisi` vs `crise`), but `retrieve()`'s spelling-guess path matches them anyway (verified: `retrieve('what does the analyses show')` → the analysis doc, `covered: 1`, `fixed: [["analys","analysi"]]`). No live consequence — not filed.
- **"are you a person/program/computer?" — dropped, T72-6/T73's drop.** Same "are you" alternative T72-6 filed machine/alive/chatbot in; T72 and T73 both record the rest of that list as not filed. Not filed.
- **"can you tell me the time" — dropped, T67-8's class.** Same imperative starter with a "can you" prefix. Not filed.
- **"next March" — dropped, T59-3's class.** Future-relative month, same missing family as "invoices next month". Not filed.
- **"what time is it right now?" — dropped, T68-6's class.** Trailing "now" after "is it". Not filed.
- **Mermaid `;` inside single quotes — dropped, bracket depth saves it.** `A['say; hi']` parses fine because the `;` is inside `[...]`. `%%` inside unquoted brackets is a comment in Mermaid itself, so PDFBrick cutting the line there matches. A label with *two* escaped quotes also parses fine (even count) — only the single-escaped-quote form leaks state (T74-16).
- **"show the Acme contract" / "show Acme contract" — dropped, T73's drop stands.** Misrouted `intent()` with no change in outcome. Not filed.
- **FOLLOW "stop"/"never"/"avoid" — dropped as latent, noted in T74-13.** Until NEG learns them the brick is proposed instead of dropped, so the follow-up branch is unreachable for those words; the live half ("delete"/"do not") is filed in T74-13.
- **"Pay to: Acme Supplies Ltd" — dropped for the Ask side, kept for the sort side (T74-23).** Ask captures it via the company-suffix rule; only the no-suffix form is missed, and sort misrecords "Pay" either way.
- **"Contract/Policy/Letter No." party — dropped, guarded.** `TITLE` covers contract/policy/letter, and the sender guard covers receipt; only order/quote/claim/delivery/shipment/ticket/case/booking/memo leak (T74-24).
- **"what did Acme bill us" — dropped, works.** "bill" is in the invoice *kind* regex, so it passes `askOf` on the kind; only charge/cost/fee/amount/value/price fail the sum gate (T74-8).
- **CHF/CNY/KRW/₩/₽/NZD in `totalOf` — dropped, T73's drop stands.** Read but currency-less there; T74-2 is `evidence.ts` `money()`, where they are not read at all.
- **T71/T72/T73 drops re-checked and standing:** book-ask 80-char long end (T65-16's guard); `factsOf` `v < 1e9` cap (T55); Ask currency-fallback guess (T56, overturned only for "(EUR)" by T59-8); `quoteAnswer` sentence-scoring lists (T63/T64/T70); NEG 3-word window (T69-5, same guard as T72-7); `nameSaid` swallowing "for March" (T67-6's class); "maj" on the Ask side (T57-3's class); sheet values over 80 chars (T65-16); "who created you" (T68-5's class); "Bank of America" extension note (T64); T62's "Expiration date" correction; "März" character-class correction (T60); T70's drop that ontology `dueOf` label gaps are latent (Facts.due never read in `src/agent/`); "total sales by day" (T63-21's class); "units"/"copies" in `counts()` (T66's ledger); "delivery/payment/signing/effective date" in `asksFor` (T66-3's family note).
- **T19–T73 drop ledgers spot-checked:** no further drop was found to be wrong on re-reading, except for the T72-1 correction already recorded by T73 (the `openMore` catch exists; the cryptic-message consequence stands — now with a third instance, T74-20).

## Open item (not a finding)

- **None carried forward.** The CONVERT open item from T71/T72 is closed (T73-1). The recursion vein is dry for this sweep: every remaining traversal in the draw/format/agent paths is capped or iterative, and the two uncapped ones are already filed (T72-1, T73-2).
