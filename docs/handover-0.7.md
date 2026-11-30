# PDFBrick 0.7.0: handover

Written 2026-11-30 at the end of a long chat session, for whoever (Claude Code or a person) picks up the 0.7.0 work.
Read `CLAUDE.md` first; this file adds the state of the work and what is left.

## Where things stand

| | |
|---|---|
| Released | 0.6.1 (tag `v0.6.1`, commit `4a48f50`), the Windows installer only |
| `main` | 0.6.1 + the maple-leaf logo (`7b5ecd6`) + the short website (`82bf5ab`). The website deploys from `main`. |
| `dev-0.7.0` | everything below, last commit `c4be3d7`. Version numbers still say 0.6.1. |
| CI | Windows builds passed for `fbdb74b` and `6f4b71a` (the print-queue Rust change): printing and the scanner compile. |
| Checks at `c4be3d7` | `npm run typecheck`, `npm test` (507 tests), `npm run check:comments` all clean |

Nothing on `dev-0.7.0` is released. Adeeb tests the tester build on Windows first.

Commits on `dev-0.7.0` after the first handover, all committed and pushed:

| Commit | What |
|---|---|
| `6f4b71a` | Fixes from the outside review (below), the Studios picker, the slogan |
| `0a4b40e` | Website: bigger "Open the full app"; slogan only in the footer |
| `83603ca` | Icons in menus and pickers (`src/ui/rows.ts`), result bars for page and OCR counts, shorter hints; website feature tiles with icons |
| `c4be3d7` | Posters and flyers templates; watermark presets in Print Studio; icons in Draw templates, view cards and the rest |

**Slogan (Adeeb chose it):** *Read. Create. Understand. Automate. Publish.* It is the start screen's line under the
name, the website's title, share card and footer, and the `package.json` description. The website's headline stays
"Every PDF job, in your browser.": it tells a visitor what to do, and the slogan says what the product is.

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

## Fixes from the 0.7 review

An outside review of `dev-0.7.0` listed concerns. What was done about each:

| Concern | Done |
|---|---|
| `placeOf()` ignored a saved page 1, so an older pre-library place won | Fixed. The library now answers for any book it already knew (`placeFrom` in `src/reader/store.ts`); only a book it has never seen falls back to the old place. Test: `tests/reader-place.test.ts`. |
| Library writes overwriting each other | Fixed. `change()` in `store.ts` reads, changes and writes a record in one IndexedDB transaction. Page turns, favourites, collections, covers and "go to passage" each change only their own fields (`library.update(fid, patch)`). |
| Screenshot blackout must remove the pixels | Already true: every export (pictures, how-to PDF, Draw, OCR) goes through `flatten()`, which paints black into the image. No editable layer is saved. |
| Form formulas from untrusted PDFs | Loops were already named, not run. Added limits (`LIMITS` in `src/forms/expr.ts`: 500 formulas, 2,000 characters each). Very deep brackets are an error for that field, not a crash. Test: `tests/forms-expr.test.ts`. |
| Collected passages keep sensitive text | The dialog now says they are kept on this computer as plain text, and has Remove all. |
| Printer queue and cancel | `print.rs`: the job and printer lists are read into an 8-byte-aligned buffer (a byte vector was undefined behaviour), and read again if the list grew between the two calls. Cancelling a job that already finished is not an error. The queue's 3-second refresh no longer overlaps a slow read. **Needs the Windows CI compile.** |
| The new studios are hard to find | A Studios link on the start screen, next to Library (`src/app/studios.ts`), lists the 5 studios and 3 reading tools, one line each. Print and Form Studio open a file first. |
| Print preview matching paper; scanner drivers | Can only be tested on Windows: added to the checklist below. |

## Added late in the session

- **Icon rows** (`src/ui/rows.ts`): `row(icon, label, hint)` gives a menu or picker row an icon tile in the accent tint,
  the name and one short line. Used in the New, View, Save as, Project, reading, Form Studio, watermark, packet colour
  and Draw (templates, export) menus, the Studios picker and the view cards. One icon family; add new icons to the
  `P` table there. Menus without icons are unchanged.
- **Numbers as bars:** Remove blank pages, Remove repeated pages and OCR end with the result card (`src/ui/result.ts`)
  instead of a sentence of numbers, as Compress already did.
- **Watermarks in Print Studio:** chips for Confidential, Internal only, Do not copy, Draft, Sample and Copy under the
  Watermark box. The list and colours live in `src/ui/marks.ts`, shared with Edit's Add a mark. They print in their
  colour (red or grey); typed text prints grey. They go on the printout only, not into the file.
