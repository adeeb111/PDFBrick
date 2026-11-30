# PDFBrick 0.7.0: handover

Written 2026-11-30 at the end of a long chat session, for whoever (Claude Code or a person) picks up the 0.7.0 work.
Read `CLAUDE.md` first; this file adds the state of the work and what is left.

## Where things stand

| | |
|---|---|
| Released | 0.6.1 (tag `v0.6.1`, commit `4a48f50`), the Windows installer only |
| `main` | 0.6.1 + the maple-leaf logo (`7b5ecd6`) + the short website (`82bf5ab`). The website deploys from `main`. |
| `dev-0.7.0` | everything below: `fbdb74b` (features) and `e88bafa` (website). Version numbers still say 0.6.1. |
| CI | The Windows build of `fbdb74b` passed (run 46439339561): the Windows-only Rust (printing, scanner) compiles. |
| Checks at `fbdb74b` | `npm run typecheck`, `npm test` (497 tests), `npm run check:comments` all clean |

Nothing on `dev-0.7.0` is released. Adeeb tests the tester build on Windows first.

## How Adeeb works (follow these)

- **Show, then wait for "go".** Don't run the test suite, commit, push or publish while a feature is still being worked
  out. Show screenshots and a diagram of what was built, then wait.
- **No new builds or packages** unless he asks. A push to a branch makes a tester build on CI; that is fine once he has said go.
- **One release with everything.** Don't publish piecemeal.
- **Say so when something is a bad idea**, rather than agreeing.
- **Restrained palette.** No colourful polish. Graphics (bars, splits) only where a real number is behind them.
- **Website:** short and plain. No competitors named or compared, ever. No visible "GitHub": links out go through a
  pop-up that explains first.
- **Full git commands** when giving him steps: complete sequences, nothing to fill in.
- **Put a timeout on long work**, and stop it rather than let it run.
- **Supporting docs** (README, explainers) are updated only when he asks.
- **Commit identity and pushing:**
  ```
  git -c user.name="Adeeb" -c user.email="48024041+adeeb111@users.noreply.github.com" commit ...
  timeout 120 git -c push.negotiate=true push -q origin <branch>
  ```
  Commit messages end with the Co-Authored-By / Claude-Session lines used in earlier commits.
- **Releases:** he creates the tag and release himself (`gh release create`). The workflow attaches
  `release-files/PDFBrick-Setup.exe` only.

## What 0.7.0 contains (all on `dev-0.7.0`)

