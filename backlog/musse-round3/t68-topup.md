# T68 top-up — PDFBrick 1.1 round-3 bug hunt

- **Pin:** dev-1.1 @ 26b671a, verified with `git rev-parse HEAD` before starting. Read-only; nothing pushed, fixed, or filed.
- **Method:** re-read ALL landed tables in `hunters8/` (h1–h9, t1–t67, gate-round3.md — 711 finding headers, plus the drop ledgers); re-read `src/agent/` end to end (calc, when, compare, ontology, understand, words, evidence, book-ask, here, chat, find, meaning, agent, app-knows, commands, memory, packs, hidden, guide, en, ask-settings, ask-ui, chat-ui, memory-ui), `src/workflow/steps.ts` (combine/metadata/stamp params), `src/bricks/builders.ts` (combine `into` options), `src/library/sort.ts` (`readDate`/`factsOf`) and `src/office/formula.ts` (lexer/parser, for the implicit-multiplication trace). Verified 27 of 29 findings in node with verbatim copies of the app code (`/tmp/t68/v1.cjs`, `/tmp/t68/v1b.cjs`, `/tmp/t68/v1c.cjs`, `/tmp/t68/v2.mts` + `/tmp/t68/v2b.mts` running the real `ontology.ts`/`when.ts` under node 24 type-stripping with only a `Capped` stub, `/tmp/t68/v3.cjs`); the remaining two (T68-22, T68-25) are direct code reads with exact line references plus node-verified regexes. No live runs (no node_modules in the clone, no Windows box).
- **Count: 29 new — 0 C, 0 H, 0 M, 2 ML, 27 L.** Running total on record: 2,755 (per T67) + 29 (T68) = **2,784** (2,783 if T28-2 is dropped per T35's note that it duplicates hunters7 H2-3).
- **No High or above found.** Every path swept here is a pure reader, question router, flow proposer or sheet-question rule: the worst cases are a wrong answer (T68-25, T68-28) or a silently dropped question or setting, and the strongest items are T68-28 (a comparison-first message drops the second question entirely) and T68-25 ("most common" answered as highest total).

## Findings

### T68-1 — [L] "How many tools are available" never gets the direct count answer — the guard compares stemmed terms against an unstemmed allowlist — VERIFIED IN NODE

- **Files:** `src/agent/app-knows.ts` (`counted()`, tools branch: regex requires `how many|which|what|list|all` + `tools`, guard allowlist `/^(tool|have|there|available|list|includ|offer|come|group|kind|total)$/`), `src/agent/find.ts:29-40` (`terms()` stems every word).
- **Mechanism:** the guard runs over `terms(q)` — stemmed words — but its allowlist holds the unstemmed word `available`. `terms('how many tools are available')` is `['tool', 'availabl']` (`available` loses its final `e` in `stem()`), and `availabl` matches neither `META` nor the allowlist, so the guard fails and the tools-count branch is skipped. The question falls through to general retrieval, which may or may not answer it from the docs, instead of the sure count.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `terms`/`stem`/guard): `terms('how many tools are available')` → `['tool', 'availabl']`; guard → `false`; controls `toolsGuard('how many tools are there')` → `true`, `toolsGuard('list the tools')` → `true`.
- **Distinct from H6-2** (15 of 82 tools are not commands) and from T63-4 (missing question words in a stop list): this is a stem-vs-allowlist mismatch inside one guard, where the regex and the guard disagree about one word. **Checked in code** + verified in node.

### T68-2 — [L] "What is the version?" misses the direct version answer — the version regex needs the words adjacent — VERIFIED IN NODE

- **Files:** `src/agent/app-knows.ts` (`counted()`, version branch: `/\b(what|which) version\b|\bversion (number|is this|am i)\b/i`).
- **Mechanism:** the first alternative needs `what version` adjacent and the second needs `version` followed by `number|is this|am i`. "What is the version?" and "What's the version?" match neither, so the sure branch is skipped and the question goes to general retrieval, which has no version fact to quote (the version lives in `__APP_VERSION__`, only the branch reads it).
- **Verification** (`/tmp/t68/v1.cjs`, verbatim regex): `versionRe('what is the version?')` → `false`, `versionRe("what's the version?")` → `false`; controls `versionRe('what version is this')` → `true`, `versionRe('which version am I on')` → `true`.
- **Distinct from T68-1** (a guard failure on a different branch of the same function): this is the regex itself, not its guard, and the missing shape is the most natural phrasing of the question. **Checked in code** + verified in node.

### T68-3 — [L] "How can I use this" and "how does it work" are not recognised as help — the help branch knows only "how do" and "how does this work" — VERIFIED IN NODE

- **Files:** `src/agent/find.ts` (`intent()`, help branch: `/^(help|what can you do|how do (i|you) use|how does this work)\b/`).
- **Mechanism:** the help regex allows `how do (i|you) use` but not `how can (i|you) use`, and `how does this work` but not `how does it work`. Both miss, so `intent()` falls through to the question test (`how` starts a question) and the message is searched in the files instead of answered with the help text.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `intent`): `intent('how can I use this', false)` → `'ask'`, `intent('how does it work', false)` → `'ask'`; controls `intent('how do I use this', false)` → `'help'`, `intent('how does this work', false)` → `'help'`.
- **Distinct from T64-12** (non-English greetings): same function, a different branch — the help starters, not the greeting list — and both missing shapes are English. **Checked in code** + verified in node.

### T68-4 — [L] "Hi there", "hello there" and "good night" are searched in the files — the hello branch needs the whole message to be one listed greeting — VERIFIED IN NODE

