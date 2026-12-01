# PDFBrick 0.7 — Terminal hunt (hunters2)

- Repo: `~/workspace/pdfbrick-review/repo`, HEAD dev-0.7.0 @ `08b2c75` (verified)
- Scope: `src/terminal/` only (new ground: `more.ts`, `mounts.ts`, `toolcmds.ts`, `unattended.ts`, `check.ts`; plus changed lines in `builtins.ts`, `sh.ts`, `vfs.ts`, `terminal.ts`, `awk.ts`)
- Exclusion set read first: synthesis `~/workspace/your_files/PDFBrick-0.6.0-bug-hunt.md` and `~/workspace/pdfbrick-review/hunters1/terminal.md`. Nothing in there is re-reported, including already-fixed items (CRLF in `lines()`, `read` advancing, `${%}`/`%%`, `sort -k`/`-h`, `sed 3g`, `rm` empty dir, `mkdir -p`, `find` depth warning, `history` validation, `wc -c` bytes, `fold` code points, `xargs` quoting, awk `substr`/`rand`/`CONVFMT`).
- Method: code-only, read-only. No live runs, no Windows box. Every finding labelled CHECKED (verified in the code) or GUESSING.

## Counts

| Severity | Count |
|---|---|
| Critical | 0 |
| High | 2 |
| Medium | 15 |
| Medium-Low | 20 |
| Low | 13 |
| **Total** | **50** |

## High

### H1 — `sha256sum`/`xxd`/`od`/`strings` hash or dump the wrong bytes for a binary in a mounted folder
- `src/terminal/more.ts:46` — `readBytes` falls back to `sh.fs.read(p)` (text) and re-encodes as UTF-8 when `rawBytes` (which only serves `/files`) returns nothing.
- CHECKED. A binary under `/mnt` is decoded as text first (`mounted.text` uses `TextDecoder`), so invalid bytes become U+FFFD and the re-encoded bytes differ from the file. `sha256sum /mnt/Docs/x.zip` then prints a fingerprint of the mangled text, not the file — a verification tool silently vouching for wrong bytes. Same root makes `xxd`/`od`/`strings` show wrong bytes there, and `file` (`more.ts:493`) misidentifies mounted binaries the same way.

### H2 — `settingsOf` abandons a slow tool after 8 s but never stops it; it keeps running in the background
- `src/terminal/unattended.ts:152` — `Promise.race([run…, 8 s timeout])`; nothing cancels the loser.
- CHECKED. `tools --json` or `TOOL --help` on a tool that takes >8 s to reach its first form returns partial settings, while the tool's `run()` continues: its later `form()`/`ask()` calls run with `unattendedAnswers(null)` restored, so it can pop a window or mutate the document after the user only asked for help. The `catch` at `:153` also returns partial `seen` silently on a real error.

## Medium

### M1 — `bc` accepts exponents that bypass the size guard, building gigantic numbers/strings
- `src/terminal/more.ts:95` — `parseDec` does `p10(e - s)` / `s -= e` with no cap; `fit()`/`MAX_DIGITS` is never called on parse.
- CHECKED. `echo '1e-999999999' | bc` sets scale ~10^9, and `decStr` then `padStart`s a ~1 GB string; `1e999999999` builds a ~400 MB BigInt. The `bc` loop never calls `sh.tick()`, so no step/time guard applies either. Only downstream limits (string/output caps) stop it, with an ugly RangeError instead of a clean `bc:` error.

### M2 — `numfmt --from=auto` treats `K` as 1024, not 1000
- `src/terminal/more.ts:219` — `d *= (from === 'si' ? 1000 : 1024) ** p`; `auto` falls into the 1024 branch and the `i` in the suffix (`m[3]`) is never read.
- CHECKED. `numfmt --from=auto 1K` gives 1024 (GNU: 1000); `1Ki` also gives 1024 by luck. Auto must infer the base from the suffix, not default to binary.

### M3 — `numfmt --to` rounds up past the unit boundary: 999999 → `1000K`, not `1.0M`
- `src/terminal/more.ts:226` — after the scale-down loop stops, `Math.ceil(d)` can produce 1000 with no re-scale.
- CHECKED. `numfmt --to=si 999999` prints `1000K` (GNU: `1.0M`); `--to=iec 1048575` prints `1024K`. The comment claims numbers "go up, never down", but the unit never follows.

### M4 — `numfmt` silently drops negative numbers passed as arguments
- `src/terminal/more.ts:8` — `words()` filters out anything starting with `-`; `numfmt --to=si -5` therefore sees no values and falls through to the stdin/no-input error.
- CHECKED. `numfmt --to=si 5 -5` silently formats only `5`. Any negative input is unusable as an argument.

