# PDFBrick 0.7 — Draw + Projects + Paper (hunters2/draw)

- Repo: `~/workspace/pdfbrick-review/repo`, HEAD dev-0.7.0 @ `08b2c75` (verified)
- Scope: `src/draw/`, `src/project/`, `src/paper/` only. Read-only, code-only; no live runs.
- Exclusion set: synthesis report + `hunters1/draw.md` + `hunters1/projects.md` read first; nothing in them re-reported. Several 0.6.0 items are verified fixed in 0.7 (frame-HTML sanitising, covers selectable, `go` remap, per-alpha PDF transparency, Visio RGB/colours/backgrounds, Mermaid diamonds/self-loops, OCR re-read replace, receipt subtotal/tax handling) and are not counted.
- **17 new findings — 0 Critical · 2 Medium · 10 Medium-Low · 5 Low. Target ~50 not reached; reported plainly, no padding.**

## Medium

### M1 — CHECKED — A fractional page-jump (`go: 1.5`) breaks saving the whole document
`src/draw/pdf.ts` (`addPageLinks`, filter + `Dest` indexing), `src/draw/model.ts` (`sanitizePage` never validates `go`)
The link filter accepts any `go` with `1 <= go <= pageCount`, so `go: 1.5` passes; `all[b.go! - 1]` is then `all[0.5]` = `undefined` and `.ref` throws inside `saveDrawingsOp.run`. One bad `go` in a loaded drawing makes every Put-into-PDF / flatten fail with only "It was not put into the PDF".

### M2 — CHECKED — A failed drawing commit during project save doesn't stop the save
`src/project/project.ts` (`buildBrick` loop), `src/draw/commit.ts` (`commitDrawings` returns `false` on error)
`buildBrick` calls `await commitDrawings(d.id, 'editable', true)` and ignores the return value; if the commit fails, the `.brick` is still written from `controller.current(d.id).bytes` — without those drawings — and the save still toasts "Project saved". The user gets a failure toast and a success toast for the same save.

## Medium-Low

### ML1 — CHECKED — Elbow middle-shift `em` is unbounded in `sanitizePage`
`src/draw/model.ts` (`sanitizePage` clamps ports and width, not `em`), `src/draw/geometry.ts` (`elbowRoute`: `em` added to the middle coordinate)
A loaded link with `em: 1000000` routes its middle a million points off the page, and the link (and its label) vanishes from the visible drawing with no warning.

### ML2 — CHECKED — Captured drawing states have no size budget, and all 20 ship in every editable save
`src/draw/store.ts` (`MAX_STATES = 20`, no byte cap — unlike undo's 25M-char budget), `src/draw/pdf.ts` (`storeJson` embeds `states`), `src/draw/commit.ts` (passes `drawings.states(docId)` on editable save)
Twenty captures of picture-heavy pages sit in memory and are re-embedded into the PDF on every save, so the file balloons with stale copies of the same pictures.

### ML3 — CHECKED — Covers are now copied and pasted, although a cover hides content that doesn't travel with it
`src/draw/features.ts` (`copyItems` includes `covers`; `pasteClip` pastes them with new ids)
0.6.0 deliberately never copied covers; 0.7 does. Pasting a cover onto another page/document drops an opaque rectangle over unrelated content there, with nothing saying what it is hiding.

### ML4 — CHECKED — Lasso resize ignores covers, although they are now selectable
`src/draw/features.ts` (`scaleItems` has no covers loop; `allItems`/`anchorOf` include covers)
A cover picked in a lasso selection stays behind while every other selected item moves and scales around it.

### ML5 — CHECKED — `projectInPdf` misses a `.brick` in a nested EmbeddedFiles name tree
`src/project/manifest.ts` (`projectInPdf` reads only a flat `Names` array; `readAttachments` in the same file walks `Kids`)
A project PDF re-saved by another tool, which commonly restructures the name tree into `Kids` nodes, opens as a plain PDF with no "newer project" note at all.

### ML6 — CHECKED — A close-up OCR correction that shortens the word is thrown away
`src/draw/compute.ts` (re-read replace requires `m.text.length >= w.text.length`)
Whole-picture pass misreads "Router" as "Routers"; the close-up correctly reads "Router" (shorter), so the correction is never applied and the wrong longer word stands.

### ML7 — CHECKED — A picture yielding only areas reports "Nothing to build was found"
`src/draw/compute.ts` (`if (!plan.boxes.length && !plan.lines.length && !plan.texts.length)` — `plan.zones` not counted)
A picture of a single container / dashed frame detects zones but returns the nothing-found error and discards them, instead of building the areas.

### ML8 — CHECKED — Bricks are stored unbounded in IndexedDB
`src/draw/bricks.ts` (`saveBrick` has no count or size cap; `listBricks` `getAll()`s everything)
Bricks hold full data-URI pictures, so repeated saves grow the store without limit and every list loads all of it.

### ML9 — CHECKED — Visio background pages past the first 10 are dropped silently
`src/draw/visio.ts` (`[...backs.slice(0, 10), ...list.slice(0, 50)]`; notes record pages past 50, never backgrounds past 10)
A file with more than 10 background pages loses the later title blocks/borders with no note, unlike the 50-page case which is reported.

### ML10 — CHECKED — Mermaid `%%` inside a quoted label is stripped as a comment
`src/draw/mermaid.ts` (`src.replace(/%%.*$/gm, '')` runs before the quote-aware statement split)
`A["100%% sure"]` becomes label "100" — the comment strip doesn't respect quotes, while the `;` split does.

## Low

### L1 — GUESSING — A frame's `flow` fields pass through `sanitizePage` unvalidated
`src/draw/model.ts` (frames map spreads `...f`, handling only `html`/`h`/`fill`/`border`)
`flow.margin`, `flow.paper`, `flow.bg` from a file reach the layout code unchecked (e.g. a huge or negative margin); impact on the Word-style layout path not verified in scope.

### L2 — CHECKED — `brickBounds` ignores covers
`src/draw/bricks.ts` (`brickBounds` covers boxes, texts, notes, pics, frames, tables, ink — no covers)
A brick whose main content is a cover is measured without it, so it drops off-centre.

### L3 — CHECKED — One area's outline becomes four independent strokes
`src/draw/compute.ts` (each zone emits four separate 2-point pen strokes)
Moving, deleting or erasing "the area" needs all four sides selected; one side alone is just a stray line.

### L4 — CHECKED — Merged OCR text rows keep the first word's centre
`src/draw/compute-plan.js` (row merge updates `y`/`h`/`w`/`text` but never `cy`)
Later words are tested against the first word's centre, so words drifting down a tall row can split into a spurious second row.

### L5 — CHECKED — A "Gift…" item between subtotal and total is treated as payment
`src/paper/table.ts` (`receipt()`: `PAID` matches `\bgift\b`, and such rows are left out of the subtotal→total check)
A gift-card purchase printed after the subtotal is excluded from the sum, raising a false "subtotal and the lines after it make X, not Y" flag on a correct receipt.

## Counts

| Severity | Count |
|---|---|
| Critical | 0 |
| Medium | 2 |
| Medium-Low | 10 |
| Low | 5 |
| **Total** | **17** |