- **Files:** `src/agent/find.ts` (`intent()`, hello branch: `/^(hi|hello|hey|salam|thanks|thank you|thx|ok|okay|good (morning|evening|afternoon))\b[!. ]*$/`).
- **Mechanism:** the regex is anchored to the whole message (`[!. ]*$` after the greeting), so any greeting with a word after it fails: "hi there" and "hello there" have `there` after the greeting, and "good night" is not in the `good (...)` list at all (only morning/evening/afternoon). All three return `'ask'` and are searched in the files. The meaning-based `nearestIntent` lists 'hi there' as a hello example, but it only runs when the meaning model is present.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `intent`): `intent('hi there', false)` → `'ask'`, `intent('hello there', false)` → `'ask'`, `intent('good night', false)` → `'ask'`; control `intent('hi', false)` → `'hello'`.
- **Distinct from T64-12** (French/Spanish/Italian/Hindi greetings): those are foreign words missing from the list; these are the commonest English multi-word greetings, failing on the whole-message anchor and one missing word. **Checked in code** + verified in node.

### T68-5 — [L] "What is your name?" is searched in the files — `aboutMe` knows "who are you" but no name question — VERIFIED IN NODE

- **Files:** `src/agent/chat.ts` (`aboutMe`, `src/agent/chat.ts` near the end: the `who (made|built|are|is) (you|this)` and `what are you` alternatives).
- **Mechanism:** `aboutMe` covers "who are you", "what are you", "who made you" and "how do you work", but no alternative matches "what is your name" / "what's your name". The question is not recognised as about-Ask itself, so it is searched in the folder index instead of answered plainly.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `aboutMe`): `aboutMe('what is your name?')` → `false`, `aboutMe("what's your name?")` → `false`; control `aboutMe('who are you?')` → `true`.
- **Distinct from H1-2** ("are you online?" answered wrongly): that is a wrong answer from a branch that fires; this is a branch that never fires for the name question. **Checked in code** + verified in node.

### T68-6 — [L] "What time is it now?" is searched in the files — the clock branch allows "now" after the noun but not after "is it" — VERIFIED IN NODE

- **Files:** `src/agent/chat.ts:141` (the clock branch regex).
- **Mechanism:** the first alternative is `^(what('s| is) the |whats the )?(time|date|day)( is it| today| now| is today)?\s*\??$` — after "time", only one of `is it`, `today`, `now`, `is today` may follow, then end of string. "What time is it now?" takes `is it` and then has `now` left over, so it fails; the second alternative `^what time is it\??$` fails on `now` too. "What is the time now?" works (the `now` alternative), so the two phrasings disagree.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim clock regex): `CLOCK('what time is it now?')` → `false`; controls `CLOCK('what is the time now?')` → `true`, `CLOCK('what time is it?')` → `true`, `CLOCK('what is the time?')` → `true`.
- **Distinct from T67-8** (imperative starters "tell/show me the time") and from T65-25 (the possessive "today's date"): same regex, a different missing shape — a trailing "now" after "is it". **Checked in code** + verified in node.

### T68-7 — [L] "Go to the first page" and "go to the last page" name no part — `partOf` has no first/last-page branch — VERIFIED IN NODE

- **Files:** `src/agent/here.ts:38-41` (`partOf`, page branches are digits-only plus "this/current page").
- **Mechanism:** the page branches handle "page 5", "pages 3 to 7" and "this page", and the chapter branches handle "the last chapter" (via `numberOf('last') === -1`), but there is no branch for "the first page" or "the last page" at all. Both return null, so `respond()` answers "I couldn't find that part of this file" for the two most basic page requests. (`pagesSaid` in `understand.ts` does know "last page" — for flows only; the open-file path does not.)
- **Verification** (`/tmp/t68/v1.cjs` + `/tmp/t68/v1b.cjs`, verbatim `partOf`/`chapters` with a stub `Here`): `partOf('go to the first page', …)` → `null`, `partOf('go to the last page', …)` → `null`; control `partOf('go to chapter 2', …)` → `{title: 'Chapter 2 Methods.', from: 2, to: 5}`.
- **Distinct from T67-4** (word numbers in the range/single branches: "page three") and from T67-5 (bare-numbered headings): this is not a number spelling — "first"/"last" as a page is a branch that does not exist. **Checked in code** + verified in node.

### T68-8 — [L] "Go to the start" / "go to the end" name no part — `docAsk` advertises them, `partOf` cannot find them — VERIFIED IN NODE

