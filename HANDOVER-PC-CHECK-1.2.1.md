# PDFBrick 1.2.1: what is left for the Windows PC

*For the Claude session on Adeeb's Windows PC, 19 December 2026. Branch `dev-1.2.1`; 1.2.0 is the live release.
All 86 numbered findings on 1.2.0 (`PDFBrick-1.2-Findings.docx`) have a fix in the code, with tests in
`tests/v121-*.test.ts` and `tests/excel-answers.test.ts`. The fixes were made on Linux and built in Windows CI.
Nobody has tried them in the installed app, in real Office programs or on paper: that is what this check is for.*

## Rules

- Work on `dev-1.2.1` only. Nothing to `main`, no tags and no GitHub release until Adeeb says so. He signs the
  installer himself.
- Add new commits on top; never force-push or rewrite pushed history.
- Before a commit: `npm run typecheck`, `npm test`, `npm run check:comments`.
- Never `//` after code: write `/* note */` (CLAUDE.md explains why).
- Every new `t()` string needs `npm run i18n` and entries in fr, es, ar, bn and zh.
- Fix a bug at its source, not case by case. Ask Adeeb before anything that changes how a feature works.

## Get the branch

```
cd C:\Users\ahasa\PDFBrick
git fetch origin
git checkout dev-1.2.1
git pull origin dev-1.2.1
npm ci
npm test
```

The last Windows build of the app code is GitHub Actions run 50530778564 (commit `9334a1fb`, passed), artifact
`pdfbrick-windows`:

```
gh run download 50530778564 -n pdfbrick-windows -D pdfbrick-1.2.1-check
```

## 1. Full test run

The last full run passed all 6,251 tests (2 skipped) but ended with one error: `tests/workflow-pt071.test.ts`
finished while the app was still loading a part. That test was fixed afterwards and passed six repeats. The whole
suite has not been run again here since.

- [ ] `npm test` ends with no failures and no "Unhandled Errors".

## 2. The installed app

- [ ] Crash recovery: edit a PDF and its drawings, wait 30 seconds, end PDFBrick in Task Manager, start it. The copy
      is offered and comes back whole. Do it with two documents too.
- [ ] Project: link a sheet value to a PDF, save the project, close, reopen, change the cell, refresh. Save twice
      quickly: the file holds the newer work.
- [ ] Web Studio: type while a page is being saved. It still shows as unsaved, and the next save has the new words.
      Do the same with a website saved as a .zip.
- [ ] Web Studio: edit one product in a collection. The other product pages keep their own SKU.
- [ ] Web Studio: a page with a print style block still looks right on the screen after an edit.
- [ ] Page reader: close documents while their pages load, and open a large file straight after. No closed document
      comes back, and no page stays blank.

## 3. Real Excel, Word and PowerPoint

Use copies of real files. Edit a little, save, and open the result in the Office program.

- [ ] None of them offers to repair the file.
- [ ] Excel: formulas and their answers, sorted rows, notes, charts and pictures.
- [ ] Word: change one word in a paragraph that has a field, a form control, a link and a picture. The rest of that
      paragraph is unchanged. Fields still update (F9).
- [ ] PowerPoint: change one word on a slide with a linked box and a picture. Links, pictures and their look stay,
      after several saves.

## 4. Printing on paper

- [ ] Header and footer do not cover the page, or the app says they will.
- [ ] Filled form fields and comments print as they show on the screen.
- [ ] Actual size, Fit, booklet and several pages on a sheet: measure one.
- [ ] A workbook whose values just changed prints the new answers.

## 5. Decisions for Adeeb

- **BG-06, Brick Graph.** "Used in" now lists live values inside text. "Update all" still does not change those: they
  are approved in Inspect ▸ Fusion, and the app says so. The tester calls this a gap in coverage, not a defect. Should
  "Update all" change them as well?
- **WS-04, Web Studio.** When a website's only page is marked "Not online yet", an empty page takes its place, because
  a website needs a first page. The original is kept in the project file and comes back when it is put online again.
  The other way is to refuse the action.

## 6. Before a release

- [ ] The version still says 1.2.0 (`package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`,
      `src-tauri/Cargo.toml`).
- [ ] Release notes and changelog for 1.2.1.
- [ ] Merge to `main`, sign, publish: only when Adeeb says so.

## The tester's own checks that still do not match

Rerun on this branch, 9 of them. None needs a fix by itself.

| Area | Check | Why |
|---|---|---|
| Excel | `excel-business120`, `excel120`: "score Excel inputs and round trip" (2) | `oracle.xlsx` is not in the evidence |
| Excel | `excel-guard120`: "oracle" | the same missing file |
| Excel | `excel-guard120`: "empty", "spaces" (2) | they expect the damaged file 1.2.0 wrote, which is no longer written |
| Brick Graph | "combined update covers inline" | BG-06, see Decisions |
| Brick Graph | "selective update uses value reviewed" | calls an inner function the old way, without the value that was shown |
| Brick Graph | "chart series deleteSeries" | the check itself stops: the link is now reported as broken and has no cells to read |
| Web Studio | "responsive" | a space after the comma in `srcset`; the meaning is the same |

The evidence zips are not in the repository. Adeeb has them.
