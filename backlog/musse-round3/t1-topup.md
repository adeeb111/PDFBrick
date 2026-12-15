# PDFBrick 1.1 round-3 — Hunter T1: top-up

- **Branch / HEAD:** dev-1.1 @ `26b671a` (`26b671a4e6aef31578a428f130ca049a0b50cbf1`, verified with `git rev-parse HEAD` before starting)
- **Scope:** what the first hunter sets missed — cross-feature interactions (Ask + redaction, Ask + bricks/flows, MCP + file handling, redaction + Office round-trip, i18n + Ask, phone + Ask, website claims vs newest code) and thin-coverage areas (`src/library/*`, `src/database/*`, `src/search/*`, `src/notes/*`, `src/project/*`, `src/reader/*`, `src/print/*`, `src/story/*`, `src/terminal/*`, `src/packets/*`, `src/inspect/*`, `src/scan/*`, `src/research/*`, `src/code/*`, `src/apps/*`, `src/capture/*`, `src/draw/*`).
- **Method:** read-only code reading in `~/workspace/pdfbrick-review/repo`. No live runs (no `node_modules`, no Windows box); every finding is labelled "checked in code" or "guessing" as required.
- **Dedupe:** checked against all prior rounds (reports `PDFBrick-0.6.0` through `PDFBrick-1.1-round2` + workflow-studio review; tables `hunters1/`–`hunters7/` + `workflow-studio/`; 2,483 findings on record) and against the round-3 tables in `hunters8/` (h1–h8 + `gate-round3.md`, and **h9-logic-sweep.md, which landed after this hunt started** and was read in full before writing). One candidate found during hunting — the folder-index OCR rescue replacing all text (`src/search/folders.ts:179`) — is **not** filed here: it is H9-4, filed by the logic sweep first.
- **Count: 22 new distinct — 0 C, 0 H, 5 ML, 17 L.**

## Findings

### T1-1 — ML — Descending sort in Database Studio also reverses the kind order, so text sorts before numbers
**File:** `src/database/model.ts:201` (`visible()`) — checked in code.
The comparator builds `c = rank(x) - rank(y) || (value compare)` where `rank` is empty 0, number 1, word 2 (comment: "empty ones, numbers by size, then words"), then returns `s.desc ? -c : c`. Negating the whole comparison inverts the kind rank too: descending puts words (Z–A) first, then numbers (high–low), then blanks last. A descending sort should reverse the order *within* each kind, not flip which kind comes first. Same defect class as H3-2 (Sheets `compareCells`), different subsystem — the fix point and the user-facing surface (Database Studio views, and `runQuery` via `visible`) are separate.

### T1-2 — ML — Folder search (and Ask) cannot find words that live only in a docx header/footer/footnote, pptx speaker notes, or xlsx comments
**File:** `src/search/extract.ts:50-52` (docx), `:55` (pptx), `:67` (xlsx) — checked in code.
`textUnits` unzips only a fixed part list per format: docx reads `word/document.xml` only — never `word/header*.xml`, `word/footer*.xml`, `word/footnotes.xml`, `word/endnotes.xml` or `word/comments*.xml`; pptx reads only slide XMLs + `presentation.xml` — never `ppt/notesSlides/notesSlide*.xml`; xlsx reads shared strings + worksheets only — never `xl/comments*.xml`. The parts are not even unzipped, so words living only there are absent from the folder index (`src/search/folders.ts:174`) and from Ask's "Your files" classification (`src/agent/chat.ts:237-240`, which calls the same `textUnits`), and from file comparison (`src/workspaces/compare-files.ts:41`). A contract whose key term is only in the header, or a deck whose detail is only in the speaker notes, is unfindable. Not on record: hunters5 ML10 is about the loss scan, a different feature.

### T1-3 — ML — `mpls.label` matches traffic-class and TTL numbers, not just labels
**File:** `src/packets/dfilter.ts:62` (`fieldsOf`) — checked in code.
`else if ((m = /^MPLS (.+)/.exec(part))) { ... for (const l of m[1].match(/\b\d+\b/g) ?? []) add(f, 'mpls.label', Number(l)); }` runs the number regex over the whole MPLS remainder. Per `src/packets/capread.ts:367-372` the line format is `MPLS 100 tc0 ttl64` (plus ` (name)` for reserved labels, labels joined with ` / `), so the tc and ttl values are added as labels. `mpls.label == 64` matches a packet whose label is 100 but whose TTL is 64, and `mpls.label == 0` matches nearly every MPLS packet (tc is usually 0). Every other field in `fieldsOf` parses its numbers positionally (e.g. IPv4 ttl/dscp/len at lines 63-66); MPLS is the one that sweeps them all in.