- **Files:** `src/agent/here.ts:99-103` (`docAsk`, go list includes `start|beginning|end`), `:36-92` (`partOf`, no start/end branch).
- **Mechanism:** `docAsk` recognises "go to the start", "go to the end" and "go to the beginning" as go requests, but `partOf` has no branch for a file edge: the page branches need a number, the chapter branches need a chapter, the title branch needs a chapter title containing the word. All three return null, so the reply is "I couldn't find that part of this file" for a request whose answer is trivially page 1 / the last page. (In v1's first stub "go to the beginning" matched by accident, because a chapter was titled "The beginning of everything" — re-tested with neutral chapter titles in `/tmp/t68/v1b.cjs`, where it returns null like the others.)
- **Verification** (`/tmp/t68/v1b.cjs`, verbatim `partOf` with neutral titles): `partOf('go to the beginning', …)` → `null`, `partOf('go to the start', …)` → `null`, `partOf('go to the end', …)` → `null`, `partOf('summarize the beginning', …)` → `null`.
- **Distinct from T68-7** (first/last *page*): same function, a different advertised word — the file edges `docAsk` lists, which have no branch at all rather than a missing number form. **Checked in code** + verified in node.

### T68-9 — [L] "Go to the introduction / conclusion / contents / appendix" names no part without a contents list — `docAsk` advertises them, `chapters()` never records them — VERIFIED IN NODE

- **Files:** `src/agent/here.ts:99-103` (`docAsk`, go list includes `introduction|conclusion|contents|appendix`), `:17-24` (`chapters`, heading scan only recognises `Chapter|Part|Section N`), `:85-91` (`partOf`, title branch matches only against the chapter list).
- **Mechanism:** the title branch of `partOf` can only match a part that `chapters()` returned. `chapters()` only records outline entries or `Chapter|Part|Section` headings, so a book whose pages open "Introduction", "Conclusion", "Contents" or "Appendix A" has none of them in the list, and the title match finds nothing. Verified even with a page whose text starts "Contents\nChapter 1 ... Chapter 2 ...": still null.
- **Verification** (`/tmp/t68/v1.cjs` + `/tmp/t68/v1c.cjs`, verbatim `partOf`/`chapters`/`docAsk`): `partOf('go to the introduction', …)` → `null`, `partOf('go to the conclusion', …)` → `null`, `partOf('go to the contents', …)` → `null` (even with a Contents page), `partOf('go to the appendix', …)` → `null`; control `docAsk('go to the appendix')` → `{kind: 'go'}` — the request is recognised and then not found.
- **Distinct from T67-5** (bare-numbered headings "1. Introduction"): that is a heading *shape* the scan misses; this is four heading *words* `docAsk` promises and the scan never looks for, even when the heading is there in plain words. **Checked in code** + verified in node.

### T68-10 — [L] A page range joined by an em-dash names no part — "pages 3—7" fails where "pages 3–7" works — VERIFIED IN NODE

- **Files:** `src/agent/here.ts:38` (`partOf`, range branch `(?:-|–|to|through)` — hyphen and en-dash only).
- **Mechanism:** the range branch admits `-` and `–` but not the em-dash `—`, the dash Word's auto-correct produces. "Summarize pages 3—7" matches neither the range nor the single-page branch and returns null. Its sibling `pagesSaid` in `understand.ts:47` normalises `–|—` to `-` before matching, so the flow path handles the same dash and the open-file path does not.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `partOf`): `partOf('summarize pages 3—7', …)` → `null`; control `partOf('summarize pages 3–7', …)` → `{title: 'Pages 3–7', from: 2, to: 5}`.
- **Distinct from T64-11** ("pages 3 and 5" — the missing non-contiguous-list branch) and from T67-4 (word numbers): this is one separator character missing from a branch that already exists. **Checked in code** + verified in node.

### T68-11 — [L] "Go to the third page" names no part — an ordinal before "page" has no branch, though ordinals before "chapter" work — VERIFIED IN NODE

- **Files:** `src/agent/here.ts:38-41` (`partOf`, page branches are digits-only), `:44-45` (chapter branches accept `the ([a-z]+) (chapter|part|section)` with `numberOf`, whose `WORDNUM` table holds first–tenth).
- **Mechanism:** "go to the third chapter" works — the `the … chapter` branch reads `third` via `numberOf`. "Go to the third page" has no equivalent branch: the page branches need digits after `page`, and `the third page` matches neither them nor any chapter branch, so it returns null. The ordinal table is right there in the same file, unused for pages.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `partOf`): `partOf('go to the third page', …)` → `null`; control `partOf('go to chapter 2', …)` works, and `numberOf('third')` is 3 in the same file.
- **Distinct from T67-4** ("go to page three" — the word number *after* "page"): this is the ordinal *before* "page", a different word order needing a different branch. **Checked in code** + verified in node.

### T68-12 — [L] "Head to chapter 2" and "flip to page 5" are not go requests — `docAsk`'s verb list has no "head" or "flip" — VERIFIED IN NODE

- **Files:** `src/agent/here.ts:99-103` (`docAsk`, go verbs: `go|jump|take me|skip|turn|move|show me|open|bring me|navigate`).
- **Mechanism:** "head to" and "flip to" are ordinary ways to say go-to in a reader, but neither verb is in the list, so `docAsk` returns null and the request is searched in the folder index instead of moving the reader. ("Flip" is known elsewhere as a brick word — `reverse`'s "flip order" — but not as a go verb here.)
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `docAsk`): `docAsk('head to chapter 2')` → `null`, `docAsk('flip to page 5')` → `null`; control `docAsk('go to chapter 2')` → `{kind: 'go'}`.
- **Distinct from T67-8** (missing starters in the chat clock branch): a different list in a different function — the go-verb list, not the clock starters. **Checked in code** + verified in node.

### T68-13 — [L] "Keep the last 3 pages" drops the page choice — `pagesSaid` has a first-N branch and a last-page branch, but no last-N branch — VERIFIED IN NODE

- **Files:** `src/agent/understand.ts:47-57` (`pagesSaid`: first-N branch, "first page", "last page", then the digit list branch).
- **Mechanism:** "keep the first 3 pages" returns `1-3` and "keep the last page" returns `last`, but "keep the last 3 pages" matches none of the branches: the first-N regex needs `first`, the "last page" regex needs `page` immediately after `last`, and the list branch needs digits after `pages`. It returns null, so `understand.ts:112` drops the `pages` step outright and the flow keeps every page, with no question asked.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `pagesSaid`): `pagesSaid('keep the last 3 pages')` → `null`; controls `pagesSaid('keep the first 3 pages')` → `'1-3'`, `pagesSaid('keep the last page')` → `'last'`.
- **Distinct from T66-5** ("first fifteen pages" — word numbers above ten in the first-N branch) and from T67-7 (word numbers in the list branch): this is a whole missing branch — last-N — not a number spelling inside an existing one. **Checked in code** + verified in node.

