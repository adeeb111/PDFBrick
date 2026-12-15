# PDFBrick 1.1 round-3 — Hunter H9: logic sweep

- **Branch / HEAD:** dev-1.1 @ `26b671a` (`26b671a4e6aef31578a428f130ca049a0b50cbf1`, verified with `git rev-parse HEAD` before starting)
- **Scope:** cross-cutting logic in `src/` not covered in depth by H1–H8: `src/core/controller.ts`, `src/app/state.ts` + `actions.ts`, `src/library/*`, `src/database/*`, `src/search/*`, `src/notes/*`, `src/project/*`, `src/reader/*`, `src/print/*`, `src/story/*`, `src/terminal/*`, `src/packets/*`, `src/inspect/*`, `src/scan/*`, `src/research/*`, `src/code/*`, `src/apps/*`.
- **Method:** read-only code reading in `~/workspace/pdfbrick-review/repo`. No live runs (no `node_modules`, no Windows box); every finding is labelled "checked in code" or "guessing" as required.
- **Dedupe:** checked against all prior rounds (reports `PDFBrick-0.6.0` through `PDFBrick-1.1-round2` + workflow-studio review; tables `hunters1/`–`hunters7/` + `workflow-studio/`; 2,483 findings on record) and against the round-3 tables in `hunters8/` seen so far (h1–h6, `gate-round3.md`). Items flagged **POSSIBLE DUPE — check** are included rather than silently dropped where adjacency was found.
- **Count: 39 new distinct — 0 C, 0 H, 2 M, 19 ML, 18 L.**

## Findings

### H9-1 — M — Zip entry collision silently drops a file from a multi-file save
**File:** `src/app/actions.ts:487` (in `saveFiles`, lines 478–487) — checked in code.
The dedupe suffix logic is `entries[n ? nm.replace(/(\.[^.]+)?$/, `-${n + 1}$1`) : nm] = f.bytes`, keyed on the lower-cased name. Saving `a.pdf`, `a-2.pdf`, `a.pdf` in one call: the first takes key `a.pdf`, the second takes `a-2.pdf` (no suffix — it is a different name), the third takes `a-2.pdf` again (suffix `-2`) and **overwrites the second file** in the `zipSync` entries object. One file is silently lost from the zip; no error, no rename. (Adjacent to the round-1 note in `hunters1/tools.md:400` that dedupe means no file is lost — that note describes the intended behaviour; this is the mechanism by which it still loses one. Different mechanism from the zip-slip item.)

### H9-2 — ML — A tool that saves a file then reports failure still gets a "Saved to…" success toast with Open
**File:** `src/app/actions.ts:528–571` (`context()`), `622–623` (runner) — checked in code.
`context().toast(msg, 'bad')` takes the early return at line 567 and toasts the failure plainly — but it does **not** clear `pending`/`made`. The runner then calls `await ctx.finish()` unconditionally (line 623), and `finish()` runs `said('')` whenever `pending || made` is set (line 571). `said('')` finds the save succeeded, builds `where = 'Saved to {path}.'` and toasts it with kind `undefined` (not `'bad'`) plus an Open button (lines 549–555). The user sees a failure toast followed by a success toast offering to open a file from a run the tool just said failed. (Only the report-via-toast path is affected: if the tool throws, `finish()` is skipped and only the error toast appears.)

### H9-3 — ML — Vault amount boundaries are off by one: exactly $500 matches both "over $500" and "under $500"
**File:** `src/library/vault.ts:97–99` (`matches()`) — checked in code.
`q.min` is tested with `>=` (line 97) and `q.max` with `<=` (line 98), while `q.anyMin` uses strict `>` (line 99). "over $500" parses to `q.min = 500` (lines 59, 39) so a $500 file matches it; "under $500" parses to `q.max = 500` (line 60) so the same file also matches that. `amount>500` and `amount<500` behave the same way. Only the `any` ("any amount over…") form is strict. (H10-48 covers different `parseQuery` date issues, not this.)

