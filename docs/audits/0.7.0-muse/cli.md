# PDFBrick CLI hunt — hunters2 (0.7)

**Scope:** `pdfbrick run` / `pdfbrick tools` / `pdfbrick check` / `pdfbrick flow`, JSON results, tool schemas, exit codes, Windows quoting. **HEAD verified: `08b2c75` (dev-0.7.0).** Read-only; nothing pushed, fixed, or filed. No live runs — code-only.

**Exclusion check:** round-1 synthesis (`PDFBrick-0.6.0-bug-hunt.md`) read; it contains no `pdfbrick.exe` CLI findings (the CLI is new in 0.7, commits `79b5ca4`/`b864737`; hunters1/terminal.md covers the in-app Terminal only). Files read: `src-tauri/src/cli.rs`, `src-tauri/src/main.rs`, `src/app/cli.ts`, `src/main.ts`, `src/terminal/unattended.ts`, `src/terminal/check.ts`, `src/terminal/toolcmds.ts` (`toolSchemas` only), `src/tools/registry.ts` (lookup only).

**Count: 36 new findings — 0 Critical · 1 High · 9 Medium · 21 Medium-Low · 5 Low. The ~50 target was NOT reached; reported plainly, no padding.**

## High

### H1 — `--json` reports `ok:true` for a run whose output write failed
- `src/app/cli.ts:93,98` — CHECKED. The write loop (`cli_output`) throws inside `try`, the `catch` sets exit code 1, but the JSON line printed afterwards uses `ok: !res.failed` — `res` is the tool's result, already `failed:false`. A script trusting stdout JSON records success for a file that was never written (and `wrote` may be partial).
- `src-tauri/src/cli.rs:256` — CHECKED. Same trigger from the Rust side: with `-o` naming one file, a tool making a second output errors after the first already replaced the target.

## Medium

### M1 — One bad input aborts the whole batch with exit code 2 and no JSON line
- `src/app/cli.ts:82,102` — CHECKED. `read('in',…)` / `controller.open(…)` sit *before* the per-file `try`; a corrupt/locked/deleted-mid-run file throws to the outer `catch` (`code = 2`), so later files never run and the failed file gets no JSON line. Same shape in `check` mode (`cli.ts:39`: `read`/`checkPdf` unguarded per file — one bad file kills the remaining checks and leaves a partial JSON stream). A runtime failure is misclassified as a command-line error (2).

### M2 — Fuzzy tool-name fallback silently runs (or errors on) the wrong tool
- `src/app/cli.ts:57` + `src/tools/registry.ts:102-116` — CHECKED. Lookup is `toolById(id) ?? findTools(id)[0]`; `findTools` scores label/keyword/id prefixes, ties keep registry order, no ambiguity error. `pdfbrick run form f.pdf` resolves to Form Studio (only label-prefix match, registry first) and then fails as interactive with exit 2 — an error naming a tool the user never typed.

### M3 — A flag value that is an existing file, or starts with `-`, is never consumed as the value
- `src-tauri/src/cli.rs:121` — CHECKED. The Rust parser only consumes the next arg as a flag value if it doesn't start with `-` and `!Path::new(n).is_file()`. Consequences: `--text Report.pdf` (with `Report.pdf` in the cwd) leaves `--text` valueless — TS then sets it to the literal string `"true"` (`unattended.ts:42-46`, `value()` default case returns raw text) — and `Report.pdf` becomes a phantom extra input; a negative number (`--offset -5`) becomes an input and dies with "not a file" exit 2; `--contains Invoice` (file exists) breaks `check` with "--contains needs a value" (`check.ts:26-28`).

### M4 — `--opt=value` spellings are silently dropped or misrouted
- `src-tauri/src/cli.rs:114,117,118` — CHECKED. Only exact `-o`/`--out`/`--timeout` are parsed; `--timeout=90s` falls into the flags array, so the run keeps the 30-minute default with no warning (`timeout` is in `RESERVED`, `unattended.ts:129`, so no error either). `--with=file.pdf` likewise never loads the file — the tool then fails asking the user to "add --with FILE", which they did. `--out=file.pdf` is worse: `out` is *not* reserved, so it surfaces as "--out: not a setting of this tool" (or a stray-flag warning).

### M5 — `--help` / `tools --json` can lie about a tool's settings
- `src/terminal/unattended.ts:152-153` — CHECKED. `settingsOf` races the tool against an 8 s timer and, on any non-`Described` error, returns whatever was seen so far (often nothing). The help branch (`cli.ts:70`) then prints "no settings: it runs as it is" for a tool that has settings but was slow or crashed on the blank page.

