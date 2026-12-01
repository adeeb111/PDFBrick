# PDFBrick 0.7.0 — production-readiness bug hunt

- **Pin:** dev-0.7.0 @ `08b2c75` (same commit as main HEAD; the v0.7.0 tag `db65024` is 4 commits behind the tip — the 4 extra commits are website Download-logic fixes)
- **Range since last hunt:** `d524d69..08b2c75`, 76 commits, 403 files changed, +16,158/−2,092
- **Exclusion set:** first hunt at dev-0.6.0 @ `d524d69` — 628 findings (report `PDFBrick-0.6.0-bug-hunt.md`, tables `pdfbrick-review/hunters1/`). Every hunter read the synthesis report and its matching hunters1 file first; nothing in there is re-reported as new.
- **Method:** 12 hunters, read-only, code-only (no Windows box, no live runs, no .NET/Tauri runtime here). Each finding labelled CHECKED vs GUESSING, file:line given.
- **Usage was capped** (Adeeb's constraint, applied mid-hunt): hunters ran in scope only — own-scope files + synthesis report + matching hunters1 file, no full-repo scans, no broad greps — and reports are tight (severity, file:line, 1–2 lines of evidence). The count below reflects that cap.
- **Overlap note:** another hunter is separately finding bugs for 0.7.1. Their findings are NOT in this workspace, so overlap with them could not be deduped — some items here may duplicate theirs.

## Result: 302 new distinct findings — 0 C · 6 H · 72 M · 168 ML · 56 L

The ~600 target was **NOT reached** — reported plainly, no padding. Raw per-hunter total was 307; 5 cross-hunter duplicates were merged (listed below). The thin yield is real: the 0.7.0 range contains explicit fix commits that closed most 0.6.0 items (several hunters verified fixes in code rather than re-reporting them), and the low-usage scope cap limited how deep each pass could go.

| Hunter | File | Count | C/H/M/ML/L |
|---|---|---|---|
| Formats + Office | hunters2/formats.md | 58 | 0/0/7/47/4 |
| Terminal (new ground) | hunters2/terminal.md | 50 | 0/2/15/20/13 |
| CLI (new ground) | hunters2/cli.md | 36 | 0/1/9/21/5 |
| Engine + core | hunters2/engine-core.md | 27 | 0/0/3/15/9 |
| UI + Print Studio (new ground) | hunters2/ui.md | 27 | 0/0/5/15/7 |
| Website + release machinery | hunters2/site.md | 27 | 0/0/15/10/2 |
| Performance + memory | hunters2/perf.md | 24 | 0/3/15/4/2 |
| Draw + Projects + Paper | hunters2/draw.md | 17 | 0/0/2/10/5 |
| Tools | hunters2/tools.md | 17 | 0/0/2/8/7 |
| Break / crash / inject | hunters2/attack.md | 9 | 0/0/0/8/1 |
| Data correctness | hunters2/data.md | 9 | 0/0/1/8/0 |
| Readiness gate (new only) | hunters2/readiness.md | 6 | 0/0/1/4/1 |
| **Total (raw)** | | **307** | **0/6/75/170/56** |
| Cross-hunter duplicates merged | | −5 | −0/−0/−3/−2/−0 |
| **Total (distinct)** | | **302** | **0/6/72/168/56** |

### Cross-hunter duplicates merged (5)
1. PDF/A Type0 check never fires for CJK fonts — data M1 = tools M2 (`src/tools/convert/pdfa.ts:44`, `desc.get(0)` vs `lookup(0)`).
2. Download fallback can 404 — site M1 = readiness ML (`pages.yml:43-47`).
3. `bc` exponent uncapped — attack ML1 = terminal M (`src/terminal/more.ts:90-95`).
4. `settingsOf` 8 s race never cancels the run — attack ML6 = terminal H2 (`src/terminal/unattended.ts:152`).
5. Installer not code-signed — site M8 = readiness M (no signing step in `windows.yml`, no signing config in `tauri.conf.json`).

## Readiness verdict: NOT READY

From the readiness gate (hunters2/readiness.md), which re-checked all 53 round-1 Highs at `08b2c75`:

- **46 FIXED / 4 PARTIAL / 3 STILL OPEN**
- **STILL OPEN:** overlay "behind" still inverted on the common single-stream case (`pages-more.ts:55`, still guarded by `size() > 1`, no fallback); rotated-page image boxes still wrong (`content.ts:49`, still uses `inv(displayMatrix(page))`); constant-series chart still blank (`chart.ts:80`, `niceStep(1)` returns 0.2 so any constant multiple of 0.2 still gives `lo == hi`).
- **PARTIAL:** extract/split/booklet/scaleTo still rebuild fresh and drop outline/forms/labels; EPUB still unzipped synchronously on the main thread (caps added); revision budget 300→150 MB but still 30 revisions and 3 parses per edit; startup no longer loads all bytes (200 MB cap) but still a full-copy IndexedDB write after every change.
- Release machinery otherwise verified clean: versions 0.7.0 consistent across `package.json` / `tauri.conf.json` / `Cargo.toml` / CHANGELOG / release notes / What's new; first-run welcome wired; window-close and per-tab unsaved prompts present; crash recovery deletes per-entry only after successful restore.

**Blockers:** overlay-behind still inverted on the common case, rotated-page image boxes still wrong, constant-series chart still blank, and the unsigned installer.

## Top 20 (all CHECKED in code; the first two Highs spot-checked by the coordinator)

1. **H (terminal) — Fingerprint tools hash/dump the wrong bytes** for a binary in a mounted folder: `readBytes` falls back to lossy text decoding when `rawBytes` (which only serves `/files`) returns nothing, so `sha256sum`/`xxd`/`od`/`strings`/`file` silently vouch for mangled bytes. `src/terminal/more.ts:46`
2. **H (terminal) — `settingsOf` abandons a slow tool after the 8 s race but never stops it**, so a tool can pop a window or mutate the document after the user only asked for `--help` / `tools --json`. `src/terminal/unattended.ts:152`
3. **H (cli) — `--json` reports `ok:true` for a run whose output write failed**: the write error sets exit code 1, but the JSON line uses the tool's pre-write result, so a script trusting stdout records success for a file never written. `src/app/cli.ts:98`
4. **H (perf) — Print Doctor renders every page at 0.25 scale for per-pixel JS ink analysis, then the first 20 pages again at 240 dpi for QR scanning**, with no yield and no result caching; re-runs from scratch on every option change. `src/print/doctor.ts:157-172`
5. **H (perf) — Ink estimate rebuilds the whole print-ready PDF and re-renders every sheet on any option change.** `src/app/print.ts:284-286, 351-354`
6. **H (perf) — Print preview builds a fresh PDF + fresh PDFium document per sheet navigated to.** `src/app/print.ts:320`
7. **M (engine) — A hung operation bricks the document for editing**: `busy` is held until the runaway op settles, undo/redo/restore all blocked, no abort; if it never settles, only closing recovers. `src/core/controller.ts:132-165`
8. **M (engine) — Dark copy silently deletes hidden annotations** (flag `& 2` → `continue` without keeping or baking them). `src/tools/pages-tools.ts:165`
9. **M (engine) — `retire()` waits forever on hung engine calls with no timeout**, so `close()`/`sync()` can hang. `src/engine/pdfium.ts:46-48`
10. **M (tools) — Bookmark editor destroys link/action bookmarks on save**: `pageOf()` returns -1 for non-destination targets, `nest()` writes `target: undefined`, `writeMarks()` deletes all bookmarks first. `src/tools/_bookmarks.ts:9-13, 27`
11. **M (tools/data, merged) — PDF/A Type0 (CJK) font check never fires**: the round-1 fix uses `desc.get(0)`, which returns a `PDFRef` for the normal indirect CIDFont, so the `instanceof PDFDict` test fails and unembedded CJK fonts pass as clean. `src/tools/convert/pdfa.ts:44`
12. **M (ui) — Enter in any Print Studio text/number field prints the job immediately** (Print button is the form's default submit button, no Enter guard). `src/app/print.ts`
13. **M (ui) — Saved presets don't restore custom paper size, label skip, header/footer/watermark** (`write()` restores ~25 fields but never those, though `savePreset` saves the full options). `src/app/print.ts`
14. **M (ui) — A one-sided-only printer gets a two-sided job**: `showCaps()` forces the select to Off after `read()` already captured the remembered duplex value, so summary, estimate and print call all still say two-sided. `src/app/print.ts`
15. **M (ui) — Print Doctor never checks jobs over 300 pages**; "press Check again" hits the same dead branch forever. `src/app/print.ts` `check()`
16. **M (formats) — A date-formatted cell with an extreme serial throws `RangeError` inside `show()`** (`Invalid Date.toISOString()`), breaking the sheet view. `src/office/formula.ts:237`
17. **M (formats) — Imported bank text starting with `=` becomes a live formula** (the `toDelimited` import path has no protective quoting, unlike the Sheets copy/save paths). `src/office/open.ts`
18. **M (formats) — Chart ranges past row 1000/col 52 reset to 0 on project round-trip** (`int()` returns 0 over max). `src/office/sheet-io.ts:329`
19. **M (cli) — One bad input aborts a whole batch with exit code 2 and no JSON line** (`controller.open`/`read` sit outside the per-file try); same in `check` mode (partial JSON stream). `src/app/cli.ts:82, 39`
20. **M (site/readiness, merged) — Download fallback can 404**: if no release has an installer, `pages.yml:43-47` falls back to `package.json`'s version without checking tag `v$v` exists (e.g. version bumped on main before the release is published).

## Other notable findings

- **Site:** app service worker deletes the landing page's offline cache (`public/sw.js:31-34` keeps only the newest `pdfbrick-app-v2*` cache); app shell meta still says "74 free PDF tools" while registry and site wall have 79; README still promises a "portable zip" releases no longer ship; no SHA-256 anywhere for the installer; manual `workflow_dispatch` installer re-attach never triggers a site republish; Download version can outrun the site/app (checkout is always `main`, version comes from the releases API).
- **CLI:** fuzzy tool-name fallback silently picks the wrong tool (`pdfbrick run form` resolves to Form Studio); flag-value consumption bugs (a value matching an existing file becomes a phantom input while the flag silently becomes `"true"`; `--timeout=90s` / `--with=` / `--out=` spellings silently dropped); `--fields-filled` passes a PDF whose form is broken; USAGE example `*.pdf` fails on cmd.exe; `pdfbrick flow` silently clears all flags and has no JSON mode.
- **Terminal:** `bc` exponents bypass the size guard and the loop never calls `sh.tick()`; `numfmt --from=auto` treats `K` as 1024, `--to` prints `1000K` instead of `1.0M`, negative numbers silently dropped; a colliding write to a mounted folder is silently renamed while the shell reports success for the requested name; no-file `grep` ignores BRE/`-F`/`-v`; `run --json` prints `file:` labels breaking JSON-lines; mounted-PDF text capped at 500 pages with no note.
- **Data:** new Form Studio formula engine edges — divide-by-zero silently writes 0, European decimal-comma "1.234,56" misread as 1.23456, empty `MIN()`/`MAX()` writes "Infinity", `ROUND(x,-2)` returns 1235 instead of 1200 (`src/forms/expr.ts`); .xlsx built-in date formats 45/46/47 still show as raw serials; chart-from-file drops the % unit; Print Studio calls booklet sides "sheets" in preview/footer while `paperUse()` correctly says 7 physical sheets.
- **Draw:** fractional `go: 1.5` passes the `addPageLinks` filter, then `all[0.5]` is `undefined` and `.ref` throws — one bad page-jump breaks every Put-into-PDF/flatten for the whole document; `buildBrick` ignores `commitDrawings`' failure return, so a project save writes a `.brick` missing uncommitted drawings yet toasts "Project saved".
- **Attack (9 findings, all ML/L):** most of the 0.6.0 attack surface is provably fixed in 0.7 — both stored-XSS Highs, zip bombs via `safeUnzip`, entity refusal via `parseSafeXml`, zip-slip in `saveFiles`. New items are resource-exhaustion edges: uncapped `bc` exponents, shell `$( )` capture and pipe buffers bypassing the 4 MB output cap (variables unbounded, `x="$x$x"` in a loop OOMs), uncapped Parquet GZIP/ZSTD decompressors, folder-search unzipping Office XML with no per-entry cap.
- **Perf:** renderer cache now bounded by count (240) not bytes — new variant of the excluded 0.6.0 High; OCR opens the whole doc in PDFium twice; DrawStore re-sums the entire undo stack per change; lens cache unbounded; spotlight paragraph grouping quadratic; folder search rebuilds a RegExp per unit per keystroke; story video holds the whole encoded output in one in-memory buffer. The drop from 52 findings in the 0.6.0 round is largely real — the 0.7.0 range contains explicit perf-fix commits that closed or narrowed most 0.6.0 perf items.
- **Readiness (new, 6):** crash recovery deletes the older copy when two different files share a name; the recovery offer's Discard button deletes all crash copies with no confirmation; >14-day-old crash copies deleted silently; stale `dev-0.6.0` example in `src/env.d.ts:3`.

## Hunter tables

- [hunters2/engine-core.md](sandbox://workspace/pdfbrick-review/hunters2/engine-core.md)
- [hunters2/tools.md](sandbox://workspace/pdfbrick-review/hunters2/tools.md)
- [hunters2/formats.md](sandbox://workspace/pdfbrick-review/hunters2/formats.md)
- [hunters2/draw.md](sandbox://workspace/pdfbrick-review/hunters2/draw.md)
- [hunters2/terminal.md](sandbox://workspace/pdfbrick-review/hunters2/terminal.md)
- [hunters2/cli.md](sandbox://workspace/pdfbrick-review/hunters2/cli.md)
- [hunters2/ui.md](sandbox://workspace/pdfbrick-review/hunters2/ui.md)
- [hunters2/attack.md](sandbox://workspace/pdfbrick-review/hunters2/attack.md)
- [hunters2/perf.md](sandbox://workspace/pdfbrick-review/hunters2/perf.md)
- [hunters2/site.md](sandbox://workspace/pdfbrick-review/hunters2/site.md)
- [hunters2/data.md](sandbox://workspace/pdfbrick-review/hunters2/data.md)
- [hunters2/readiness.md](sandbox://workspace/pdfbrick-review/hunters2/readiness.md)

Read-only throughout; nothing pushed, fixed, or filed. Repo left at `08b2c75`.