### T1-4 — ML — Opening another file while the code editor has unsaved changes discards them silently; closing the window does not warn either
**File:** `src/code/editor.ts:23` (`openCode`), `src/app/layers.ts:14` (`LAYERS`), `src/app/shell.ts:261,269,304` — checked in code.
`openCode` starts with `document.querySelector('.codeview')?.remove()` — no dirty check, although the editor's own Close/Escape path does ask (`close()`). The removal is reachable while editing: `.codeview` is **not** in `LAYERS` (`.sheetapp, .noteapp, .storyapp, .scanapp, .studio, .webstudio, .redact, .present, .dialog-wrap`), so `topLayer()` returns null while the code view is open and the global window keydown handler in `shell.ts:261` does not bail — Ctrl+O (`shell.ts:269`) runs `openFiles()` straight through the editor, and any file opened that way (also via deep link, `src/app/deeplink.ts:77-86`) replaces the editor and its unsaved text with no prompt and no draft (code files have no draft mechanism, unlike Notes). The same gap covers window close: `unsaved()` (`shell.ts:304`) covers only `controller` documents and drawings, and the code editor never registers in `unsavedElsewhere` (`src/app/state.ts:77`), so `beforeunload` does not fire for a dirty code file. Two loss paths, one root cause: the code editor sits outside both the layer system and the unsaved-tracking system every other editor uses.

### T1-5 — ML — Opening a SQLite file with a full-text index imports the index's `_content` shadow table as a real table
**File:** `src/database/sqlite.ts:210` (`fromSqlite`) — checked in code.
The shadow-table filter is `n.startsWith(`${v}_`) && /_(data|idx|docsize|config|segments|segdir|stat|node|parent|rowid)$/.test(n)` — it omits `content`. FTS3/FTS4 shadow tables are `<name>_content`, `<name>_segments`, `<name>_segdir`, `<name>_stat`; FTS5 adds `<name>_data`, `<name>_idx`, `<name>_content`, `<name>_docsize`, `<name>_config`. Every one is filtered except `_content`, so a database with an FTS index gains a spurious visible table (e.g. `docs_content`) holding a duplicate copy of the indexed text, with the FTS table itself also imported as a plain table (intended — see the `foreign()` comment, "a virtual table whose own code is not here cannot be read; the others can"). A user can read — and, on save, write back — the shadow copy thinking it is real data.

### T1-6 — L — The "Only the first 1,000 pages are in the index" note is itself a searchable unit
**File:** `src/search/folders.ts:127` (`pdfUnits`) — checked in code.
For a PDF over 1,000 pages the note is pushed as a `Unit` (`{ where: 'Note', text: 'Only the first 1,000 of N pages are in the index.' }`) into the same `units` array that is indexed, so searching "1,000" or "index" matches every long PDF in the folder, and the note text is English-only regardless of locale (hardcoded string, not `t()`). The note is meant for the user reading the index entry, not for the index itself.

### T1-7 — L — A long note on a collected passage overflows its Research Board card
**File:** `src/reader/board.ts:97-99` (`toBoard`) — checked in code.
The card height is `24 + lines.length * 13 + (c.note ? 14 : 0)` — one line's worth (14 px) for the note — but the note (up to 300 chars, set at `board.ts:73`) is appended unwrapped to the source line (`— p. N · note`) after `wrapLines` has already wrapped only the passage text (max 7 lines of ~42 chars). A 300-character note is one ~300-character line in a 250-wide box at font size 9; the comment on `wrapLines` itself says "Draw boxes break lines where they are told to", and nothing tells this one to break.

### T1-8 — L — A malformed line in a Wireshark colorfilters file is silently dropped and never listed as skipped
**File:** `src/packets/dfilter.ts:250-251` (`readColourRules`) — checked in code.
`if (!m) continue;` — a line that does not match the `@name@filter@[r,g,b][r,g,b]` shape is skipped without ever reaching the `skipped` list. Off-rules (line 253) and over-cap rules (line 255) *are* pushed to `skipped`, so the list exists precisely to tell the user what was lost — malformed lines bypass it, and the user cannot tell a rule was lost (e.g. a hand-edited file with a missing bracket, or a rule whose filter contains an unescaped `@`).