### T68-14 — [L] A date with its day in words is invisible in Ask — "March fourth, 2026" has no date — VERIFIED IN NODE

- **Files:** `src/agent/when.ts:66-76` (`datesIn`, all four branches need digits for the day).
- **Mechanism:** the month-name branches are `\b${name}\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b` and the day-first mirror — the day must be digits, with an optional ordinal suffix. "March fourth, 2026" and "the fourth of March 2026" match neither, so a file dated that way has no date in Ask (`fromThen` falls back to the file's modified date, `dueOf` misses it).
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `datesIn`): `datesIn('March fourth, 2026')` → `[]`, `datesIn('the fourth of March 2026')` → `[]`; control `datesIn('March 4, 2026')` → `[1772582400000]`.
- **Distinct from T59-6** ("4th of March 2026" — digit ordinal plus "of") and from T60-9 ("March 4th of 2026"): those are digit ordinals; this is the day spelled out as a word, which no branch reads. **Checked in code** + verified in node.

### T68-15 — [L] "Invoices from the previous 30 days" has no span — the N-unit branch knows "last" and "past" but not "previous" — VERIFIED IN NODE

- **Files:** `src/agent/when.ts:33-36` (`whenSaid`, `(?:the )?(?:last|past) (\d{1,3}) (day|week|month)s?`).
- **Mechanism:** the singular branch above it accepts `this|last|past|previous` before week/month/year, but the numbered branch accepts only `last|past` before N days/weeks/months. "The previous 30 days" matches neither, so `whenSaid` returns null and the question is answered unfiltered (or not at all on the `askOf` path).
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `whenSaid`, now = 9 Dec 2026): `whenSaid('invoices from the previous 30 days', NOW)` → `null`; controls `whenSaid('invoices from the last 30 days', NOW)` and `('... past 30 days', …)` both return the 30-day span.
- **Distinct from T62-3** ("2 weeks ago" — no span for "ago"): a different missing word in a different branch — "previous" in the N-unit branch, where the sibling singular branch already accepts it. **Checked in code** + verified in node.

### T68-16 — [L] A second question starting with an imperative is never split — "what is the rent and tell me the due date?" is searched as one question — VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts` (`parts()`, the `and|also|plus` split lookahead is `(?:what|when|where|who|which|how|is|are|does|do|did|can)`).
- **Mechanism:** the split after "and" only fires when the next part starts with a question word or auxiliary. "And tell me…", "and show me…", "and give me…" start with an imperative, so `parts()` returns the whole message as one part and it is searched as a single question, which matches neither half well.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `parts`): `parts('what is the rent and tell me the due date?')` → `['what is the rent and tell me the due date?']`, same for "and show me the due date?"; control `parts('what is the rent and what is the due date?')` → `['what is the rent?', 'what is the due date?']`.
- **Distinct from T64-10** ("and the …" is never split): that is a part starting with "the"; this is a part starting with an imperative verb — a different missing starter in the same lookahead list. **Checked in code** + verified in node.

### T68-17 — [L] A question asking five things is never split — `parts()` caps at four — VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts` (`parts()`: `bits.length >= 2 && bits.length <= 4 ? … : [s]`).
- **Mechanism:** the split only stands when the message breaks into 2–4 parts. Five or more parts — five questions joined by "?" or "and" — fall back to `[s]`, the whole message as one question, so none of the five is answered on its own.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `parts`): `parts('what is a? what is b? what is c? what is d? what is e?')` → one element (the whole string, unsplit).
- **Distinct from T68-16** (a missing starter in the split lookahead) and from T64-10 (a missing "and the" shape): this is the count guard, not the splitter — the split succeeds and is then thrown away for being too long. **Checked in code** + verified in node.

### T68-18 — [L] The contradiction check's count reader never sees document or money nouns — "5 invoices" vs "6 invoices" is never a disagreement — VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts` (`counts()`, unit list: `days?|weeks?|months?|years?|hours?|people|employees|pages|items|percent|%`).
- **Mechanism:** `counts()` only extracts a number followed by a time, people, page, item or percent unit. "5 invoices", "6 contracts", "3 copies", "10 dollars", "4 units", "2 files" match no unit, so `disagree()` gets empty value sets for both files and never flags the contradiction — two files giving different invoice counts, dollar amounts or copy counts are shown as agreeing.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `counts`): `counts('5 invoices and 6 invoices')` → `[]`, `counts('5 copies and 6 copies')` → `[]`, `counts('10 dollars and 20 dollars')` → `[]`; control `counts('5 pages and 6 pages')` → `['5 page', '6 page']`.
- **Distinct from T60-7** (`%`, minutes, seconds), **T62-14** (physical quantities kg/litres/metres) and **T64-7** ("times"): each of those is a missing unit class in the same regex; this is the document/money/count-noun class, which none of them names. **Checked in code** + verified in node.

### T68-19 — [L] `asksFor` has no "balance" — "what is the balance?" is not a money question, so no disagreement is ever checked — VERIFIED IN NODE

- **Files:** `src/agent/evidence.ts` (`asksFor()`, money words: `how much|cost|price|amount|total|rent|fee|pay|paid|salary|charge`).
- **Mechanism:** "balance" is not in the money list (and matches no date or count word either), so `asksFor('what is the balance?')` returns null and `disagree()` never runs — two files giving different balances are never flagged as contradictory.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `asksFor`): `asksFor('what is the balance?')` → `null`; control `asksFor('what is the total?')` → `'money'`.
- **Distinct from T66-3** ("due date" missing from `asksFor`): same function, a different missing word in the money list — and "balance" is the word invoices actually print ("balance due" is already a total label in `ontology.ts`). **Checked in code** + verified in node.