| Area | Where | What |
|---|---|---|
| Print Studio | `src/app/print.ts`, `src/app/print-layout.ts`, `src/print/*` | Eight modes: standard, several a sheet, booklet (gutter, right binding, signatures), poster (overlap, tile names, cut lines, assembly guide), handouts, photos (passport sizes), labels and cards (9 sheets), engineering (scale and ruler). One **vector** print-ready PDF (`build.ts`, pages placed with pdf-lib `embedPages`) is the preview, Save as PDF and what prints. Markups are flattened into the print copy only (`annots.ts`). Unsaved drawings print without being saved into the file. |
| Print Doctor | `src/print/doctor.ts` | Paper fit, fonts, picture resolution, thin lines, pending redactions, page colour, blank and dark pages, content near the edge, QR codes too small (own finder-pattern scanner), booklet padding. Fixes change only the print copy. Has a summary bar. |
| Ink and paper | `src/print/ink.ts` | Coverage measured from the sheets (CMYK with grey replacement), set against ISO 5% cartridge yields. Prices are the user's own, kept in localStorage. Drawn as bars. |
| Windows printing | `src-tauri/src/print.rs`, `src/print/native.ts` | Printer list and capabilities (EnumPrinters, DeviceCapabilities), print through WebView2 `PrintAsync` in a hidden window, the queue, cancelling the user's own jobs. Falls back to the browser print window, drawn at draft 150, normal 300 or high 600 dpi; very large jobs ask before lowering. |
| Presets | `src/print/presets.ts` | Built-in presets plus the user's own, optionally tied to a printer. |
| Print several files | `src/tools/organize/print-files.ts` | Several PDFs as one Print Studio job. |
| Reader | `src/reader/*`, `src/app/reader.ts`, `src/app/aloud*.ts`, `src/workspaces/home.ts` | Selection bar (Listen, Card, Collect, More: quote to document, to spreadsheet, find). Library in IndexedDB (`store.ts`): books keyed by PDF `/ID`, then a byte fingerprint, then name and page count; per-document save timers; covers; collections; "Continue reading" on Home. Read aloud: skips headers and footers, resumes at the sentence, chapter jumps, sleep timer. Reading aids: ruler, spotlight, magnifier, auto-scroll. Study cards (SM-2) with printing as two-sided cards. Collected passages and Research Board (Draw canvas, sources kept). |
| Form Studio | `src/forms/*`, `src/tools/forms/*`, `src/tools/edit/fill-form.ts` | Place, move and resize fields; suggest fields from blanks. Rules (calculations, what a field accepts, needed, show-if) are kept in the catalog under `/PDFBrickForm`. Formulas go through `expr.ts`, a parser and evaluator only, never run as code. "Totals also work in other readers" (off by default) writes AFSimple_Calculate for SUM, AVG, MIN, MAX and PRODUCT only. Answers in and out as JSON, CSV or XFDF. Fill forms from a spreadsheet; compare filled forms. |
| Scan Studio | `src/phone/scan.ts`, `src/scan/detect.ts`, `src-tauri/src/scan.rs` | Scanner on the PC: Windows' own WIA scan window through PowerShell, one page per call. Page edges found by Otsu threshold against the border colour plus the largest region's corners. Split items. Duplicate pages (256-bit dHash plus aspect ratio). New document at each QR separator sheet. OCR. |
| Screenshot Studio | `src/capture/studio.ts` | `getDisplayMedia` capture with a delay and region pick, or paste. Marks: box, arrow, step number, black out (burnt into the pixels). OCR copy. How-to PDF, PNGs or a Draw page. |
| Network map | `src/packets/netmap.ts` | Inspect ▸ Packets: the filtered packets become a force-laid-out drawing (24 busiest hosts, links labelled by protocol). |
| Project status | `src/workspaces/sources.ts`, `src/project/project.ts` | A status card at the top of Inspect ▸ Sources. |
| Smaller items | | Learn lessons (read, project, packets). Document Factory row checks and make-then-print. 0.6.0 changelog grouped by goal. Result card after Compress (`src/ui/result.ts`). Compare strip, and bars per page. Bars in report tables. |

New tools: form-studio, fill-many, compare-forms, print-files, screenshots. That makes 79 tools, and the lessons say 79.

## Not tested yet (Adeeb's Windows checklist)

1. **Native printing:** pick a printer, set copies and two-sided, print. The riskiest part is whether WebView2 prints
   a PDF shown in its viewer in a hidden window. If it fails, the app offers the Windows print window instead.
   Check the queue and Cancel too.
2. **Vector output:** print a page with small text and a QR code; it should be sharp.
3. **Scanner:** the WIA window opens, the page comes back, "Scan another page" works. On a locked-down PC, PowerShell may be
   blocked: the error should say so plainly.
4. **Screen capture** in WebView2 (`getDisplayMedia`). Pasting a Windows + Shift + S snip works either way.
5. **Read aloud** (the test browser had no voices): skipping headers and footers, resume, chapters, sleep timer.
6. **Library:** progress survives highlighting and saving the book, and two files with the same name stay apart.

## Left from the plan

### Release chores (when Adeeb says release)
- Bump 0.6.1 to 0.7.0 in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.
- Write the 0.7.0 `CHANGELOG.md` entry, grouped by goal as the 0.6.0 one is, and the What's new text.
- Website: merge `dev-0.7.0` into `main` (the site there regenerates from the 0.7.0 tool registry: 79 tools). Add
  "Also inside" tiles for Print Studio, Form Studio, Scan Studio, the reader and Screenshot Studio. Keep it short.
  Run `npm run formats`, then `npm test`.