### H9-4 — M — OCR fallback discards all real text when a PDF's first two pages are near-empty
**File:** `src/search/folders.ts:179` (in `update()`) — checked in code.
If a PDF's first two extracted units total under 80 characters and OCR is on, `units.splice(0, units.length, ...got)` **replaces the whole extracted text** with the OCR of pages 1–2 only. A PDF with a near-empty cover page but full real text from page 3 onward loses all of that text from the index — the file becomes unfindable by any word past page 2, and its folder-index text is OCR-only. The fallback should append or replace only the short units, not the whole document.

### H9-5 — ML — Two concurrent folder-index updates can interleave on the same IndexedDB store
**File:** `src/search/folders.ts:279` (`openFolderSearch`'s `reindex()`) vs lines 103–107 (`refreshIndex`) — checked in code.
`refreshIndex` serialises through the `updating` promise guard, but `reindex()` calls `update()` directly, bypassing that guard (it has its own `busy` flag, local to the search-folders panel). A Your-files `refreshIndex` update and a search-folders `reindex()` can therefore run concurrently, interleaving `put`/`drop` calls on the same index store — a file dropped by one pass can be re-put by the other, or a half-updated entry can be read between the two.

### H9-6 — ML — Duplicate detection false-positives on files that share size + first 200,000 characters
**File:** `src/library/files.ts:82` (text capped at 200,000 chars), `113` (dup key) — checked in code. **POSSIBLE DUPE — check** (adjacent to H10-35, mechanism changed).
The dup key is `` `${size}|${units.length ? doc.text : name.toLowerCase()}` `` where `doc.text` is the `fullText` cache capped at 200,000 characters. Two files with the same byte size and the same first 200,000 characters but different content after that are flagged duplicates — the comment at line 112 ("two bills from one template can have the same size and the same beginning") shows the author knew the beginning-only risk, but the key still compares only the beginning. Same for the no-units fallback: same size + same lower-cased name with no readable words groups files that may differ entirely. H10-35 described a first-400-characters mechanism that no longer matches the current code; this is the mechanism as it stands now.

### H9-7 — L — "Due" past-marking compares against the UTC date, not the local date
**File:** `src/library/files.ts:445` (`drawSoon()`) — checked in code. (Adjacent to H10-34, which is the 60-vs-30-day window; different mechanism.)
The past class is applied when `due < new Date().toISOString().slice(0, 10)` — a UTC date. In the evening in Toronto (UTC−4/−5) a file due "today" local is already "tomorrow" in UTC terms only after midnight UTC, i.e. a file due today is marked past from ~19:00–20:00 local onward. The same file's `day()` display next to it uses local dates, so the row can show today's date styled as past.

### H9-8 — ML — Reading minutes are undercounted on fast page turns
**File:** `src/reader/library.ts:59–73` (`remember()`) — checked in code.
Each `remember()` call does `clearTimeout(s.timer)`, computes `gap = now - s.lastMove`, updates `s.lastMove`, and schedules a 500 ms timer whose closure adds that `gap` to `minutes` (line 73: `if (gap < ACTIVE) x.minutes += gap / 60_000`). A timer superseded by a later `remember()` call never fires, so the gap it captured is never added — and `s.lastMove` has already moved on, so the next call's gap only covers the time since the superseded call. Turning pages faster than every 500 ms silently drops reading time; a 10-minute read with a page turn every ~400 ms can record close to zero minutes.

### H9-9 — ML — `findBook`'s whole-file guard is bypassed by the `/ID` key, so two different files sharing one PDF `/ID` merge places/progress
**File:** `src/reader/store.ts:132–144` (`findBook()`), `110–129` (`keysFor()`) — checked in code. (Adjacent to `hunters6/desktop.md:100–102`, which is the `fp:` head/tail collision — different key, different bypass.)
`keysFor()` returns keys in order `id:`, `fx:` (whole-file SHA-256), `fp:` (head/tail), `nm:`. `findBook()` tries them in order, and the `other()` guard (a stored book whose whole-file hash differs is not a match) is only applied when the key starts with `fp:` (line 141: `!(k.startsWith('fp:') && other(x))`). A file whose `/ID` matches a stored book's is returned on the `id:` key even when its `fx:` hash proves it is a different file — the two files then share one library record, one furthest page and one minutes total. `/ID` values are routinely shared by files produced from the same template or by the same generator.

### H9-10 — L — `keysFor` takes the LAST `/ID` in the tail, not the trailer's
**File:** `src/reader/store.ts:114` — checked in code.
`[...tail.matchAll(/\/ID\s*\[\s*<([0-9A-Fa-f]{8,64})>/g)].pop()?.[1]` takes the last `/ID [...]` match in the final 64 KB. An embedded file, an attached PDF, or a content stream inside that tail can supply a later `/ID` than the trailer's own, so the book is keyed by an inner document's ID and fails to match its own earlier record (or collides with that inner document's record).

### H9-11 — ML — Reader IndexedDB connection never recovers after a failed open
**File:** `src/reader/store.ts:27–42` (`db()`) — checked in code.
`opening` is cached and never reset: `onerror`/`onblocked` resolve `null` but leave `opening` set to that settled promise, so every later `db()` call returns the same failed `null` for the rest of the session — the whole reading library (books, places, clips) stays dead until reload. Contrast `src/database/store.ts` and `src/research/library.ts`, which reset the cached promise on version-change/close. A transient failure (e.g. the DB being briefly locked by another tab) is therefore permanent for the session.

### H9-12 — ML — `tableTotals` rounding state never resets at a subtotal, so later sections are judged with earlier sections' decimals
**File:** `src/inspect/consistency.ts:41`, `76`, `82`, `89`, `94` (`tableTotals()`) — checked in code.
`digits[c]` / `scale[c]` accumulate the maximum decimals/scale seen in each column across the whole table and are never reset when `since` is reset at a total (line 94 resets only `since`, and `totals` at a grand total). A later whole-number section is therefore judged with `digits[c] > 0` from an earlier decimal section, so `whole` is false (line 89) and a wrong total that should be `'bad'` is demoted to `'look'` (line 90: `!whole && best.off <= own + half * …`). Conversely a later decimal section can inherit an earlier section's large scale and pass a total it should flag.

### H9-13 — L — IPv4 header-only packet is misreported as "(cut short)" when the frame is exactly the IP packet
**File:** `src/packets/capread.ts:494` (`v4()`) — checked in code.
The "no payload within its total length" message only fires when `end < b.length` (`if (i + ihl >= end && end < b.length)`). When the capture frame ends exactly at the end of the IP packet — the common case for a header-only packet captured without trailing bytes — the condition fails, execution falls through to `l4()`, and the packet is reported as `(cut short)` (line 312). Same bytes, different verdict depending on whether the capture holds trailing bytes after the frame.

### H9-14 — L — pcapng `nano` flag overstates timestamp resolution for most sub-microsecond values
**File:** `src/packets/capread.ts:176` — checked in code.
`nano: info.k10 !== null ? info.k10 > 6 : info.k2! > 19` — `k2` is the binary-log resolution exponent, so k2 = 20…29 (≈1 µs down to ≈2 ns) and k10 = 7 (100 ns) are all labelled nano. `src/workspaces/packets.ts:71` then prints 9 decimal places for those interfaces. The timestamp math itself is exact bigint; only the resolution label (and the implied precision of the display) is overstated. A 100 ns-resolution capture is presented as nanosecond-precise.

### H9-15 — ML — Compile book state is order-dependent: a book with both a vanished and a changed dataset can end 'broken' and skip rebuilding the changed data
**File:** `src/research/compile.ts:63–68` (`compileUses()`) — checked in code.
The per-book loop is `if (!now) state = state === 'fresh' ? 'broken' : state; else if (now !== fp) state = 'changed';` — 'broken' never overwrites 'changed', but 'changed' always overwrites 'broken'. A book whose first dataset vanished ('broken') and whose second dataset changed ends 'changed'; the reverse order ends 'broken'. The book's final state therefore depends on dataset order, and a book ending 'broken' is excluded from `toRebuild`'s rebuild list, so its changed data is never re-made even though the book itself is still buildable from the surviving datasets.

### H9-16 — ML — Shell: a command whose words all expand to empty skips its redirections
**File:** `src/terminal/sh.ts:376` (`simple()`) — checked in code.
After expansion, `if (!words.length) return 0;` returns before `withRedirs` — unlike the no-words-in-AST case at line 374, which does run `withRedirs`. So `"$empty" > out.txt` (with `empty` unset) creates/truncates nothing, where bash would create/truncate `out.txt`. Any script that relies on `> file` with an empty expansion to truncate a file silently does nothing, and a later read sees stale content.

### H9-17 — L — Shell `${#@}` / `${#*}` returns the joined-args string length, not the argument count
**File:** `src/terminal/sh.ts:524` (`brace()`) — checked in code.
The `${#var}` path is `String((this.get(e.slice(1))).length)` with no special case for `@`/`*`. `get('@')` returns the args joined with spaces (cf. `special()` at line 518), so `${#@}` on three args `a bb ccc` returns 8 (the joined length) instead of 3. `$#` itself is correct (line 516); only the `${#@}`/`${#*}` forms are wrong.

### H9-18 — L — Shell `globRe`'s `anchor` parameter is dead: both branches build the same anchored regex
**File:** `src/terminal/sh.ts:637`, `647` — checked in code.
`return new RegExp(anchor ? `^${r}$` : `^${r}$`, 's')` — both branches are identical, so `anchor = false` has no effect. Callers that pass `false` (lines 536, 543) then slice `^`/`$` off `re.source` to get an unanchored pattern, which happens to work — but the parameter promises something the function does not do, and any future caller passing `false` expecting an unanchored regex will silently get an anchored one. No observable effect found in current callers.

### H9-19 — ML — `database/store.ts` `onSaved` overwrites the cross-window save handler, so only the last registrant hears about saves
**File:** `src/database/store.ts:31` — checked in code.
`onSaved` assigns `channel.onmessage = …`, replacing any previous listener instead of adding one. If two panels (e.g. Database Studio and a project panel) both register, only the second hears cross-window save notifications; the first silently stops refreshing and shows stale data until manually reloaded.

### H9-20 — ML — `story/model.ts` `db()` opens a new IndexedDB connection on every call and never closes one
**File:** `src/story/model.ts:87–93` (`db()`), used by `loadStory()`/`keepStory()` — checked in code.
Every `loadStory()`/`keepStory()` call opens a fresh connection; nothing ever closes one and there is no `onversionchange` handling (contrast `src/research/library.ts`, which closes on version-change). `keepStory()` runs on every story change, so a long editing session accumulates open connections, and a future version upgrade of the `pdfbrick-story` database would be blocked by the held-open connections.

### H9-21 — L — `project/project.ts` `readCells` single-cell branch skips the integer validation the range branch does
**File:** `src/project/project.ts:154–156` — checked in code.
The range branch rejects non-integer bounds (`![R.r, R.r2, R.c, R.c2].every(Number.isInteger)`, line 156) and marks the link broken. The single-cell branch (lines 154–155) checks only `r === r2 && c === c2` and then looks the cell up — a fractional range from damaged stored data (e.g. `r = r2 = 1.5`) silently returns `''` instead of being reported broken, so a live value shows blank with no broken-link indication.

### H9-22 — ML — `database/model.ts` `dropTable` silently does nothing when it is the last table
**File:** `src/database/model.ts:338–339` — checked in code.
`if (b.tables.length < 2) return;` — deleting the only table in a database is a silent no-op: no error, no message, the table stays. It also mutates `b` in place and does not update `b.updated`, so even a successful drop is not recorded as a change for sync/save-dirty purposes.

### H9-23 — ML — `database/model.ts` `runQuery` totals row: a `count` aggregate is never shown in its own column, and is lost entirely if column 0 has its own sum
**File:** `src/database/model.ts:224` (`runQuery()`) — checked in code.
The totals row is built as `q.aggs.find(x => x.field === f.id && x.fn !== 'count')`, so a `count` aggregate is excluded from every column and only surfaces as the row count stuffed into column 0 (`i === 0 ? `${rows.length}``). If column 0 itself has a `sum` aggregate, the `find` matches the sum and the row count is not shown anywhere — the count the user asked for vanishes from the totals row.

### H9-24 — L — `database/model.ts` `typed()` infers the `%` unit only when no number exists yet — order-dependent
**File:** `src/database/model.ts:63–65` (`typed()`) — checked in code.
`a.unit !== '%' || t.rows.every(r => typeof r.v[f.id] !== 'number')` — a `%` unit is adopted only if no existing row holds a number in that field. Typing `50%` first sets the field's unit to `%`; typing a plain number first means a later `50%` never sets it, and the value is stored/formatted without the unit. Same field, same values, different unit depending on entry order.

### H9-25 — ML — In-document search misses words split by a plain hyphen at a line break, though the folder index finds them
**File:** `src/search/search.ts:90–102` — checked in code.
The fallback pass that re-searches pages in joined text only runs on pages containing the U+FFFE split marker (`if (!raw.includes(SPLIT)) continue;`, line 96) — and `joinedWithMap` only removes that marker, never a literal hyphen + newline. A word split as `exam-` / `ple` (a real hyphen character at the line end) is therefore missed by the renderer's own search and by the fallback, while the folder index (which uses `joinSplitWords`, handling both forms — `src/search/split-words.ts`, `src/search/folders.ts:123`) contains the joined word. Same document, same word: findable from Your files, unfindable inside the document.

### H9-26 — ML — `myers`' bail-out cap still lets the trace grow to ~100 MB before bailing
**File:** `src/inspect/diff.ts:19`, `28`, `30` (`myers()`) — checked in code.
The `d > MOST_STEPS` (5000) bail-out returns whole-document add/del, but `trace.push(v.slice(max - d, max + d + 2))` runs on every step before the check, so by the time it bails the trace holds Σ(2d+2) for d = 0…5000 ≈ 25M `Int32` entries ≈ 100 MB. The cap exists to avoid "hundreds of MB" (comment at line 27) but still allows ~100 MB transient on two long, very different documents (the `diffWords` 40,000-word cap does not prevent this: two 20,000-word documents with little in common reach d = 5000 quickly).

### H9-27 — L — Twin-match number normalisation conflates `1.5` with `15` (and `2.5` with `25`)
**File:** `src/inspect/twin-match.ts:13` (`numbers()`) — checked in code.
Numbers are normalised by stripping every `.`/`,`/`٫`/`٬` separator (`n.replace(/[.,\u066b\u066c]/g, '')`), so `1.5` → `15` and `1,000` → `1000`. That is right for thousands separators but wrong for decimal separators: a paragraph containing `1.5 kg` and one containing `15 kg` count as sharing a number, inflating their similarity score and potentially pairing the wrong paragraphs in a translation/original side-by-side.

### H9-28 — L — `pickCells` silently links only the first cell when "the value" is chosen for a range
**File:** `src/project/pick-cells.ts:39` — checked in code.
When charts are offered and the user picks "The value (one cell)" for a typed range such as `A1:C6`, the ref is built with `range: { r, c, r2: r, c2: c }` — only the top-left cell, the rest of the typed range discarded without warning. The form label says "one cell", but nothing tells the user their range was collapsed; a user who typed a range expecting its first cell to be the value gets exactly that by luck, and a user who expected the range to be honoured gets a silent truncation.

### H9-29 — ML — A PDF over 150 MB added as a Research source has its file silently not kept, with no flag on the source
**File:** `src/research/add.ts:10` (`MAX_KEEP`), `42` — checked in code.
`if (f.bytes.length <= MAX_KEEP) await keepFile(...)` — a source added from a PDF larger than 150 MB is recorded with `fid`/`file`/`pageCount` exactly like a kept one, but its bytes are never stored and nothing on the source records that. The source looks normal in Research; opening its PDF later fails (file not kept, desktop path not necessarily known) with no indication that the add step dropped it.

### H9-30 — ML — A finding whose only evidence contradicts it is shown as "needs a source", not contradicted
**File:** `src/research/library.ts:134–138` (`stateOf()`) — checked in code.
`stateOf` returns `'disagree'` only when there is at least one `against` item **and** at least one supporting item. A finding with evidence that is entirely `against` (every source says otherwise) falls through to `'needs'` — the screen presents it as a finding with no evidence at all, hiding that it is actively contradicted by its sources.

### H9-31 — L — `shortName` never returns the "Untitled" its own comment promises
**File:** `src/research/library.ts:139–142` (`shortName()`) — checked in code.
The comment says `"Untitled" when nothing else is known`, but the code returns `` `${first || title-words}${year}` `` — with no author and no title that is `''` (or just `' 2022'`). An authorless, titleless source renders as a blank chip in lists instead of "Untitled".

### H9-32 — L — BibTeX import overwrites a thesis's real `number` field with the degree text
**File:** `src/research/bibtex.ts:138` (`readBib()`) — checked in code.
`if (e.type === 'phdthesis') r.number = 'PhD thesis'` unconditionally replaces any `number` the entry had (e.g. a technical-report number `TR-2021-07`). The degree is already encoded by the entry type; the original number is lost on import and can never round-trip back out.

### H9-33 — L — BibTeX import drops a book's `series`
**File:** `src/research/bibtex.ts:127` (`readBib()`) — checked in code.
`const container = u('journal') || u('journaltitle') || u('booktitle') || u('series'); if (container && kind !== 'book') r.container = container;` — for a book, `series` is read as the container candidate and then discarded because `kind === 'book'`. A book's series (e.g. "Lecture Notes in Computer Science") is lost on import; there is no other field it is stored in.

### H9-34 — L — `writeBib` writes the month as a braced literal `{jan}`, not the BibTeX month macro
**File:** `src/research/bibtex.ts:166`, `174` (`writeBib()`) — checked in code.
`add('month', MONTHS[…])` followed by the `` `  ${k} = {${v}}` `` join emits `month = {jan}`. In BibTeX `{jan}` is the literal three-letter string "jan", not the `jan` macro — external tools (BibTeX, biber, Zotero on re-import) read it as the text "jan" rather than January. PDFBrick's own reader happens to recover it via the `MONTHS.indexOf` fallback, so the round-trip inside PDFBrick works and the defect only shows on export.

### H9-35 — L — BibTeX `bibNames` drops name suffixes (`Jr`, `III`)
**File:** `src/research/bibtex.ts:112` (`bibNames()`) — checked in code.
For a comma-form name the parts are `.slice(0, 2)` — `Smith, John, Jr` becomes `Smith, John`. The suffix is silently dropped on import, so the reference's author line loses it and citations render without it.

### H9-36 — L — `namesFrom` never recognises author names with lowercase particles (`van der Berg`, `de la Cruz`)
**File:** `src/research/meta.ts:23–27` (`namesFrom()`) — checked in code.
The name filter requires every word group to start with an uppercase letter (`/^(\p{Lu}[\p{L}'’.-]*\.?\s+){1,3}\p{Lu}[\p{L}'’-]+$/u`). `Jan van der Berg` and `Mary de la Cruz` fail it (lowercase `van`/`de`), so a first-page author line made only of such names yields no author at all — even though `flipName` (`src/research/ref.ts`) explicitly handles those particles, showing they are expected input.

### H9-37 — L — Print flattening drops annotations whose appearance has states but no `/AS` entry, instead of using a default state
**File:** `src/print/annots.ts:41` (`flattenPage()`) — checked in code.
When the appearance `N` is a sub-dictionary (a ticked/unticked box etc.), the code takes `n = n.lookup(as)` where `as` is `/AS`; if `/AS` is absent or not a name, `n` becomes `undefined` and the annotation hits `if (!(n instanceof PDFStream)) continue;` — it is skipped for drawing **and** not added to `keep`, so it is removed from the print copy entirely. A checkbox with appearance states but no current-state entry vanishes from the printout instead of printing in a default (e.g. off) state.

### H9-38 — ML — Print doctor `examine()` throws on a stale sheet page index instead of reporting it
**File:** `src/print/doctor.ts:167`, `180` (`examine()`) — checked in code. (Adjacent to H10-32, which is the same stale-index root cause in `buildPrintPdf` — this is a second crash site in a different function.)
`printed.set(c.i, Math.max(printed.get(c.i) ?? 0, c.w / sizes[c.i].w))` and the `wrong`-orientation check both index `sizes[c.i]` with no guard. If a sheet still references a page index that no longer exists (pages removed after the sheet was built), `sizes[c.i]` is `undefined` and `examine()` throws a `TypeError` out of the print doctor — the whole pre-print check fails instead of flagging the stale sheet. The `all[i]` guard at line 171 (`if (!p) continue;`) shows the function already expects out-of-range indices elsewhere.

### H9-39 — L — Print preset name check against built-ins is language-dependent, so a built-in name can be duplicated in another language
**File:** `src/print/presets.ts:28` (`savePreset()`) — checked in code.
`BUILT_IN.some(b => b.name === clean)` compares against the built-in names as translated **in the current language** (the names are `t(…)` getters). A user working in French can save a preset named "Draft: two-sided, grayscale" (the English built-in name), and switching the UI to English then shows two same-named presets — the built-in and the user's — with no way to tell them apart in the list.

## Checked and dropped (not findings)

- **IPv6 jumbogram detection (`src/packets/capread.ts:512–517`)** — first suspected dead because of the `end = Math.min(end, j + plen)` clamp; on re-read the clamp is at line 517, *after* the `plen === 0` branch returns, so `j + 8 <= end` can hold and the detection works. Not a bug.
- **MPLS box names (`src/packets/boxes.ts`)** — first suspected the second label was dropped by the `\/ ` regex; `capread.ts:372` joins labels with `' / '`, so the regex matches and `boxName` returns e.g. `MPLS 16001/524289`. Not a bug.
- **Story video zero-second scenes (`src/story/video.ts`)** — first suspected a divide-by-zero in the zoom (`local / seconds`); `cleanStory` clamps `seconds` to `[1, 30]` (`src/story/model.ts:63`), so it cannot happen for cleaned stories. Not a bug.
- **`globRe` anchor (H9-18 above)** was kept as an L despite no observable effect in current callers, because the dead parameter misleads future callers.

## Files read (in scope)

Fully read: `src/core/controller.ts`, `src/app/state.ts`, `src/app/actions.ts`, `src/library/files.ts`, `src/library/vault.ts`, `src/library/sort.ts`, `src/search/search.ts`, `src/search/omni.ts`, `src/search/folders.ts`, `src/search/extract.ts`, `src/search/split-words.ts`, `src/database/store.ts`, `src/database/model.ts`, `src/database/sqlite.ts`, `src/database/panels.ts` (skimmed), `src/notes/store.ts`, `src/notes/draft.ts`, `src/project/live-text.ts`, `src/project/project.ts`, `src/project/manifest.ts`, `src/project/pick-cells.ts`, `src/reader/library.ts`, `src/reader/store.ts`, `src/reader/study.ts`, `src/reader/board.ts`, `src/reader/shelf.ts`, `src/reader/aids.ts` (skimmed), `src/print/build.ts`, `src/print/doctor.ts`, `src/print/annots.ts`, `src/print/ink.ts`, `src/print/presets.ts`, `src/print/native.ts`, `src/story/model.ts`, `src/story/book.ts`, `src/story/render.ts`, `src/story/video.ts`, `src/story/html.ts`, `src/inspect/consistency.ts`, `src/inspect/diff.ts`, `src/inspect/across.ts`, `src/inspect/twin-match.ts`, `src/terminal/sh.ts`, `src/terminal/parse.ts`, `src/packets/capread.ts`, `src/packets/boxes.ts`, `src/scan/detect.ts`, `src/research/compile.ts`, `src/research/check-cites.ts`, `src/research/library.ts`, `src/research/bibtex.ts`, `src/research/ref.ts`, `src/research/meta.ts`, `src/research/add.ts`, `src/research/cite-field.ts`, plus greps over `src/notes/notebook.ts`, `src/notes/interop.ts`, `src/reader/links.ts`, `src/story/editor.ts`, `src/research/formats.ts`, `src/research/styles.ts`, `src/research/write-cite.ts`, `src/research/analyze.ts`, `src/terminal/builtins.ts`, `src/terminal/vfs.ts`, `src/terminal/awk.ts`, `src/terminal/more.ts`, `src/terminal/check.ts`, `src/terminal/appcmds.ts`, `src/terminal/toolcmds.ts`, `src/terminal/unattended.ts`, `src/terminal/mounts.ts`, `src/packets/mobile.ts`, `src/packets/dfilter.ts`, `src/packets/netmap.ts`, `src/packets/core5g.ts`, `src/code/editor.ts`, `src/apps/builder.ts`, `src/apps/from-sheet.ts`, `src/apps/templates.ts`. A few of the last group were only grep-skimmed for logic patterns, not read end to end; nothing further was found there worth a finding.