### M6 — No glob expansion, but the USAGE example uses one
- `src-tauri/src/cli.rs:20-45,87-145` — CHECKED. `parse` treats every arg literally; there is no glob code anywhere in the file. `pdfbrick run grayscale *.pdf -o C:\Printouts\` (USAGE example) therefore fails on cmd.exe — which does not expand globs — with "not a file" exit 2. It only works in PowerShell.

### M7 — `--fields-filled` passes a PDF whose form is broken
- `src/terminal/check.ts:86` — CHECKED. `catch { empty = []; }` around `doc.getForm().getFields()`: if the AcroForm throws, the check reports "no empty field" — a PASS — for a document whose form cannot even be read. A release gate green-lights a corrupt form.

### M8 — `pdfbrick flow` silently drops every flag, and has no JSON mode
- `src-tauri/src/cli.rs:96` — CHECKED. `j.flags.clear()` after re-parsing as `run flow`: `--json` and `--yes` vanish without a word, so a flow run always prints plain "wrote …" lines and any question is answered no (exit 1). `--timeout` survives only because it lives in a separate field.

### M9 — `-o` naming one file + a tool making two outputs: first replaces the target, then it errors
- `src-tauri/src/cli.rs:256` — CHECKED. The "several files" guard fires only when `written` is non-empty, i.e. *after* the first output already replaced the user's `-o` file. Same trigger when a tool both changes the document and produces an output (`cli.ts:92` appends the changed doc after `r.outputs`). Partial overwrite, exit 1.

## Medium-Low

### ML1 — `check` silently ignores `-o`, `--with`, `--yes`
- `src-tauri/src/cli.rs:105-145` + `src/app/cli.ts:34-42` — CHECKED. The shared flag loop accepts them for `check`, but the check branch never reads `job.out`/`job.withs` and has no questions for `--yes`. `pdfbrick check a.pdf -o out.pdf` exits as if `-o` were never typed.

### ML2 — `pdfbrick tools` silently ignores every non-`--json` argument
- `src-tauri/src/cli.rs:88` — CHECKED. Only `--json` is kept from `args[2..]`; `pdfbrick tools foo`, `pdfbrick tools --bogus` list everything and exit 0.

### ML3 — Exit code 3 (timeout) is undocumented; panics exit 101
- `src-tauri/src/cli.rs:2-4,227` + `src-tauri/src/main.rs:15,62` — CHECKED. The header comment and USAGE promise only 0/1/2, but the timeout thread exits 3, and `std::env::args()` / `.expect("PDFBrick failed to start")` panic with 101 (e.g. WebView2 missing — the CLI needs a WebView even though it never shows a window).

### ML4 — Repeated `--pages`/`--min-pages`/`--max-size`: only the first wins, silently
- `src/terminal/check.ts:20-28,42-46` — CHECKED. `readConditions` appends repeats, but `checkPdf` reads only `[0]`. `pdfbrick check f.pdf --pages 2 --pages 3` checks 2 with no warning. (`--contains` repeats are intended; the others are not.)

### ML5 — `--no-metadata` checks only Author/Subject/Keywords
- `src/terminal/check.ts:76` — CHECKED. Title, Creator, Producer and dates are never looked at, so a file titled "Confidential — Acme merger" passes a flag named "no metadata".

### ML6 — `--contains ""` passes vacuously
- `src/terminal/check.ts:60-63` — CHECKED. `t.includes('')` is always true, so an empty search string reports PASS "contains ''" and exit 0.

### ML7 — `--signed`: a signature-check error is reported as "no signature"
- `src/terminal/check.ts:91` — CHECKED. `checkSignatures(bytes).catch(() => [])` collapses a corrupt/unreadable signature into "no signature" — a FAIL either way, but the reason misdirects the fix.

### ML8 — Tools that ask a question before their form report "no settings"
- `src/terminal/unattended.ts:144-156` — CHECKED. `settingsOf` answers pre-form questions "no" (the comment names Remove pages); if answering no aborts the tool before its form, `seen` is empty and `--help` / `tools --json` list the tool as having no settings.

### ML9 — `tools --json` schemas come from a blank page, and failure is indistinguishable from "no settings"
- `src/terminal/toolcmds.ts:199-208` — CHECKED. `toolSchemas` opens one blank Letter page and runs every tool on it, so settings that depend on document content are reported as their blank-page form; a tool that times out or fails to start is listed with `settings: []`, exactly like a tool with genuinely no settings.

### ML10 — `tools --json` shape is inconsistent for interactive tools
- `src/terminal/toolcmds.ts:204` — CHECKED. Interactive tools emit only `{id, label, scriptable:false}` — no `group`, `needsPdf`, or `settings` keys — while scriptable tools have all of them. A schema consumer must special-case the missing keys.

### ML11 — If the page never reaches `runCli`, the CLI hangs until the 30-minute timeout
- `src/main.ts:16` + `src-tauri/src/cli.rs:225-227` — CHECKED. The dynamic import has no `.catch` and there is no startup watchdog; a failed chunk load (or a page that never loads) leaves the process sitting until the timeout thread kills it with exit 3 and a misleading "took longer than … seconds" message.

### ML12 — `pdfbrick tools --json` can take minutes with no progress output
- `src/terminal/toolcmds.ts:199-208` + `src/terminal/unattended.ts:152` — CHECKED. `toolSchemas` runs `settingsOf` sequentially for every tool, each with an 8 s race — dozens of tools × up to 8 s worst case — and prints nothing until the end. A script with its own timeout kills it mid-list.

### ML13 — The orphaned `settingsOf` run keeps executing after the 8 s race
- `src/terminal/unattended.ts:152-156` — CHECKED. `Promise.race` resolves on timeout but never cancels the tool's `run()`; the `finally` resets `unattendedAnswers(null)`, so the orphan's later questions use interactive answers — in a headless CLI run that can mean a dialog nobody can answer, hanging until the 30-minute timeout.

### ML14 — A flag belonging to a later form is reported unknown at the first form
- `src/terminal/unattended.ts:159-176` — CHECKED (mechanism; no multi-form tool verified, so instance is GUESSING). The unknown-flag check runs inside every `form()` call against only the flags used *so far*, so a flag a second form would accept throws "not a setting of this tool" at the first form.

### ML15 — Output names containing `:` (or starting with `.`) are rejected outright
- `src-tauri/src/cli.rs:250` — CHECKED. `cli_output` rejects any name containing `:`, so a tool output named from a document title like "Report: final.pdf" fails with "Not a plain file name" — exit 1, and in `--json` mode compounded by H1 (`ok:true`).

### ML16 — Non-PDF inputs can never reach a tool except via `--with`
- `src/app/cli.ts:82` — CHECKED. Every input is opened with `controller.open(f.name, f.bytes)` (i.e. as a PDF) before the tool runs, so `pdfbrick run images-to-pdf photo.jpg` fails at open; only `--with` files bypass this. (Which converters are affected is GUESSING — converter tools are another hunter's scope; the open path itself is CHECKED.)

### ML17 — Stdout write errors are swallowed; truncated piped output still exits 0
- `src-tauri/src/cli.rs:146-149` — CHECKED. `print()` ignores both `write_all` and `flush` errors (`let _ =`), so `pdfbrick tools --json | <consumer that exits early>` reports success with a partial schema list.

### ML18 — A flow write failure exits 2 (usage error) instead of 1
- `src/app/cli.ts:51,102` — CHECKED. The flow branch has no per-file `try`; a `cli_output` failure propagates to the outer `catch` (`code = 2`), and already-written files keep their "wrote …" lines — partial success reported as a command-line error.

### ML19 — The 512 MB cap is checked once at parse, never at read
- `src-tauri/src/cli.rs:129` vs `:236-240` — CHECKED. `cli_input` does a plain `std::fs::read` with no size re-check, so a file swapped for a larger one between the parse check and the read is loaded in full.

### ML20 — A stale `.part` temp file permanently blocks that output name after a crash
- `src-tauri/src/cli.rs:270-276` — CHECKED. `write_new` uses `create_new` on `.{stem}.pdfbrick-{pid}.part`; a timeout kill (`process::exit`, `:192`) or crash leaves it behind, and the next run for the same stem fails with a bare "{dir}: file already exists" that never names the stale temp file.

### ML21 — A max-only number setting is enforced but missing from the JSON schema
- `src/terminal/unattended.ts:136` vs `:64-70` — CHECKED (mechanism; no max-only field verified, so instance is GUESSING). `schemaOf` only emits `min`/`max` when `min !== undefined`, while `value()` enforces `max` regardless — a schema consumer can pass a value the CLI then rejects.

## Low

### L1 — In `--json` mode with no input file, `file` is the tool id
- `src/app/cli.ts:98` — CHECKED. `file: name ?? def.id` — a no-input tool run reports e.g. `"file": "compress"`, a bogus key for any script joining results by filename.

### L2 — In `--json` mode, warnings and info messages are indistinguishable
- `src/app/cli.ts:91-93` — CHECKED. Both `say` and `warn` push into the same `messages` array with no severity marker, so a script cannot tell a bad-toast message from normal output.

### L3 — `run TOOL --help` with several files silently uses only the first
- `src/app/cli.ts:67` — CHECKED. Help opens `job.inputs[0]` (or a blank page) and never mentions the ignored rest.

### L4 — `--timeout 25h` is rejected with a misleading message
- `src-tauri/src/cli.rs:65-70,117` — CHECKED. `seconds()` caps at 24 h but the error says "--timeout takes a length of time, like 90s or 10m" — 25h *is* a length of time; the cap itself is undocumented.

### L5 — A non-UTF-8 argument panics the process
- `src-tauri/src/main.rs:15` — CHECKED. `std::env::args()` panics on non-Unicode args (e.g. a legacy-encoded filename), so `pdfbrick run` on such a file dies with a panic (exit 101) instead of a usage error. Narrow on modern Windows, but a panic path in arg parsing.

## Checked and not counted

- `pdfbrick tools` (plain) ordering — scriptable first, then interactive — is deliberate and consistent.
- `-o` with several inputs requiring a folder, `-o` folder-must-exist check, and "results go beside the first file" without `-o` all behave as USAGE documents.
- `cli_output` never overwrites an existing file (except the single file `-o` names) — the `write_new` " (2)", " (3)"… scheme and atomic temp+hard-link write hold, per the existing tests.
- `typed_path` trailing-quote handling for folders (`C:\Out\"` → `C:\Out\`) works as its tests show.
- `check` JSON lines are valid one-per-file objects; `--json` in run mode correctly suppresses the per-file `name:` header and "wrote …" lines.
