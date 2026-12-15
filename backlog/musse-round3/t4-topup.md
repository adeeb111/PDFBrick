# T4 top-up — PDFBrick 1.1 round 3

- **Pin:** dev-1.1 @ `26b671a` (verified: `git rev-parse HEAD` = `26b671a4e6aef31578a428f130ca049a0b50cbf1`, detached, local clone `~/workspace/pdfbrick-review/repo`)
- **Method:** read-only, code reading only (no node_modules, no Windows box, no live runs). Every finding labelled "checked in code" or "guessing"; GNU/awk/bc reference behaviour is from the well-known reference semantics, not a live run.
- **Dedupe:** re-read all landed round-3 tables (`h1`–`h9`, `t1`–`t3-topup.md`, `gate-round3.md`) plus grepped hunters1–7 and `workflow-studio/` for each candidate (`nextfile`, `parseSed`, nested `${}` quotes, RS paragraph, `split` second argument, `length(0)`, multi-line bc comments, jq `has`, decimal-comma quantities, `used.add`, negative `*` width/precision, `tr -c`, empty-input `column`/`base64`, `ls`/`stat` UTC, svgpath `e+`, `grep -e`, `xargs -n`). No hits — all 18 below are new.
- **Count: 18 — 0 C, 0 H, 1 ML, 17 L.** The well is nearly dry: one more ML and a layer of small shell-fidelity gaps. No High found despite a second targeted sweep for silent data loss, crashes/hangs, and security boundaries.

## Findings

### T4-1 — ML — awk `nextfile` is a silent no-op
- **File:** `src/terminal/awk.ts:22` (KW set; `simple()`/`parseAwk`)
- **Checked in code.** `nextfile` is not in the keyword set, so it parses as a bare variable reference evaluating to `''` and the statement does nothing. The file's own header policy is to refuse unsupported features loudly (`getline` and `print | "command"` both print an explicit message), but `nextfile` slips through silently. A script using the classic `FNR==1 && NR!=1 {nextfile}` idiom processes every file in full instead of skipping to the next one — silently wrong results, no error, no warning.
- **Differs from prior findings:** no prior round mentions `nextfile` (grep clean across hunters1–7 and round-3 tables).

### T4-2 — L — `seddoc` (interactive replace) chokes on an escaped backslash in the pattern
- **File:** `src/terminal/parse.ts:10` (`parseSed`), called from `src/terminal/terminal.ts:255` (`seddoc`)
- **Checked in code.** `parseSed` only special-cases `\\` when the next char is the delimiter (`if (ch === '\\' && expr[i+1] === d)`). Typing `seddoc s/\\/x/` — the natural way to say "replace a backslash" — expands (shell strips one backslash level) to `s/\/x/`, where the second backslash is taken as escaping `/`, so the closing delimiter is never found and it throws `Write it as s/old/new/`. The backslash can never appear as the pattern at all through this command.
- **Differs from T2-1:** same omission, different function and command — T2-1 is `delim()` inside `parseSedScript` in `builtins.ts:475` for the `sed` builtin (file/stream text); this is `parseSed` for the interactive `seddoc` replace of the open document's typed text.

### T4-3 — L — nested double quotes inside `${…:-"…"}` defaults corrupt the expansion
- **File:** `src/terminal/sh.ts:79` (`closeDq`), used by `lex()`/`expand()`/`dq()`
- **Checked in code.** `closeDq` does not skip `${…}` groups, so it treats the first `"` inside a `${}` default as the end of the outer quoted string. `echo "${x:-"d"}"` with `x` unset expands to `d}` (the default is parsed as empty, then `d` and a stray `}` are concatenated) instead of `d`. POSIX shells accept quoted strings inside parameter-expansion defaults; here they leak quote characters and a brace into the output.

### T4-4 — L — awk `RS=""` (paragraph mode) emits a phantom first record and keeps a trailing newline on the last
- **File:** `src/terminal/awk.ts:381` (`runAwk`, `recs`)
- **Checked in code.** `f.text.split(/\n\s*\n/)` on input starting with blank lines yields `['', 'a', …]` — a spurious empty first record; gawk skips leading blank lines in paragraph mode. The same split leaves the final record's single trailing newline in place (`"a\n\nb\n"` → records `a`, `b\n`), so `$0`/`NF` on the last record are wrong. Both defects live in the one split expression.

### T4-5 — L — awk `split(s, "x")` with a non-array second argument is silently accepted
- **File:** `src/terminal/awk.ts:309` (`call('split')`)
- **Checked in code.** `arr((a[1] as {n:string}).n)` — a string/field second argument has no `.n`, so `arr(undefined)` creates a phantom array keyed `undefined` and returns the part count. gawk is a fatal error here ("second argument to split is not an array"). A typo'd `split(line, sep)` where `sep` is a string silently succeeds and the split result is unreachable.

