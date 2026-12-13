# MindBot bugs found in the PDFBrick trial

The MindBot trial on branch `integration/mindbot-ask` found the bugs below. They are fixed in the **MindBot repository**,
not here. PDFBrick works around one only when the trial could not go on otherwise, and marks it `TEMP` in the code.

- **MindBot commit:** MB-1 to MB-7 were found at `8ec10b4`. MB-8 on were found at `1bd8187` (main, now pinned:
  `vendor/MINDBOT-PIN.md`), and each says whether `8ec10b4` does the same.
- **Status at `1bd8187`:** MB-1 and MB-6 are fixed. MB-2, MB-3, MB-4, MB-5 and MB-7 are open: rechecked on 13 December,
  and the 494 Ask tests give the same 419 equal and 75 worse.
- **How MindBot was run:** in PDFBrick's adapter (`src/mindbot/`) with `space: "pdfbrick"`, `autoStudy: false`,
  `lifecycle.relearnChanged: false`, `model: false`, and no research engine.
- **Test references:** "Test" names a PDFBrick test, run against MindBot with `npx vitest run --config
  vitest.mindbot.config.ts <file>`. Add `MINDBOT_WHOLE=1` to hand MindBot every file directly instead of the folder
  index.

## MB-1. `npm run build:lib` fails on Windows (fixed in 3e65c9a)

- **What I did:** ran `npm run build:lib` at `8ec10b4` on Windows 11 with Node 26.
- **What MindBot did:** it stopped with `ENOENT: no such file or directory, mkdir 'C:\C:\Users\…\MindBot\dist\mindbot'`.
- **What it should do:** build `dist/mindbot/` on Windows as it does on Linux.
- **Cause:** `scripts/build-lib.mjs` line 20 reads `const root = new URL('..', import.meta.url).pathname`. On Windows that
  gives `/C:/Users/…`, which `join()` turns into `\C:\Users\…`.
- **Fix:** `const root = fileURLToPath(new URL('..', import.meta.url))` (from `node:url`).
- **Minimal repro:** on Windows, `git checkout 8ec10b4 && npm ci && npm run build:lib`.
- **TEMP workaround:** none in PDFBrick. The pinned build was made with a copy of the script, outside both repos, with only
  that line changed (`vendor/MINDBOT-PIN.md`).

## MB-2. Synchronous Host hooks and Sources callbacks: MindBot cannot be served from a worker

- **What I did:** ran MindBot in a Web Worker, as the trial asks, with PDFBrick's reads served by the page.
- **What MindBot did:** it calls several hooks without waiting for them:
  - Host hooks: `aboutApp`, `labelOf`, `findTools`, `textUnits`, `isBook`, `readBook`, `calculate`, `appMap`, `isLocal`
    and `busy`.
  - Sources callbacks: `tools(q)` and `preparing()`.

  A worker can only ask the page and wait, so each of these has to be answered inside the worker. That is possible only
  when the app's code for them runs there.
  - `tools(q)` is the worst case. MindBot calls it with a shortened query of its own (`chat.ts:1196`, `const list = q ?
    src.tools(q)…`). PDFBrick's tool registry imports the page's state, so it cannot run in the worker.
  - As a result, "how do I compress a pdf?" found no tool when MindBot ran in the worker.
- **What it should do:** accept a promise from every host hook and Sources callback (`tools(q): T | Promise<T>`, and the
  same for the others), or offer an async variant. Then a worker host can forward each call.
- **Minimal repro:** in a worker, give MindBot `tools: q => { throw new Error('needs the page') }`, then ask "how do I
  compress a pdf?". No async form can be passed.
- **TEMP workaround:** `src/mindbot/engine.ts`, at `tools:`. The page works out the tools that fit the *whole* question,
  and MindBot gets that list whatever query it asks with. In the same thread (the tests), MindBot gets the real
  function.

## MB-3. With a folder index, "nothing relevant" is answered as "no folders are indexed"