### M5 — A write to a mounted folder that collides with an existing name is silently renamed, but the shell reports success for the requested name
- `src/terminal/vfs.ts:85` — on a taken name `writeMount` returns the renamed file, and `write()` returns `true` with `lastError` cleared.
- CHECKED. `echo x > /mnt/Docs/notes.txt` twice writes the second copy as `notes (2).txt`, yet the redirect exits 0 with no message — the user believes `notes.txt` was updated. Only `toolcmds.deliver()` reports the used name; raw redirects, `tee`, and `cp` through `vfs.write` do not.

### M6 — `check --no-metadata` misses Title, Creator and Producer
- `src/terminal/check.ts:76` — only Author/Subject/Keywords are inspected.
- CHECKED. A file with Title "John Smith — salary review" or Creator/Producer leaking a username passes "no personal details in the properties".

### M7 — `check --fields-filled` never flags an empty checkbox
- `src/terminal/check.ts:83` — `PDFCheckBox ? false : false`, i.e. a checkbox is always "filled".
- CHECKED. An unchecked (required) checkbox passes the gate; only text/dropdown/radio empties are reported.

### M8 — `check --fields-filled` silently passes a malformed form
- `src/terminal/check.ts:86` — `catch { empty = []; }` around the whole form walk.
- CHECKED. If `getForm()` throws (broken AcroForm), the check reports "no empty field" and passes instead of erroring — a gate that green-lights a file it could not inspect.

### M9 — No-file `grep` (grepdocs) ignores BRE/`-F`/`-v`/`-n` and friends, so the same pattern gives different answers on open docs vs files
- `src/terminal/terminal.ts:200` — `grepdocs` builds `new RegExp(pat)` directly; only `-i` is forwarded.
- CHECKED. `grep '(total)'` on a file uses `bre()` and matches the literal parens; with no file it searches open docs with JS regex, matching bare `total`. `-F 'a|b'` matches `a` or `b`; `-v`, `-n`, `-c`, `-o`, `-w`, `-x`, `-A/-B` are all silently ignored on that path.

### M10 — `run … --json` prints `file:` label lines, so the output is not parseable JSON-lines
- `src/terminal/toolcmds.ts:102` — `if (many) io.out(`${label}:\n`)` runs unconditionally, before the per-file `JSON.stringify` at `:121`.
- CHECKED. `run compress a.pdf b.pdf --json` interleaves bare `a.pdf:` lines with the JSON objects, breaking any script that parses the output line by line.

### M11 — `-o` with a plain filename fails for text results from the default cwd `/files`
- `src/terminal/toolcmds.ts:55` — the `~` branch requires `dest.startsWith('/home/')`; `sh.path('out.txt')` from cwd `/files` is `/files/out.txt`, so a text result falls through to the "is not a PDF" error.
- CHECKED. The usage promises `-o` takes "a name", and it works for PDFs (opens as a tab) and from `~`, but `run <text-tool> -o out.txt` in a fresh pane errors instead of writing `~/out.txt`.

### M12 — `run` silently commits (flattens) editable drawings before running the tool
- `src/terminal/unattended.ts:207` — `if (drawings.isDirty(docId)) await commitDrawings(docId, 'editable', true)` with no message.
- CHECKED. Running any tool on a file with uncommitted drawings destroys the editable state without asking, while `rotate`/`delete`/`reverse` in the same Terminal refuse to touch such files until the user flattens in Draw.

### M13 — A tool calling `goto()` is marked failed but keeps running and can still change the document
- `src/terminal/unattended.ts:193` — `goto()` only warns and sets `r.failed = true`; it does not throw.
- CHECKED. A tool that navigates to a view mid-run continues executing its remaining steps after the failure is recorded, so a "failed" run can still mutate the document.

### M14 — Mounted-PDF text is capped at 500 pages with no note
- `src/terminal/terminal.ts:68` — `pdfText` uses `doc.pages.slice(0, 500)`.
- CHECKED. `grep`/`wc` on a 600-page mounted PDF silently search only the first 500 pages and report a complete-looking result.

### M15 — `check --fonts-embedded` counts fonts no page uses (same shape as hunters1 a11y M39, new location)
- `src/terminal/check.ts:58` — enumerates every `FontDescriptor` in the file, never checking whether any page references it.
- CHECKED. A dead font left by an incremental save fails the pre-flight gate even though nothing on any page uses it.

