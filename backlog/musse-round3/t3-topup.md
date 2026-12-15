# PDFBrick 1.1 round-3 — Hunter T3: top-up

- **Branch / HEAD:** dev-1.1 @ `26b671a` (`26b671a4e6aef31578a428f130ca049a0b50cbf1`, verified with `git rev-parse HEAD` before starting)
- **Scope:** what the landed round-3 tables missed — the next layer in `src/terminal/*` (shell, awk, jq, bc, numfmt, od, paste, sed, test, time, export), `src/forms/expr.ts` (form formulas), `src/research/bibtex.ts`, `src/terminal/terminal.ts` (page-text cache), and `src/terminal/check.ts` (fields-filled). Special attention to High-or-above: no Critical or High found — the severities below are the honest read of what remains, and the two strongest wrong-result items (T3-10, T3-11, T3-22) are ML, not H, because they corrupt a computed answer rather than lose or expose data.
- **Method:** read-only code reading in `~/workspace/pdfbrick-review/repo`. No live runs (no `node_modules`, no Windows box); every finding is labelled "checked in code" or "guessing" as required.
- **Dedupe:** checked against all prior rounds (reports `PDFBrick-0.6.0` through `PDFBrick-1.1-round2` + workflow-studio review; tables `hunters1/`–`hunters7/` + `workflow-studio/`; 2,483 findings on record) and against the round-3 tables in `hunters8/` (h1–h9, t1-topup, t2-topup, gate-round3). Adjacent prior findings are called out in place where a new item differs (T3-9 vs T2-6, T3-24 vs H3-26, T3-5/T3-6 vs T2-4).
- **Count: 27 new distinct — 0 C, 0 H, 0 M, 5 ML, 22 L.**

## ML — Medium-Low (5)

### T3-1 — ML — Unquoted variable and command-substitution results are never globbed, though the shell's own docstring promises it
**File:** `src/terminal/sh.ts:words()` (expansion loop) — checked in code.
`words()` splits unquoted expansion results on whitespace, but the `glob` flag is only ever set in the `!p.exp` branch (`if (/[*?[]/.test(p.s)) glob = true`). An expansion piece (`p.exp === true`, from `$var` or `$(...)`) never sets it, so `v='*.txt'; echo $v` prints the literal `*.txt` instead of listing the files, and `x=$(ls *.txt); cat $x` passes the literal pattern as a filename. Bash globs unquoted expansion results. The docstring above `words()` says the opposite — "quotes taken off, $… and $(…) filled in, unquoted results split and globbed" — so the code contradicts its own contract. (Mixed words still work: `echo $HOME/*.txt` globs, because the literal `/*.txt` piece sets the flag; only a pure-expansion glob fails.)

### T3-5 — ML — `printf`/`sprintf` throws instead of printing on legal input: out-of-range `%c`, precision over 100
**File:** `src/terminal/awk.ts:sprintf()` (`%c` branch; `%f`/`%e`/`%g` precision branches) — checked in code.
- `%c` does `String.fromCodePoint(a)` with no range check, so `printf '%c' 1114112` (or `-1`, or `65.5`) throws `RangeError: Invalid code point` and prints nothing; C/awk print the character (gawk wraps/clamps).
- A precision over 100 is passed straight to `toFixed`/`toExponential`, so `printf '%.200f' 3.14`, `printf '%.200e' 1`, and `printf '%.200g' 1` all throw `RangeError: toFixed()/toExponential() digits argument must be between 0 and 100` instead of printing. C allows arbitrary precision.
Both paths throw out of `sprintf` into the builtin's generic error handler, so the user gets an error and no output for input every other printf accepts. Distinct from T2-4 (sign placement, `%x`/`%o` unsignedness) — different branches, different failure mode (throw vs wrong text).