### T1-9 — L — A hostname whose first label is a protocol name is misclassified as a display filter
**File:** `src/packets/dfilter.ts:238` (`looksLikeFilter`), called from `src/workspaces/packets.ts:159` — checked in code.
`for (const m of q.matchAll(/(?:^|[\s(])([a-z][\w-]*)\.[a-z_]/gi)) if (PROTOS.has(m[1].toLowerCase())) return true;` — `dns.google` and `tcp.example.com` match because `dns`/`tcp` are in `PROTOS`, so they are treated as filters and `compileFilter` then errors "not a field PDFBrick reads". The comment directly above (`dfilter.ts:233-234`) promises the opposite: "a host name shown in the list (smf.example.net) are words to look for" — that example works only because `smf` is not a protocol name.

### T1-10 — L — An IPv6 address with `::` twice is silently normalised instead of rejected
**File:** `src/packets/dfilter.ts:116-120` (`v6`) — checked in code.
`const [a, b] = t.split('::')` destructures only the first two parts, so `1::2::3` becomes head `['1']`, tail `['2']` and the `3` is dropped, expanding to `1:0:0:0:0:0:0:2` — i.e. treated as `1::2`. `v6n` then validates the result as a well-formed 8-group address, so the malformed input passes every later check: a filter for `1::2::3` matches packets to `1::2` instead of erroring.

### T1-11 — L — A protocol compared to a number compiles but can never match anything
**File:** `src/packets/dfilter.ts:167-170` (`compare`) with `valuesOf` (`:164-166`) — checked in code.
For `tcp != 80` (or `tcp == 80`): `compare` builds `f => f.has(field) && !valuesOf(...).some(one)` for `!=`. `valuesOf` returns `f.get('tcp') ?? []` for a non-contains operator — and `fieldsOf` never sets a `tcp` field (protocols live in `_protos`, used only by the bare-protocol branch of `prim()`). `f.has('tcp')` is false for every packet, so the test is false for every packet, silently. An unknown field gets the "not a field PDFBrick reads" error from `compileFilter`; a known protocol in a comparison silently matches nothing instead.

### T1-12 — L — Pages and sections past the notebook caps are dropped silently on import
**File:** `src/notes/store.ts:87,92` (`cleanNotebook`) — checked in code.
Sections past 500 are sliced (`r.sections.slice(0, LIMITS.sections)`) and pages past 5,000 are skipped (`if (... pages >= LIMITS.pages) continue`) with no count and no note. The import path *does* report loss elsewhere: `unpackNotebook` (`store.ts:129-157`) counts missing attached files in `missing`. A notebook imported over the caps loses whole pages (or sections) with no indication anything was left out.

### T1-13 — L — The photo-book default paper is Letter only for `en-US`; Canadian users get A4
**File:** `src/story/model.ts:42` (`newStory`) — checked in code.
`paper: typeof navigator !== 'undefined' && navigator.language === 'en-US' ? 'letter' : 'a4'` — Canada (`en-CA`, also a Letter country, as are Mexico and others) gets A4 as the photo-book default. The check keys on one locale string instead of the set of Letter-using locales.

### T1-14 — L — PFCP messages with more than 200 IEs lose the rest silently
**File:** `src/packets/core5g.ts:46` (`pfcpLine`) — checked in code.
`for (let k = 0; k < 200 && i + 4 <= end; k++)` caps the IE loop, and after the loop there is no "more IEs not read" note — unlike the same function, which *does* note a damaged IE and a cut-short message. A large PFCP session message (many PDRs/FARs/QERs) is shown as if its first 200 IEs were all of it.

### T1-15 — L — NGAP/S1AP messages with more than 64 IEs lose the rest silently
**File:** `src/packets/mobile.ts:82` (`eachIe`) — checked in code.
`for (let k = 0; k < Math.min(n, 64); k++)` caps the IE loop with no note when `n > 64`. The `cutIes` mechanism on `RanMsg` exists for IEs cut short by the capture but is not used for the cap, so a message with 65+ IEs shows fewer items than the PDU carries, with nothing saying so.

### T1-16 — L — A truncated EMM Attach Request shows a phantom "NAS empty" inner message instead of "(cut short)"
**File:** `src/packets/mobile.ts:345` (`emm`, mt `0x41`), `:351` (mt `0x42`) — checked in code.
In the `0x41` branch, `let i = 4 + ln; i += 1 + b[i];` — when the identity length runs past the end of the message, `b[i]` is `undefined`, so `i` becomes `NaN`, `u16(b, i)` yields 0, and `nasEps` of the resulting empty slice is pushed as an inner message, rendering as "NAS empty" with no `cut` flag (NaN arithmetic never throws, so the `catch { d.cut = true; }` never runs). The `0x42` branch has the same shape via `const i = 4 + b[4] + 1`. The 5GMM `0x41` branch does not have this hole (`optIes` guards out-of-range starts).

