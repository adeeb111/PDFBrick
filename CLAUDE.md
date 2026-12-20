# Working on PDFBrick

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
- Work on the current `dev-` branch. Adeeb decides on `main`, tags, releases and signing.
