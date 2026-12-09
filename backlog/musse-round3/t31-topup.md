# T31 top-up — PDFBrick 1.1 round-3 bug hunt

Hunter T31. Read-only; nothing pushed, fixed, or filed. Repo `~/workspace/pdfbrick-review/repo`, detached at dev-1.1 @ `26b671a4e6aef31578a428f130ca049a0b50cbf1` (verified with `git rev-parse HEAD` before starting). No live runs (no node_modules in the clone, no Windows box); node verification below runs the exact function logic copied from the source, and spec behaviour is grounded by web search where stated. Read-only; nothing pushed, fixed, or filed.

**Result: 7 new findings — 0 C, 0 H, 0 M, 7 ML, 0 L.**

Re-read all 40 landed round-3 tables in full (h1–h9, t1–t30, gate-round3.md) plus the prior-round exclusion set, and re-read in full `src/tools/convert/office-to-pdf.ts`, `src-tauri/src/office.rs`, `src/secure/clean.ts`, `src/tools/convert/pdfa.ts`, `src/bricks/workbook.ts`, and the `secureClean` / `copyPages` / `embedPages` / `makePdfa` call sites. The seven findings are all in one vein the task named explicitly — `pdfaProblems`/`makePdfa` coverage — worked systematically this sweep against veraPDF's published PDF/A-2/3 validation rules (ISO 19005-2:2011), rule by rule, so that every bar below carries its clause citation and its boundary against T15-5/T16-6/T29-3/T30-2/T30-3 is stated, not assumed.

## Findings

### T31-1 — [ML] `pdfaProblems` misses the PDF/A-2b named-action bar — a `/Named` action for anything but page-turning gets a clean "PDFA" name and claim — CHECKED IN CODE + GROUNDED

**File:** `src/tools/convert/pdfa.ts:31-57` (`pdfaProblems`), `:53` (the only action check), `makePdfa` `:71-100`, `run` `:59-68`

**Mechanism:** `pdfaProblems` checks exactly three things: encryption (`:33`), unembedded fonts (`:34-52`), and JavaScript (`:53` — `o.get(S) === '/JavaScript' || o.get(JS)`). It never looks at a `/Named` action's `/N` value. veraPDF rule 6.5.1-2 (ISO 19005-2 §6.5.1): "*Named actions other than NextPage, PrevPage, FirstPage, and LastPage shall not be permitted*" (test: `N == "NextPage" || N == "PrevPage" || N == "FirstPage" || N == "LastPage"`). A link or button whose action is `<< /S /Named /N /Print >>`, `/N /GoToPage`, `/N /Find`, or any other named action therefore sails through with no "Needs attention" row, and `run` names the download `<name>-PDFA.pdf` with the report "The copy is saved." — while veraPDF fails it. A Print button using a Named action is an ordinary interactive-PDF shape, not an exotic one.