### M16 — `find` on a nonexistent folder prints the folder itself and exits 0
- `src/terminal/builtins.ts:294` — `walk` prints `shown` whenever the name/type filters pass, even when `list()` returned null (not a folder).
- CHECKED. `find /nope` prints `/nope` and exits 0, so a script cannot tell the folder does not exist. (`tree` and `du` share the shape: a missing path prints `0 folders, 0 files` / `0` with exit 0 — see L13.)

## Medium-Low

### ML1 — `numfmt --to` rounds negative numbers toward zero, contradicting its own "goes up" rule
- `src/terminal/more.ts:226` — `Math.ceil(d * 10) / 10` on a negative `d` moves toward zero.
- CHECKED. `-1001` with `--to=si` prints `-1.0K` (GNU: `-1.1K`); the ceiling is applied to the signed value, not the magnitude.

### ML2 — `numfmt --to=si 999.95` prints `1000` with no unit
- `src/terminal/more.ts:226` — when `k === 0`, `roundTo(d, 0)` can round up to the next unit without re-scaling.
- CHECKED. GNU prints `1.0K`; here the number crosses the unit boundary after rounding and the unit never follows (same root as M3, k == 0 case).

### ML3 — `sed` `n` and `l` are accepted but do nothing
- `src/terminal/builtins.ts:437` — the allowed-command set includes `n` and `l`, but `sedRun` has no `case` for either.
- CHECKED. `sed -n '2n;p'` and `sed -n l` silently produce wrong/no output instead of the documented "not a command this sed knows" error — the error message even lists `n` as known.

### ML4 — `sed -i` failing to write still exits 0
- `src/terminal/builtins.ts:418` — a failed `fs.write` only prints `notWritten`; the return code is untouched.
- CHECKED. `sed -i s/a/b/ /files/x.pdf` (read-only) errors on screen but exits 0, so `&&`-chained scripts proceed as if the edit landed.

### ML5 — An alias containing `|`, `>` or `;` silently loses those operators
- `src/terminal/sh.ts:369` — alias expansion keeps only tokens with `t === 'w'`, dropping every operator token.
- CHECKED. `alias ll='ls -l | head'` runs as plain `ls -l head` (two words, `head` as an argument). Aliases with redirections/pipes are silently mis-parsed, not rejected.

### ML6 — `grep -r` has no depth guard (unlike `find`'s 30)
- `src/terminal/builtins.ts:379` — the recursive `walk` has no depth parameter or cap.
- CHECKED. A very deep mounted tree recurses until the JS stack overflows (`RangeError`, surfaced as a bare error line) instead of the bounded, reported cutoff `find` now has.

### ML7 — `jq length` on a number or null returns a value instead of erroring
- `src/terminal/more.ts:354` — `length` returns `Math.abs(v)` for numbers and `0` for anything else (including null).
- CHECKED. `echo 5 | jq length` prints `5`; `echo null | jq length` prints `0`. jq errors ("number has no length", "null has no length").

### ML8 — `jq` output can be invalid JSON: control characters other than `\n`/`\r`/`\t` are left raw
- `src/terminal/more.ts:322` — `jqWrite` escapes only `\`, `"`, `\n`, `\r`, `\t`.
- CHECKED. A string containing `\b`, `\f` or `\u0001` is printed with the raw byte inside the quotes, so `jq .` output cannot be re-parsed as JSON.

### ML9 — `file` calls a large JSON file "ASCII text"
- `src/terminal/more.ts:482` — JSON is detected by `parseJson(txt)` on the 600-byte head.
- CHECKED. Any JSON file whose first 600 bytes are a truncated value fails the parse and falls through to plain text, so `file big.json` never says "JSON data".

### ML10 — `bc scale=100` is silently capped at 28
- `src/terminal/more.ts:186` — `scale = Math.min(28, Number(sm[1]))` with no message.
- CHECKED. `scale=100; 1/3` prints 28 digits; the user asked for 100 and is never told the cap exists.

### ML11 — `bc` clobbers a user variable called `last`
- `src/terminal/more.ts:189` — every expression result does `vars.set('last', v)`.
- CHECKED. `last = 5; 1 + 1` leaves `last` as 2; there is no way to keep a variable of that name.

### ML12 — `xxd -ps` emits one line per row instead of continuous hex
- `src/terminal/more.ts:256` (dump, `plain` branch) — each row is printed with `\n`.
- CHECKED. Real `xxd -ps` outputs unbroken hex with no newlines; here `-ps` is identical to `-p` (30 bytes per line).