### T3-10 — ML — `jq select()` ordering comparisons compare JSON text, so null and booleans misorder against numbers and strings
**File:** `src/terminal/more.ts:jqCond()` — checked in code.
When the two sides are not both numbers, `jqCond` compares `jqWrite(l, -1)` against `jqWrite(r, -1)` as strings. jq orders by type (null < false < true < numbers < strings < arrays < objects), but here the JSON spelling decides: `select(.a > 1)` on `{}` evaluates `l = null` → `'null'` vs `'1'` → `'n' > '1'` → **true**, so an object with no `.a` at all is selected; jq says null < 1, i.e. false. The same inversion hits booleans (`select(.a > 1)` on `{"a": true}` is true here, false in jq) and null-vs-string (`select(.a > "x")` on `{}` is true here, false in jq). Equality/inequality are unaffected (string comparison still gives the right answer there), so only `<`/`<=`/`>`/`>=` against a missing, null, or boolean field are wrong — silently, in a filter whose whole job is selecting rows.

### T3-11 — ML — `jq map()` over an object returns an array, losing the keys
**File:** `src/terminal/more.ts:jqOne()` (`map` branch) — checked in code.
`map` takes `inside(v)` (an object's values) and returns `[out]` — always an array. jq's `map` over an object returns an object with the same keys: `jq 'map(.+1)'` on `{"a": 1}` gives `{"a": 2}` in jq and `[2]` here. A script piping the result into a later step that reads `.a` gets null instead of 2, with no error anywhere. The `map` usage line in the builtin's help lists it as a supported function with no such caveat.

### T3-22 — ML — Form `AVG`/`MIN`/`MAX` treat text arguments as 0 instead of ignoring them; `COUNT` counts text (behaves like COUNTA)
**File:** `src/forms/expr.ts:evaluate()` (`call` cases `AVG`/`MIN`/`MAX`/`COUNT`, via `vs()` → `num()` → `toNum()`) — checked in code.
`vs()` maps every argument through `toNum`, which is 0 for any non-number, and the aggregates then include that 0: `AVG(10, "x")` is 5 here and 10 in a spreadsheet (text ignored); `MIN(5, "x")` is 0 here and 5 in Excel; `MAX` the same shape. `COUNT` does not even go through `vs()` — it counts every argument whose evaluated value is a non-empty string — so `COUNT("x")` is 1 here and 0 in Excel (COUNT counts numbers only; that is COUNTA's job). `SUM` is unaffected (adding an ignored 0 and ignoring text give the same total), which is why this is one finding about the aggregate family, not five. A form totalling a column that holds a stray text cell silently reports the wrong average/minimum/count. Distinct from H3-13 (`$` rejected in formulas, thousands comma miscomputing) — that is about literal parsing; this is about how function arguments are aggregated.

## L — Low (22)

### T3-2 — L — Definitions made inside a subshell `( )` or `$( )` leak into the parent shell
**File:** `src/terminal/sh.ts:exec()` (`group`, `sub: true` branch) and `capture()` — checked in code.
Both save only `{ cwd, vars }` and restore only those. `funcs`, `aliases`, and `exported` are not saved, so a function defined inside `( )` or `$( )` stays defined afterwards, an alias set inside one stays set, and a variable exported inside one stays in the exported set (so `env` lists it afterwards even though its value reverted). `oldpwd` leaks too (`cd` inside a subshell leaves the parent's `cd -` target changed). Bash discards all of these when the subshell ends. The `vars` restore shows the intent was isolation; three of the shell's mutable tables were simply left out of it.

### T3-3 — L — `$(( ))` has no octal or hex literals: `$((010))` is 10, not 8; `$((0x10))` errors
**File:** `src/terminal/sh.ts:arith()` (token regex) — checked in code.
The tokenizer is `/\d+|[A-Za-z_]\w*|…/` — a leading `0` carries no meaning and `0x` is not a token shape at all. So `$((010))` evaluates to 10 where bash gives 8, `$((08))` evaluates to 8 where bash errors (invalid octal digit), and `$((0x10))` tokenizes as `0` followed by identifier `x10` and throws `"x10" was not expected`. The awk lexer in the same codebase (`awk.ts:lex`) does handle `0x…` numbers, so the shell's arithmetic is the inconsistent one.

### T3-4 — L — `${var:offset:-length}` (negative length) is rejected outright
**File:** `src/terminal/sh.ts:brace()` (substring regex) — checked in code.
The length group in the `${…}` regex is `:(-?\d+)(?::(\d+))?` — the length is digits-only, no minus. `${x:1:-1}` therefore fails the whole pattern and throws `ShError("${x:1:-1}: not a form this shell knows")`, where bash returns everything from offset 1 except the last character. The failure is loud (an error, not a wrong value), which is why this is L; the form is standard bash and is the natural way to say "all but the last N".

### T3-6 — L — `sprintf` ignores the `#` flag and applies `0`-padding even when a precision is given
**File:** `src/terminal/awk.ts:sprintf()` (flag handling at the end; `%x`/`%o`/`%g` branches) — checked in code.
- The `#` flag is parsed into `flags` but never consulted: `printf '%#x' 255` prints `ff`, not `0xff`; `printf '%#o' 8` prints `10`, not `010`; `printf '%#g' 1.5` drops the trailing zero C keeps.
- When a precision is present the `0` flag must be ignored (C: precision wins), but the width branch still zero-pads: `printf '%05.2d' 3` prints `00003` instead of `   03`.
Distinct from T2-4 (which is about the sign position and `%x`/`%o` unsignedness) — this is the two remaining flag rules the same function gets wrong.

### T3-7 — L — Awk string literals do not process octal escapes, and keep the backslash on unknown escapes
**File:** `src/terminal/awk.ts:lex()` (string branch) — checked in code.
The escape table handles `n t r \ " /` and falls through to `` `\${e}` `` for anything else. So `"\101"` stays the four characters `\101` instead of `A`, and `"\q"` stays `\q` instead of `q` (awk drops the backslash before an ordinary character). The shell's own `unescape()` in `builtins.ts` does handle `\0ooo` octal, so an awk program and a shell `printf` disagree on the same escape. The `\\` and `\"` cases are correct; only octal/hex and unknown escapes are wrong.

### T3-8 — L — Awk `FS="\\"` (a single backslash) throws instead of splitting on backslashes
**File:** `src/terminal/awk.ts:split()` (`setRec` path) — checked in code.
`split()` special-cases a one-character separator except backslash (`fs.length === 1 && fs !== '\\'`), then falls through to `s.split(new RegExp(fs))` — and `new RegExp('\\')` throws `SyntaxError: Invalid regular expression: \ at end of pattern`. So `awk 'BEGIN{FS="\\"} {print $2}'` and `split($0, a, "\\")` both fail with a regex error where gawk splits on a literal backslash. An invalid-regex FS such as `"["` also throws, but gawk errors there too, so that case is fine — the single-backslash case is the distinct bug (the exclusion was clearly written for it, but the fallback it falls into cannot represent it).

### T3-9 — L — Awk `sub`/`gsub` replacement `\\` is not collapsed to one backslash
**File:** `src/terminal/awk.ts:call()` (`sub`/`gsub` branch) — checked in code.
The replacement rewrite handles `\&` (→ `&`) and `&` (→ the match) but has no branch for `\\`: `rep.replace(/\\&/g, '\u0000').replace(/&/g, m).replace(/\u0000/g, '&')` passes a double backslash through unchanged, so `gsub(/a/, "\\\\")` writes two backslashes where gawk writes one. Distinct from T2-6, which is the same omission in the *sed* replacement rewrite (`builtins.ts:507`) — different command, different code path, same fix shape.

### T3-12 — L — `jq '..'` (recursive descent) silently behaves like `.`
**File:** `src/terminal/more.ts:jqOne()` (path loop) — checked in code.
The path parser treats a second `.` as a separator to skip (`if (ch === '.') { i++; continue; }`), so `..` consumes both dots and returns the input unchanged. In jq, `..` is recursive descent and yields the input plus every value nested inside it. A filter written the jq way returns one value instead of the whole tree, with no error to say the operator is unsupported (contrast `getline` in awk and `print | "command"`, which are both refused with a message).

### T3-13 — L — `jq values` returns null values too (jq's `values` drops them)
**File:** `src/terminal/more.ts:jqOne()` (`case 'values': case '.[]'`) — checked in code.
`values` is aliased to `.[]` exactly, so on `{"a": null, "b": 1}` it outputs `null` and `1`; jq's `values` outputs only `1` (it is `.[]` filtered to non-null). The two spellings are different builtins in jq with different output, and collapsing them changes the count of results a script sees.

### T3-14 — L — `sed '2,3c\text'` prints the replacement once per line in the range instead of once
**File:** `src/terminal/builtins.ts:sedRun()` (`case 'c'`) — checked in code.
`case 'c': out += c.text + '\n'; del = true;` fires for every line the address range selects, so `sed '2,3c\REPLACED' file` prints `REPLACED` twice. GNU/POSIX sed prints the `c` text once, when the range ends (the lines are deleted, the text is the range's replacement, not each line's). The neighbouring `a` (append after each line) and `i` (insert before each line) commands are correct per-line, so only `c` is wrong — it was implemented as if it were `a` with deletion.

### T3-15 — L — `bc quit` is ignored: lines after `quit` still run
**File:** `src/terminal/more.ts:bc` (line loop) — checked in code.
`if (!line || line === 'quit') continue;` skips the `quit` line and carries on, so `printf '1+1\nquit\n2+2\n' | bc` prints `2` and `4`; GNU bc stops at `quit` and prints only `2`. The word is recognised (it is not an error) but has no effect, so a script that uses `quit` as a guard runs past it.

### T3-16 — L — `numfmt --to=bogus` / `--from=bogus` is silently treated as iec instead of erroring
**File:** `src/terminal/more.ts:numfmt` — checked in code.
`const base = to === 'si' ? 1000 : 1024` — any `--to` value other than exactly `si` (including a typo such as `--to=is` or `--to=bogus`) is read as iec, and the `--from` side does the same (`from === 'si' || (from === 'auto' && !m[3]) ? 1000 : 1024`). GNU errors on an invalid `--to`/`--from` value. A mistyped `--to=si` therefore silently produces 1024-based output with no warning that the flag was not understood.

### T3-17 — L — `od -c` prints `\a \b \f \v` as octal instead of escapes
**File:** `src/terminal/more.ts:od` (`esc` map) — checked in code.
The escape map covers only `\n \r \t \0`, so bytes 7, 8, 11, 12 fall through to the octal branch and print as ` 007`, ` 010`, ` 013`, ` 014`. GNU `od -c` prints `  \a`, `  \b`, `  \v`, `  \f`. The four missing entries are the only ones absent — the map's shape shows the intent.

### T3-18 — L — `paste -d ',;'` uses the whole string as one separator instead of cycling through its characters
**File:** `src/terminal/builtins.ts:paste` — checked in code.
The delimiter is `unescape(f.get('d') ?? '\t')` and each join uses that whole string (`cols.map(c => c.join(d))`). GNU `paste -d` takes a *list* of delimiter characters and cycles through them: `-d ',;'` separates column 1–2 with `,` and 2–3 with `;`. Here every gap gets the literal two-character string `,;`. Single-character `-d` is correct; only a multi-character list is wrong.

### T3-19 — L — Bare `export` lists every variable, not just the exported ones; `export -p` prints nothing
**File:** `src/terminal/builtins.ts:export/set` — checked in code.
`export` and `set` share one function, and the no-argument branch prints all of `sh.vars` for both. In bash, bare `set` lists all variables but bare `export` (like `export -p`) lists only the exported ones. And `export -p` is worse: the loop skips any word starting with `-`, so `-p` is swallowed and the command returns 0 printing nothing at all. Two faces of the same conflation: the `export`/`set` aliasing never distinguishes the two commands' no-argument behaviour.

### T3-20 — L — `test` / `[` / `[[` silently ignore trailing words instead of erroring
**File:** `src/terminal/builtins.ts:testExpr()` — checked in code.
`testExpr` returns `(await or()) ? 0 : 1` with no check that the whole argument list was consumed, so `test a = b extra` exits 0 (true) and `[ a = b extra ]` likewise — GNU errors with "too many arguments" and exits 2. A typo that appends a word to a condition (or a missing operator that leaves a word over) passes the test instead of failing loudly, which is the dangerous direction for a condition in an `if`.

### T3-21 — L — `time` only times a single command, and `time -p` is "command not found"
**File:** `src/terminal/builtins.ts:time` — checked in code.
`time` is an ordinary builtin that calls `sh.call(a[0], …)` once, so `time sleep 1 | cat` times only the `sleep` (the pipeline's other half runs outside the timing), where bash times the whole pipeline, and `time -p sleep 1` tries to run a command called `-p` and reports it not found instead of using the POSIX `-p` format. Timing a pipeline would need `time` to be a parser-level keyword rather than a builtin; as written it is a single-command timer that advertises itself as `time command`.

### T3-23 — L — Form `ROUND` silently clamps its places to ±10
**File:** `src/terminal/../forms/expr.ts:evaluate()` — `src/forms/expr.ts:ROUND` case (`k = 10 ** Math.max(-10, Math.min(10, Math.round(d)))`) — checked in code.
`ROUND(x, 15)` rounds to 10 decimal places, not 15, and `ROUND(x, -15)` rounds to ten-billions rather than the hundred-trillions the places ask for. Spreadsheets accept wider places; the clamp is silent — no error, no note — so a form that rounds a rate to 12 places gets a 10-place answer that looks exact. (The `toPrecision(15)` half-away-from-zero handling itself is correct; only the clamp is the defect.)

### T3-24 — L — The other member of a formula loop is silently evaluated from the empty value; H3-26's "never evaluated" claim misses it
**File:** `src/forms/expr.ts:calculate()` (`visit()` + evaluation loop) — checked in code.
**Distinct from H3-26:** H3-26 is about a *third* field that depends on a cyclic field (`Total = Subtotal * 1.13` shows 0 when `Subtotal` is in a loop), and states the cycle's fields "are never evaluated". That is not what the code does for the second-visited member. In `A = B+1, B = A+1`, `visit(A)` recurses into `visit(B)`, which recurses into `visit(A)` and sets `errors[A]` — but then `visit(B)` still finishes, sets state 2, and pushes `B` onto `order`. The evaluation loop then evaluates `B` (it has no error) with `get(A)` returning `''` → `toNum` 0, so `B` silently becomes `1` while `A` alone reports "Goes round in a loop". The user sees one field confidently wrong and one field reporting the loop, with nothing tying them together. Same root cause as H3-26 (a cyclic field's empty value is used silently), different victim: a member of the cycle itself, not a dependent outside it.

### T3-25 — L — BibTeX `bibNames` splits on ` and ` inside braces, mangling organisation authors
**File:** `src/research/bibtex.ts:bibNames()` — checked in code.
`v.split(/\s+and\s+/i)` runs before any brace awareness, so `{Smith and Co}` — and the standard double-braced form `{{Smith and Co}}` — is split into `{Smith` and `Co}`, neither of which passes the whole-name brace check (`/^\{[^{}]*\}$/`), and each half is then flipped/kept separately: the author comes out as `{Smith; Co}` (two garbled authors) instead of one organisation. Distinct from H9-35 (name suffixes `Jr`/`III` dropped) and H9-36 (lowercase particles unrecognised) — those are about person-name parsing; this is the `and`-split itself breaking brace-protected names.

### T3-26 — L — The Terminal's page-text cache is never evicted when a document closes
**File:** `src/terminal/terminal.ts:textCache` (`pageTexts()`) — checked in code.
`textCache` is a module-level `Map` keyed by document id; `pageTexts()` fills it (`textCache.set(id, { rev, pages })`) and nothing in the file ever deletes an entry — no `delete`, no `clear`, no close hook. Every document whose text the Terminal reads (any `grep`/`wc`/`cat` on `/files/…`) leaves its full page text in memory for the rest of the session, even after the document is closed. One large document is harmless; a session that works through many long PDFs accumulates all of them with no bound.

### T3-27 — L — `check --fields-filled` treats an empty optional text field as unfilled but an unticked optional checkbox as fine
**File:** `src/terminal/check.ts:checkPdf()` (`fields-filled` branch) — checked in code.
The blank test is `f instanceof PDFCheckBox ? f.isRequired() && !f.isChecked() : …` — only checkboxes get the required-only treatment; a text field, dropdown, or radio group counts as blank whether or not it is required. The comment justifies the checkbox rule ("unticked is an answer otherwise"), but the same reasoning applies to an optional text field deliberately left blank: one optional field passes the check empty and another fails it, with nothing in the check's wording saying which optional fields count. Either every optional field should pass empty or none should; the code splits the difference by widget type.

## Checked and dropped (not findings)

- **`grep -A/-B` after-context stopping at the next match** — verified correct: the context loop breaks at a matching line without printing it, and the outer loop then prints it as a match; no `--` separator is wrongly emitted. Not a bug.
- **`test` `-a` file-exists vs `-a` and-operator** — the binary-operator check runs first and the unary `-a`/`-f` checks still resolve correctly in the combinations traced (`test -f a -a -f b`, `test a -a b`). Not a bug.
- **`sort -o` on unread input** — verified guarded: `sort` returns 2 before sorting when a file could not be read, so the `-o` file is left as it was. Not a bug.
- **`awk` range patterns (`/start/,/end/`)** — traced: a range whose end pattern is also true on its first line ends after one line, as gawk does. Not a bug.
- **`bc` `%` sign and `scale` handling** — `div(v, r, 0)` truncates toward zero (BigInt division), matching bc's remainder sign; `scale=999` is capped at 28 with a warning. Not a bug.
- **`jq` `keys`/`length`/`has` on the wrong type** — `keys` of a boolean/number and `length` of a boolean throw `JqError` as jq does; `has` with an out-of-range index returns false. Not filed.
- **`parseBib` 20,000-entry cap** — silent, but at 20,000 entries it is beyond any real `.bib` import the app handles; dropped as theoretical.
- **`drawScene` cross-fade `globalAlpha`** — verified correct: `drawScene` does `save()`/`restore()`, so the fade alpha set by `video.ts` survives the scene draw and is reset afterwards. Not a bug.
- **`buildPrintPdf` tile `c.clip!`** — the non-null assertion is on the tile path, but tile sheets are always built with clips by the layout code; no clip-less tile sheet could be constructed from the code read. Dropped as unverifiable here.
- **`xargs -0` empty items** — `filter(Boolean)` drops empty NUL-separated items; whether GNU passes a mid-list empty `-0` argument could not be established from code reading alone. Dropped as unverified here.
- **`read -p`** — the prompt flag is not in the help text (`read [-r] NAME…`), so its absence is undocumented behaviour, not a defect against the documented surface. Not filed.
- **Terminal `&` (background)** — `&` is accepted as a list separator and runs the command in the foreground; background jobs are not in the documented shell surface (help lists `| ; && ||`). Not filed.

## Files read (in scope)

Fully read: `src/terminal/sh.ts`, `src/terminal/builtins.ts`, `src/terminal/awk.ts`, `src/terminal/parse.ts`, `src/terminal/more.ts`, `src/terminal/vfs.ts`, `src/terminal/mounts.ts`, `src/terminal/appcmds.ts`, `src/terminal/toolcmds.ts`, `src/terminal/unattended.ts`, `src/terminal/check.ts`, `src/terminal/terminal.ts`, `src/forms/expr.ts`, `src/research/bibtex.ts`, `src/research/ref.ts` (name helpers), `src/search/search.ts`, `src/text/replace.ts`, `src/formats/zip.ts`, `src/draw/pdf.ts` (drawing-data reads), `src/story/model.ts`, `src/story/render.ts`, `src/story/video.ts`, `src/print/build.ts`, `src/library/files.ts` (to line 140 + dup-key section), `src/project/project.ts` (`readCells`/`findSheet` region), `src/project/pick-cells.ts`. Round-3 tables h1–h9, t1-topup, t2-topup, gate-round3 read in full for dedupe.
