# PDFBrick — attack hunt (hunters2)

Read-only adversarial pass at `dev-0.7.0 @ 08b2c75`. Exclusion set read first: synthesis `PDFBrick-0.6.0-bug-hunt.md` and `hunters1/attack.md`. Nothing was pushed, fixed, or filed; no live runs (Linux box, no Windows run). Every finding is traced in code: input → path → effect. Per the low-usage update, only in-scope files were read and each finding is kept to severity, file:line, and one or two lines of evidence.

**9 findings: 0 Critical, 0 High, 0 Medium, 8 Medium-Low, 1 Low.** The ~50 target was not reached; this is the real count, no padding. Most of the 0.6.0 attack surface is provably fixed in 0.7 (see appendix) — the live holes below are new surfaces (CLI, terminal `bc`/`xxd`/`jq`, folder-search indexing, Parquet, XFDF, form-expression-adjacent code) and narrow residues.

---

## Medium-Low

### ML1 — CHECKED — `bc`: an exponent in a literal is uncapped, so `1e999999999` tries a ~400 MB BigInt and `1e-999999999` a ~1 GB string

`src/terminal/more.ts:90-95` — `parseDec` does `n *= p10(e - s)` with `e` from the literal, no bound (unlike `pow`, which caps at 1000, and `fit()`, which `parseDec` bypasses); `src/terminal/more.ts:85-87` — `decStr` then does `d.padStart(v.s + 1, '0')` with `s` up to ~1e9. A text file fed to `bc` freezes/OOMs the tab; `BcError` handling never sees it (allocation failure, not a `BcError`).

### ML2 — CHECKED — `xxd`/`hexdump -c N` takes any column count, so one row builds a giant string

`src/terminal/more.ts:236` — `cols` from `-c` has no upper bound (`c >= 1` only); `:245` — the per-row loop runs `cols` times appending to `hex`, including padding for bytes past the row. `xxd -c 100000000 file` spends the tab building a ~200 MB line for a single row.

### ML3 — CHECKED — Folder-search indexing unzips Office XML with no per-entry cap

`src/search/extract.ts:15,20,25` — `unzipSync` filters only by entry name (`word/document.xml`, `ppt/slides/slide*.xml`, `xl/sharedStrings.xml` etc.) with no `originalSize` check (contrast `src/office/losses.ts`, which caps peek parts at 16 MB, and `src/formats/zip.ts:safeUnzip`). A `.docx` in a searched folder whose `document.xml` declares gigabytes unpacks it into memory during indexing.

### ML4 — CHECKED — Parquet: decompressors uncapped and column count unbounded

`src/formats/parquet.ts:24-28` — the `GZIP`/`ZSTD` compressors are bare `gunzipSync`/`decompress` with no output cap, so one tiny compressed page can expand to gigabytes before `rowEnd` (20,000 rows) matters; `:32-33` — `rows` maps every object over all `names`, so a file with tens of thousands of columns multiplies rows × columns with no column cap.

### ML5 — GUESSING — XFDF answers parsed with raw `DOMParser`: billion-laughs variant not in ML12

`src/forms/data.ts:42` — `readAnswers` does `new DOMParser().parseFromString(text, 'application/xml')` on an `.xfdf`/`.xml` file with no `<!ENTITY` refusal (contrast `src/formats/zip.ts:parseSafeXml`). Hunters1 ML12 lists docx/pptx/visio/epub/map XML only; XFDF is not among them. Labelled GUESSING for the same reason as ML12 (browser entity-expansion limits unmeasured here).

### ML6 — CHECKED — `settingsOf` (--help) starts the tool for real; a tool with no settings form runs to completion, and the 8 s race never cancels the run

`src/terminal/unattended.ts:152` — `Promise.race([run(ctx), setTimeout(8000)])` with no abort: a tool that reaches no `ctx.form()` executes fully while only its settings were asked for (`src/app/cli.ts` help mode opens the real input document for this), and a tool still running after 8 s keeps running in the background and can mutate the open document afterwards.