### T68-20 — [L] Ask has no sum verb "charge" or "cost", and "bill" is read as the kind instead — "what did Acme charge us" returns null, "what did Acme bill us" returns a list, not a sum — VERIFIED IN NODE, END TO END

- **Files:** `src/agent/ontology.ts` (`askOf`, sum words: `how much|total|sum|spent|spend|paid|pay|owe|owed|add up`; kind words: invoice `/\binvoices?\b|\bbills?\b/`).
- **Mechanism:** with no "how much"/"total" in the question, the sum flag depends on the verb. "Charge" and "cost" are in neither the sum list nor any kind list, so `askOf` returns null (no kind, no party-sum, no amount bound) and the question falls to a word search. "Bill" is worse: it matches the invoice kind regex (`bills?`), so `askOf` returns `{kind: 'invoice', sum: false}` — a list of Acme's invoices, not the amount billed.
- **Verification** (`/tmp/t68/v2.mts`, real `ontology.ts` + `when.ts` under node 24 type-stripping, stub docs with Acme invoices): `askOf('what did Acme charge us')` → `null`, `askOf('what did Acme cost us')` → `null`, `askOf('what did Acme bill us')` → `{kind: 'invoice', party: 'Acme Supplies Ltd', span: null, sum: false}`; controls `askOf('what did we pay Acme')` → `{party: 'Acme Supplies Ltd', sum: true}`, `askOf('how much did Acme charge us')` → `sum: true` (the "how much" rescues it).
- **Distinct from T60-11** (missing *kinds* for expenses/payments/costs/purchase orders): this is the *sum-verb* list, and "bill" is a verb/kind collision, not a missing kind. **Checked in code** + verified in node.

### T68-21 — [L] Ask has no kind for leases, memos or policies — "all leases" returns null — VERIFIED IN NODE, END TO END

- **Files:** `src/agent/ontology.ts` (`KIND_WORDS`: invoice, receipt, quote, contract, cv, statement, report, form, letter — no lease, memo, policy, certificate).
- **Mechanism:** `askOf` finds no kind and (with no party, sum or amount bound) returns null, so "all leases", "all memos" and "all policies" are not even recognised as kind questions, although a lease is a contract and the files are kinded as such when their text scores high enough.
- **Verification** (`/tmp/t68/v2.mts`, real `ontology.ts`): `askOf('all leases')` → `null`, `askOf('all memos')` → `null`, `askOf('all policies')` → `null`; controls `askOf('all contracts')` → `{kind: 'contract', …}`, `askOf('all invoices')` → `{kind: 'invoice', …}`.
- **Distinct from T60-11** (expenses/payments/costs/purchase orders) and from **T65-8** (credit/debit/delivery notes): different words in the same list — leases, memos and policies are the remaining everyday document kinds with no entry. **Checked in code** + verified in node.

### T68-22 — [L] "Set the title to Final Report" makes a Set-properties step that sets no title — `understand()` never reads metadata values from the wording — CHECKED IN CODE