### T1-17 — L — A GTPv2-C F-TEID with only an IPv6 address shows no address at all
**File:** `src/packets/mobile.ts:434` (`gtpIes`) — checked in code.
`else if (t === 87 && v.length >= 5 && depth === 0) { ... if (v[0] & 0x80 && v.length >= 9) s += ` ${v[5]}.${v[6]}.${v[7]}.${v[8]}`; ... }` — only the IPv4 flag (`0x80`) is handled. The IPv6 flag (`0x40`, address in `v[5..20]` per TS 29.274) is never checked, so an F-TEID carrying only an IPv6 address is shown as just "interface TEID 0x…" with no address, while the IPv4 case shows it.

### T1-18 — L — The Query panel's row count includes the totals row, so it reads one too many
**File:** `src/database/panels.ts:58` (`queryPanel`), with `src/database/model.ts:224` (`runQuery`) — checked in code.
`runQuery` appends a totals row to `res.rows` when there is no grouping. The panel counts `res.rows.length` as the row count, so 5 records show as "6 rows". With exactly 300 data rows it also shows "the first 300 shown" even though all 300 data rows are shown — the 301st row is the totals row, cut off by the `slice(0, 300)`. Distinct from H9-23, which is about a `count` aggregate vanishing from the totals row itself; this is the panel's count text.

### T1-19 — L — Preflight's form/pattern dedup ignores the inherited colour, so a form drawn twice in different colours is analysed once
**File:** `src/inspect/preflight.ts:175-177` (form `seenKey`), `:97` (pattern key) — checked in code.
The form dedup key is `${key}|${page}|${matrix}|${lw}|${tr}|${font}` — matrix, line width, text mode and font, but not the inherited fill/line colour or colour space (`g.fill`/`g.line`), which a form's content can rely on via `sc`/`scn` without setting a colour first. A form drawn twice on the same page at the same matrix under different inherited colour spaces is followed once, so a CMYK (or spot) use on the second draw is missed. The pattern key is narrower still — ref + page only — so an uncoloured tiling pattern painted in two colours on one page is likewise analysed once.

### T1-20 — L — A subgraph's own `direction` line is ignored; the whole graph uses the header direction
**File:** `src/draw/mermaid.ts:71` — checked in code.
`if (/^(subgraph|end$|direction\s|classDef\s|class\s|style\s|linkStyle\s|click\s)/i.test(line)) continue;` skips every `direction` line, including `direction LR` inside a subgraph. The header direction is the only one parsed (`mermaid.ts:41,47`) and the only one the layout uses (`:140,153`). Mermaid supports per-subgraph direction, so a `subgraph` with `direction LR` inside a `graph TD` silently lays out top-down.

### T1-21 — L — Picking a Recent file that was deleted on disk silently does nothing
**File:** `src/search/omni.ts:19` — checked in code.
`run: async () => { const f = await N.readPaths([r.path]); if (f.length) await A.openFiles(f); }` — when the file is gone, `readPaths` returns `[]` and the handler returns without a toast, without removing or marking the stale Recent entry. The user clicks and nothing happens, with no indication why.

### T1-22 — L — Year-first locales fall through to day-first date parsing
**File:** `src/database/model.ts:44-46` (`localOrder`) — checked in code.
`local = p.indexOf('month') < p.indexOf('day') && p.indexOf('year') > p.indexOf('day') ? 'mdy' : 'dmy';` — the test requires `year > day`, which can never hold for a year-first locale (zh, ja, ko, hu, …), so every such locale collapses to `'dmy'`. An ambiguous slashed date like `03/04/2026` is then read day-first (3 April), but month/day pairs in those locales are conventionally month-first (March 4). The binary `mdy`/`dmy` choice has no year-first branch at all.

## Dupe resolutions

### H1-31 — DISTINCT, keep in H1's count (do not add a T1 row)
Round-1 report M5 (`PDFBrick-1.1-bug-hunt.md`, i18n-fonts section) is about the **privacy page's** false "no network calls" facts. H1-31 names different locations — the how-to page's self-contradictory paragraph at `site/how-to-use.html:91`, plus `src/agent/packs.ts` DEV_NOTES/DEV_SYSTEM where Ask's knowledge repeats the claim so Ask can answer it back — and a new mechanism (Ask repeating the false claim from its own packs). Different location + new Ask-repetition mechanism: distinct.