### ML7 — CHECKED — Shell `$( )` capture and pipe buffers bypass the 4 MB output cap, and variables are unbounded

`src/terminal/sh.ts:523` — `capture()` accumulates `buf += s` with no cap (the 4 MB `emit()` cap at `:246-249` only guards top-level output); `:291` — pipe segments do the same (`buf += s`). Nothing caps a variable's size, so `x="$x$x"` in a loop doubles a string until the tab OOMs while staying inside the 200,000-step budget.

### ML8 — GUESSING — Secure Export hidden-text removal desyncs on an inline image containing ` EI `

`src/secure/clean.ts:71` — the `BI` skip finds the first `/\sEI(?=[\s]|$)/` in the raw stream, so image bytes containing that sequence end the skip early and the parser then reads picture bytes as operators. A crafted stream can leave the `Tr` state wrong so a later invisible `Tj` is kept (or visible text dropped). GUESSING: the desync mechanism is in the code; a surviving-hidden-text payload was not constructed.

## Low

### L1 — CHECKED — CLI input size is checked at parse time but not at read time

`src-tauri/src/cli.rs:129` — `parse()` rejects inputs over 512 MB; `:236-240` — `cli_input` later does a bare `std::fs::read(p)` with no re-check. A file swapped for a larger one (or a symlink swapped) between parse and read is loaded whole into memory.

---

## Appendix — checked and provably stopped (not findings)

- **0.6.0 XSS Highs fixed:** `src/draw/model.ts:75-95` — `sanitizePage()` now caps lists (20,000/page, 20,000 ink points, 200×30 tables), cleans `frames[].html` via `sanitizeHtml`, and admits only `#rrggbb` colours; `src/formats/notebook.ts` — `pic()` requires `image/(png|jpeg)` plus strict base64 (`B64` regex), and attachment images are re-inserted only after matching that same strict pattern.
- **Zip bombs fixed where they lived:** `src/formats/zip.ts:safeUnzip` (256 MB/entry, 1 GB total, 20,000 files) is used by EPUB/Office/Visio readers; `src/formats/stats.ts:88` unpacks `.zsav` blocks into a pre-sized `Uint8Array(usize)` after a total check; `src/formats/cbz.ts` keeps its 150 MB/1 GB/2,000-page caps; `src/project/manifest.ts:checkArchive` caps entries/total/ratio before unpacking.
- **Billion laughs fixed where it lived:** `src/formats/zip.ts:parseSafeXml` refuses `<!ENTITY`; `src/secure/clean.ts` now strips `/GoToE`, `/GoToR`, `/Movie`, `/Sound`, `/RichMediaExecute`, XFA, and `javascript:` URIs, and `withoutInvisibleText` tracks `Tr` across `BT`/`q`/`Q` (the ML8/ML7 0.6.0 gaps).
- **Zip-slip fixed:** `src/app/actions.ts:saveFiles` keeps only the last path segment of attachment names and strips controls, `:`, quotes and leading dots.
- **Extract-images fixed:** `src/tools/optimize/extract-images.ts` caps at 100 MP and requires the decoded stream to actually hold `W*H*comps` bytes before allocating.
- **Terminal budget reset fixed:** `src/terminal/sh.ts:run()` shares step/time/output budget across nested `source`/`sh` (depth cap 64) — the hunters1 M2 hole is closed.
- **Rust IPC still hardened:** `src-tauri/src/cli.rs` — `cli_output` rejects non-plain names and never overwrites except the single `-o` file; `write_new` uses create-new/hard-link so a crash leaves no half file; `src-tauri/src/watch.rs` — `plain()` rejects `/`, `\`, `:`, leading dots, and `file_in` refuses links/junctions and anything resolving outside the granted folder; `src/terminal/mounts.ts:splitMount` admits only one path segment under `/mnt/NAME`.
- **Unattended flags validated:** `src/terminal/unattended.ts:value()` enforces number ranges, select options (exact or unambiguous prefix), `#rrggbb` colours, and rejects unknown flags instead of ignoring them.