### T4-6 — L — `${var/pattern/replacement}` cannot hold an escaped slash in the pattern
- **File:** `src/terminal/sh.ts:525` (`brace()`)
- **Checked in code.** The substitution regex uses `([^/]*)` for the pattern, so `${x/a\/b/c}` parses find=`a\`, rep=`b/c` instead of find=`a/b`, rep=`c` — it replaces a literal `a\` with `b/c`. The `\/` escape works in `case` patterns elsewhere in this shell but not inside `${}` substitution.

### T4-7 — L — unattended `form()` marks only one spelling of a flag as used
- **File:** `src/terminal/unattended.ts:211` (`context().form()`)
- **Checked in code.** `used.add(key)` records only the first matching key from `keysOf(f)` (the setting id vs its label-slug). Passing both spellings — e.g. `--quality high --picture-quality high` — makes the second throw `UnknownSetting` ("not a setting of this tool"), and if the two carry different values one silently wins with no warning. A script that spells a flag both ways (or a copy-paste of a command with an alias) fails on a flag the tool does accept.

### T4-8 — L — bc `length(0)` returns 0 instead of 1
- **File:** `src/terminal/more.ts:174` (`bcEval`, `length` branch)
- **Checked in code.** `decStr(arg).replace(/[-.]/g,'').replace(/^0+/,'').length` — `"0"` strips to `""`, length 0. GNU bc `length(0)` is 1 (and `length(0.0)` is 1 too — same strip). Only exactly-zero values are affected; every non-zero value is correct.

### T4-9 — L — bc multi-line `/* */` comments break with a parse error
- **File:** `src/terminal/more.ts:195` (split) / `:197` (strip)
- **Checked in code.** Input is split on `\n`/`;` *before* the comment strip (`raw.replace(/\/\*.*?\*\//, '')` per line), so a comment spanning lines leaves `/* c` on one line and `*/` on another; `bcEval` throws "can't read" on the orphaned fragment. GNU bc handles multi-line comments. A bc program with a header comment — the normal way to document one — fails to run at all.

### T4-10 — L — jq `has()` on a string/number/boolean returns `false` instead of erroring
- **File:** `src/terminal/more.ts:390` (`jqOne`, `has` branch)
- **Checked in code.** `d ? d.has(k) : !!l && …` falls through to `false` for non-indexable types; jq errors ("Cannot check whether string has …"). The `null` case is correct (`null | has("x")` is `false` in jq) and the array case is correct — only scalar inputs are wrong. Adjacent to T3-10/11/12/13 (ordering, `map`, `..`, `values`) but a different branch and trigger: wrong-type input, not a traversal/order gap.
- **Also:** `has("a")` on an array returns `false` here; jq errors (array index must be a number). Same branch, same shape.

### T4-11 — L — research `quantities()` misparses decimal-comma quantities
- **File:** `src/research/analyze.ts:12` (`quantities()`)
- **Checked in code.** The number alternatives accept `1,234` (thousands) and `1.5` but not `1,5`, so "1,5 ms" first matches `1` (no unit — skipped), then matches `5 ms` and reports **5 ms** instead of **1.5 ms**. A European-format research note gets a 3.3× wrong value in the extracted table with no warning. (hunters2 notes CAMT comma decimals were fixed elsewhere; this is the research analyser, untouched.)

### T4-12 — L — `sprintf` ignores negative width and throws on negative precision from `*`
- **File:** `src/terminal/awk.ts:185` (`sprintf`)
- **Checked in code.** A `*`-supplied width is used as-is: negative width is not treated as left-justify, so `printf '%*d' -5 3` prints `3` where C/awk prints `3    `. A `*`-supplied negative precision is passed straight to `toFixed(-1)`, which throws `RangeError` — `printf '%.*f' -1 3.14` aborts the command instead of printing `3.140000` (C treats negative precision as omitted). Adjacent to T3-5 (precision >100 throws) and T3-6 (`#`/`0` flags) — same function, different trigger: star-supplied negatives, not literal ones.

### T4-13 — L — a value-taking flag left with no value silently becomes empty
- **File:** `src/terminal/builtins.ts:39` (`opts()`)
- **Checked in code.** `f.set(c, a.slice(k+1) || args[++i] || '')` — when the flag is last with nothing after it, the value is `''`, not an error. Two sharp consequences: `grep -e` with no pattern matches **every** line and exits 0 (empty pattern), and `awk -F` with no separator makes `FS=''` and splits every line into single characters (`s.split(new RegExp(''))` in `awk.ts:381`). Other commands guard this themselves (`sed -e` errors via `need(script, …)`, `head -n` via `whole()`), but `grep` and `awk` don't — a forgotten argument silently changes the result instead of erroring.

### T4-14 — L — `xargs -n` with a non-number silently ignores the value
- **File:** `src/terminal/builtins.ts:637` (`xargs`)
- **Checked in code.** `Number(f.get('n') ?? items.length) || items.length || 1` — `xargs -n abc` yields `NaN`, which falls back to `items.length`, so the command runs once with all items. GNU xargs errors on a bad `-n`. A typo in the batch size silently collapses the batching the flag exists to control.

### T4-15 — L — `column` on empty input prints a blank line
- **File:** `src/terminal/builtins.ts:659` (`column`)
- **Checked in code.** `rows.map(…).join('\n') + '\n'` on zero rows yields `'\n'`; GNU `column` prints nothing for empty input. `rev`, `nl`, `tac`, `uniq`, `sort`, `paste`, `comm` in the same file all print nothing on empty input — `column` is the odd one out. A pipeline feeding an empty file into `column` gains a phantom line (e.g. `wc -l` after it reads 1).

### T4-16 — L — `base64` encode of an empty file prints a newline
- **File:** `src/terminal/builtins.ts:706` (`base64`)
- **Checked in code.** `(b64enc('').match(/.{1,76}/g) ?? ['']).join('\n') + '\n'` — the `?? ['']` fallback turns empty output into one newline; GNU `base64` prints nothing for empty input. (The decode path is correct — it prints nothing. No input at all correctly errors via `noInput`.) Same "empty input gains a line" shape as T4-15, different command and code path.

### T4-17 — L — `ls -l` and `stat` show UTC, not local time
- **File:** `src/terminal/builtins.ts:245` (`ls -l`), `:349` (`stat`)
- **Checked in code.** Both format with `toISOString()` (always UTC); the `date` builtin in the same shell uses local time, so `ls -l` shows a file modified at 14:00 local as `18:00` (or `19:00`) for a user in Toronto. One root cause (`toISOString` instead of a local formatter), two commands.

### T4-18 — L — SVG path tokenizer drops `e+` exponents
- **File:** `src/draw/svgpath.ts:6` (`pathOps` tokenizer)
- **Checked in code.** The number regex is `e-?\d+` — it accepts `1e-5` but not `1e+5`. A coordinate written `1e+5` tokenizes as `1`, then `e` (skipped as an unknown command letter), then `5` as a separate number — the path is silently mis-drawn. `e-`, `.5`, and `5.` are all handled; only the `+` exponent form is missing. Icon paths in the repo are constants so this bites on pasted/imported SVG data, not the built-in icons.

## Checked and dropped (re-verified, not filed)

- **`tr -c` with a multi-char set2** (`builtins.ts`, `tr`): looked wrong at first (complement chars map to the *last* char of set2), but that matches GNU — the complement set's first char is `\0`, so every reachable char maps to the last char of set2 anyway. Correct as written.
- **`grep`/`grepdocs` regex statefulness**: `re` is built without the `g` flag (`builtins.ts` grep; `terminal.ts:232-249` grepdocs), so repeated `re.test(line)` is not stateful; `grep -o` builds `re.flags + 'g'` where flags is `''` or `'i'` — no `gg` throw. Sound.
- **awk `print > "file"` appending on a second open in the same run**: correct gawk behaviour (file opened once per invocation). `src/terminal/awk.ts`, `write()`.
- **T3's dropped items re-checked**: `xargs -0` empty items and `buildPrintPdf` tile `c.clip!` remain unverified from code reading alone — not filed. T3's Terminal `&` foreground note is not in the documented shell surface (`help` lists `| ; && ||` only) — not filed.
- **Swept clean, no finding:** `src/scan/detect.ts` (quad O(n⁴) over ≤40 hull points is fine; `small()` scale rounding sub-pixel; `findItems` `pad = -1` is intentional "just inside each item's edge"; `fingerprint`/`same`/`foreground`/Otsu/`close`/`regions` check out), `src/research/search.ts` (Crossref/OpenAlex merge, DOI handling, timeout/abort sound; the 300-char query cap is deliberate), `src/inspect/simulate.ts` (`model`/`groups`/`formatLike`/`simulate`/`mentions`/`asFormulas` checked), `src/draw/geometry.ts` (elbow routing, port math, snapShape, arc-to-cubic all check out), `src/terminal/vfs.ts` + `mounts.ts` (single-component mount matching is by design — mounts header says the Rust side "refuses links, subfolders and '..'"), `src/terminal/check.ts` (`--contains` incl. cross-page `over` check, `--fonts-embedded`, `--no-javascript`, `--no-metadata`, `--signed` all sound), `src/terminal/terminal.ts` `grepdocs`/`regex`/`seddoc` paths (aside from T4-2).
- **Cross-feature re-checks:** Ask + redaction (T1 staleness, H1-7 hidden text — no new gap), Ask + bricks (H1-27), MCP + Ask (H4-8 framing), phone Ask entry (no phone Ask surface in `src/mobile/shell.ts` — Ask is desktop-only, so no phone+Ask interaction exists to break), i18n + Ask + bricks (H7), website + newest code (H6). No new cross-feature finding.

## Files read (this round)

`src/terminal/sh.ts` (656), `builtins.ts` (740), `awk.ts` (411), `more.ts` (536), `parse.ts` (61), `vfs.ts` (141), `mounts.ts` (61), `terminal.ts` (522), `check.ts` (164), `appcmds.ts` (139), `toolcmds.ts` (252), `unattended.ts` (274), `src/scan/detect.ts` (190), `src/research/search.ts`, `src/research/analyze.ts`, `src/inspect/simulate.ts`, `src/draw/geometry.ts`, `src/draw/svgpath.ts`. Plus all landed round-3 tables (`h1`–`h9`, `t1`–`t3-topup.md`, `gate-round3.md`) and grep-dedupe against hunters1–7 and `workflow-studio/`.
