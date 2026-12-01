# PDFBrick Tools hunt — hunters2

- **Repo:** `~/workspace/pdfbrick-review/repo`, HEAD dev-0.7.0 @ `08b2c75` (verified, clean tree)
- **Scope:** `src/tools/` (edit / organize / convert / optimize / protect / automate / forms / capture + `registry.ts`, `types.ts`, `about.ts`, `questions.ts`, `_shared.ts`, `_text.ts`, `_bookmarks.ts`) plus the Edit ribbon rework in `src/workspaces/edit.ts`. Delegates read where a tool calls them: `src/core/pages-more.ts`, `src/core/pages-tools.ts`, `src/core/ops.ts`, `src/app/actions.ts` (`runTool`), `src/app/print.ts` (`printBytes`), `src/office/finish.ts` (`addMark`/`addPageColor`).
- **Method:** read-only, code-only; no live runs, no Windows box, nothing pushed/fixed/filed. Exclusion set read first: synthesis report + `hunters1/tools.md` (59 findings). Every finding below is new against that set. All CHECKED in code unless marked GUESSING.
- **Result: 17 new findings — 0 Critical, 0 High, 2 Medium, 8 Medium-Low, 7 Low.** Below the ~50 target; reported plainly, no padding. The round-1 fix commit closed most of the old tools findings (owner password, drawings-before-page-tools, Bates picker, Factory on plain PDFs, QR/watermark/add-picture rotation, confirmations, OCR languages, PDF/A Type0 attempt, split-by-bookmarks keeping bookmarks, and more), which is why the fresh yield is thin.

## Medium

### M1 — Bookmark editor destroys link/action bookmarks on save
`src/tools/_bookmarks.ts:9-13,27` + `src/tools/edit/bookmarks.ts:71` — CHECKED

`pageOf()` returns -1 for any target that is not a page destination, and `nest()` writes `target: undefined` for `page < 0`. `writeMarks()` deletes every bookmark then sets the nested list. So a bookmark that opens a URL or runs an action loses its target the moment the user saves any bookmark edit (it is written back with no destination).

### M2 — PDF/A Type0 (CJK) font check never fires; unembedded CJK fonts still pass as clean
`src/tools/convert/pdfa.ts:44` — CHECKED

The round-1 M14 fix reads the CIDFont with `desc.get(0)`, which returns a `PDFRef` for the normal indirect CIDFont — so `cid instanceof PDFDict` is false and the check is skipped. (`lookup(0)` would resolve it; the simple-font branch just above uses `lookup` correctly.) A PDF with unembedded CID fonts still gets a `-PDFA.pdf` copy and a report with no font warning.

## Medium-Low

### ML1 — Reverse/reorder leaves PageLabels attached to positions, not pages
`src/core/ops.ts:72` (`reorder`, used by `reverse`) — CHECKED

`reorder()` now moves pages inside the same document (keeping bookmarks, form, attachments) but never remaps the `PageLabels` `Nums` dict, whose keys are page indices. After Reverse, roman/decimal labels stay with their positions and describe the wrong pages.

### ML2 — Manual Crop trims the wrong edges on rotated pages
`src/tools/edit/crop.ts:52` — CHECKED

The manual branch works in unrotated PDF space (`l = mb.x + left…`, `t = mb.y + height − top…`), while the auto branch maps the displayed box back per rotation. "Top 10 mm" on a 90° page trims the displayed right side instead.

### ML3 — Divide cuts the wrong axis on rotated pages
`src/core/pages-more.ts:219` (`divide`) — CHECKED

The cut grid comes from `getCropBox()` (unrotated space) with no rotation handling, so "Left and right halves" on a 90° page splits the displayed top/bottom.

### ML4 — Factory "print" output is lost if printing is cancelled
`src/tools/automate/factory.ts:131` — CHECKED

The `print` branch hands the merged PDF to `printBytes()` and returns; the merged file is never opened as a tab or downloaded. Close Print Studio without printing and the output is gone — re-running the Factory is the only way back.

### ML5 — Print-several-files / Factory-print silently do nothing when a print dialog is already open
`src/app/print.ts:61` — CHECKED

`printBytes()` early-returns (no toast) when `busy` or a `.printdlg` is open. `print-files.ts` has no success toast either, so the user gets no feedback at all that nothing happened.

### ML6 — Stamp loses its frame on rotated pages, with no warning
`src/core/pages-tools.ts:119` (`stamp`) — CHECKED

The frame rectangle is drawn only when rotation is 0 (`… ? toPdf(…) : null`); the word is still stamped via `Stamper`. A stamp on a turned page comes out as bare text, and nothing says the frame was dropped.

