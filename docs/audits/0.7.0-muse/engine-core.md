# PDFBrick — Engine + Core hunt (hunters2)

Scope: `src/core/` and `src/engine/pdfium.ts`, plus the new-ground wiring that touches them (Rust save fallback `src-tauri/src/files.rs` body/pdf_body, close-prompt `src/app/shell.ts`, recovery wiring `src/app/actions.ts`). Repo at `~/workspace/pdfbrick-review/repo`, HEAD dev-0.7.0 @ `08b2c75` (verified). Read-only; no live runs, nothing pushed, fixed, or filed.

Exclusion set read first: `~/workspace/your_files/PDFBrick-0.6.0-bug-hunt.md` and `~/workspace/pdfbrick-review/hunters1/engine-core.md`. Nothing in there is re-reported below. Fix verification done in passing (not counted): hunters1 H1 (busy guard now blocks undo/redo/restore), H3 (restore removes per-entry after success), H4/M9/M10 (renderer `wanted` map + `retire()` + bounded 240-picture LRU cache + in-flight render dedupe), M4 (drawings read from unlocked bytes), M5/M6/M7/M8 (recovery 20 s max-wait, `put()` returns bool + toast, 14-day prune, newest-per-name), M11/M12 (fillForm per-field try/catch + `skipped` list), M14 (deletePages `dropFieldsOn`), M15/M16/M17, ML2→fixed (512 MB open cap), ML7, ML10, ML13, ML14, ML15, ML17, ML18 (5 sizes), ML20, L1–L9, L10 (text accessors now throw on unloaded doc).

**Count: 27 new findings — 0 Critical · 3 Medium · 15 Medium-Low · 9 Low.** Target was ~50; reported plainly short, no padding.

## Medium

### M1 — A hung operation bricks the document for editing until it is closed
`src/core/controller.ts:132-165` (`apply`) — CHECKED. `withTimeout` rejects on timeout but never cancels `op.run()`; the `finally` keeps the doc in `busy` until the runaway promise settles (`void r.then(() => this.busy.delete(docId), ...)`). Meanwhile `undo()`/`redo()` return false and `restore()` throws. If the op never settles, the document can never be edited again in that session — only closing it recovers.

### M2 — Dark copy silently deletes hidden annotations instead of preserving them
`src/core/pages-tools.ts:165` (`bakeAnnotations`) — CHECKED. `if (flags & 2) continue;` drops the annotation without pushing it to `keep` and without baking it. A hidden comment/stamp is deleted from the reading copy with no warning; the comment says "not shown, so not drawn" but the code also does not keep it.

### M3 — `retire()` waits forever on a hung engine call, so `close()`/`sync()` can hang
`src/engine/pdfium.ts:46-48` — CHECKED. `for (let set = this.inUse.get(doc); set?.size; ...) await Promise.allSettled([...set]);` has no timeout. An engine call that never settles (worker failure) blocks `close()` indefinitely, so `closeDoc` never completes and the tab cannot close cleanly.

## Medium-Low

### ML1 — `trim()` cannot drop anything when the cursor is 0 or 1, and never touches the redo branch
`src/core/controller.ts:246-247` — CHECKED. `findIndex((r, i) => i > 0 && i < d.cursor ...)` finds nothing when `cursor <= 1`, and only ever considers `i < cursor`. A document undone to the original keeps all 30 revisions over budget indefinitely, and over-budget redo-branch revisions are never trimmed.

### ML2 — Validation runs outside the operation timeout
`src/core/controller.ts:170` — CHECKED. `withTimeout` wraps only `op.run()`; `await validatePdf(out)` afterwards is unbounded. A huge or pathological output can hold the document busy indefinitely after the 120 s limit has supposedly applied.

### ML3 — Timeout message claims the change "was stopped" while it keeps running
`src/core/controller.ts:89` — CHECKED. The rejection says `${what} took longer than 120 s and was stopped`, but `withTimeout` has no abort — the pdf-lib parse/save keeps running (see M1). The user is told the work stopped when it did not.