- **Files:** `src/agent/understand.ts` (the settings `switch`: cases for compress, rotate, watermark, stamp, paper, blank, pages, combine — no `metadata` case), `src/workflow/steps.ts:66` (`metadata` defaults: `{ title: '{name}', author: '', subject: '' }`).
- **Mechanism:** the `metadata` brick is found (its phrases include `title` and `author`), but no case in the switch extracts a value from the wording, so the step keeps its defaults: title `{name}` (the file's own name), author empty, subject empty. "Set the title to Final Report", "set the author to Acme" and "set the subject to Q1" all propose a step that, run as proposed, leaves the title as the filename and sets no author or subject. The flow card shows the defaults, so a careful user can fix it by hand — the agent still did not read what was said.
- **Verification:** code read — the eight `case` labels in `understand.ts` were enumerated and none is `metadata`; the defaults were read at `steps.ts:66`. (Not node-run: `understand()` needs the brick registry's `defaults()`.)
- **Distinct from T66-8** ("Rotate 270 degrees" turns 90 — a degree value never read): same shape (a value in the wording never reaching the step's params) on a different brick, where the value is a whole title/author/subject rather than a number. **Checked in code.**

### T68-23 — [L] "Set the subject to Q1" makes no step at all — "subject" is not a metadata phrase — VERIFIED IN NODE

- **Files:** `src/agent/words.ts` (`BRICK_PHRASES` `metadata`: `properties, property, metadata, title, author` — no `subject`), `src/workflow/steps.ts:66-67` (the metadata brick has a `subject` field).
- **Mechanism:** the brick supports a subject, but no phrase names it, so "set the subject to Q1" matches no brick and `understand()` answers "What should happen to the files?" — while "set the title to Q1" and "set the author to Acme" both find the metadata brick.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `BRICK_PHRASES`/`tokens`/`findPhrase` + the `understand()` brick-finding loop): `bricksFound('set the subject to Final Report')` → `{found: []}`; controls `bricksFound('set the title to Final Report')` → `{found: ['metadata']}`, `bricksFound('set the author to Acme')` → `{found: ['metadata']}`.
- **Distinct from T68-22** (metadata *values* never extracted once the brick is found): this is the brick never being found at all, for a field the brick itself offers. **Checked in code** + verified in node.

### T68-24 — [L] "Append these PDFs" makes no flow — "append" is not a combine word — VERIFIED IN NODE

- **Files:** `src/agent/words.ts` (`BRICK_PHRASES` `combine`: `combine, merge, join, put together, one file, single file, into one, all together, together, bundle, gallery, one report, collect, compile, stitch` — no `append`).
- **Mechanism:** "append" is the ordinary verb for adding pages to the end of a PDF, but it matches no combine phrase and no other brick, so `understand()` finds no steps and asks "What should happen to the files?" — while "combine these PDFs" and "merge these PDFs" both make the flow. ("Append" is also not corrected to a known word: `tokens()` leaves it as `append`, and no VOCAB word is within the correction distance.)
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `BRICK_PHRASES`/`tokens`/`findPhrase` + the `understand()` brick-finding loop): `bricksFound('append these pdfs')` → `{ws: ['append', 'these', 'pdfs'], found: []}`; control `bricksFound('combine these pdfs')` → `{found: ['combine']}`.
- **Distinct from any prior finding:** no earlier table files an `append` gap; the combine phrase list was previously swept only for its targets (`nameSaid`, T67-6) and its paper/stamp neighbours. **Checked in code** + verified in node.

### T68-25 — [ML] "What is the most common region" is answered as the region with the highest total — "most" routes a frequency question to the max op — VERIFIED IN NODE (ROUTING) + CHECKED IN CODE (TRACE)

- **Files:** `src/agent/book-ask.ts` (`OPS`: `max` regex includes bare `most`; there is no frequency/mode op; `askGrid` `label`/`groupBy` path, `o = … 'sum'`, rows sorted by summed value descending).
- **Mechanism:** the `max` regex `/\b(highest|largest|…|most recent|most|best|top)\b/` matches the bare word `most`, so "most common" and "most frequent" both take op `max`. With a `which`/`what` question and a text column, `askGrid` then treats the text column as a `label`, groups by it, sums the measure column per group (`o = 'sum'` when the group count is below the record count) and returns the groups sorted by that sum — i.e. the region with the highest total sales, titled "Region with the highest Total …", not the region with the most rows. On a sheet with no number column the same question returns null instead (the broken `SUMIFS` errors and `askGrid` gives up), so the failure mode flips with the sheet.
- **Verification** (`/tmp/t68/v3.cjs`, verbatim `OPS` + `plainText`): `op('what is the most common region')` → `'max'`, `op('what is the most frequent product')` → `'max'`, `op('what is the most common value in Region')` → `'max'`; control `op('how many different regions are there')` → `'unique'`, and `op('which product sold the most')` → `'max'` (the intended use of bare `most`). The group-by-sum trace was read at `book-ask.ts` (`label`/`groupBy`, the `o` assignment, the descending sort, the `bad`-row null).
- **Distinct from T63-20** ("cheapest"/"priciest" missing from the max/min lists) and from **T66-9** (median and "how many different" cannot be filtered/grouped): those are missing words/ops; this is a present word (`most`) actively misrouting a frequency question into a maximum, giving a wrong answer rather than none. **Checked in code** + regex verified in node.

### T68-26 — [L] A threshold at the end of a sentence gets no answer — "total sales over $500." leaves the number unexplained — VERIFIED IN NODE

- **Files:** `src/agent/book-ask.ts` (`askGrid`, single-limit regex `(?<=\s)(?:over|above|…)\s?${num}(?=\s)`; `plainText` keeps `.`).
- **Mechanism:** the single-limit regex requires whitespace right after the number (`(?=\s)`). `plainText` turns `?` and `,` into spaces but preserves `.`, so in "total sales over $500." the number is followed by `.`, not whitespace, and the limit is never consumed. The leftover `500` then fails the `rest` check (`if (rest.length) return null`), so the question gets no answer at all. "Total sales over $500", "over $500?" and "over $500," all work — only the full stop breaks it. (The `between … and …` form is safe: its regex has no trailing lookahead, so "between 10 and 20." works.)
- **Verification** (`/tmp/t68/v3.cjs`, verbatim `plainText`, limit regexes and `rest` check): `q='total sales over $500.'` → `left=' total sales over $500. '`, `limits=[]`, `rest=['500']`; controls `over $500` → `limits=[over 500]`, `rest=[]`; `over $500?` and `over $500,` → consumed, `rest=[]`; `between 10 and 20.` → both limits consumed, `rest=[]`.
- **Distinct from T62-16** (a trailing currency *word* voids a sheet question) and from **T61-18** (minus before the currency): this is trailing sentence punctuation, not a currency word or sign, in the same limit regex. **Checked in code** + verified in node.

### T68-27 — [L] CORRECTION — T58-6's list is short three due labels: Ask also misses "expiration date", "date d'expiration" and "vence" that Your Files reads — VERIFIED IN NODE, END TO END

- **Files:** `src/library/sort.ts:132-133` (`dueRe`: `expir(?:es|y date|ation date)`, `date d'expiration`, `vence`, …), `src/agent/ontology.ts:115-119` (`dueOf`: `expires?(?: on)?|expiry date` — no `expiration date`, no French labels, no `vence`).
- **Mechanism:** T58-6 names five labels Ask misses (renewal date, term ends, valid through, vencimiento, gültig bis). Three more in Your Files' own list were not counted: "expiration date" (`expir` + `ation date` in `dueRe`, while Ask's `expires?` needs the literal word "expire(s)"), "date d'expiration" and "vence". A document headed "Expiration date: March 4, 2026" has a due in Your Files and none in Ask, so Ask's "what is due in March" misses it while the Vault's `due:soon`/`due:past` filters (which read the stored due) match it.
- **Verification** (`/tmp/t68/v2.mts` + `/tmp/t68/v2b.mts`, verbatim `sort.ts` `dueRe` + `readDate` vs the real `ontology.ts` `dueOf` via `factsOf`, unique paths per doc to defeat the facts cache): `sortDue('Expiration date: March 4, 2026')` → `'2026-03-04'` vs `askDueOf` → `undefined`; `sortDue("Date d'expiration: 4 mars 2026")` → `'2026-03-04'` vs `undefined`; `sortDue('Vence: March 4, 2026')` → `'2026-03-04'` vs `undefined`; controls `sortDue`/`askDueOf` agree on "Renewal date" (T58-6) and on "Due on"/"Terminates on"/"Due date" (both sides). (An earlier run with one shared path returned the cached facts for every doc — re-run with unique paths; the correction stands.)
- **Distinct from T58-6** (it extends it: three labels its verification did not test) and from **T57-3** (foreign month *names* in dates): the date itself is plain English in the "expiration date" case; the gap is the label vocabulary, as in T58-6. **Checked in code** + verified in node.