### ML13 — `jq .a["b"]?` throws instead of being quietly optional
- `src/terminal/more.ts:385-395` (path loop) — `?` is only consumed after a bare name; after `]` it falls into the name branch with an empty key and throws `can't read`.
- CHECKED. The `?` suffix works after `.a` but errors after `["b"]` or `[0]`.

### ML14 — `jq` turns `1e999` into `Infinity` and prints it as a bare word
- `src/terminal/more.ts:318-322` — `parseJson` accepts the number via `Number()`, and `jqWrite` emits `String(Infinity)`.
- CHECKED. `echo '1e999' | jq .` prints `Infinity`, which is not valid JSON.

### ML15 — awk `sprintf %u` does not wrap to 32 bits
- `src/terminal/awk.ts:179` — `String(Math.abs(Math.trunc(num(a))))`.
- CHECKED. `printf "%u", -1` prints `1` (C: `4294967295`); `2^32 + 5` prints `4294967301`.

### ML16 — awk `print > "/dev/stderr"` fails silently with exit 0
- `src/terminal/awk.ts:326` — `write()` special-cases only `/dev/stdout` and `-`; any other `/dev/*` name lands in the `files` map and the later `sh.fs.write` fails.
- CHECKED. The failure is reported as a line on stderr but the awk builtin still returns code 0 (the write error is printed by the `awk` builtin's file-flush loop without changing the exit code).

### ML17 — awk `return` outside a function throws a bare `Ret` with no message
- `src/terminal/awk.ts:346` — `return` throws `Ret`; the outer `catch` in `runAwk` handles only `ExitAwk`/`Brk`/`Cont`/`Next`.
- CHECKED. A stray `return` in a main rule aborts awk with an empty error line instead of a "return outside a function" message.

### ML18 — awk `next`/`break`/`continue` in `BEGIN` swallow the `END` block
- `src/terminal/awk.ts:388` — the outer catch swallows `Next`/`Brk`/`Cont` and control never reaches the `END` loop.
- CHECKED. `BEGIN { next } END { print "done" }` prints nothing and exits 0; gawk treats `next` in `BEGIN` as an error and still runs `END` for a plain `exit`.

### ML19 — awk `RS` is treated as a literal string, not a regex
- `src/terminal/awk.ts:362` — `f.text.split(rs)` with `rs` as a plain string (except the `'\n'` and `''` cases).
- CHECKED. `RS="[,;]"` splits on the literal three characters `[,;]`, not on commas or semicolons.

### ML20 — `ls -l`/`stat` report size 0 and epoch time for every mounted file
- `src/terminal/vfs.ts:112` — `info()` for a mounted file returns `{ size: 0, time: 0 }` even though `listMount` returns real `size`/`modified`.
- CHECKED. `ls -l /mnt/Docs` shows `0` bytes for every file; `stat` shows `Size: 0`. (Open docs have the mirror flaw: `openFiles.time()` returns `Date.now()`, so `ls -l /files` shows "now" for everything.)

### ML21 — `check --contains` swallows the next flag as its value
- `src/terminal/check.ts:21` — `v = inline ?? args[++i]` takes the next token unconditionally.
- CHECKED. `check --contains --fonts-embedded` treats `--fonts-embedded` as the searched text and never registers the font check.

### ML22 — `--timeout` is accepted by every tool command but does nothing
- `src/terminal/unattended.ts:129` — `timeout` is in `RESERVED` (so never flagged unknown), and no timeout is implemented in `runUnattended`.
- CHECKED. `run compress --timeout 30` runs with no time limit and no warning that the flag was ignored.

### ML23 — `flow … --dry-run` is silently ignored
- `src/terminal/toolcmds.ts:162` — `flow` destructures only `{ out, rest }` from `split(a)`; the `dry` flag is discarded.
- CHECKED. A dry run executes the workflow for real with no warning.

### ML24 — `rotate` has no drawings guard, unlike `delete`/`reverse`
- `src/terminal/terminal.ts:126` — `rotate` calls `controller.apply` with no `noDrawings` check.
- GUESSING. `delete` and `reverse` refuse when editable drawings exist because they would land on the wrong pages; whether a page rotation leaves the overlay drawings correctly placed is unverified — the guard's absence is the only evidence either way.

### ML25 — `read` ignores backslashes, and `-r` behaves identically to the default
- `src/terminal/builtins.ts:130-138` — the line is split raw; `-r` is filtered out of the names and never consulted.
- CHECKED. `read x` on `a\ b` keeps the backslash (`x` = `a\`), where POSIX `read` joins it; `-r` changes nothing, so scripts cannot get either behaviour reliably.

## Low

### L1 — `file` prints a stray trailing comma for scripts
- `src/terminal/more.ts:481` — `` `script, ${firstLine},` `` ends with a comma.
- CHECKED. `file run.sh` prints `run.sh: script, #!/bin/sh,` — the trailing comma is a formatting slip.

### L2 — `strings -n` with no value silently uses 4
- `src/terminal/more.ts:54` — `optVal` falls back to the default `'4'` when the next word is missing.
- CHECKED. `strings -n` should be a usage error; it quietly behaves as `-n 4`.

### L3 — `jq -rc` (combined short flags) is not recognised
- `src/terminal/more.ts:414` — `drop()` only removes exact `-r`/`-c` tokens.
- CHECKED. `jq -rc '.a'` treats `-rc` as the filter and errors with "this jq knows…" instead of applying both flags.

### L4 — `jq has("k")` strips every leading/trailing quote from the key
- `src/terminal/more.ts:361` — `arg.replace(/^"+|"+$/g, '')`.
- CHECKED. `has("\"a\"")` (a key that itself contains quotes) is looked up as `a`.

### L5 — awk `print | "cmd"` is rejected with a parse error
- `src/terminal/awk.ts:113` — the print parser only handles `>`/`>>` redirections.
- CHECKED. `print | "sort"` fails to parse; piping print output to a command is not supported (and not listed as unsupported anywhere in the awk header).

### L6 — `printf %b` / `%q` are printed literally
- `src/terminal/awk.ts:173` (`sprintf`) — the conversion regex has no `b` or `q`.
- CHECKED. `printf '%b\n' 'a\tb'` prints `%b` and a tab-free `a\tb`; `%b` escape handling is missing, not an error.

### L7 — `history 0` prints the entire history
- `src/terminal/builtins.ts:141` — `slice(-0)` is `slice(0)`.
- CHECKED. `history 0` should print nothing; it prints all 300 kept entries.

### L8 — `sleep` with garbage silently waits 0 s and succeeds
- `src/terminal/builtins.ts:143` — `Number(…) || 0` turns `NaN` into 0 with no error.
- CHECKED. `sleep abc` and `sleep 1m` return immediately with exit 0.

### L9 — `time` with no command throws a `TypeError` message at the user
- `src/terminal/builtins.ts:149` + `src/terminal/sh.ts:486` — `time` calls `sh.call(undefined, …)`, and `closest(undefined)` calls `.toLowerCase()` on it.
- CHECKED. Bare `time` prints `time: Cannot read properties of undefined (reading 'toLowerCase')` instead of a usage error.

### L10 — `touch` never updates the time of an existing file
- `src/terminal/builtins.ts:224` — if `read()` returns non-null, `touch` does nothing.
- CHECKED. `touch` on an existing file leaves its mtime unchanged; only creation works.

### L11 — `wc` with no file (wcdoc) counts only non-whitespace characters
- `src/terminal/terminal.ts:208` — `all.replace(/\s/g, '').length`.
- CHECKED. `wc` on the open document reports fewer "characters" than `wc /files/x.pdf` on the same document, which counts every character.

### L12 — `cat -p 1-3` prints only page 1
- `src/terminal/terminal.ts:210` — `const [p] = pagesOf(a[0], id)` takes only the first page of the range.
- CHECKED. The rest of the range is silently ignored.

### L13 — `tree`/`du` on a missing path print zeros and exit 0
- `src/terminal/builtins.ts:270-283` — both walk a null listing as an empty folder.
- CHECKED. `tree /nope` prints `/nope` plus `0 folders, 0 files`; `du /nope` prints `0`. Same shape as M16 (`find`).

## Appendix — checked and not counted

- `bc` `sqrt`/`s`/`c`/`a`/`e`/`l` going through a 15-digit double is stated in the code comment (`more.ts`, "15 digits, as AdeeboShell's decimal took them").
- `jq` 64-level nesting cap is stated in the code comment (`more.ts`, "64 levels at most").
- awk `getline` is documented as unsupported and throws a clear error (`awk.ts`, `simple()`); `print | cmd` (L5) is the unlisted gap.
- `sort -o` on unread input now returns 2 and leaves the output file untouched; `uniq` second-file output, `cut --output-delimiter`, `grep -o` empty-match wording, `sed` range behaviour, and the `%`/`%%` pair were all verified against the hunters1 findings and are either fixed or excluded — not re-reported here.
- `check --signed` correctly requires a valid signature with nothing changed after it; `check --contains` normalises whitespace and hyphenation-free text as designed.
- `mount pick` name de-duplication (`_2` suffix) and `umount` refusing to forget a folder a watched workflow still uses were verified and behave as documented.