### H3-12 — DISTINCT, keep in H3's count (do not add a T1 row)
The hunters6 note (`hunters6/sheets-excel.md:256`, `rowH` "cannot change in the app") was about the merge `unchanged` guard. H3-12 is the fresh-write drop: `writeXlsx` (`src/office/sheet-io.ts:770`) never emits `ht`/`customHeight`, so Save As new / project-kept workbooks lose custom row heights. Different mechanism and save path: distinct.

### H6-7 — DUPE, recommend dropping from H6's count (8 → 7)
Same bug already on record in round-2 H5's status note ("Installer signing assertion: still unverified in CI") for the index/get/geo/release-notes instances; HOW-TO-USE.md is a 5th instance of the same assertion, fixed by the same single fix (add a signing step to `windows.yml`, which still has zero `sign` hits). No new mechanism: dupe.

## Checked and dropped (not findings)

- **`src/reader/study.ts` `printCards`** — verified correct: a part sheet's backs are not padded to 10, but the blank is placed in the mirror slot, so after long-edge flip every back still lands behind its own front; a part chunk is always the last chunk. Not a bug.
- **`src/packets/dfilter.ts` `matcher` numeric `!=`** — the cmp map's `'!=': (a) => a === n` looks inverted, but `compare()` negates the result for `!=`/`ne`, so the net behaviour is correct. Not a bug.
- **`src/terminal/sh.ts` redirect ordering** — `2>&1` before/after `> file` follows bash. Not a bug.
- **`src/terminal/sh.ts` `globRe` anchor param** — both branches return `^...$`, but the `anchor=false` callers strip `^`/`$` via `re.source.slice(1, -1)`, so behaviour is correct in current callers. (H9-18 files the dead parameter itself as an L; no separate T1 row.)
- **`src/reader/study.ts` `schedule()` ease growth** — classic SM-2 has no upper ease cap; interval growth on repeated "Easy" is standard spaced-repetition behaviour. Not a bug.
- **`src/search/search.ts` regex 4 s cap** — binds only between pages, and the regex is user-typed (user-inflicted). Not filed.
- **Ask + redaction staleness** — covered, no finding: Ask answers from the folder index (`src/agent/chat-ui.ts:34` uses `indexed()`), the index re-reads on modified+size change, and `chat-ui.ts:180` warns when a cited file changed since the answer. H1-15 covers the open-file caps.
- **`src/notes/draft.ts`** — read end to end; the draft restore path (newer-wins, words-only fallback, ink/files cleaned through `cleanNotebook`) is sound. No finding.
- **`src/packets/boxes.ts`, `src/packets/netmap.ts`, `src/packets/capture.ts`** — read end to end; box-width accounting, layout and capture plumbing check out (the `wallClock` DST handling is correct: the offset is taken from the result date, not the start). No finding.
- **`src/project/manifest.ts` `partCrcs`** — zip entry names are decoded as UTF-8, but project part names are ASCII internal names, so a non-UTF-8 (cp437) filename cannot occur in practice. Dropped as too contrived.
- **`src/draw/mermaid.ts` CJK box widths** — the `longest * 6.6 + 26` estimate under-measures CJK labels, but the Draw box font metrics cannot be verified from code reading alone on this machine. Dropped as unverifiable here.
- **`src/notes/store.ts` `packNotebook`** — no total size cap on the exported zip (2000 files × 256 MB each in theory); the per-file caps bind in practice and the total is bounded by what the notebook holds. Dropped as theoretical.

## Files read (in scope)

Fully read: `src/database/model.ts`, `src/database/sqlite.ts`, `src/database/panels.ts`, `src/search/folders.ts`, `src/search/extract.ts`, `src/search/omni.ts`, `src/search/search.ts`, `src/notes/store.ts`, `src/notes/draft.ts`, `src/reader/board.ts`, `src/reader/study.ts`, `src/project/project.ts`, `src/project/manifest.ts`, `src/story/model.ts`, `src/print/doctor.ts`, `src/terminal/sh.ts`, `src/packets/dfilter.ts`, `src/packets/capread.ts` (partially, to validate dfilter regexes against line formats), `src/packets/core5g.ts`, `src/packets/mobile.ts`, `src/packets/boxes.ts`, `src/packets/netmap.ts`, `src/packets/capture.ts`, `src/inspect/preflight.ts`, `src/draw/mermaid.ts`, `src/draw/netkit.ts`, `src/code/editor.ts`, `src/apps/builder.ts`, `src/research/check-cites.ts`, `src/scan/detect.ts`, `src/library/files.ts`, `src/app/layers.ts`, `src/app/shell.ts` (keydown/unsaved sections). Round-3 tables h1–h9 + `gate-round3.md` read in full for dedupe.
