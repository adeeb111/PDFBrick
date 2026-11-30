# Working on PDFBrick

## Comments: never `//` after code
A `// note` at the end of a line of code is a trap: code added later to the end of that line becomes part of the note,
still compiles, and silently does nothing (it happened: a `.sort()` in Rebuild's table reader was lost this way).

- A note on its own line: `// note` is fine.
- A note after code on the same line: write `/* note */`.
- Before committing, run `npm run check:comments` (CI runs it too and fails the build on any `//` after code, in
  TypeScript, JavaScript and Rust). `npm run check:comments -- --fix` converts them.

## Before committing
`npm run typecheck`, `npm test`, `npm run check:comments`.