### ML4 — Renderer page accessors take a page index with no bounds check
`src/engine/pdfium.ts:109,125,161,169` (`pixels`, `page`, `textRuns`, `links`) — CHECKED. `l.doc.pages[index]` is used directly; a stale index (e.g. after pages were deleted) yields `undefined` and a raw engine throw instead of a clean error. `pageText` has the same shape.

### ML5 — `dropUrls()` can revoke an object URL while its `<img>` is still loading
`src/engine/pdfium.ts:181-185` (`dropUrls`, called from `sync`/`close`) — CHECKED (race in code; whether the browser drops an in-flight blob fetch is GUESSING). `page()` hands out a URL, the caller sets `img.src` asynchronously, and a revision change in between revokes it — the page can come up blank until the next refresh.

### ML6 — An overlay PDF with zero pages commits a silent no-op revision
`src/core/pages-more.ts:60-66` (`overlay`) — CHECKED. With `matchPages` off, `emb[0]` is `undefined`, every page hits `if (!ep) return`, and the function still returns `doc.save()` — a reserialised copy committed as a new undo step, with no error and no `skipped` report (the callback only fires in `matchPages` mode).

### ML7 — Poster has no cap on rows: a very tall page produces an unbounded sheet count
`src/core/pages-more.ts:251` (`poster`) — CHECKED. `across` is capped at 20 but `down = Math.max(1, Math.ceil((total - overlap) / (ph - overlap)))` is uncapped; a tall page at high `across` yields thousands of sheets and a gigantic output file.

### ML8 — `dropFieldsOn` swallows `removeField` failures, so orphan widgets can survive silently
`src/core/ops.ts:66` — CHECKED. `try { form.removeField(f); } catch { /* left as it was */ }` — a field that cannot be removed stays behind pointing at a deleted page, with no signal; the hunters1 M14 fix is partial in exactly this case.

### ML9 — `setPageColor` accepts any string; a bad colour writes `NaN` into the content stream
`src/core/page-color.ts:33` — CHECKED. `parseInt(color.slice(1), 16)` is unvalidated: `'#GGGGGG'` or `''` gives `NaN`, and `(NaN / 255).toFixed(3)` is `"NaN"`, so the fill stream becomes `q NaN NaN NaN rg ...` — a corrupt PDF committed as a revision. Callers use the fixed palette, but the exported function guards nothing.

### ML10 — `stripText` replaces an undecodable content stream with an empty one: whole page art wiped, not just text
`src/core/content.ts:122-145` (`stripText`) — CHECKED. `streamText()` returns `''` when decoding fails, and the page (and Form XObject) content is then replaced with a flate stream of `withoutTextBlocks('')` — empty. A page whose stream uses an unsupported filter loses all its vector art, not just its words.

### ML11 — `stripText` leaves the original text in orphaned streams (no GC)
`src/core/content.ts:122-145` — CHECKED. Old content streams are replaced by reference and never collected (`collectGarbage` is not called). The stripped file still contains the full original text in unreferenced objects, recoverable from the file.

### ML12 — `stripText` silently drops the page-colour fill while the catalog still claims the colour is set
`src/core/content.ts:127` + `src/core/page-color.ts:31-33` — CHECKED. `stripText` replaces `Contents` wholesale, dropping the fill stream registered in the catalog's `PDFBrickPageColor` entry. `hasPageColor()` still returns true on the stripped file until a later colour change cleans it up.

### ML13 — Recovery `db()` has no `onblocked` handler and no timeout
`src/core/recovery.ts:10-19` — CHECKED. `indexedDB.open(DB, 2)` with only `onsuccess`/`onerror`: a stale tab holding the old DB version blocks the open forever, and `checkRecovery()` awaits `list()` at startup, so startup can hang with no recovery path.

### ML14 — `stamp()` does not validate page indexes: raw pdf-lib throw, not an `OperationError`
`src/core/pages-tools.ts:110-113` — CHECKED. `doc.getPage(i)` is called on every index in `opt.pages` with no range check (contrast `addPicture`, which now filters, and `addFields`, which skips). An out-of-range index throws a raw pdf-lib error to the user.