- **Posters and flyers** (`src/office/templates-posters.ts`): event poster, sale flyer, notice, lost sign with tear-off
  strips, menu, workshop flyer with a QR code made in the app, 10 business cards on a sheet, folded card. Letter size,
  opened in Slides, every part editable. The toast after opening one has a Print button.
- **Motion:** none added. Menus open instantly; hover is a colour change. Keep it that way (Adeeb's rule).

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
   Read a book to page 9, go back to page 1, close and reopen it: it should open on page 1.
7. **Queue:** print a long job, open the queue, cancel it; cancel one that has just finished (no error).
8. **Print to paper vs preview:** print the guide sheet with the ruler at 100% and measure 10 cm. Try one label sheet.
9. **Scanners:** a WIA flatbed and, if there is one, a feeder or network scanner.
10. **Studios link** on the start screen: each line opens the right thing.
11. **Icons in menus:** open New, View, Save as and the reading sidebar menu; check light and dark mode and another accent
    colour (Settings). The chosen view's icon is filled.
12. **Result cards:** run Remove blank pages, Remove repeated pages and OCR; each ends with bars, not a sentence.
13. **Watermark chips:** in Print Studio pick Draft, then Confidential; the preview changes and the printout matches
    (red Confidential, grey Draft). Pick it again to clear it.
14. **Posters:** open each of the 8 from Templates › Posters and flyers. Change a line, paste a photo onto a photo spot,
    print one. Scan the workshop QR with a phone. Print the business cards on plain paper and check them against a
    card sheet; print the folded card on both sides and fold it.

## Left from the plan

### Release chores (when Adeeb says release)
- Bump 0.6.1 to 0.7.0 in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.
- Write the 0.7.0 `CHANGELOG.md` entry, grouped by goal as the 0.6.0 one is, and the What's new text.
- Website: merge `dev-0.7.0` into `main` (the site there regenerates from the 0.7.0 tool registry: 79 tools). Add
  "Also inside" tiles for Print Studio, Form Studio, Scan Studio, the reader and Screenshot Studio. Keep it short.
  Run `npm run formats`, then `npm test`.
- Windows icons with the maple leaf ship with this release (already in the code).
- Website "Also inside" now has icon tiles (`site/index.html`); add tiles for the studios and Posters and flyers in
  the same style.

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

### From the review's "what next" list (Adeeb has not chosen yet)
My recommendation, cheapest and most useful first:
- **Workspace profiles:** largely exist already as Views (`src/ui/views.ts`: Everything, Everyday and others choose the
  tiles, tabs and packs). The work is adding profession views (student, office, engineer, print shop) and naming them
  clearly, not a new system.
- **Parallel Reader:** two documents side by side with linked scrolling. The reader and Compare already have most of
  the pieces. Medium.
- **Text reflow:** an optional "Reflow" view of the page's text for small screens and large type. It breaks on complex
  layouts, so keep the page view the default. Medium.
- **EPUB reading:** EPUB is zipped HTML. Reading it in the reader is medium work; editing it is not worth it.
- **Local dictionary:** needs a word list of tens of MB, which matters for an installer already at 55 MB. Ask Adeeb.
- **Universal Canvas, Project Time Machine, Knowledge Graph, document relationship map, universal clipboard:** these are
  the 0.9 "universal" items. They need a design talk with Adeeb before any code.
- **Plugin SDK:** a security decision as much as an engineering one (what can a plugin read or send?). Design first.
- **Optional local AI:** large models, and a promise ("nothing leaves your computer") to keep. Design first.

### Installer size
0.5.0 was 22.3 MB and 0.6.1 is 54.8 MB. The growth is believed to be mostly the OCR engine and its language data, but
that has not been measured. Before 0.7.0 ships, list the biggest files in the bundle. If OCR is most of it, the
language data could download on first use.

### Test gaps (unit tests not yet written)
`src/forms/expr.ts` (parse and evaluate in depth; calculation order, loops and limits now have tests), `src/forms/model.ts` (`check`, `simpleTotal`),
`src/print/ink.ts`, the new `print-layout.ts` modes (labels, photos, handouts, signatures, guide sheet),
`src/app/aloud-text.ts` (`repeatedLines`, `withoutFurniture`), `src/reader/study.ts` (`schedule`),
`src/scan/detect.ts` (on synthetic images), `src/print/doctor.ts` (`qrModules`). New so far: `tests/netmap.test.ts`, `tests/reader-place.test.ts`, `tests/forms-expr.test.ts`.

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
