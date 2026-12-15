# T72 top-up — PDFBrick 1.1 round-3 bug hunt

- **Hunter:** T72
- **Pin:** dev-1.1 @ **26b671a** (verified `git rev-parse HEAD` = `26b671a4e6aef31578a428f130ca049a0b50cbf1` before starting)
- **Scope:** read-only; nothing pushed, fixed, or filed. No live runs (no `node_modules` in the clone, no Windows box); node v24.22.1 used only to run verbatim copies of app code with stubs, labelled below.
- **Result: 15 new findings — 0 C, 0 H, 1 ML, 14 L.** Running total: 2,824 + 15 = **2,839** (2,838 if T28-2 is dropped per T35's note that it duplicates hunters7 H2-3).

## Method

Re-read all landed `hunters8/` tables (h1–h9, t1–t71, gate-round3.md) in full for t58–t71 and by finding header for the rest (778 headers), plus the prior-round reports and hunters1–hunters7 / workflow-studio tables for dedupe. Then swept end to end: every file in `src/agent/` (find, evidence, calc, here, understand, words, when, chat, compare, meaning, hidden, book-ask, agent, app-knows, commands, memory, packs), `src/draw/mermaid.ts`, `src/library/sort.ts` (factsOf/readDate/readAmount), and the paths those touch (`src/workflow/steps.ts`, `src/bricks/builders.ts`, `src/bricks/run.ts`, `src/formats/diagrams.ts`, `src/formats/open-more.ts`, `src/workspaces/draw.ts`, `src/agent/chat-ui.ts`, `src/agent/ontology.ts`).

Verification harness in `/tmp/t72/`: agent files copied fresh from the repo with only `.ts` import suffixes added; `memory.ts` had one parameter-property rewritten for strip-only mode (same workaround T71 used); stubs only for imports — `stubs/registry.ts` (brick defaults copied verbatim from `workflow/steps.ts:54-113` and `bricks/builders.ts:307`), `stubs/builders.ts`, `office/formula.ts` (Calc stub), `draw/model.ts` (uid), `i18n/i18n.ts` (t identity), `database/model.ts` (localOrder 'mdy'); for book-ask, `office/formula-book.ts` + `office/book-stubs.ts` (FakeCalc whose `evaluate()` throws, so a `null` return proves the question dies at a rule gate) and `agent/book-ask-harness.ts` (import paths redirected). Chat clock/aboutMe regexes were tested as verbatim extracts from `chat.ts` (same method T71 used for aboutMe). Five runs (`run1.mjs`–`run5.mjs`).

---

### T72-1 — [ML] `layers()` recursion overflows the stack on a ~10k-node Mermaid diagram, and the file-open path has no catch — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/draw/mermaid.ts:102-112` (`layers()`/`visit()`); paste path `src/workspaces/draw.ts:992-995`; file-open path `src/formats/diagrams.ts:215` (`readMermaid`), called from `src/formats/open-more.ts:46`.
- **Mechanism:** `layers()` walks the graph with a recursive `visit()` — one stack frame per node along a chain (`:109`: `if (!state.get(t)) visit(t)`). A long chain therefore exhausts the call stack.
- **Verification (node, verbatim `layers`/`parseMermaid` logic):** a chain of 5,000 nodes lays out fine; 10,000 and 20,000 nodes throw `RangeError: Maximum call stack size exceeded`. A reverse-ordered chain of 2,000 nodes completes in 849 ms — the relaxation is quadratic and slow, but not a hang; not filed as a hang.
- **Consequence (checked in code):** on paste, the throw is caught and toasted as the raw engine message (`draw.ts:992-995`) — cryptic but survivable. On file open, `readMermaid` (`diagrams.ts:215`) has no try/catch and neither does the `open-more.ts:46` caller, so opening a large `.mmd`/`.mermaid` file fails with the cryptic engine error instead of a readable "diagram too large" message. No data loss: the source file is untouched.
- **Distinct from** every prior Mermaid item (T45-8, T57-8, T58-10, T59-10, T60-8, T61-17, T62-17, T71-11 — all parse/shape/edge-shape gaps): this is a depth limit in the layout pass, not a parse failure, and it is the only ML in this sweep.

### T72-2 — [L] `saidOthers` never matches plural kind words, so "rotate these pictures" proposes no Make-PDFs step and the flow silently does nothing — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:200-201`; `src/bricks/run.ts:36` (`could()`); `src/agent/chat-ui.ts:558`.
- **Mechanism:** `saidOthers` is `Object.entries(KIND_WORDS).some(([w, k]) => … ws.includes(w) …)` — it compares the *singular* KIND_WORDS keys ('picture', 'scan', …) against `ws`, which holds the question's words unchanged. Plurals ('pictures', 'scans', …) are in VOCAB, so `plain()` returns them unchanged and the comparison never matches. `others` is then false when no kinds context exists, so no `topdf` step is proposed.
- **Verification (node, end to end):** "rotate these pictures" → rotate only (no topdf); "rotate these scans" → rotate only; control "rotate this picture" → topdf + rotate.
- **Consequence (checked in code):** rotate is PDF-only, and `run.ts:36` `could()` passes through files a brick does not take, so the flow runs and silently does nothing to the pictures — no error, no question. Live path confirmed: `chat-ui.ts:558` passes `kinds: mine.length ? myKinds : undefined` — kinds is undefined when nothing is attached, i.e. exactly when the request names indexed files.
- **Distinct from** T60-11 (kind words missing from Ask's `KIND_WORDS` — a different list, different surface) and from T63-20/T70-2 (sheet-side kind words): this is the *plurals* of words already in the list, in the flow-building path, not a missing word.

### T72-3 — [L] `whenSaid` drops a year written *before* the month — "invoices from 2025 march" is answered as March 2026 — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/when.ts:15` (`whenSaid`), month regex at `:38`.
- **Mechanism:** the month branch regex is `\b(in|of|from|during|since|for)?\s*(MONTHS|SHORT)\b(?:,?\s*(\d{4}))?` — the year is only captured *after* the month. A year before the month matches nothing, so the span falls back to the current year.
- **Verification (node, now = 8 Dec 2026):** `whenSaid('invoices from 2025 march')` → March **2026** span (from 1772323200000); controls `in March 2025` / `from March 2025` → March 2025.
- **Consequence:** a silent wrong-year answer — the question is answered confidently for the wrong year, with no indication the year was dropped. The user asked for 2025 invoices and gets 2026's.
- **Distinct from** T61-16 (`datesIn` on "2026 March 4" — file dates, where *no* date is returned at all): here the question is parsed as a span with the wrong year. Different function (`whenSaid` vs `datesIn`), different failure (wrong span vs no date).

### T72-4 — [L] `WORDNUM` has no thirty–ninety, so "go to chapter thirty" goes nowhere — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/here.ts:12` (`WORDNUM`), `:14` (`numberOf`).
- **Mechanism:** `WORDNUM` lists one–twenty, first–tenth and last, but no thirty/forty/fifty/sixty/seventy/eighty/ninety (and `numberOf('hundred')` is also null). `partOf` therefore returns null for those chapters/pages.
- **Verification (node, neutral titles so the title-words fallback could not rescue it):** `partOf('go to chapter thirty')` → null, `partOf('go to chapter fifty')` → null, `partOf('go to page thirty')` → null; control `partOf('go to chapter 5')` works.
- **Distinct from** T70-19 ("twenty-one" lands on chapter 20 — compound parsing, *wrong* chapter vs *no* chapter here) and from T66's `pagesSaid` number words (different function, different list: `pagesSaid` in `understand.ts` has its own branches, and its file-count regex already has twenty/fifty/hundred — this is the `here.ts` navigation list).

### T72-5 — [L] The clock branch has no "what date is it / is today" form — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/chat.ts:116` (clock regex in `respond()`).
- **Mechanism:** the regex accepts `what time is it`, `what day is it`, `what is the date?`, `what's the time?`, but "what date is it?" and "what date is today?" match no alternative: the first branch needs `the` before the noun (`what('s| is) the (time|date|day)`), and the `what day is (it|today)` alternative is day-only.
- **Verification (node, regex verbatim):** "what date is it?" → false, "what date is today?" → false; controls "what time is it?" / "what day is it?" / "what is the date?" / "what's the time?" → true.
- **Distinct from** T68-6 ("what time is it now?" — "now" after "is it") and T65-25 (possessive "today's date"). Note: "what time is it right now?" is also false but is T68-6's class — not filed.

### T72-6 — [L] `aboutMe` has no "machine", "alive" or "chatbot" — "are you a chatbot?" gets no answer — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/chat.ts:401` (`aboutMe`, "are you" alternative).
- **Mechanism:** the "are you" alternative lists `online|offline|an? ai|ai|a bot|a robot|chatgpt|gpt|claude|connected|on the internet|using the internet|real|human` — no `machine`, `alive`, or `chatbot`.
- **Verification (node, regex verbatim):** "are you a machine?" / "are you alive?" / "are you a chatbot?" → false; controls "are you a robot?" / "are you human?" → true. "sentient"/"conscious" are also false but rarer — filed only for machine/alive/chatbot.
- **Distinct from** T71-8 (Gemini/Copilot — same alternative, different words) and from T70's `hidden.ts` AIMED note (the word "chatbot" appears in `hidden.ts:7-13` pattern 2, but that is the hidden-content detector flagging passages *aimed at* an AI, a different function and purpose — it does not make `aboutMe` answer "are you a chatbot?").

### T72-7 — [L] `NEG` has no "stop" — "stop watermarking these" still proposes the watermark — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:34` (`NEG` set).
- **Mechanism:** `NEG` is `['remove', 'without', 'no', 'dont', 'skip', 'drop', 'not', 'delete', 'undo']` — no `stop`. The negation guard therefore does not fire on "stop …ing", and the brick is proposed as if the user had asked for it.
- **Verification (node, end to end):** "stop watermarking these" proposes watermark CONFIDENTIAL; "stop rotating these" → rotate; "stop compressing these" → compress. Controls "do not watermark" / "without a watermark" drop the brick.
- **Distinct from** T69-5 ("never watermark" still proposes it — same guard, different word; "never" was filed there, "stop" was not). T69's drop of the 3-word NEG window stands (same guard as T69-5, re-checked).

### T72-8 — [L] Bare "legal" paper size is never heard — "set the paper to legal" does nothing — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/words.ts:31` (`BRICK_PHRASES` paper list).
- **Mechanism:** the paper phrase list has `'legal size'` but no bare `'legal'` — while bare `'a4'`, `'a3'`, `'a5'` are all present. The phrase matcher therefore finds no paper step for the bare word.
- **Verification (node, end to end):** "set the paper to legal" → no steps; controls "set the paper to a4" → paper a4, "set the paper size to legal" → paper legal.
- **Distinct from** T66-6 (bare "letter" — same list, different word; "letter" was filed there, "legal" was not).

### T72-9 — [L] `nameSaid` truncates a name at "and" — "called Sales and Marketing" names the file "Sales" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:58-59` (`nameSaid`).
- **Mechanism:** the lookahead `(?=$|[,.;]|\s+(?:and|then|with)\s)` ends the captured name at the first "and". "and" terminates by design to separate the next clause, but it also cuts legitimate names that contain it.
- **Verification (node, end to end):** "combine these into one pdf called Sales and Marketing" → name "Sales" (output file misnamed); control "called Q1 pack" → "Q1 pack".
- **Distinct from** T67-6 (over-capture: "into" is *not* a terminator — the opposite direction). T69's drop of `nameSaid` swallowing "for March" stands (same class as T67-6).

### T72-10 — [L] `book-ask`'s `ASKING` set has no record nouns — "total amount for orders" gets no answer — CHECKED IN CODE, VERIFIED AT GATE LEVEL

- **Files:** `src/agent/book-ask.ts:87` (`ASKING` set); `:170-173` (rest check).
- **Mechanism:** `askGrid` rejects a question when the leftover words after removing known words are non-empty (`rest.length → return null`). "orders", "invoices", "receipts" are not in `ASKING`, not column values, and not matched by any other gate, so they survive into `rest` and the question is rejected — even though the words carry no filtering information.
- **Verification (node, at gate level with real `askGrid`, 3-column Region/Amount/Date sheet; `gridOf` confirms kinds text/number/date):** "total amount for orders" / "for invoices" / "for receipts" → null; control "total amount for North" reaches the stub engine's `evaluate()` (throws, proving the harness gets that far).
- **Distinct from** T62-16 (trailing currency word — a different word class, currency, not record nouns) and from T60-13/T61-18 (sheet-side operation vocabulary — different lists).

### T72-11 — [L] `aboutApp`'s `NAMED` misses single lowercase function names — "where is stem defined" gets no answer — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/app-knows.ts:33` (`NAMED` regex).
- **Mechanism:** `NAMED` matches `src/…` paths, `name.ext`, camelCase (`[a-z]+[A-Z]\w*`) and snake_case (`[a-z]+(?:_[a-z0-9]+)+`) — but a single all-lowercase word with no underscore, dot or slash matches none of the four alternatives, so `aboutApp` returns false and the question is not recognised as a code question.
- **Verification (node):** "where is stem defined" / "where is terms defined" / "where is retrieve defined" → `aboutApp` false; control "where is formulaOf defined" → true.
- **Distinct from** T69-7 (PascalCase) and T70-4 (SCREAMING_SNAKE_CASE) and T70-5 (bare sub-path) — each is a different `NAMED` alternative gap; this is the remaining shape, the plain lowercase identifier.

### T72-12 — [L] `disagree()` is sign-blind — "-$500" vs "$500" is not a contradiction — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts:14` (`money()`), `:26` (`disagree()`).
- **Mechanism:** `money()` matches an optional currency symbol then digits, with no sign handling: the `-` in "-$500" and the parentheses in "($500)" are simply not captured, so both read as 500 and `disagree()` returns false.
- **Verification (node):** `disagree('how much did we pay?', ['Total -$500' vs 'Total $500'])` → false; `('Total ($500)' vs 'Total $500')` → false; controls (-$500 vs $600, $500 vs $600) → true.
- **Distinct from** T52-1 (ontology `totalOf` sign handling — a document reader, not the contradiction check), T51-3 (Your Files `readAmount` — different function), and T59-7 (other `money()` misreadings: decimal-comma, Indian grouping, one-decimal, suffix-currency — different shapes). Filed separately from T72-13 per the T51-3/T52-1 precedent (same sign-flip shape, different function/surface).

### T72-13 — [L] `grounded()` is sign-blind — a "-$500" answer passes against a "$500" file — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/find.ts:259-265` (`grounded()`, `nums()`).
- **Mechanism:** `nums()` is `s.match(/\d[\d,.]*\d|\d/g)` — it strips signs before comparing, so the answer's "-500" and the file's "500" normalise to the same token and the guard passes an answer that contradicts the cited file.
- **Verification (node):** `grounded('-$500', [{text:'Total $500'}])` → true (wrongly passes); `grounded('The total is -500.', [{text:'The total is 500.'}])` → true; control "$500" → true.
- **Distinct from** T52-1/T51-3 (document readers — this is the model-answer guard) and from T72-12 (same sign-flip shape, different function/surface: `disagree()` compares two files, `grounded()` vets a model answer against its citations).

### T72-14 — [L] `sidesOf` splits at the first "and" — "compare sales and marketing with engineering" compares "sales" against "marketing with engineering" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/agent/compare.ts:13-15` (`sidesOf`).
- **Mechanism:** the separator alternation is `(?:with|to|and|vs\.?|versus|against)` and the left side is lazy (`(.+?)\s+…`), so the *first* "and" — the one inside the left-hand name — wins as the separator.
- **Verification (node):** `sidesOf('compare sales and marketing with engineering')` → `["sales", "marketing with engineering"]`; `compare(...)` end to end → null; control "compare December invoices with November" splits correctly.
- **Distinct from** T65-7 (three-party "between…and…" in `askOf`/`partiesOf` — different function, different failure).

### T72-15 — [L] Bare "Expiry:" has no due on either surface, and the file's sender is recorded as "Expiry" — CHECKED IN CODE, VERIFIED IN NODE

- **Files:** `src/library/sort.ts:133` (`dueRe`); `src/agent/ontology.ts:74-77` (`dueOf`).
- **Mechanism:** Your Files' `dueRe` is `expir(?:es|y date|ation date)` and Ask's `dueOf` lists `expires?(?: on)?|expiry date` — neither accepts bare "expiry" followed by a date. The date is still read (as a plain date), and the sender-capture regex then takes the label word as the party.
- **Verification (node):** library `factsOf('Expiry: March 4, 2026')` → `{date:'2026-03-04', party:'Expiry'}` with **no due**; Ask `factsOf(...).due` → undefined; control "Expiry date: March 4, 2026" → due on both.
- **Consequence:** the live victim is Your Files plus the Vault's `due:soon`/`due:past` filters — the file never appears in either. T70's drop that ontology `dueOf` label gaps are latent stands (Facts.due is never read in `src/agent/`); this item is filed on the Your Files/Vault side only.
- **Distinct from** T58-8 (bare "Due:" — a different label word, different regex branch).

---

## Areas covered, no new item

- **Ask/question surfaces, end to end:** `src/agent/` — SAME map, `asksFor`, `grounded()`, `sentencesOf`, `formulaOf`, `aboutMe`, `chapters()`, Mermaid, every stop list, label list, currency list, unit list, suffix list and branch enumerated and checked for the same missing-shape blind spots. 15 items above; the rest of the lists are complete for the shapes tested.
- **Date/amount parsing:** `src/agent/when.ts` (`whenSaid`/`datesIn`), `src/library/sort.ts` (`factsOf`/`readDate`/`readAmount`), `src/agent/ontology.ts` (`dueOf`/`totalOf`), `src/agent/evidence.ts` (`money`/`counts`/`disagree`/`asksFor`). No further gap beyond T72-3, T72-12, T72-15.
- **Mermaid/draw:** `src/draw/mermaid.ts` end to end, `src/formats/diagrams.ts`, `src/formats/open-more.ts`, `src/workspaces/draw.ts` paste/open paths. Only T72-1.
- **Sheet questions:** `src/agent/book-ask.ts` (`gridOf`/`askGrid`/`askCell`/`askBooks`/`fromModel`, `ASKING`, `every`). Only T72-10; "by day" is T63-21's class — see drops.
- **High-or-above sweep — nothing found.** No silent data loss/corruption, crash/hang, or security-boundary hole beyond what is already on record in the veins covered. The strongest item is T72-1 (ML, stack overflow on a ~10k-node diagram, caught on paste, cryptic on file open); every other path swept here is a pure reader whose worst case is a wrong or missing answer.

## Checked and dropped (with the re-verification that killed them)

- **"Total sales by day" — dropped, T63-21's class, and explicitly dropped three times already.** T64: "Verified at gate level: `by=\"day\"` matches no column and fails the `every` test (`/^(month|year)$/`), so `askGrid` returns null — the same `every`-mechanism T63-21 files for quarter/week. A fix adding groupings there would be expected to cover day too." T65 and T67 record the same drop. My gate-level verification agrees; no new mechanism — not filed.
- **"units"/"copies" in `counts()` — dropped, T66's drop ledger.** T66: **"Dozen"/"copies" and other count nouns in the contradiction check — dropped, same family as T60-7, T62-14 and T64-7: `counts()` knows a fixed noun list and each filed gap is one more noun; no new mechanism was found."** T67 re-verified the drop stands. "units" is one more noun in the same fixed list — not filed.
- **"delivery/payment/signing/effective date" in `asksFor` — dropped, T66-3 already documents the family.** T66-3 ("asksFor has no 'due date'") states in its own mechanism text: 'The same hole covers "payment date", "invoice date", "signing date" and "delivery date" — every `<noun> date` phrasing.' "effective date" is the same list, same mechanism, one more noun — not filed.
- **Square/area units in calc** ("convert 5 square meters to square feet") — dropped: T69's drop ledger records multi-word unit spellings as the same class as T64-13 (stone/pint/quart/acre/hectare). T69 also dropped "convert 5 m/s to miles per hour" on the same ground. Verified "convert 5 m/s to mph" works (`=CONVERT(5,"m/s","mph")`).
- **Stamp "top right"** — dead: `src/workflow/steps.ts:88` defaults stamp `spot` to `'tr'`; T70 re-verified.
- **Combine "by date" order** — dead: combine brick order options are only name/kind/as-is (`src/bricks/builders.ts:311`); no date ordering exists to read.
- **"what time is it right now?"** — same class as T68-6 ("now" after "is it"); not filed.
- **"are you sentient/conscious?"** — same list as T72-6; filed only for machine/alive/chatbot.
- **41+-character token blanking in chat** — already H1-5 (per T57's drop note).
- **T64's "Bank of America" extension note, T62's "Expiration date" correction, T60's "März" character-class correction** — stand as recorded; no new evidence for or against.
- **T70's drop that ontology `dueOf` label gaps are latent** (Facts.due never read in `src/agent/`) — stands; T72-15 is filed on the Your Files/Vault side only.
- **T69's drops re-checked and standing:** NEG 3-word window (same guard as T69-5); `nameSaid` swallowing "for March" (same class as T67-6 — T72-9 is the opposite direction, "and" as terminator); "maj" on the Ask side (T57-3's class); sheet values over 80 chars (same guard as T65-16); "who created you" (same class as T68-5 — T72-6 is the different "are you" alternative, per T71-8's precedent).
- **T71's drops re-checked and standing:** book-ask 80-char long end (same line/guard as T65-16); T55's `factsOf` `v < 1e9` cap; T56's Ask currency-fallback guess (overturned only for the "(EUR)" case by T59-8); T63/T64/T70 `quoteAnswer` sentence-scoring lists; sanitizer element/content-type ledger (T19-3, T21-1, T23-1, T27-1, T22-1, T28-3, T24-1/T26-2, T36/T51/T52/T53, re-checked by T55) — no sanitizer code was read this sweep and no new element/content type turned up.
- **T19–T71 drop ledgers spot-checked:** the overturn pattern held — no further drop was found to be wrong on re-reading, except that three of my own candidates turned out to be already dropped (above). `scanPage` (`src/core/content.ts`) was checked for unexamined ground: already swept (H2-9, T17-8, T22-5, T23-4, T24-4) — nothing new.

## Open item (not a finding)

- **CONVERT engine codes (T71's open item) — still unverified.** `formulaOf` emits e.g. `=CONVERT(2,"wk","day")`, `=CONVERT(2,"km/h","m/s")`, `=CONVERT(2,"kbyte",…)` (`src/agent/calc.ts:32`); the engine dispatches CONVERT to `F.CONVERT` from `@formulajs/formulajs` (`src/office/formula.ts:4,924`, package `^4.6.1` per `package.json:29`); no `node_modules` in the clone and no vendored copy on this machine. Web search on 2026-12-09 returned only the Excel/LibreOffice/Google CONVERT tables, not formulajs's own unit table — Excel's time units are yr/day/hr/mn/sec (no "wk"), Google Sheets' are sec/min/hr/day/yr (also no week) — suggestive that "wk" may fail, but that is **not** evidence about formulajs itself. A fetch of the minified v4.6.1 browser bundle from jsDelivr (`cdn.jsdelivr.net/npm/@formulajs/formulajs/lib/browser/formula.min.js`) returned the bundle text but no `CONVERT`/`kbyte`/`Mbyte` string was findable in the fetched portion, so the unit table still cannot be established from here. **Do not file it.** It needs a sweep with the dependency installed.
