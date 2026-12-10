# Ask: composing answers without an LLM (architecture review, 9 December 2026)

## Why Ask feels useless today

Ask finds things and extracts facts, but nothing turns those facts into its own answer. Every reply is a stock
line, a quoted passage or a single fact. The loop you hit ("what's it doing" → "teach me" → "pdfbrick" → "I
don't know") comes from three gaps:

1. **Teaching is a glossary only** (`memory.ts`, `KEYS.glossary`). "When I ask that, say PDFBrick" was stored as
   a word swap, so the question became a search for "pdfbrick" in your files. That search found nothing.
2. **The app's knowledge of itself is narrow.** `askApp` (`app-knows.ts`) answers only when `aboutApp()` sees the
   word "PDFBrick", a code name or a tool name. "What's it doing", "what is this" and "what can you do" never
   reach it.
3. **Ask doesn't notice when it repeats "I don't know"** on the same topic. It asks to be taught again and again
   instead of offering what it can do.

## The three repos, read at the source level

| | ChatScript | no-inference | jsRealB |
|---|---|---|---|
| What it is | A dialogue engine (topics, rules, memory, facts) | A rule-based chat engine and coding agent | Turns a sentence plan into a correct English or French sentence |
| Code | C++, about 120k lines, 359 MB of dictionaries | Python, 52 files, about 32k lines | JavaScript, a 3.8 MB bundle (English lexicon 1.9 MB, 33k words) |
| Licence | MIT | **AGPL-3.0** | Code Apache-2.0. Data: the README says CC-BY-SA-4.0, but `data/LICENSE.txt` is CC BY 4.0 |
| Use in PDFBrick | **Ideas only**, too big to embed | **Ideas only**: AGPL code can't go into an Apache-2.0 app | **Possible for English**, once the data licence is settled |

**What each one teaches us:**
- **ChatScript, the best design ideas:**
  - Rejoinders: after Ask asks a question, it expects certain answers, so "yes", "the laptop" and "no, the other
    one" are read against that question.
  - Concept sets: a named group of words, like `~bills = rent, rogers, hydro`, that matches any member.
  - Topics: each has keywords and a few things to say when the chat goes quiet.
  - Facts as subject–verb–object triples that can be queried.
- **no-inference:**
  - Its five-stage text-writing pipeline is a useful outline: clean, parse, discourse, realize, fluency.
  - It has a validator stage, which matches our "no number that isn't in the facts" rule.
  - It is weaker than its description. Its memory is hand-written (`if 'pizza' in thing`), and much of its
    "NLG" polishes retrieved Wikipedia text with fillers and contractions. Don't copy the fillers: they make
    reworded facts sound surer than they are.
- **jsRealB:**
  - A real grammar engine: verb forms, plurals, agreement, pronouns and joining clauses ("Rent and Rogers stayed
    the same").
  - It covers English and French only. PDFBrick also ships Spanish, Arabic, Bengali and Chinese.

## The proposed architecture

```mermaid
flowchart LR
  Q[Message] --> U[1 Understand<br/>plain · intent · frame]
  U --> R[2 Resolve<br/>thread: it / that / the other one<br/>typed memory · app self-knowledge]
  R --> D[3 Decide: content plan<br/>which facts, which comparison<br/>evidence · certainty]
  D --> S[4 Say: sentence plan<br/>order · aggregate · compare]
  S --> Z[5 Realize<br/>grammar per language]
  Z --> C[6 Check<br/>every number and name<br/>must be in the facts]
  C --> A[Answer + sources]
  F[(Facts from files<br/>knowledge · graph)] --> D
  M[(Typed memory<br/>what you taught)] --> R
```

**The key rule:** stages 3–6 never decide what is true. Stage 3 picks facts, each with its source. Stages 4–5
only word them. Stage 6 rejects any answer that holds a number, date or name not found in the chosen facts.

**What each stage reuses:**
- **Understand:** `plain.ts`, `intent.ts`, `frame.ts`.
- **Resolve:** `thread.ts`, `moves.ts`, plus new typed memory.
- **Decide:** `knowledge.ts`, `graph.ts`, `calc.ts`, `compare.ts`, `steps.ts`.
- **Say, Realize and Check** are new.

### Typed teaching (replaces the glossary-only memory)

| Type | You say | Stored as | Used for |
|---|---|---|---|
| alias | "PO means purchase order" | word → word | Search (what the glossary does today) |
| answer | "When I ask what this is, say it's PDFBrick" | trigger phrases → reply | Replying directly; close rewordings match too |
| fact | "My ISP is Rogers" | subject–verb–object, marked *you said* | Answers. Kept separate from facts found in files |
| collection | "Monthly bills are rent, Rogers and hydro" | name → members | Sums, comparisons, grouping |
| correction | "That invoice is November's" | overrides one fact, with its source | Fixing a fact without editing the file |
| preference | "Keep answers short" | style setting (`style.ts`) | How answers are worded |

Each item shows in Memory with where it came from, and can be edited or removed. Nothing is learned from the
**contents** of documents as an instruction.

### The realizer: our own, built to match jsRealB's plan format

**Recommendation:** write a small realizer (about 400 lines) for the sentence types Ask needs:

- a total
- a change ("X was $25 more than Y")
- a list joined with "and"
- a count with plural
- latest / earliest
- "found in N files"
- "I couldn't find X, but I found Y"

**Why our own instead of jsRealB:**
- **Languages:** wording rules can live in the i18n tables, so all six app languages work, not just English and
  French.
- **Size:** jsRealB is 3.8 MB of JavaScript; ours stays small.

**Keeping jsRealB as an option:** the sentence plans use jsRealB's JSON shape, so jsRealB can be swapped in for
English later if ours hits its limits.

## Budgets (targets, to be measured)

| | Target |
|---|---|
| Model weights, GPU, cloud calls | 0 |
| Composing an answer from facts | < 5 ms |
| Extra memory | < 5 MB (no lexicon), < 12 MB with jsRealB English |
| Idle CPU | 0 (no background work beyond the 4-hourly learner) |

## Revisions after the second review (accepted)

1. **Check meaning, not just words.** Checking that every number and name is in the facts is not enough. "Rogers
   billed $84" must not become "you paid Rogers $84". So the Check stage compares *propositions*:
   - subject, relation and object
   - negation and certainty
   - currency and unit
   - time and entity scope
   - which way a comparison goes
   - paid vs billed
   - cause vs only happening together
   - where each fact came from

   Derived values (totals, differences, percentages) pass when they are recomputed from the facts.
2. **Two checks.** One *before* writing (is the conclusion supported?) and one *after* (does the sentence still say
   that?).
3. **Clarify or abstain.** When a question is ambiguous, or the facts don't support an answer, Ask asks which one
   was meant or says it doesn't know. It never carries on with a guess.
4. **Our own meaning format.** The internal format is our own, independent of any one language. A jsRealB adapter
   comes later if needed.
5. **What may override what.** A taught answer never overrides the app's own knowledge, a fact from a file or a
   safety rule. What files say, what you said, what Ask concluded and how you like answers worded are kept apart.
6. **AGPL wording, corrected.** AGPL code isn't illegal next to Apache-2.0 code. The issue is the licence terms on the
   combined app, and avoiding them is the simpler choice for PDFBrick.

## Order of work (revised)

| Phase | What | Where |
|---|---|---|
| 0 | Contracts (typed facts, meaning frames, memory and evidence formats, failure states). Freeze the baseline: the Academy's sealed set (seed 9001, 126/200) | Separate initiative |
| 1 | Typed teaching (answers), the app's knowledge of itself, the teach-loop guard | **1.1: done, narrow** |
| 2 | Understanding: rejoinders, concept sets, which-thing-is-meant, topic switches, typos, ambiguity, several requests in one message | Separate |
| 3 | Reasoning and checking: comparisons, sums, relations, contradictions, enough-evidence checks, answer plans | Separate |
| 4 | Writing: content plan → sentence plan → grammar, per language | Separate |
| 5 | Controlled learning and personalisation | Separate |
| 6 | Independent adversarial qualification (PES-3.0) | Separate |

The rule for the order: understand, remember, reason and check correctly first; write naturally after that; learn
safely last. The larger design is its own initiative, after 1.1 is stable, and can serve PDFBrick, Topogram,
AdeeboMeter and LifeThrift.

### What Phase 1 does in 1.1 (`src/agent/taught.ts`, `tests/ask-taught.test.ts`)

- **Questions about the app:** "What's it doing", "what is this", "what am I using" get the app's own description
  before any search. When a file is attached or named, "what is this" stays about the file.
- **Taught answers:** "When I ask that, say …" (or "if I ask "…", say …") keeps an *answer*, marked as yours, in
  Memory ▸ Answers you taught, where it can be removed.
  - It is used only for that question or a near rewording (80% of the words the same).
  - It is checked only after the safety checks and the app's own answers.
  - An answer that names the app ("say PDFBrick") is answered from the app's description.
  - Numbers, emails and passwords are refused.
- **Loop guard:** a question asked again with nothing found gets, once, how to teach the answer.
## Open questions

- **jsRealB's data licence:** the two files disagree (CC BY vs CC BY-SA). Ask the authors before shipping it.
- **Phase 2 depends on facts being read right.** It is only as good as `knowledge.ts` reading your bills. Measure
  extraction accuracy on real bills before trusting composed totals.