### T68-28 — [ML] A message that starts with a comparison drops its second question — `respond()` skips the multi-part split whenever `sidesOf` matches the first sentence — VERIFIED IN NODE + CHECKED IN CODE

- **Files:** `src/agent/chat.ts` (`respond()`: `if (bits.length > 1 && !sidesOf(text))` for the multi split; later `cmp = sidesOf(text) ? compare(…) : null; if (cmp) return {kind: 'compare', …}`), `src/agent/compare.ts:13-14` (`sidesOf` takes only the first sentence: `text.trim().split(/(?<=[.?!])\s+/)[0]`), `src/agent/evidence.ts` (`parts()` splits on `?`).
- **Mechanism:** `parts()` correctly splits "Compare December invoices with November? What is the rent?" into two parts, but `respond()` only runs the multi-part path when `sidesOf(text)` is falsy — and `sidesOf` reads only the first sentence, so it matches the comparison and the multi split is skipped. `compare()` then answers the comparison and returns; the rent question is never answered, with nothing saying a second question was dropped. The reverse order works: "What is the rent? Compare December invoices with November" has a first sentence with no comparison, so `sidesOf` is null and both parts are answered.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `sidesOf` + `parts`): `sidesOf('compare December invoices with November? what is the rent?')` → `['December invoices', 'November invoices']` (truthy, so the multi branch is skipped); `parts(…)` → `['compare December invoices with November?', 'what is the rent?']` (the split that is thrown away). The `respond()` flow was traced at `chat.ts` (multi guard, then the `if (cmp) return`).
- **Distinct from T64-10** ("and the …" is never split — the splitter itself) and from **T65-14** ("how do … compare" — `sidesOf` missing a form): this is the *interaction* between a working splitter and a working comparison detector — the guard that lets the comparison swallow the rest of the message. **Checked in code** + verified in node.

### T68-29 — [L] Implicit multiplication gets "I couldn't work that sum out" — "2(3+4)" passes the arithmetic branch but the formula engine rejects it — VERIFIED IN NODE (BRANCH) + CHECKED IN CODE (ENGINE)

- **Files:** `src/agent/calc.ts` (arithmetic branch: character class admits digits, brackets and operators, with no `*` inserted between a number and `(`), `src/office/formula.ts:121-215` (`parse()`: no implicit-multiplication rule; `if (i < t.length) throw ERR.val`).
- **Mechanism:** `formulaOf('what is 2(3+4)')` returns `=2(3+4)` — the branch admits the characters — and `respond()` then calls `calculate()`, whose `parse()` lexes `2`, `(`, … and, after parsing `2`, finds the `(` is not a binary operator and throws `ERR.val` because tokens remain. `calculate()` returns null, so the chat replies "I couldn't work that sum out. Check the numbers and signs…". The same holds for "(2+3)(4+5)". Only an explicit `*` works.
- **Verification** (`/tmp/t68/v1.cjs`, verbatim `formulaOf`): `formulaOf('what is 2(3+4)')` → `'=2(3+4)'`, `formulaOf('what is (2+3)(4+5)')` → `'=(2+3)(4+5)'`; control `formulaOf('what is 2 * (3+4)')` → `'=2*(3+4)'`, `formulaOf('what is 5 x 3')` → `'=5*3'`. The engine side was traced in `formula.ts` (`lex`/`parse`/`expr`/`operand`: juxtaposition is never a `bin` node; leftover tokens throw).
- **Distinct from T67-1** (word operators: "5 times 3" — letters the branch rejects) and from **T65-2** (decimal comma): this is the opposite shape — characters the branch *accepts* that the engine cannot evaluate, with no insertion step in between. **Checked in code** + branch verified in node.

## Checked and dropped (not findings)