**Distinct from:** T30-3 (forbidden action *types* — Launch, ResetForm, ImportData, Hide, Rendition, GoTo3DView, Sound/Movie, SetOCGState, Trans — and any `/AA`). `/S /Named` is an *allowed* action type (rule 6.5.1-1's allowlist is GoTo, GoToR, GoToE, Thread, URI, Named, SubmitForm), so a fix written against T30-3 as filed — check `/S` against the prohibited list — would not flag a `/Named /Print` at all: the bar lives in the `/N` value, not the `/S` type, and needs a second, separate check. Same severity (ML) and same family: a missing "Needs attention" row on a file the tool names as PDF/A.

### T31-2 — [ML] `pdfaProblems` misses the PDF/A-2b appearance-dictionary *shape* bars — an `/AP` with rollover/down entries, a button whose `/N` is a stream, or a non-button whose `/N` is a subdictionary all pass as clean — CHECKED IN CODE + GROUNDED

**File:** `src/tools/convert/pdfa.ts:31-57` (`pdfaProblems`), `makePdfa` `:71-100`

**Mechanism:** `pdfaProblems` never looks at any annotation's `/AP` key at all. veraPDF rules 6.3.3-2/3/4 (ISO 19005-2 §6.3.3) govern what is *inside* an appearance dictionary, and all three are missed:

- **6.3.3-2:** "*For all annotation dictionaries containing an AP key, the appearance dictionary that it defines as its value shall contain only the N key*" (test: `AP == null || AP == "N"`). An annotation whose `/AP` carries `/R` (rollover) or `/D` (down) appearances — the normal shape of an interactive button — fails.
- **6.3.3-3:** a Widget whose `/FT` is `/Btn` must have `/N` as an appearance *subdictionary* (keyed by state, e.g. `/Off`, `/Yes`); a button with a single-state `/N` stream fails.
- **6.3.3-4:** any other annotation's `/N` must be an appearance *stream*; a text or highlight annotation whose `/N` is a subdictionary fails.

**Distinct from:** T29-3 (annotations *without* appearance streams, and `/NeedAppearances` — a *presence* bar). This is the *contents/shape* bar: every annotation T31-2 names *has* an `/AP`, so a fix adding T29-3's presence check would not flag any of them. A fix for this one reads the `/AP` dict's keys and the `/N` value's type — a different check in the same function. Same severity (ML), same family.

### T31-3 — [ML] `pdfaProblems` misses the PDF/A-2b widget/field `/A` bar — a button with a plain `/GoTo` action passes as clean, because the bar is about *where* the action sits, not what it does — CHECKED IN CODE + GROUNDED

**File:** `src/tools/convert/pdfa.ts:31-57` (`pdfaProblems`), `:53` (the only action check)

**Mechanism:** veraPDF rule 6.4.1-1 (ISO 19005-2 §6.4.1): "*A Widget annotation dictionary shall not contain the A or AA keys*" (test: `containsA == false && containsAA == false`). A form button is not allowed to carry an action at all — even an otherwise-permitted one. `pdfaProblems`' only action test is `o.get(S) === '/JavaScript' || o.get(JS)` (`:53`), so a widget whose `/A` is `<< /S /GoTo /D [...] >>` or `<< /S /URI /URI (...) >>` is never flagged: `/GoTo` and `/URI` are allowed action types, and the check never asks whether the dict holding them is a widget's `/A`. Rule 6.4.1-2 states the same for field dictionaries ("*A Field dictionary shall not contain the A or AA keys*") — with the caveat that veraPDF's own test condition for 6.4.1-2 enforces only the `/AA` half (`containsAA == false`), while 6.4.1-1 enforces both halves, so the solid, veraPDF-failing case is the widget one.

**Distinct from:** T30-3 — twice over. First, T30-3 is action-*type* based (its list is prohibited `/S` values plus "any `/AA`"); the `/AA` half of 6.4.1-1/2 stays with T30-3, and this finding is only the `/A` half with an *allowed* action type, which no `/S`-list check can catch. Second, a fix for T30-3 that walks action dicts and tests `/S` would still pass a widget `/A /GoTo`, because `/GoTo` is allowed; this one needs a location check (is this dict a widget annotation's `/A`?). Same severity (ML), same family.

### T31-4 — [ML] `pdfaProblems` misses the PDF/A-2b optional-content configuration bars — a layered file whose configs have no name, duplicate names, an incomplete `/Order`, or an `/AS` entry gets a clean "PDFA" name and claim — CHECKED IN CODE + GROUNDED

**File:** `src/tools/convert/pdfa.ts:31-57` (`pdfaProblems`) — no `/OCProperties` handling anywhere in the file (verified by grep); `makePdfa` `:71-100` never touches the catalog's `/OCProperties`

**Mechanism:** veraPDF rules 6.9-1–6.9-4 (ISO 19005-2 §6.9) govern the optional-content configuration dictionaries in the catalog's `/OCProperties` (`/D` and `/Configs`), and `pdfaProblems` never looks at any of them:

- **6.9-1:** "*Each optional content configuration dictionary that forms the value of the D key, or that is an element in the array that forms the value of the Configs key in the OCProperties dictionary, shall contain the Name key*" (test: `Name != null && Name.length() > 0`). A layered file whose default config has no `/Name` — a common producer omission — fails.
- **6.9-2:** the `/Name` value "*shall be unique amongst all optional content configuration dictionaries*".
- **6.9-3:** "*If an optional content configuration dictionary contains the Order key, the array which is the value of this Order key shall contain references to all OCGs in the conforming file.*"
- **6.9-4:** "*The AS key shall not appear in any optional content configuration dictionary*" (test: `AS == null`) — no usage-based automatic state switching.

**Distinct from:** T20-1/T21-2/T21-3 (the copy/rebuild paths *dropping* `/OCProperties` — a different function family, about losing layer visibility on copy) and T17/T30's "transparency / OCGs are permitted in PDF/A-2b" drops (which are about OCGs *existing*, not about their configuration dictionaries' contents). OCGs themselves are allowed in 2b; these four rules are about the config dicts' shape, which no prior table examines. Same severity (ML), same family: the check never visits the dicts at all.

### T31-5 — [ML] `pdfaProblems` misses four PDF/A-2b must-not-be-present keys — `/Requirements`, `/NeedsRendering`, `/AlternatePresentations`, `/PresSteps` — CHECKED IN CODE + GROUNDED

**File:** `src/tools/convert/pdfa.ts:31-57` (`pdfaProblems`) — none of these four keys is tested anywhere in `src/` against the PDF/A check (verified by grep; only `src/forms/xfa.ts:36` reads `/NeedsRendering`, for XFA handling, not for this check); `makePdfa` `:71-100` removes none of them

**Mechanism:** four separate veraPDF rules, one check shape — a key that must not be present in a specific dictionary, which `pdfaProblems` never inspects:

- **6.11-1:** "*The document catalog shall not contain the Requirements key*" (test: `Requirements == null`) — the key that declares a file needs Adobe extensions.
- **6.4.2-2:** "*A document's Catalog shall not contain the NeedsRendering key*" (test: `NeedsRendering == false`) — the XFA render-me flag.
- **6.10-1:** "*There shall be no AlternatePresentations entry in the document's name dictionary*" (test: `containsAlternatePresentations == false`).
- **6.10-2:** "*There shall be no PresSteps entry in any Page dictionary*" (test: `containsPresSteps == false`) — presentation-mode steps.

All four are dict-key presence checks of the same kind `pdfaProblems` already performs for encryption (`:33`) — the function simply never looks at these keys, and `makePdfa` passes the source catalog, name dictionary and page dicts through unchanged, so any of them rides into the stamped `-PDFA.pdf` with a clean report.

**Distinct from:** T15-5 (XFA — the `/XFA` key in the AcroForm; `/NeedsRendering` is a *catalog* key, and a file can carry it without the `/XFA` key a T15-5 fix would look for) and every other prior PDF/A finding (none of the four keys is named in any prior table). Same severity (ML), same family.

### T31-6 — [ML] `pdfaProblems` misses the PDF/A-2b DeviceCMYK bar — `makePdfa` adds an sRGB-only intent, which cures DeviceRGB but not DeviceCMYK, so a CMYK print PDF is stamped "PDFA" and still fails veraPDF — CHECKED IN CODE + GROUNDED

**File:** `src/tools/convert/pdfa.ts:31-57` (`pdfaProblems` — no colour-space inspection at all), `makePdfa` `:77-79` (the single intent), `run` `:59-68`

**Mechanism:** veraPDF rule 6.2.4.3-3 (ISO 19005-2 §6.2.4.3): "*DeviceCMYK shall only be used if a device independent DefaultCMYK colour space has been set … or the file has a PDF/A OutputIntent that contains a CMYK destination profile*" (test: `gOutputCS != null && gOutputCS == "CMYK"`). `makePdfa` sets exactly one OutputIntent, with the hand-built sRGB profile (`:77-79`: `DestOutputProfile` is the `srgbIcc()` stream, `OutputConditionIdentifier` `sRGB`), and sets no `/DefaultCMYK` anywhere. A print-production PDF that draws in DeviceCMYK therefore keeps failing 6.2.4.3-3 after conversion — and `pdfaProblems` never looks at a colour space, so the file is named `<name>-PDFA.pdf` with a clean report. (DeviceGray is cured by the same intent — rule 6.2.4.3-4 accepts *any* PDF/A OutputIntent — so CMYK is the only device space left failing.) The codebase already distinguishes DeviceCMYK elsewhere (`src/inspect/preflight.ts:55` detects it); the PDF/A tool simply never performs that check — the same pattern T15-5 notes for LZW.

**Distinct from:** T30's "DeviceRGB without an OutputIntent — dropped, the tool cures it." That drop is correct for DeviceRGB and says nothing about DeviceCMYK; the cure it names (the sRGB intent) is exactly what does *not* cure CMYK. A fix for T30's drop would add nothing; this one needs a colour-space check plus a CMYK intent or a DefaultCMYK. Same severity (ML), same family.

### T31-7 — [ML] `pdfaProblems` misses the PDF/A-2b graphics-state, halftone and external-stream bars — transfer functions, halftone types/names, and `/F` streams all pass as clean — CHECKED IN CODE + GROUNDED

**File:** `src/tools/convert/pdfa.ts:31-57` (`pdfaProblems`) — no ExtGState, halftone or stream-dictionary inspection anywhere in the function; `makePdfa` `:71-100` passes all of these dicts through unchanged (pdf-lib copies them)

**Mechanism:** veraPDF rules 6.2.5-1–6.2.5-5 and 6.1.7.1-3 (ISO 19005-2 §6.2.5, §6.1.7), all dict-key checks of the kind the function already performs elsewhere, all missed:

- **6.2.5-1:** "*An ExtGState dictionary shall not contain the TR key*" (test: `containsTR == false`) — transfer functions make rendering device-dependent.
- **6.2.5-2:** "*An ExtGState dictionary shall not contain the TR2 key with a value other than Default*" (test: `containsTR2 == false || TR2NameValue == "Default"`).
- **6.2.5-3:** "*An ExtGState dictionary shall not contain the HTP key*" (test: `containsHTP == false`).
- **6.2.5-4:** "*All halftones in a conforming file shall have the value 1 or 5 for the HalftoneType key*" (test: `HalftoneType == 1 || HalftoneType == 5`).
- **6.2.5-5:** "*Halftones in a conforming file shall not contain a HalftoneName key*" (test: `HalftoneName == null`).
- **6.1.7.1-3:** "*A stream dictionary shall not contain the F, FFilter, or FDecodeParms keys*" (test: `F == null && FFilter == null && FDecodeParms == null`) — stream data that lives in an external file, not in the PDF. (The rarest of the six — external streams are a pre-2000 feature — but a hard bar all the same, and the check never looks at a stream dict's keys.)

A print-workflow PDF with a transfer function in an ExtGState, or a halftone of type 2, is an ordinary archival input; it is stamped `-PDFA.pdf` with a clean report and fails veraPDF.

**Distinct from:** T15-5 (LZW and XFA — stream *filters* and the AcroForm; these are ExtGState/halftone/stream-dict *keys*, different dicts and different rules — a fix adding T15-5's filter check would not read `/TR`, `/HTP`, `/HalftoneType` or `/F`) and T17/T30's transparency drops (transparency is permitted in 2b; transfer functions and halftones are not the same thing). Same severity (ML), same family.

## Checked and dropped (this sweep)

- **RTF `head()` first-control-word family — scanner-side gap VERIFIED IN NODE, Word-side step DROPPED per the spec and the hunt's own standard.** `head()` (`office-to-pdf.ts:133`) reads only the first control word of a group (`/^\{(?:\\\*)?\s*\\([a-zA-Z]+)/`), so a control word placed before the `\*` destination marker hides the group: `{\\field{\\bin3xxx\\*\\fldinst {INCLUDEPICTURE "http://evil.example/x.png" \\d}}{\\fldrslt pic}}`, `{\\bin3xxx\\*\\template \\\\server\\share\\Normal.dotm}`, `{\\bin3xxx\\object\\objautlink…}` and even `{\\lang1033\\*\\fldinst …}` all survive byte-identical through the exact `offlineRtf` logic (`/tmp/t31check/rtf-head.mjs`), while the plain spellings are stripped. NOT filed: the Word-side step is the question the hunt has already dropped three times — whether Word honours a destination change that does not immediately follow `{`. Microsoft's own "Conventions of an RTF Reader" states it twice over ("Destination changes are legal only immediately after an opening brace"; "If the `\*` control symbol precedes a control word, then it defines a destination group and was itself preceded by an opening brace"), and T20 (`{ \*\fldinst` spacing), T22 (newline after `{`) and T25 (head spacings, citing this spec position) all dropped the same family. The `\bin` spelling does not change the Word-side question — it only changes which token precedes the marker — so per that standard this stays dropped. The one asymmetry worth recording: the app's *own* RTF reader (`src/formats/documents.ts:33-48`) is a sequential token parser that honours `\*` and `\bin` wherever they appear in the stream, which is evidence about how a token parser *can* behave, not about what Word *does*. If a Windows run ever shows Word honouring a mid-group destination, this family files as H (template leg) / ML (field, object legs) with the node verification already done.
- **RTF `\bin` inside a stripped group ending `close()` early — within T23-3, not filed.** `{\\*\\fldinst \\bin1}INCLUDEPICTURE "http://…" \\d}` makes `close()` stop at the binary `}`, so the instruction tail survives as *literal text* — but the field itself is destroyed (its destination group is gone), so Word displays the text, it does not execute it: no fetch, only garbage text. Same counter, same fix as T23-3 (make the brace counters understand `\bin`), and the same "within T23-3" ruling T27 already made for a `\bin`-hidden field.
- **PDF/A SetState / NoOp actions — within T30-3's rule, not counted.** veraPDF rule 6.5.1-1's second sentence also bans "the deprecated set-state and no-op actions". T30-3's body quotes the HexaPDF/Meziantou lists, which do not name them, but its mechanism ("the check recognises only JavaScript") and any fix implementing rule 6.5.1-1's allowlist (`S` ∈ GoTo, GoToR, GoToE, Thread, URI, Named, SubmitForm) covers them automatically; they are vanishingly rare in real files. Noted here, not counted separately.
- **PDF/A Crypt filter — covered by the encryption check, not filed.** veraPDF rule 6.1.7.2-1 bars the Crypt filter unless its Name is Identity. A Crypt-filtered stream needs the document's encryption dictionary to mean anything, and an encrypted file is already flagged by `pdfaProblems` (`:33`, trailer `/Encrypt`). No separate bar.
- **PDF/A `srgbIcc()` hand-built profile — checked, no finding.** The header fields veraPDF rule 6.2.3-1 tests are right: device class `mntr`, colour space `RGB `, version 2.1 (< 5.0), PCS `XYZ `. The `text` and `desc` tags allocate 4 bytes more than their structures need (trailing zeros after the NUL-terminated string); no veraPDF test reads tag structure, and the profile's tested fields are correct. Not filed.
- **PDF/A XMP `esc()` — checked, no finding.** The XMP builder escapes `<`, `&`, `>` only; a title containing an XML-illegal control character would make malformed XMP (rule 6.6.2.1-4). Titles come from the document or the filename, and Windows filenames cannot contain control characters; a crafted `/Title` is the only trigger. Too thin to file.
- **Workflow Studio PDF/A step — checked, disclosed, not filed.** `src/workflow/steps.ts:76` calls `makePdfa` and logs every problem (`c.log(t('{name}: PDF/A note: {note}'))`) while returning the bytes; unlike the tool's `run()` it does not rename the file. The problems are visible in the run log, so the non-conforming output is disclosed, not silent.
- **`secureClean` callers — re-enumerated, T28/T29 stand, no new caller.** Grep over `src/`: `src/tools/protect/secure-export.ts:27` (`CLEAN_DEFAULTS` via the tool's toggles), `src/workflow/steps.ts:74` (`CLEAN_DEFAULTS` + step toggles), `src/bricks/builders.ts:232` (scripts-only — T29-2). No other caller.
- **`copyPages` / `embedPages` callers — re-enumerated, T28's list stands.** `ops.ts:179,198`, `pages-more.ts:244,255`, `split-bookmarks.ts:23`, `factory.ts:131`, `fill-many.ts:67` (all T27-4), `builders.ts:222` (cleaned, T29-2), `edit.ts:1565` (same-doc), `print-files.ts:12` (print job), `manifest.ts:198` (T28-1); `embedPages`: `pages-more.ts:102` (T21-3), `place.ts:92` (T21-2), `print/build.ts:71` (print-only). No new caller.
- **`makePdfa` callers — only two.** The tool (`pdfa.ts:59`) and the Workflow Studio step (`steps.ts:76`). No other path stamps a PDF/A claim.
- **`workbook.ts` FETCHES — no new gap.** The list (`WEBSERVICE|IMPORTDATA|IMPORTXML|IMPORTHTML|IMPORTFEED|IMPORTRANGE|RTD|DDE|STOCKHISTORY|IMAGE|CUBE[A-Z]+`) covers every fetching worksheet function; `FIELDVALUE` evaluates against data types that are not carried into `Combined.xlsx`, `HYPERLINK` opens on click, not on open, and `CALL`/`EXEC`/`EVALUATE` (XLM) are within T20's drop — current Excel disables XLM macros by default, the same platform-setting reasoning T20 used for the conversion path, now applied to the Combine path. Not filed.
- **`offlineBook` `>` inside an attribute value — checked, caught (safe direction).** `<f t="x>y">WEBSERVICE(…)</f>` is well-formed XML (`>` is legal in an attribute value) and the first-pass regex still matches the element — sloppily, with the `>` inside the captured formula text — so `FETCHES` sees the function name and the element is stripped. Same "sloppy in the safe direction" note T23 made for `>` in quoted attribute values. (A comment/PI *inside* `<f>` is T21-1, already filed.)
- **`office.rs` — re-read end to end, no new finding.** Word/Excel/PowerPoint scripts, `PPT_UNLINK`, `PROFILE_SETTINGS`, `libreoffice()`, the `ok` list, `ps_quote`, `sweep`/`is_ours`, `TempDir`, `run_with_timeout` stderr draining, `stop_office`. The LO Impress gap is T27-2, the binary-`.doc` template gap is T27-3, the nested-group gap is T28-2; the Linux `kill_tree` orphan note is bounded by `LIMIT` and the `TempDir` drop, and the folder is removable while open on Linux, so it is a transient process, not a leak of user data.

## Drop re-check (t1–t30 "checked and dropped" sections, second pair of eyes)

- **T30-2/T30-3's quoted lists — refined, not overturned.** Two items I first read as new turn out to be already named in those bodies: **SetOCGState and Trans** are quoted verbatim in T30-3's HexaPDF/Meziantou lists ("the Launch, Sound, Movie, ResetForm, ImportData, Hide, SetOCGState, Rendition, Trans, GoTo3DView and JavaScript actions may not be used"), so they are within T30-3 even though its title's parenthetical omits them — a fix implementing the quoted list covers them. **NoZoom/NoRotate for text annotations** is named in T30-2's body ("The same clause also requires text annotations to carry the NoZoom/NoRotate flags"), so it is within T30-2; veraPDF's Part 2/3 rules in fact carry no NoZoom/NoRotate test, which only strengthens that it is T30-2's item, not a new one. T31-1/T31-3 are the *unnamed* remainders of the same rules (the `/N` value, the widget `/A`), not re-filings of the named ones.
- **T30's DeviceRGB drop — stands, and bounds T31-6.** The drop is correct for DeviceRGB; T31-6 is its complement (DeviceCMYK), which the cited cure does not cure.
- **T17's PDF/A sweep — stands, extended.** ToUnicode (U/A only — re-confirmed: veraPDF rules 6.2.11.7.x are Levels A/U), transparency/OCGs/Type 3, `/Lang`/structure as non-2b bars; all stand. T31-1–T31-7 add bars T17 never examined.
- **The rest stand as recorded**, including: T29's `/ >` slave negative, `.rels`/ODF case spellings, NotesMaster, binary-`.ppt` chart links, binary-`.doc` fields/QueryTable, `.rels` tab-inside-scheme; T28's `offlineBook` `si`-spelling, `.rels` attribute-spelling, `cleanLinks`, `offlineHtml` and `offlineRtf` re-checks; T27's binary-formats drop, CSV-on-LO, linked-media-on-LO; T26's OPC `./`-prefix grounding, embedded-workbook drop; T25's MHTML overturn (retired by T26-2), RTF `head()` spacing, SVG data-URI, `.rels` prefixed-attribute and ODF double-encoding checks; T24's probe-wiring, RTF BOM/uppercase, ODF `%2e`/Writer-field/chart-`<c:f>`/OLE/rich-data/duplicate-part/`safeUnzip` drops; T23's pivot `<calculatedItem>`, external-link `<definedName>`, HTML-named-`.docx`/`.rtf`/`.odt` drops; T22's `.rels` leading-control-char, `./`-prefix, above-root-target and XXE drops; T20's XLM-macro, linked-media type-16, `print-files.ts` bare-`copyPages`, fillForm-XFA, `offlineHtml` srcset/`<template>`, `{ \*\fldinst` spacing drops; T19's ODF DDE, compress `/OPI`, `placeFields` `/XFA`, attach-duplicate-names, divide-`keepOn` drops; T18's redaction `/ActualText`-by-reference, tiling-pattern-text, `darkCopy` `/Popup`, extract-images filter-array drops. **TrapNet and PrinterMark annotations are NOT bars** — veraPDF rule 6.3.1-1's allowlist includes both, so the hypothesis that they were prohibited (PDF/A-1 thinking) is disproved; correctly never filed.

## Other files read end-to-end with no finding

- `src/tools/convert/office-to-pdf.ts` (full — the `.rels` attribute reader, `offlineBook` both `<f>` passes and refresh zeroing, `cleanLinks`/`inside`/`outside`, `offlineRtf` group scanner including the `head()` family above, `offlineHtml` DOMParser pass)
- `src-tauri/src/office.rs` (full — see drops)
- `src/secure/clean.ts` (re-read — `RISKY`/`MEDIA_ANNOTS`/`MEDIA_ACTIONS`, `riskyAction`/`mediaAction`, `hiddenLayers`/`isHidden`, EXIF loop, thumbs, attachments, forms, bookmarks, GC; the caller gap is T27-4/T28-1/T29-2, not the cleaner)
- `src/tools/convert/pdfa.ts` (full — `srgbIcc`, `pdfaProblems`, `run`, `makePdfa`)
- `src/bricks/workbook.ts` (full — `FETCHES`, `ELSEWHERE`, `outside()`, `renameTables`)
- `src/formats/documents.ts` (RTF reader — `rtfToHtml`, the sequential-token parser cited in the `head()` drop)
- Greps: `secureClean` callers (3 — stands); `copyPages|embedPages` (no new caller); `makePdfa|pdfaProblems` (2 callers); `NeedsRendering|AlternatePresentations|PresSteps|Requirements` (no PDF/A check); `DefaultCMYK|DefaultRGB` (none in `pdfa.ts`)

## Areas covered this sweep

- All 40 landed round-3 tables re-read (h1–h9, t1–t30, gate-round3.md) plus the prior-round exclusion set.
- PDF/A check (`pdfaProblems`) re-read bar by bar against veraPDF's published PDF/A-2/3 validation rules (ISO 19005-2:2011), sections 6.1–6.11 — the systematic pass the task asked for: 7 new bar families (T31-1–T31-7), with the remaining rules dispositioned in the drops (cured by `makePdfa`'s construction: header, ID, XMP, OutputIntent, version; content-stream/ICC/crypto analysis the check's pdf-lib method does not do: 6.2.2-2, 6.2.4.2-1/2, 6.2.4.4-1/2, 6.2.6-1, 6.4.3-1–3, 6.2.11.8-1; covered by the encryption check: Crypt filter; within prior findings: LZW incl. inline images, XFA, embedded files, `/F` presence/values, AP presence, NeedAppearances, prohibited subtypes, prohibited action types, `/AA`).
- Office convert sanitizers end to end, next layer past T30: the `head()` first-control-word family (verified in node, dropped on the Word-side spec question — see above); `offlineBook` `>`-in-attribute (caught); `workbook.ts` FETCHES (no gap).
- `secureClean` caller coverage re-enumerated (no new caller); `copyPages`/`embedPages`/`makePdfa` callers re-enumerated (no new caller).
- High-or-above sweep: **no High found** — the PDF/A items are false clean claims (ML, same as T15-5/T16-6/T29-3/T30-2/T30-3); the one scanner-side gap with a High-shaped outcome (RTF `head()`) is dropped on the Word-side evidence, not filed. No Critical found.

## Count

- Critical: 0
- High: 0
- Medium: 0
- Medium-Low: 7 (T31-1, T31-2, T31-3, T31-4, T31-5, T31-6, T31-7)
- Low: 0
- **Total new: 7**
