# Working on PDFBrick

Read this file and `HANDOVER.md`, then start. Nothing else first. `docs/ARCHITECTURE.md` says where things are: look up the part you need.
Old plans, bug lists and check reports were deleted on purpose; don't dig them out of git.

## Adeeb's orders come first

1. **Do what he asked, only that.** Anything else you find is one line for him at the end, not a fix.
2. **"Push", "stop" or "finish" means now.** Commit, push, say what fails, stop.
3. **His last message wins** over every file here. Think a decision of his is wrong? Say so once and ask.
4. **Short replies in plain words:** what is better for him, what still fails, what he has to do.

## Don't go round in circles

| Situation | Limit |
| --- | --- |
| Looking around before the first change | about 10 files. No audit, no review of finished work |
| The same thing fails | 2 tries, then stop: what fails, what you tried, 2 ways on. He chooses |
| Full test run | only when he asks, once |
| A test failed before your change | one line in `HANDOVER.md`, go on |
| Anything that can hang | a timeout. Not done by then: end it and say so |
| About 1 hour without something he can see or try | stop and show what there is |
| Helper agents, bug hunts, new reviews | only if he asks |

Fix the cause, not the one case. Say "not checked on Windows" when it wasn't. Never call something working that you didn't see working.

## Tests and code

**Check only what you changed.** GitHub runs every check on each push that has code in it, so never run them all "to be
safe".

| Changed | Run before committing |
| --- | --- |
| Only text: README, notes, docs, comments | Nothing |
| Code | `npm run typecheck`, `npm run check:comments`, and the tests of that part: `npx vitest run tests/<name>` |
| Rust | `cargo test` in `src-tauri` |

The full `npm test`, `npm run bench`, `npm run memory` and a release check run only when Adeeb asks for them.

- No `//` after code on the same line; write `/* note */`. (Code added later to the end of that line is silently lost.)
- New text in the app goes through `t()`: run `npm run i18n`, then add it in fr, es, ar, bn and zh.
- `scripts/knows.mjs` puts some documents into the app (Ask answers from them): don't rename those without changing it.
- `vendor/mindbot/` is replaced only as a whole (`vendor/MINDBOT-PIN.md`). A bug in MindBot is fixed in its own repository.
- The website: `docs/WEBSITE.md`.
- Never in the repository: a real person's documents, names or amounts, keys, tokens.
- Work on the current `dev-` branch. Adeeb decides on `main`, tags, releases and signing.

## Before you end

Rewrite `HANDOVER.md` so that it is true now: replace lines, no diary, under 90 lines. No second handover, plan, bug list or report file.