### ML15 — `links()` still returns `[]` on an unloaded document while its siblings now throw
`src/engine/pdfium.ts:168` — CHECKED. Hunters1 L10 was fixed for `pageText`/`textRuns`/`search` (they throw `Document is not loaded`), but `links()` still returns `[]` when unloaded — indistinguishable from "this page has no links" during a load race.

## Low

### L1 — Rotate label counts duplicated pages
`src/core/ops.ts:17-20` — CHECKED. The label is built from raw `indexes` (`Rotated 2 pages` for `[1, 1]`) while `run()` dedupes with `new Set` — the history label overstates what was turned.

### L2 — Unknown paper names silently fall back to A4
`src/core/pages-more.ts:31,47,249` (`booklet`, `scaleTo`, `poster`) — CHECKED. `PAPER[paper] ?? PAPER.a4` with no warning; a typo'd paper name quietly changes the output size.

### L3 — Opacity is never validated in overlay / addPicture / stamp
`src/core/pages-more.ts:69,133`; `src/core/pages-tools.ts:123-124` — CHECKED. `opt.opacity` (NaN, negative, > 1) reaches pdf-lib unchecked in all three; a bad value produces an invalid graphics state or a throw with no input error.

### L4 — `stamp()` does not validate size or word
`src/core/pages-tools.ts:110-113` — CHECKED. `size` 0/negative and an empty `word` are accepted; an empty word draws a bare rounded frame with no text and commits it as a revision.

### L5 — `fillForm` silently ignores answers for field names that do not exist
`src/core/pages-tools.ts:29-31` — CHECKED. Only fields found in the form are considered; a `values` key with a typo'd field name is dropped without appearing in `skipped`, so the caller cannot tell a filled field from a misspelled one.

### L6 — `scanPage`'s `lastName` is never cleared, so a bare `Do` reuses the previous XObject name
`src/core/content.ts:62,82` — CHECKED. `lastName` persists across operators and is never reset after use; a `Do` with no name operand re-counts the previous image/form.

### L7 — `attach()` does not validate embedded file names
`src/core/pages-more.ts:262` — CHECKED. `f.name` goes straight to `d.attach()` — empty names, `../`, and backslashes are accepted, leaving path-like names in the embedded-files tree for viewers to extract.

### L8 — `cropTo` with a negative margin silently shrinks the crop box
`src/core/pages-tools.ts:148` — CHECKED. `x = Math.max(0, b.x - margin)` with `margin < 0` moves the box in and `w = b.w + margin * 2` shrinks it, instead of rejecting the input.

### L9 — Undo/redo silently return false when busy, but `restore()` throws
`src/core/controller.ts:178-200` — CHECKED. Inconsistent contract for the same state: a restore attempt during a change raises an error toast, while undo/redo just do nothing.

## Counts

| Severity | Count |
|---|---|
| Critical | 0 |
| Medium | 3 |
| Medium-Low | 15 |
| Low | 9 |
| **Total** | **27** |

## Notes (checked, not counted)

- New-ground items verified in code: postMessage save fallback (`src-tauri/src/files.rs` `body_bytes` — JSON number-list path validates each byte ≤ 255 and `pdf_body` requires `%PDF-` + `%%EOF` in the last 1 KB before writing); close prompts (`src/app/shell.ts` — Tauri `onCloseRequested` asks in-app, reload proceeds and recovery offers files back); reload freeze fix (same change — `beforeunload` only in the browser now); reader thumbnails (renderer LRU + `updateHome` revision re-check after the `sync` await); recovery wiring (20 s max-wait snapshot, per-entry remove-after-open).
- `displayMatrix` (`src/draw/pdf.ts`) maps displayed space → PDF space, so `content.ts`'s `inv(displayMatrix(page))` is the correct direction — hunters1 H6 is not re-reported and no new matrix finding is filed.
- `divide()`'s annotation filtering (`keepOn`) and `combineToOne()`'s width check are present and correct; `grayPages` (new) is idempotent and its annotation-colour behaviour is documented in its own comment.