- **What I did:** gave MindBot `Sources.index` (`around`/`all`, from PDFBrick's folder search) and `docs: async () =>
  []`, as `docs/SDK.md` describes. I then asked a question that no file answers.
- **What MindBot did:**
  - It said "No folders are indexed yet. Add the folders with your files, then ask again." That's wrong: 60 files are
    indexed.
  - It took the same no-files branch for "what is PDF/A?", so its built-in guides were never searched.
  - With no folders indexed at all, it said "I don't know that. I only know what you tell me…" instead of the
    no-folders line.
- **What it should do:**
  - When the index holds files but none fit, say the not-found line ("I couldn't find that in your files.") and still
    search the guides.
  - Say "No folders are indexed yet" only when the index is empty.
- **Cause:** `chat.ts` `guarded()` replaces `docs()` with the files that `around()` returns. Later, `docs.length === 0`
  is read as "nothing indexed" (`chat.ts:1309`, `chat.ts:1482`). The index contract has no file count to tell the two
  apart.
- **Minimal repro:** `index: { around: async () => ({ docs: [], corpus: null }), all: async () => [lease] }`,
  `docs: async () => []`, then ask "what is the capital of Peru in my files?".
- **Tests:**
  - `agent-chat.test.ts`: "says plainly what it could not find" and "says when no folders are indexed".
  - `agent-ask-one.test.ts`: "I couldn't find that" is still said.
  - `ask-taught.test.ts`: "asked again with nothing found".
  - `agent-stress.test.ts`: "answers from its guides when the files have nothing".

## MB-4. With a folder index, questions about every file see only 10 files

- **What I did:** asked questions about all files through the index: "which files are invoices?" with 30 invoices, and
  "how much did we pay Acme in March". I also read its "how I got this" steps.
- **What MindBot did:**
  - It listed and counted from the 10 files that `around()` gave. The expected `total: 30` became 10.
  - It added up the March amounts in a different order.
  - It took a different invoice for "a request to do something takes the files the question names".
  - Its steps don't say how many files were searched ("Searched 2,00x files" is missing).
- **What it should do:** use `index.all()` for every question about the whole set (lists, counts, sums, "which files"),
  not only for comparisons, plans and sheet questions (`chat.ts:226`). Its steps should name the size of the index.
- **Minimal repro:** an index whose `all()` returns 30 invoice docs and whose `around()` returns 10. Ask "which of my
  files are invoices?", and `reply.total` is 10.
- **Tests:**
  - `ask-review.test.ts`: "all files that fit are counted".
  - `agent-knows.test.ts`: two tests.
  - `agent-stress.test.ts`: "writes the steps it took".
  - `ask-review-c.test.ts`: "natural corrections".
  - `ask-talk.test.ts`: "what have you learned from my files?" (the reply has no `names[].files` with the index).

## MB-5. PDFBrick's Ask fixes made after MindBot was exported are not in MindBot

MindBot started as PDFBrick's `src/agent` at PDFBrick `ebdbfe4` (9 December 2026). PDFBrick's Ask was fixed after that,
in the round 3 testing (the T- and H- numbers below). MindBot answers these questions as the old Ask did before those
fixes.

| What was asked | What MindBot did | What it should do | Test |
| --- | --- | --- | --- |
| "are you Gemini?", "who created you?", "do you have feelings?", "can you think?", "where are you from?" and 16 more | `none`: "I don't know that, and it isn't in your files." | Answer about itself (`kind: 'about'`) | `backlog-r3-agentA-chat.test.ts`, questions about Ask itself (21) |
| "tell me the time", "show me the time", "what's the time right now?", "what is the current time?", "which day is today", "what is today?", "day of the week", "what's tomorrow?" | `none`, or "Okay. If you want me to keep that…" | The time and date by this PC's clock ("what date is it?" already works) | same file, the clock (8) |
| "is Ask free?", "what languages do you speak?", "do you sleep?" | `none` | Answer as a line, not as a file search | `backlog-r3d-ask-talk.test.ts` (2) |
| "Initech invoices", when only Globex invoices exist | "Okay. If you want me to keep that, say "remember …"" | Say no file has Initech (T70-18) | `backlog-r3-agentA-chat.test.ts` |
| A question and a request in one message (T77-23) | `none` | Answer the question and offer the flow (`multi`) | `backlog-r3d-ask-mixed.test.ts` |
| A second question after a comparison (T68-28) | Only the comparison | Both (`multi`) | `backlog-r3-agentA-compare.test.ts` |
| A question with a file attached (H1-23) | No step saying only the attachment was searched | "Searched only the attached file, not …" | `backlog-r3-agentA-chat.test.ts` |
| The open file past 600 pages (H1-15) | No step saying only the first 600 were searched | "Only the first 600 of the open file's pages…" | `backlog-r3-agentA-books-guard.test.ts` |
| "no small talk", then "you can talk again" | "Okay. If you want me to keep that…" | Switch to facts only and back | `ask-talk.test.ts` |
| Taught answers ("when I ask that, provide pdfbrick", "what's it doing", a taught answer against the app's own answer) | The taught text is said where the app's answer should win, or the reverse | As in `ask-taught.test.ts` | `ask-taught.test.ts` (4) |
| Writing in Bengali with a translation in the languages folder | Stays in English | Switch to Bengali; "speak English" switches back | `ask-language.test.ts` |
| A workflow or tool named in words | No Terminal command | Its Terminal command | `ask-terminal.test.ts` |
| A word that no file has (a guess) | `none` | The closest line, marked `closest`, not `verified` | `ask-commands.test.ts` |
| "how do I extract a tar file?" with the Linux pack | No answer from the tldr pages | `tar xf …` from the pack | `agent-packs.test.ts` |

- **Minimal repro:** any row's question with `createMindBot({ host, space: 'pdfbrick' })` and the file in that test.
- **What it should do:** carry PDFBrick's `src/agent` changes from `ebdbfe4` to `eff6897` into MindBot, as
  `docs/HANDOVER.md` phase 7 says ("Bring those fixes across first").

## MB-6. With no store and no `localStorage`, unrelated questions get the memory-failure line (fixed by 1bd8187)

- **What I did:** ran MindBot in Node with no `store` (`localStorage` is not available there), then asked "are you
  Gemini?", "who created you?" and "is Ask free?".
- **What MindBot did:** it said "I can't read what I keep right now, so I can't tell whether you told me that." to each.
- **What it should do:** use that line only for questions about what you told it. Questions that don't need its memory
  should get their usual answer, as CLAUDE.md says: "where there is no storage … every reader sees nothing".
- **Cause:** `space.ts` marks `readFailed()` on any failed read, and `chat.ts:385` then replaces "I don't know…" replies,
  whatever the question was.
- **Minimal repro:** in Node without `--localstorage-file`, run `createMindBot({ space: 'x' }).respond('who created
  you?', { docs: async () => [], attached: [], model: false })`.
- **In PDFBrick:** not hit in the app, where the worker always has its own store. The trial's test harness gives MindBot
  an in-memory store where a test has no `localStorage`.

## MB-7. "Who sent invoice INV-2210?" reads "sent" as part of what is searched for

- **What I asked:** "who sent invoice INV-2210?", in the live app, with `invoice-2210.txt` indexed. The file holds
  `Invoice number: INV-2210` and `From: Stark Parts`.
- **What MindBot did:** `none`: "I couldn't find sent invoice in your files. The closest is about invoice invoice
  (invoice-2210.txt)." It did this both cold and warm.
- **What it should do:** answer "Stark Parts", with the file and line. "Who sent" asks for the sender, and the sender's
  label is "From". The old Ask showed the invoice's passage but didn't name the sender either.
- **Minimal repro:** `docs: [{ path: 'invoice-2210.txt', units: [{ where: 'Page 1', text: 'INVOICE\nInvoice number:
  INV-2210\nFrom: Stark Parts\nTotal: $2,375.00' }] }]`, then ask "who sent invoice INV-2210?".

## MB-8. "Who is the landlord?" is not answered from "Landlord: Maple Homes"

- **What I asked:** "who is the landlord?" (also "who is the tenant?" and "landlord?"), with `lease.md` holding
  `Tenant: Jordan Lee` and `Landlord: Maple Homes`.
- **What MindBot did:** `none`: "I don't know that, and it isn't in your files." It does this with the index and with
  the whole file. `8ec10b4` does the same.
- **What it should do:** answer "Maple Homes", citing the line. The old Ask answers with the lease's passage.
- **Minimal repro:** `docs: [{ path: 'lease.md', units: [{ where: 'Page 1', text: '# Lease agreement\n\nTenant: Jordan
  Lee\nLandlord: Maple Homes\n\nThe monthly rent is $1,450.' }] }]`, then ask "who is the landlord?".

## MB-9. What you told it loses to a file line that doesn't answer

- **What I asked:** "remember that the budget review is on Tuesday", then "when is the budget review?", with
  `notes-4.md` indexed. That file mentions "the budget review" and "Action: send the draft by Friday".
- **What MindBot did:** answered "Action: send the draft by Friday." from the file. With no files, it answers "You
  told me: the budget review is on Tuesday". `8ec10b4` does the same.
- **What it should do:** answer with what you told it, which says when. The file line names no day for the review.
- **Minimal repro:** `docs: [{ path: 'notes-4.md', units: [{ where: 'Page 1', text: 'We talked about the roadmap item
  4, the budget review and hiring.\nAction: send the draft by Friday.' }] }]`, then the two messages above.

## MB-10. "Forget that" after a question says it forgot, and keeps the note

- **What I asked:** "remember that the budget review is on Tuesday", then "when is the budget review?", then "forget
  that", then "what did I tell you?".
- **What MindBot did:**
  - To "forget that" it said "OK, dropped." In a longer run it said "Sure, forget it."
  - "What did I tell you?" still lists "The budget review is on Tuesday".
  - When "forget that" comes right after the "remember", it works.
- **What it should do:** take back the note it just used, or ask which one. It mustn't say it dropped something it
  kept. MindBot's own handover lists a similar case ("Short 'forget that' after 'Remember that …'").
- **Minimal repro:** the four messages above, with `notes-4.md` from MB-9.

## MB-11. "How much sick leave do I get?" gets the vacation line

- **What I asked:** "how much sick leave do I get?" and "how long is parental leave?", with `hr-policy.md` holding
  `Employees get 20 days of paid vacation each year.`, `Sick leave: 10 days a year, …` and `Parental leave is 16
  weeks.`
- **What MindBot did:** answered both with "Employees get 20 days of paid vacation each year." It does this with the
  index and with the whole file. `8ec10b4` and the old Ask do the same (PB-4).
- **What it should do:** answer "Sick leave: 10 days a year, with a doctor note after 3 days in a row." and "Parental
  leave is 16 weeks."
- **Minimal repro:** that file and the two questions.

## MB-12. Without `languages`, Spanish and German get "say it in English", and French and Spanish greetings get French and Spanish

- **What I asked:** "¿dónde está el contrato?", "wo ist der Vertrag?", "bonjour" and "hola". PDFBrick's host doesn't set
  `languages`.
- **What MindBot did:**
  - "Sorry, I didn't catch that. Could you say it in English?" to the first two.
  - "Bonjour ! Comment puis-je vous aider ?" and "¡Hola! ¿En qué puedo ayudarte?" to the greetings.
  - `8ec10b4` answered the first two with its not-found line.
- **What it should do:**
  - docs/SDK.md says: "Without it, nothing changes." So a message in another language should be read as before.
  - It shouldn't answer in a language it then says it can't read.
  - PDFBrick's Ask answers in a language only when its translation is installed (`ask-language.test.ts`).
- **Minimal repro:** `createMindBot({ space: 'x' })` with no `languages`, then the four messages.

## MB-13. Seen once in a 46-question conversation over the 60 test files, not yet reduced

These two happened in one long run: the questions in `tests/mindbot-probe.md`, in order, over the 60 `.txt` and `.md`
test files. They didn't happen with fewer files or shorter conversations.

- **"yes" is lost:**
  - MindBot asked "Mia, nice. Want me to remember that? (yes or no)".
  - To "yes" it said "Sure. What next?" and kept nothing.
  - "who is my sister?" then got "I don't know that…".
- **The teach hint on a first question:** "which invoices are unpaid?" got "No invoice in your files has a balance
  due. I still can't answer that. To teach me, …". That was its first time asked, and it does have an answer.

## Found in PDFBrick, not MindBot

### PB-1. Unmuting Ask with large folders froze the app for minutes (fixed on this branch)

- **What I did:** unmuted Ask in the test app. On its first run Ask adds Documents, Downloads and Desktop on its own (it
  says so, with Forget). On this PC that was 3,253 files and 58 MB of text, including notebooks stored as one line of
  JSON and minified scripts of 2 MB.
- **What PDFBrick did:**
  - The page stopped answering: no clicks, no DevTools, not even `1+1`.
  - Memory climbed past 660 MB.
  - It was still frozen after six minutes.
  - Unmodified `eff6897` does the same. dev-1.1 hides it only because Ask is muted there.
- **Cause:** a regex in `src/agent/facts.ts` (`piecesOf`). `[^\n.;!?]*` came before a repeat whose last choice is the
  same character class. On a long run with no space, ending in a dot that ends no sentence (`abc…abc.Z`, everywhere in
  JSON), every way of sharing the run between the two was tried. It took 1.3 s for 4,000 characters, and minutes for a
  notebook.
- **Fix:**
  1. `src/agent/facts.ts`: the redundant first part is gone. The pieces are identical, and that 4,000-character text
     takes 7 ms.
  2. `src/agent/find.ts` `warmFacts`: it pauses after each 40 ms of reading, not after every 200 pieces. It doesn't read
     pieces over 2,000 characters ahead of a question; their facts are still read when a question finds them.
  3. `src/agent/learner.ts`: the search index is warmed 40 files at a time, not all at once.
- **Test:** `tests/ask-long-line.test.ts`. It never finishes on the old regex and passes in a moment now.
- **Measured in the app with those 3,253 files, Ask unmuted:**

  | | Before | After |
  | --- | --- | --- |
  | Page | Stopped answering; still frozen after 6 minutes | Answers throughout |
  | Longest freeze | Minutes | 3.1 s |
  | Freezes over 1 s | — | 10, all in the first 50 s |
  | Memory | Over 660 MB | 363 MB |

- **Left, not fixed:**
  - Turning one multi-megabyte file into passages still happens in one go (1–3 s).
  - Every question builds its search over all indexed files, on the page thread. Above the 64 MB pieces budget
    (`memory.ts`), the passages are rebuilt for each question. With these folders, one search took about 10 s in Node.
  - This also slows MindBot's document questions, because MindBot searches through PDFBrick's index (`around()`). It
    belongs in a worker.

### PB-2. The old Ask does not find "when does the lease end?" (not fixed: MindBot is to replace it)

- **What I asked:** "when does the lease end?", with `lease.md` indexed.
- **What the old Ask did:** "I couldn't find that in your files", every time.
- **What MindBot did:** "The lease starts on 1 March 2026 and ends on 28 February 2027." That's correct.

### PB-3. The old Ask answers "what is my name?" about itself

- **What I asked:** "my name is Sam", then "what is my name?".
- **What the old Ask did:** "I'm Ask, PDFBrick's helper. I read your files here and answer with the page."
- **What MindBot did:** "You're Sam." That's correct.

### PB-4. The old Ask answers sick and parental leave with the vacation line

This is the same as MB-11, in the old engine.

## Not a bug: a decision for Adeeb

- **What forgetting a file covers:** after a file is redacted, `forgetSource` removes everything MindBot read from it,
  and the trial's test checks this (`tests/mindbot-trial.test.ts`).
- **What stays:** a word you typed yourself stays in MindBot's conversation record and in your notes. For example, you
  asked about "Project Nightjar" and said "remember that the Nightjar review is on Friday". The old Ask keeps your
  questions the same way.
- **The question:** should forgetting a redacted file also remove the redacted words from what you typed?