### ML7 — Fill-many "Lock the answers" silently leaves fields unlocked on flatten failure
`src/tools/forms/fill-many.ts:51` — CHECKED

The `catch {}` swallows a `flatten()` failure and `out` is saved anyway, with no report. A user who asked for locked answers gets a still-fillable file.

### ML8 — PDF/A on an encrypted file shows a raw error, not the friendly message
`src/tools/convert/pdfa.ts:70` + `run()` — CHECKED

`makePdfa()` loads with plain `PDFDocument.load(bytes)` (no `ignoreEncryption`), so it throws before the `problems.some(/encrypted/)` branch in `run()` is ever reached. The "Remove the password first (Unlock)" message is unreachable for password-protected files; the user gets pdf-lib's raw load error instead.

## Low

### L1 — Fill in a form cannot clear a radio-button selection
`src/core/pages-tools.ts:53` (`fillForm`) — CHECKED

The dropdown branch clears when the answer is empty (`f.clear()`); the radio branch only acts when `v` is non-empty. There is no way to un-pick a radio option.

### L2 — Signature fields are invisible to Fill in a form
`src/core/pages-tools.ts:30` (`formFields`) — CHECKED

Unrecognised field types return `[]`, so a form whose only field is a signature reports "This PDF has no fields to fill in."

### L3 — Make a fillable form misses 3-underscore blanks
`src/core/pages-tools.ts:97` (`findBlanks`) — CHECKED

The regex is `/_{4,}|…/`; `___` (three underscores, common in printed forms) produces no field.

### L4 — Images to PDF reads DPI from JFIF/PNG only, not EXIF
`src/tools/convert/images-to-pdf.ts:7-20` (`dpiOf`) — CHECKED

Only the JFIF APP0 header and PNG `pHYs` are read. A JPEG whose DPI lives in EXIF APP1 (most phone photos) falls back to 96 dpi, so the page comes out oversized relative to its real print size.

### L5 — Watermark image format is picked by extension, not magic bytes
`src/tools/edit/watermark.ts:32` — CHECKED

`/\.png$/i.test(picName)` wins over the magic-byte test, so a JPEG file named `.png` goes to `embedPng()` and fails with a raw library error.

### L6 — `offlineHtml` keeps a srcset that starts with data: but contains a remote URL
`src/tools/convert/office-to-pdf.ts:38` — CHECKED

`inside()` tests the whole attribute value, so a `srcset` beginning with a `data:image/…` entry and containing an `https:` entry later is kept whole — Office can still fetch the remote URL the sanitizer exists to prevent.

### L7 — Protect: the owner password has no minimum length
`src/tools/protect/protect.ts:25` — CHECKED

The open password must be ≥ 6 characters, but a separately entered owner password of 1 character is accepted with no warning.

## Registry checks (clean)

- 79 tools (was 74); 5 new ids (`form-studio`, `fill-many`, `compare-forms`, `screenshots`, `print-files`) — all have `load`, all icons resolve in `src/ui/tool-icons.ts`, `ABOUT` covers all 79 ids, `QUESTIONS` references all resolve.
- Edit ribbon rework: every `data-cmd` button in `src/workspaces/edit.ts` has a handler (`textCmds` map or an explicit branch, incl. new `mark` → `office/finish.addMark`, `pagecolor` → `addPageColor`, `print` → `printActive`); the Mark menu's `t:watermark` / `t:stamp` / `t:header-footer` entries dispatch to valid tool ids. No unreachable ribbon action found.

## Still open from round 1 (not counted — in the exclusion set)

- H3 (overlay "Behind" on single-stream pages): `src/core/pages-more.ts` `overlay()` still has the unchanged `contents instanceof PDFArray && contents.size() > 1` guard; only the `skipped` reporting was added.
- M5, second half (image watermark on rotated pages): the diagonal rotation was fixed, but centre/top/bottom/tile image placement still uses displayed `w`/`h` with raw `page.drawImage` in unrotated PDF space (`watermark.ts:36-46`).

## Appendix — considered and not counted

- `runTool` now flattens drawings before page-shape tools and commits dirty drawings (editable) before every other tool (`src/app/actions.ts` `PAGE_SHAPE_TOOLS` + else-if branch) — hunters1 H2/H6 closed, verified.
- Bates rollback uses synchronous `controller.undo()` (`src/core/controller.ts:200`), one undo per stamped file — sound.
- `parsePages('')` means all pages (`src/app/form.ts:65-67`), so PDF-to-images cannot produce a 0-file "success".
- pdf-lib embedded-page rotation (n-up/booklet/poster/scale-to on rotated pages) could not be verified — no `node_modules` in the repo — so no finding was claimed there.