- Windows icons with the maple leaf ship with this release (already in the code).

### Not built yet (from the 0.7 to 1.0 roadmap Adeeb asked for)
- **Publishing Studio:** master pages, text flowing between columns, image frames, automatic contents, footnotes,
  cross-references, index and bibliography, built on Write, Sheets, Draw, Story and Print.
- **File Intelligence Studio:** a whole folder at once: inventory, exact and near-duplicates, broken files, a privacy
  scan of metadata, folder compare, smart renaming, rule-based classification, links between files, an indexed
  archive, a folder report.
- **Per-category tools:**
  - PDF: search and replace across files, link checker, font inspector, layer manager.
  - Write: tracked changes, citations, cross-references, master styles.
  - Sheets: pivot tables, filters, data validation, conditional formatting, regression.
  - Slides: presenter view, slide master, timer, recording.
  - Draw: orthographic views, measurement and dimension lines, reusable symbols.
  - Story: hotspots, branching, subtitles, narration timeline.
  - Research: citation manager (BibTeX and RIS).
  - Education: quizzes, answer sheets, worksheets.
  - Engineering: bill of materials, revision clouds, calibrated measurements.
  - Finance: receipt reconciliation, invoice matching.
  - Legal: evidence bundles, chronology builder (Bates exists).
  - Photography: metadata removal, albums.
  - Accessibility: reading-order editor, alt-text editor, contrast check.
  - Automation: variables, conditions, loops and debugging in Workflow Studio.
- **0.9 "universal" items:** Universal Brick Engine, Universal Canvas, Typed Workflow Engine, a project-level Time
  Machine. These need a design talk with Adeeb before any code.
- **Print, professional end:** PDF/X export, ICC profiles, CMYK and spot-colour previews, commercial imposition.
  These are P2 in the plan; tell Adeeb the cost before starting.
- **Reader, deliberately left:**
  - text reflow: possible from PDF to Markdown, but it breaks on complex layouts, so it should be an optional view at most
  - comic panel reading, knowledge graph, document timeline, reading statistics: low value for the work
  - offline dictionary and translation: large language packs, and no engine in the app
  - audio export: Web Speech output can't be recorded
- **Scan, deliberately left:** book dewarping and finger removal (they need models to do well); 1D barcode separation
  (QR only for now).

### Test gaps (unit tests not yet written)
`src/forms/expr.ts` (parse, evaluate, calculation order, loops), `src/forms/model.ts` (`check`, `simpleTotal`),
`src/print/ink.ts`, the new `print-layout.ts` modes (labels, photos, handouts, signatures, guide sheet),
`src/app/aloud-text.ts` (`repeatedLines`, `withoutFurniture`), `src/reader/study.ts` (`schedule`),
`src/scan/detect.ts` (on synthetic images), `src/print/doctor.ts` (`qrModules`). Only `tests/netmap.test.ts` is new.

## Gotchas learned this session

- **Global CSS class names clash.** `.gcols` and `.sbody` already existed (sheet headers, another dialog), which hid
  new UI. Scope new classes under their dialog, or prefix them.
- **Every tool needs an `ABOUT` entry** (`src/tools/about.ts`) and must answer a question in `src/tools/questions.ts`.
  Tests fail otherwise.
- **`npm run formats` rewrites** `site/index.html` (tool list, format table, the tool count) and `src-tauri/src/files.rs`.
  The site must be generated from the branch that matches the released app. Publishing the site from `dev-0.7.0`
  would link to tools the live 0.6.1 app lacks.
- **New npm dependencies are blocked** in this environment. The QR check and the scan edge finder are our own code for
  that reason.
- **The Windows Rust can't be compiled here** (no Windows target). `cargo check --offline` checks the Linux side only;
  CI is the first real compile.
- **Comments:** never `//` after code (see `CLAUDE.md`). Run `npm run check:comments`.
- **Screenshots for Adeeb:** `npx vite build`, then `npx vite preview --port 4173`, then Playwright. Drop files by
  dispatching a DragEvent on `#q`. The reading view hides the workspace tabs: click Edit first.