- **"Acme vs Globex this year" compares nothing — checked, WRONG, dropped.** My first trace said `rowsOf` would fail both sides (no kind, company name left over). It does not: `askOf('how much Acme', …)` finds the party and `sum: true`, and `askOf('how much Globex this year', …)` finds party + span + sum, so both sides return their files (`/tmp/t68/v2.mts`: `rowsOf('Acme')` → both Acme invoices, `rowsOf('Globex this year')` → the Globex invoice). The docstring's example works; no finding.
- **"Sept" in `datesIn` — dropped, already T58-1.** T58-1 verifies `datesIn('Sept 4, 2026')` → `[]` and `whenSaid('invoices in Sept 2026')` → `null` in full; there is nothing left to add.
- **Missing converter units (tablespoon, teaspoon, fl oz, knots, calories) — dropped, same class as T64-13.** One more set of missing spellings in the same `UNITS` table T64-13 files (stone/pint/quart/acre/hectare); filing them separately would be padding.
- **"15 percent off 500" — dropped, conjunction of T65-1 ("15 percent of" needs a literal `%`) and T66-1 ("% off" needs a literal `%`).** No new mechanism; both halves are filed.
- **Bare "due March 4" / "payable March 4" — dropped, same class as T58-8 (bare "Due:" missed on both surfaces).** The same missing bare-label shape, one word over.
- **"Invoice: 12345" (colon, no #/no.) — dropped, same mechanism as T61-10.** `idsOf`'s second regex requires `#`/`no.`/`number` in both spellings; the colon form is the same missing branch.
- **"Invoiced to" / "prepared by" sender labels — dropped, same class as T61-6, and weak:** Ask's company+suffix regex rescues any suffixed name introduced that way, so only bare names would miss, on both surfaces.
- **"Total sales by region each month" — dropped, same as T65-18.** "each" is one more joiner the `by` regex does not stop at, in the same missing-joiner shape as "per".
- **"Combine into one text file" — dropped, not a gap.** The combine brick's `into` options are only web/pdf/word/sheet (`src/bricks/builders.ts:309`); there is no text target to hear.
- **"Go to the beginning" matching a chapter titled "Beginning…" — noted, not a separate finding.** In the first stub the title branch matched because a chapter was titled "The beginning of everything"; with neutral titles it returns null like the other edge words (T68-8), so the finding stands as written.
- **T19–T67 drops re-verified (spot):** no further drop was found to be wrong. In particular the "stamp top right" drop stands (`src/workflow/steps.ts:88` defaults the stamp brick's `spot` to `'tr'`, confirmed again this sweep); the Mermaid `&apos;` drop stands; the T58-6 reverse direction ("Due on", "Terminates on" read by Ask, missed by Your Files) re-verified in node this sweep (`/tmp/t68/v2.mts`, `/tmp/t68/v2b.mts`: `sortDue('Due on March 4, 2026')` → `undefined`, `askDueOf` → `'2026-03-04'`); the 12-combination and records×keys caps drops stand (combinatorial guards, no observed wrong answer); the sanitizer element/content-type claims re-checked by T55 stand — no new element or content type turned up in this sweep.

## Areas covered this sweep

- **Ask/question surfaces, end to end (again):** `src/agent/calc.ts` (convert, `% of`, arithmetic — incl. the engine's `parse()` for the first time), `when.ts` (`whenSaid`, `datesIn`, `fromThen`), `compare.ts` (`sidesOf`, `rowsOf`, `side`, `compare`), `ontology.ts` (SIGNS, KIND_WORDS, CUR, `money`, `totalOf`, `partiesOf`, `idsOf`, `dueOf`, `kindOf`, `askOf`, `restOf`, `filterBy`, `totals`, `sameName`, `linked`), `understand.ts` (every brick-setting branch, `pagesSaid`, `nameSaid`, `targetsSaid`, `watermarkText`, follow-up and ordering logic), `words.ts` (KIND_WORDS, BRICK_PHRASES, TARGET_WORDS, STAMPS, GLUE, VOCAB, `plain`, `distance`, `tokens`, `findPhrase`), `evidence.ts` (`asksFor`, `money`, `counts`, `disagree`, `judge`, `parts`), `book-ask.ts` (`gridOf`, `askGrid`, `askCell`, `overview`, `errors`, `fromModel`, `askBooks`), `here.ts` (`chapters`, `spanOf`, `partOf`, `docAsk`, `summarize`, `inOwnWords`), `chat.ts` (the full `respond` routing, clock branch, `toolsFor`, `aboutMe`, `asksApp`, `saysLinux`, `linuxy`, `intent` via `find.ts`), `find.ts` (`terms`, `stem`, `chunks`, `match`, `retrieve`, `answers`, `filesAbout`, `headingsApart`, `sentencesOf`, `quoteAnswer`, `quotesHold`, `grounded`, `answer`, `intent`, `subjectOf`), `meaning.ts`, `agent.ts` (`remember`, `learn`, `recall`, `hint`, `resolveBrick`, `fromModel`, `propose`), `app-knows.ts` (`named`, `counted`, `askApp`), `commands.ts` (`commandsFor`), `memory.ts` (`store`, `spelledOut`, `teaching`, `usedFor`, `learnRephrase`, `Capped`), `packs.ts`, `hidden.ts`, `guide.ts`, `en.ts`, `ask-settings.ts`, `ask-ui.ts`, `chat-ui.ts`, `memory-ui.ts`.
- **Cross-surface checks:** Ask `dueOf` vs Your Files `sort.ts` `dueRe`/`readDate` (three more labels — T68-27); Ask `partiesOf` vs Your Files `from` labels (no new disagreement beyond the filed ones); combine `into` options vs `TARGET_WORDS` (agree: web/pdf/word/sheet only); stamp words/spots vs `steps.ts` (agree: eight words, five spots, default `tr`); metadata fields vs `BRICK_PHRASES` (disagree: `subject` is a field but no phrase — T68-23).
- **Cross-feature interactions:** multi-part split vs comparison detection (T68-28); `whenSaid` span vs party match (re-checked T58-5's shape — stands); `askOf` kind words vs sum verbs (T68-20); `counted()` regexes vs their guards (T68-1); `terms()` stemming vs guard allowlists (T68-1); `plainText`'s preserved `.` vs the sheet limit regexes (T68-26).
- **High-or-above sweep — nothing found.** No silent data loss, crash/hang, or security-boundary hole beyond what is already on record in the veins covered. The two MLs are both silent wrong/dropped answers, not data loss: T68-25 answers a frequency question with a maximum, T68-28 drops a whole second question when a comparison comes first.
