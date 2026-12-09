# T2 top-up — PDFBrick 1.1 round 3

Hunter T2. Read-only; nothing pushed, fixed, or filed. Pin: dev-1.1 @ `26b671a`
(`26b671a4e6aef31578a428f130ca049a0b50cbf1`, verified before starting).

Coverage this round: re-read all landed `hunters8/` tables (h1–h9, t1-topup, gate-round3)
in full; adjudicated H9's four POSSIBLE DUPE flags (see "Dupe resolutions" below);
then hunted the next layer in `src/inspect/*`, `src/research/*`, `src/notes/*`,
`src/reader/*`, `src/print/*`, `src/story/*`, `src/project/live-text.ts`, and
`src/terminal/*` end to end (`builtins.ts`, plus `awk.ts` `sprintf`, `sh.ts`
`globRe`, `parse.ts` base64, `more.ts` `fileBytes`). No live runs; everything below
is from code reading. Dedupe checked against all prior rounds (2,483 findings on
record) and the landed round-3 tables — nothing below re-files any of them.

## Findings: 8 new — 0 C, 0 H, 0 M, 4 ML, 4 L

### ML

### T2-1 — `sed 's/\\/x/'` throws instead of replacing backslashes (ML)
- **File:** `src/terminal/builtins.ts:475` (`delim()` inside `parseSedScript`)
- **Checked in code.** `delim()` handles an escaped delimiter (`\/`) and `\n`, but not
  an escaped backslash (`\\`). For the script `s/\\/x/` (chars `s / \ \ / x /`):
  at the first `\` the next char is `\`, so it is copied literally; at the second `\`
  the next char is `/`, so it is taken as an *escaped delimiter* and swallowed into
  the pattern; the pattern then runs on as `\/x`, the closing delimiter is never
  found, and the command throws `ShError('a sed command is not closed')`. GNU sed
  replaces the backslash with `x`. Any `s`-command whose pattern contains `\\`
  immediately before the delimiter fails the same way (e.g. `s/a\\/b/` for a
  trailing-backslash pattern). The same `delim()` is used for `/address/` regexes,
  so those break identically.

### T2-2 — `wc -l` counts a final line that has no trailing newline (ML)
- **File:** `src/terminal/builtins.ts:398` (`wc`)
- **Checked in code.** The line count is `lines(x.text).length`, and `lines()`
  (`builtins.ts:12`) only strips a trailing empty element after splitting on `\n`.
  So `printf 'a' | wc -l` reports 1 and `printf 'a\nb' | wc -l` reports 2, where GNU
  `wc -l` counts newline characters and reports 0 and 1. Any file written without
  a trailing newline (`echo -n`, `printf`, most program output) is overcounted by
  exactly one. Distinct from hunters1 M13, which was about `wc -c` counting code
  points instead of bytes (fixed since: `-c` now uses `TextEncoder`, `:398`).

### T2-3 — `diff -u` prints `---`/`+++` headers but no `@@` hunk headers and full-file context, so its output is not a valid unified diff (ML)
- **File:** `src/terminal/builtins.ts:677-679` (`diff`)
- **Checked in code.** With `-u` it prints the two header lines, then every part
  including all `same` lines (`p.k !== 'same' || f.has('u')`) with `+`/`-`/` `
  prefixes — but never a `@@ -a,b +c,d @@` hunk header, and with unlimited context
  instead of 3 lines. The result reads fine on screen but cannot be fed to `patch`
  or `git apply`, and any tool parsing unified diffs fails on it. (Plain `diff`
  without `-u` is fine: same lines are omitted.)

### T2-4 — `printf`/`awk` `sprintf`: zero-padding puts zeros before a `+`/space sign, and `%x`/`%o` print a minus sign for negatives instead of unsigned (ML)
- **File:** `src/terminal/awk.ts:195,202` (`sprintf`)
- **Checked in code.** (a) Width padding, `:202`: only a leading `-` is kept ahead
  of the zeros (`s[0] === '-' ? '-' + s.slice(1).padStart(...) : s.padStart(...)`).
  `printf '%+05d' 5` therefore prints `000+5` and `printf '% 05d' 5` prints `000 5`,
  where C/awk print `+0005` / ` 0005`. (b) `%x`/`%o`, `:195` (and `:190` for `%o`):
  `Math.trunc(num(a)).toString(16)` on `-1` gives `-1`, where C/awk print the
  unsigned value (`ffffffff` / `ffffffffffffffff`). `%u` was already given the
  unsigned treatment (`BigInt.asUintN(64, ...)`, `:192`); `%x` and `%o` were not.
  Distinct from hunters2 ML15, which was `%u` not wrapping to 32 bits.

### L

### T2-5 — `basename /` prints empty and `dirname /` prints `.` instead of `/` (L)
- **File:** `src/terminal/builtins.ts:358-359`
- **Checked in code.** `basename` strips trailing slashes first, so `/` becomes `''`
  and prints an empty line; GNU prints `/`. `dirname` does the same strip, then
  `lastIndexOf('/')` on `''` is `-1`, so it prints `.`; GNU prints `/`. Scripts
  that walk up to the root (`while [ "$d" != / ]`) get the wrong answer at the top.

### T2-6 — `sed` replacement `\\` is not collapsed to a single backslash (L)
- **File:** `src/terminal/builtins.ts:507` (`sedRun`, `case 's'`)
- **Checked in code.** The replacement-string rewrite handles `\1`…`\9`, `&`, `\&`
  and `\n`, but not `\\`: the regex `/\\(\d)|&|\\&|\\n/g` has no branch for a
  backslash followed by a backslash, so `\\` passes through unchanged. GNU sed
  collapses it: `sed 's/a/\\/'` should write one `\`, here it writes two. Silent
  wrong output (unlike T2-1, which at least errors).

### T2-7 — A11y "Real text" message says the opposite of what it means when every page is textless (L)
- **File:** `src/inspect/a11y.ts:38`
- **Checked in code.** The branch fires when `empty.length === pageText.length`,
  i.e. *every* page has fewer than 3 characters — the whole document is scanned
  images or blank. Its message reads `No page has no text, or only a character or
  two (a page number). …` — a double negative meaning "every page has text". The
  intended wording, matching the sibling branches (`Page {pages} has no text…` /
  `Pages {pages} have no text…`), is "Every page has no text, or only a character
  or two…". A user whose document is entirely pictures is told no page lacks text,
  then told in the fix line to run OCR "if a page shows text". Distinct from
  hunters1 `data.md` L-threshold item, which was about the <3-character threshold
  itself, not this wording.

### T2-8 — Saved comparison report silently lists only the first 5,000 changed lines while its header counts the full tally (L)
- **File:** `src/inspect/cmp-report.ts:15,28-29`
- **Checked in code.** `rows.filter(r => r.k !== 'same').slice(0, 5000)` caps the
  listed rows with no note, while the section summary is built from the full
  `tally()` — so a report can head a section "12,400 changed" and list 5,000 rows
  with nothing saying the rest are missing. The `cut` parameter (the "This
  comparison is incomplete" note) never carries this: its only producer is
  `incomplete()` in `src/workspaces/compare-files.ts:152,172-174`, which returns
  only the canonical `cut` notes from `fileCanon` (`:27`, the 60,001-line input
  cap), never the 5,000-row output cap.

## Dupe resolutions (H9's four POSSIBLE DUPE flags)

All four read against the cited prior items and the current code. **Verdict: all
four DISTINCT — keep in H9's count.**

- **H9-6 vs H10-35** (`hunters7/h10-core-data.md:117`): DISTINCT. H10-35 described
  the duplicate key as size + first 400 characters of first-two-units text
  (`src/library/files.ts:109` at that pin). Current code caps `doc.text` at 200,000
  chars (`files.ts:82`) and keys on `` `${size}|${f.doc.text}` `` (`:113`) — the
  400-char mechanism no longer exists; the remaining defect is the 200,000-char
  cap plus the name-only fallback. Different bound, different fix (full-text hash).
- **H9-7 vs H10-34** (`hunters7/h10-core-data.md:114`): DISTINCT. H10-34 is a
  60-vs-30-day window mismatch for "due soon" in `src/library/vault.ts:93,104`.
  H9-7 is `src/library/files.ts:445` (`drawSoon()`): past-marking uses a UTC date
  string while the adjacent `day()` display uses local dates. Different file,
  function, mechanism.
- **H9-9 vs hunters6 `desktop.md` L10** (the `fp:` head/tail collision): DISTINCT.
  L10 is two files differing only in the middle sharing an `fp:` key. H9-9 is the
  `id:` key bypassing the whole-file guard: `src/reader/store.ts:132-144`
  (`findBook`), `:141` applies the `other()` guard only when `k.startsWith('fp:')`,
  so a file matching on a shared PDF `/ID` merges even when its `fx:` whole-file
  hash proves it is a different file. Different key, different bypass, different fix.
- **H9-38 vs H10-32** (`hunters7/h10-core-data.md:108`): DISTINCT. H10-32 was
  `buildPrintPdf` crashing on an out-of-range page index (`src/print/build.ts:70`);
  at this pin `build.ts` filters with `.filter(i => srcPages[i])`, so H10-32 is
  fixed there. H9-38 is a second crash site in a different function, `examine()` in
  `src/print/doctor.ts:167,180` (`sizes[c.i].w` unguarded), which throws `TypeError`
  on a stale sheet page index.

## Candidates checked and dropped (do not re-raise without new evidence)

- Inherited `/Tabs` on the Pages node: hunters1 `terminal.md` M38 / `data.md` ML17.
- Terminal `+123`-style values as formulas: not a bug — formula detection is
  `startsWith('=')` only (`src/office/formula.ts:373`, `src/office/sheet-io.ts:130`).
- Notes close button `hidden`: closable via Back (`src/app/nav.ts:28-30`).
- Live-chart kind regex `[a-z]{3,9}` in `src/project/live-text.ts`: all kinds fit
  (longest `canadamap`/`africamap`/`histogram`, 9 chars; `src/viz/data.ts:10,13`).
- `exportEnex` non-PNG/JPEG in-page images: in-page images are PNG/JPEG only in
  practice (`keepsInPage`, `src/notes/interop.ts`).
- `sed` regex range not ending on the line matching both addresses: already on
  record (hunters1 `terminal.md` M5). `sed s/…/…/3g`: already on record (M7) and
  the code now honours it (`builtins.ts:507`, "3g: the third and after").
- `seq 5 1` empty line / `seq 1 2 3 4` extra args: already on record (hunters1
  `terminal.md:103`). `xargs` running once on empty input: matches GNU default
  (runs once unless `-r`).
- `grep -o` empty matches, `wc -c` bytes, `read` backslashes, `sprintf %u` wrap:
  already on record (hunters1 M13, hunters2 ML15/ML25). `globRe` has no `g` flag
  (`src/terminal/sh.ts:637-648`), so `find -name` / `grep` `.test()` is not
  stateful — no finding there.
- `src/story/*` (`book.ts`, `video.ts`, `render.ts`, `model.ts`): `cleanStory`
  restricts picture `src` to jpeg/png data URLs and clamps `seconds` to [1,30]
  (`model.ts:57-64`), so the embed/encode paths are guarded; no finding.
