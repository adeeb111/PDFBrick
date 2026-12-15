# PDFBrick 1.1 — round-3 bug hunt

**Branch:** dev-1.1 @ `26b671a` (full SHA `26b671a4e6aef31578a428f130ca049a0b50cbf1`)
**Delivered:** 2026-12-09
**Method:** read-only — nothing pushed, fixed, or filed. Code-only verification (Linux, no Windows box); node verification used verbatim copies of the app code, labelled in each table.

## Verdict: NOT READY

Three reasons, in order:

1. **The 1.1.0 version bump is still not done — third round running.** Every shipping field still says 1.0.0, there is still no `RELEASE-NOTES-1.1.0.md`, and the release guard still throws (gate item R2-1, STILL OPEN).
2. **The installer is still unsigned in CI.** `windows.yml` contains no signing step at all; only the manual Store flow signs, and it never touches the normal `PDFBrick-Setup.exe`.
3. **20 new Highs, 19 of them in one family.** Nineteen of the twenty are Office-conversion sanitizer bypasses — fetching formulas, external relationships, altChunk parts and prepended-byte zips that reach Word/Excel/LibreOffice unsanitized and fetch on open. The twentieth (T16-1) is a redaction failure: the raster step leaves the pre-redaction page in the file whenever anything still points at it.

## 1. Pin, delta, method

- **Pin verified two ways before hunting** (file API resolves dev-1.1 to `26b671a`; local clone `origin/dev-1.1` matched after a fresh fetch). The clone was checked out detached at the pin; every hunter verified HEAD before starting; working tree clean throughout.
- **Note:** `origin/dev-1.1` has since moved (tip `7a7ecfe` at the final check, 2026-12-09). Every finding in this report is verified at `26b671a`. Re-pin before any fix verification.
- **Delta since the round-2 pin (`5a8f6a0`):** 38 commits, 493 files changed, +19,289 / −3,304. New ground: Ask PDFBrick end to end, the results of the second Windows check of 1.1 (7–8 December), the how-to page's Ask PDFBrick section, and Adeeb's round-2 fix commits (redact pictures, read-aloud / `openFiles` lifecycle). Version fields at the pin still say 1.0.0; CHANGELOG has `## 1.1.0 (not released yet)`. This is still the 1.1 line — round 3.
- **Method:** no numeric target — top-up sweeps until one returned zero new distinct findings. 9 area hunters (H1–H9) ran first, then 128 top-up sweeps (T1–T137), in small batches (max 3 running), each re-deduped by targeted greps against all landed tables plus the prior rounds. Every High was spot-checked in code by the coordinator before it counted; most findings carry node verification against verbatim code.
- **Exclusion set (dedupe against all):** 0.6.0: 628; 0.7.0: 302; 0.7.1: 63 + gate; 0.8.0: 42; 1.1 round 1: 647; 1.1 round 2: 518; Workflow Studio: 283. **Total already on record: 2,483.** A finding is new only if it is not in any of those reports/tables.

## 2. Result

**1,244 new distinct findings — 0 C, 20 H, 20 M, 284 ML, 920 L.**

Parts add up: 0 + 20 + 20 + 284 + 920 = **1,244**. Overall on record: 2,483 + 1,244 = **3,727**.

**How the total was verified (not taken on trust):** every hunter table in `hunters8/` was parsed by script, by finding ID (1,249 entries parsed across h1–h9 and t1–t137). Five entries were excluded as struck/withdrawn (see §7): T28-2, H1-1, H6-7, H7-8, T108-3. Each file's stated count line was compared against its parsed entries — only two count lines disagreed with their own entry headers (T14 and T50, each off by one ML/L; the entry headers govern). The per-set table in §10 is the script output. Two corrections to the running total the hunt carried along the way: the Medium count is **20, not 19** (the interim "18 as of T71" missed one — the files say 20), and the ML/L split moved by the T14/T50 corrections (284 ML / 920 L, not 287 / 919).

No Critical was found in the round. The last High was T35-1 (2026-12-08); T36–T137 found no High. The last Medium-Low or above after T101-1 was T132-1 (ML); T133–T137 found only Lows or nothing.

## 3. Gate — round-2 and Workflow Studio Highs, re-checked at this pin

Status only — none of these are counted as new findings. Full evidence in `hunters8/gate-round3.md`.

### Round-2 Highs (8 items): 7 FIXED / 1 STILL OPEN

| # | Item | Status | Evidence at the pin |
|---|---|---|---|
| R2-1 | Version bump not done | **STILL OPEN** | `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` all still `1.0.0`; no `RELEASE-NOTES-1.1.0.md`; CHANGELOG `## 1.1.0 (not released yet)`; `windows.yml:113` still throws when `RELEASE-NOTES-$ver.md` is missing. Third round running. |
| R2-2 | SVG `<use>` dropped on import | FIXED | `src/formats/svg-shapes.ts:79-81` handles `<use>` (href/xlink:href resolution, self-reference guard). |
| R2-3 | `seo:check` fails (82 vs 80) | FIXED | Registry 82 = geo 82 = HOW-TO 82 = index 82. All four sources agree. |
| R2-4 | Redaction blackouts misplaced on rotated/flipped pictures | FIXED | `src/secure/redact.ts` uses `shownMatrix` (display matrix incl. /Rotate and crop box); picture path falls back to rasterising the page. Commit `76ec5c9`. |
| R2-5 | Damaged picture dictionary aborts redaction | FIXED | `blackOutImage(...).catch(() => null)` and the raster fallback; `redactPageText` wrapped in try/catch (`redact.ts:287`). |
| R2-6 | Read-aloud runs after its document is closed | FIXED | `src/app/aloud.ts:68-69` `closed(id)` stops the run; `isOpen(r.doc)` guards at :73 and :83. Commit `0958e36`. |
| R2-7 | Solo `clear()` skips the unsaved check | FIXED | `src/app/solo.ts:75` `clear` now calls `A.closeDoc(id, true)` for every open id. |
| R2-8 | Concurrent `openFiles()` opens one file in two tabs | FIXED | `src/app/actions.ts`: `beingOpened` map keyed by file key; the second concurrent open waits for the first, then `openAt(key)` finds it already open. Commit `0958e36`. |

### Workflow Studio Highs (5 items): 3 FIXED / 1 PARTIAL / 1 STILL OPEN

| # | Item | Status | Evidence at the pin |
|---|---|---|---|
| W-1 | Zip64 unpacked-size gate never binds | FIXED | `src/bricks/limits.ts` `unpackedSize` now handles the zip64 EOCD locator, reads 64-bit sizes and the zip64 extra field, and returns Infinity (fail-closed) when the directory does not add up. |
| W-2 | Unvalidated COMMIT marker wedges all future runs | FIXED | `src/bricks/safe.ts` `marker()` validates the parsed JSON and returns null on any failure; `recover()` wraps each run in try/catch. |
| W-3 | User-stopped run logged as "Done" | FIXED | `src/bricks/run.ts:55-63` `done(stop)` handles `stop?.byYou`; files still waiting go back with everything made from them. |
| W-4 | Combine preserves active content (secureClean never called) | **PARTIAL** | The script half is fixed: `src/bricks/builders.ts:232` applies `secureClean(..., {...none, scripts: true})`. **The attachment half is NOT fixed** — `attachments: false` — so a hostile attached file rides into `Combined.pdf`. This corrects the gate file's own "FIXED" (see T29-2, §7). |
| W-5 | Rust path-gate symlink check never runs in CI | **STILL OPEN** | `src-tauri/src/bricks.rs:201` still `#[cfg(unix)]` on the symlink test; `cargo test` runs only on windows-latest in all three workflows; no TS test exercises the bricks `inside()` gate. |

### Installer signing: STILL UNSIGNED in CI

`.github/workflows/windows.yml` contains no signing step at all (zero matches for "sign"). The only signing is the manual Store flow in `store.yml` (signed on Adeeb's PC); the normal `PDFBrick-Setup.exe` is never touched by it.

## 4. The 20 Highs

All spot-checked in code by the coordinator; all but the last two verified in node against verbatim code. Nineteen are one family: the Office pre-conversion sanitizer lets fetching content reach Word/Excel/LibreOffice, which fetches it on open or during conversion. The odd one out is T16-1, a redaction failure.

| # | Finding | File:line |
|---|---|---|
| T16-1 | Redaction's raster step leaves the pre-redaction page in the file whenever anything still points at it (bookmark, link, named destination, structure tree) — the check passes and the report says "Gone" while the page is still in the bytes | `src/secure/redact.ts:385-397`, `src/core/gc.ts:4-24` |
| T17-1 | An external relationship written with XML character references survives the `.rels` clean-up, so Word/LibreOffice still fetches it | `src/tools/convert/office-to-pdf.ts:74-78` |
| T18-1 | A fetching Excel formula wrapped in CDATA survives `offlineBook` — the strip regex `[^<]*` cannot contain a `<` | `src/tools/convert/office-to-pdf.ts:91-104` |
| T19-1 | Excel fetching formulas outside `<f>` survive: conditional-formatting `<formula>`, `<definedName>`, data-validation `<formula1>`/`<formula2>` (and the real table-part elements — see T23-1) | `src/tools/convert/office-to-pdf.ts:91-104` |
| T19-2 | An OpenDocument fetching formula survives: `table:formula` and named expressions are never stripped — the ODF branch only rewrites link attributes | `src/tools/convert/office-to-pdf.ts:215-262` |
| T19-3 | A namespace-prefixed `<rel:Relationship>` survives the `.rels` clean-up | `src/tools/convert/office-to-pdf.ts:74-78` |
| T21-1 | XML comments / processing instructions inside `<f>` defeat the `offlineBook` formula strip | `src/tools/convert/office-to-pdf.ts:97-103` |
| T22-1 | A fetching Excel formula spelled with a named entity (`<!ENTITY W "WEBSERVICE">`) survives — the `xl/*.xml` branch is the one branch with no DOCTYPE/entity refusal | `src/tools/convert/office-to-pdf.ts:60-88` |
| T22-2 | A CSV cell with a fetching formula goes straight to Excel with no sanitizer at all — `=WEBSERVICE(...)` evaluates on open during conversion | `src/tools/convert/office-to-pdf.ts:7-26` |
| T23-1 | A fetching formula in a real table-part element (`<calculatedColumnFormula>`, `<totalsRowFormula>`) survives `offlineBook` | `src/tools/convert/office-to-pdf.ts:91-104` |
| T23-2 | HTML content with a non-`.html` name reaches Office with no sanitizer — Word renders it as HTML and fetches its pictures; Excel opens it as a workbook | `src/tools/convert/office-to-pdf.ts:7-26` |
| T24-1 | An HTML part imported by a Word altChunk reaches Word with no sanitizer — Word imports it on open and fetches its pictures | `src/tools/convert/office-to-pdf.ts:60-88` |
| T24-2 | A zip package with bytes prepended before `PK` skips every sanitizer at once — the gate is two bytes at offset 0, and Office opens such files | `src/tools/convert/office-to-pdf.ts:7-26` |
| T26-1 | A whole Word document carried as an altChunk part reaches Word unsanitised — the nested package is a zip inside the zip, so no fix written against any earlier finding can reach into it | `src/tools/convert/office-to-pdf.ts:60-67` |
| T26-2 | An MHTML part imported by a Word altChunk reaches Word unsanitised — Word supports `message/rfc822` altChunks | `src/tools/convert/office-to-pdf.ts:60-67` |
| T27-1 | A fetching Excel formula with whitespace in its end tag (`</f >`) survives `offlineBook` | `src/tools/convert/office-to-pdf.ts:97-103` |
| T27-2 | A binary `.ppt`/`.pps` with a linked picture fetches it during conversion on a LibreOffice-only PC — `PPT_UNLINK` is MS-only, and the throwaway profile has no Impress setting | `src-tauri/src/office.rs:96-104,178-190` |
| T27-3 | A binary `.doc` with a remote attached template is fetched during conversion — Word loads the template on open, and no `office.rs` setting governs that | `src/tools/convert/office-to-pdf.ts:22-23`, `src-tauri/src/office.rs:103` |
| T29-1 | RTF `\bin` placed *before* a group's opening brace hides the whole group from `offlineRtf` — a live field, an attached template, or a linked object survives | `src/tools/convert/office-to-pdf.ts:117-165` |
| T35-1 | A CSV cell with a fetching formula evaluates on the LibreOffice conversion path too — the CSV filter's "Import as formulas" defaults to true when no options are given, and the throwaway profile passes none | `src-tauri/src/office.rs:178-190` |

**The second layer (T20's correction, stands).** The "no second layer" claim in T17-1/T18-1/T19-1 is wrong: `src-tauri/src/office.rs` is a real second layer (Excel `UpdateLinks=0`, `AutomationSecurity=3`; Word link/field-update flags off; `PPT_UNLINK`; LibreOffice throwaway profile with links "never" updated, macros disabled). The WEBSERVICE Highs stand unchanged; the `.rels` Highs keep a documented second layer whose draw-time effectiveness needs a Windows run to confirm. And T34-1 [M] adds: neither converter disables calculation (no `Calculation=-4135` in the Excel script; the LibreOffice profile has no recalculation entry) — rated M because it needs a formula that already survives the sanitizer.

## 5. The 20 Mediums

| # | Finding | File:line |
|---|---|---|
| H1-2 | Asking "are you online?" in words gives the wrong answer: it claims nothing ever leaves the PC even with Claude/GPT chosen | `src/agent/chat.ts:114`, `src/agent/chat-ui.ts` |
| H1-3 | "A new request starts anew" is only half fixed: most doing-verbs still inherit the last flow | `src/agent/understand.ts:90-91,172-186` |
| H1-4 | The workbook open in Sheets beats a workbook named in the question | `src/agent/chat-ui.ts:215-226` |
| H1-5 | A question is silently cut at 2,000 characters, and any token of 41+ characters is silently deleted | `src/agent/chat.ts` |
| H2-1 | draw.io import parses untrusted XML with a raw DOMParser twice, no entity guard — billion-laughs on open | `src/formats/diagrams.ts` |
| H2-2 | SVG import parses untrusted SVG with a raw DOMParser, no entity guard — expansion happens before the part cap | `src/formats/svg-shapes.ts` |
| H2-3 | The Office pre-save check parses every XML part with a raw DOMParser, no entity guard — and it is live, not dead code | `src/tools/convert/office-to-pdf.ts` |
| H2-6 | Redaction never looks inside annotation appearance streams, so a stamp's drawn words survive — and verification cannot see them either | `src/secure/redact.ts` |
| H2-7 | Redaction's elsewhere sweep misses JavaScript actions, link URIs, named destinations, layer names, page labels, XFA data, and article-thread info — and the check shares the blind spot | `src/secure/find-elsewhere.ts` |
| H5-3 | Closing Form Studio (Cancel or Escape) silently discards all unsaved field edits | `src/forms/studio.ts:247-252` |
| H6-1 | The how-to promises "nothing is lost until you close the file", but the app drops old revisions | `HOW-TO-USE.md`, `src/app/state.ts` |
| H6-2 | "Every tool is a command" is false for 15 of the 82 tools | `site/how-to-use.html`, `src/tools/registry.ts` |
| H9-1 | Zip entry collision silently drops a file from a multi-file save | `src/formats/zip.ts` |
| H9-4 | OCR fallback discards all real text when a PDF's first two pages are near-empty | `src/text/ocr.ts` |
| T27-4 | The app's Merge / Extract / Split family passes page and annotation JavaScript on through — `secureClean` runs only in the Studio Combine brick | `src/core/carry.ts` |
| T28-1 | `projectPdf` copies pages with no `secureClean` — the project-export path (sibling of T27-4, different function) | `src/project/pdf.ts` |
| T29-2 | The Studio Combine brick's `secureClean` call is scripts-only, so a hostile attached file rides into `Combined.pdf` — corrects the gate's "W-4 FIXED" | `src/bricks/builders.ts:232` |
| T34-1 | Neither converter disables calculation, so any fetching formula that survives the sanitizer is evaluated during conversion | `src-tauri/src/office.rs`, `src/tools/convert/office-to-pdf.ts` |
| T38-1 | Compress re-encodes a Flate picture with a PNG/TIFF predictor as a garbled JPEG, in the user's own file — `shrinkable` never checks `/DecodeParms` | `src/tools/optimize/compress.ts` |
| T101-1 | Redaction blackens the wrong pixels of a Flate picture with a PNG predictor — fourth predictor decode site after T37-4/T38-1/T38-2, overturning T38's "only two pixel paths" claim | `src/secure/redact.ts:215` |

## 6. What the round covered

**New ground (weighted heavily, per the brief).** Ask PDFBrick end to end (H1, 32 findings — including H1-2/H1-3/H1-4/H1-5 above, and the withdrawn H1-1, §7); the second Windows check's fixes and the how-to Ask section (H6, 7 findings); the round-2 fix commits (redact pictures, read-aloud / `openFiles` lifecycle — all verified fixed in the gate, §3); i18n across the locales — 7,474 / 7,474 keys in all five locales (H7), with the remaining i18n findings all Ask-surface English-only strings and RTL/aria gaps.

**The veins that kept producing, in order.** The Office sanitizer family (T16–T35, all 20 Highs and 7 of the Mediums); the PDF/A vein — `pdfaProblems` checks only encryption, unembedded fonts, and JavaScript, and the missed 2b bars were filed one by one (T29-3, T30-2/3, T31-1..7, T32-1..9, T33-1..2), root cause: `PDFRawStream` extends `PDFStream`, not `PDFDict`, so the `instanceof PDFDict` loop skips every stream dictionary (T32-7: `makePdfa` silently invalidates every digital signature); the `secureClean` direct-dict family (annotations T35-2, outlines T36-1, AcroForm fields T52-4, `/AF` attachments T53-2); the MediaBox-vs-CropBox family (T48–T50, 40 sites enumerated in 21 files); the number/sign parsing family across ~20 parsers (Indian/apostrophe/space/trailing-minus/parenthesised, "12 %" T123-1, ₹ T123-2); the Ask word-list veins (T52–T85 — cross-surface contradictions, missing stop-list words, label/currency lists, `whenSaid`/`askOf`/`restOf`/`sameName`/`filterBy`/`sidesOf`/`parts()`/`formulaOf`/`sentencesOf`/`chapters()`/`pagesSaid` gaps); the recursion family (Mermaid `layers()` T72-1, SVG `draw()`/`words()` T73-2, `sanitizeHtml` `clean()` T110-1, `odtToHtml` `inline()`/`lookOf()` T110-2, `restoreTable()` T111-1, bookmarks `flatten()` T112-2); the surrogate family (T96-3, T107-6, T108-2, T109); the format readers (DICOM, DXF, PSD, SVG, EPUB, QIF, KML, RIS, BibTeX, MOBI, GEDCOM, CAMT, Mermaid, Parquet — T118-1 overturning the earlier "unverifiable without the library" drop with a hyparquet-source verification).

**Late veins (T117–T136, all L/ML).** `toHex`/`hex()` dropping alpha (T117-1, T118-4); blank chart series names (T117-3); malformed ODS repeat counts dropping cells (T117-4); Parquet footer without `num_rows` refused (T118-1); truncated UTF-16 parts passing the pre-replacement check (T118-2); `srcRect` with one malformed edge dropping the whole picture (T118-3); App Builder `#ERR` blanking a whole chart (T119-1); photo-book blank lines vanishing (T120-1); Story scene ellipsis overflow (T120-2); `settle()` never clearing a column's money flag (T121-1); `toMarkdown` bare-backtick code (T121-2); heatmap shading of negative days (T121-3); uncapped DB-table charts (T121-4); `findTables` inflating a ruled table up to 400 pt wide on a page with a border (T122-1 — overturning the T116–T121 "unverifiable" drop with a verbatim bun run); Story editor drop indicator / seconds field (T122-2/3); Tables→Excel "12 %" and ₹ gaps (T123-1/2); PDF→Markdown bold-list mangling (T123-3/4); sub-0.25 pt runs written as `<w:sz w:val="0"/>` (T123-5); Insert Row Below over-counting row-spanning cells (T124-1); lone `\r` never normalised in search (T125-1); img-only mail bodies rendering empty (T126-1); the `/Contents`-is-an-indirect-array family — page colour (T127-1), dark copy (T127-2), Draw-art removal (T127-3), all leaving dangling references; key-only BibTeX dropped, OBJ `#` comments, unclosed SVG fills (T127-4/5/6); print flatten dropping direct-dict annotations (T128-1); Research Board landing half a page off (T128-2); the quadratic freed-objects check in Inspect/Size/Time Machine (T129-1); Harvard bibliography repeating the title with no author (T130-1); Collect `same()` ignoring `%` (T131-1); Compare "-0.0 KB" and "Infinity to -Infinity" bounds (T131-2/3); PRISMA blank reason keys (T131-4); `decodeWhole` decoding a single non-Flate stream with no cap — a 3,996-byte LZW stream decoded to 4,194,304 bytes, 1050× (T132-1); `readNumber` rejecting "1 234,567" (T133-1); `quantities()` blind to trailing/`€` currencies (T133-2); `mentions()` flagging a changed total inside a longer number (T133-3); the a11y `/Tabs` false warning on /R, /C, /A, /W (T134-1); `pairsIn`'s sticky regex giving up mid-line (T135-1); `decodeCapped` reporting `cut=true` at exactly the cap (T136-1).

## 7. Dedupe notes

**Struck / withdrawn (5 entries, not counted).** T28-2 — dupe of round-2 hunters7 H2-3 (identical PPT_UNLINK nested-group hole, `src-tauri/src/office.rs:72`); H1-1 — withdrawn, the advertised Ctrl+. shortcut DOES have a handler at `src/onboard/suggest.ts:88-91` (the real residual is H6-3: the shortcut silently dies when suggestions are off); H6-7 — dupe, the how-to's "It is signed by…" is a fifth instance of the unsigned-installer assertion already recorded in round-2 H5's status note; H7-8 — flagged possible dupe of H1-30, "not counted"; **T108-3 — struck in final dedupe, dupe of T72-1** (same function `layers()`/`visit()`, same file:line family, same 5,000 OK / 10,000–20,000 throw thresholds, verified the same way; T108's brief explicitly excluded re-filing any Mermaid `layers()` recursion item).

**Partial overlap, kept (1 entry).** T74-2 lists ten currency spellings missing from the contradiction check's `money()` reader; seven (AUD, NZD, CHF, CNY, KRW, ₩, ₽) were already filed in T62-13. Kept, not struck: the remaining three — HKD, SGD, ZAR — are new, and a fix scoped to T62-13's named spellings would leave them unflagged. Counted once, as one finding.

**Corrections and overturns recorded during the round.** T29-2 corrects the gate's W-4 FIXED verdict (scripts only, attachments open); T20 corrects the "no second layer" claim (office.rs IS a second layer); T73 corrects T72-1's "no try/catch on file-open" claim (openMore wraps everything — the real gap is the toast relaying the raw error); T112 overturns T106's drop claiming DICOM reads were all bound (long-VR header guard checks `at+8` but the length needs `at+12`); T19-1's `<tableFormula>` is a phantom — a schema type name, not an element; the real elements are `<calculatedColumnFormula>` and `<totalsRowFormula>` (T23-1); T25-1 corrects T23's claim that a zip named `.html` still gets `offlineOoxml`; T51-1, T53-1, T53-2, T57-8 and T60 each overturned an earlier hunter's claim or fix scope in the amount-parser / trace / `secureClean` / Mermaid / month-name veins; T122-1 overturned the T116–T121 "unverifiable" drop on `findTables` (verbatim bun run: a 2×2 table, true width 178, rebuilt at 528); T118-1 overturned the T107/T108/T113 Parquet drops (verified against hyparquet 1.33.2 source); T134 closed the OpenAlex DOI weak note by live check (encoded and unencoded DOI URLs both return 200 with the same work); round-2 H4-3 was struck as a false positive (`applySpans` groups by (doc, page); each `change` pushes exactly one undo entry).

**The routed `odtToHtml` billion-laughs item does NOT hold.** `src/formats/documents.ts:90-95` already refuses `<!ENTITY` before parsing, for both `content.xml` and `styles.xml`. The same class IS live in `check-package.ts:29` (Office pre-save check, H2-3) and in draw.io import (H2-1) — filed there, not as the routed item.

**The T73 header-count discrepancy is resolved.** The raw count (794 `###` + 5 `##` = 799, vs 790 supplied) was an artefact of counting headers instead of findings: raw `###` headers include drop-ledger subsections ("Weak notes re-examined", "Areas swept", "Do-not-refile re-checks") and cross-reference headers in drop ledgers (t1's `### H1-31`, `### H3-12`, `### H6-7`; t35's `### T28-2`), while the seven H7 entries carry no severity token in their headers (severity sits on separate lines) and were missed by the header grep. The ID-based script parse gives 797 counted through t73 — the 7 gap is exactly H7-1..H7-7. The final total does not depend on header counting at all (§2).

**Deliberately NOT filed.** The 11 inert `tokens()` mis-corrections (no brick/stamp effect); `\t`/`\d`/`\b` untex accents (combining-mark output needs a policy decision); `understand()` non-brick asks (no corresponding brick exists); the `office/check-package.ts` `whole()` false positives/negatives — mechanisms demonstrated in node (self-closed root, >4 KB trailing junk, >64 KB prologue, UTF-16 BOM) but no real-Office trigger found after sixteen re-examinations (T122–T137); the scan collapsed-quad toast wording (nit only; T93-2 files the real defect).

## 8. Well-dry evidence

- **137 hunter sets ran** (9 area hunters H1–H9, 128 top-ups T1–T137). The last High was T35-1 (2026-12-08); the last Medium was T101-1; the last Medium-Low-or-above after that was T132-1.
- **Tail trend (findings per top-up):** T90: 4, T91: 2, T92: 1, T93: 3, T94: 1, T95: 2, T96: 3, T97: 2, T98: 4, T99: 2, T100: 4, T101: 4, T102: 2, T103: 1, T104: 6, T105: 7, T106: 8, T107: 6, T108: 3, T109: 4, T110: 2, T111: 1, T112: 2, T113: 7, T114: 2, T115: 5, T116: 1, T117: 4, T118: 4, T119: 3, T120: 2, T121: 4, T122: 3, T123: 5, T124: 1, T125: 1, T126: 1, T127: 6, T128: 2, T129: 1, T130: 1, T131: 4, T132: 1, T133: 3, T134: 1, T135: 1, T136: 1, **T137: 0**.
- **The empty sweep (T137)** was a genuine sweep, not a pass: weak-note re-verification (`whole()`, scan toast), sibling re-reads of `inspect/stream`, `canonical`, `amount`, `hash`, `preflight`, `collect`, `research/analyze`, `research/meta`, `notes/interop`, `phone/scan`, `scan/detect`, `office/sheet-spark`, `sheet-geom`, `sheet-inspect`, `search/split-words`, a pattern grep for unguarded `Math.min/max(...` spread sites across inspect/research/notes/phone/scan (all guarded), and re-checks of every do-not-refile item from T116–T136. Zero new distinct findings. That empty sweep is the evidence the well is dry — per the brief, the hunt stops here.

## 9. Caveats and open items

- **Code-only verification.** This machine is Linux with no Windows box and no `node_modules` in the clone for most runs; node verification used verbatim copies of app code and installed dependencies in `/tmp`. Nothing in this report is a live run, and no finding is claimed as one.
- **T89-2 [ML] still needs one live-browser confirmation.** Backspace-while-tracking never coalesces undo steps (`src/text/track.ts:330` — `remember()` tests `r.collapsed` after `sel.modify('extend', …)` flips the live Range). Filed and counted, but jsdom replaces the range on `extend()` and cannot confirm Chromium behaviour. Carried forward by every hunter since T89, never re-filed.
- **Two items need a Windows run to confirm draw-time effectiveness:** the `.rels` Highs' office.rs second layer (§4), and T29-2's W-4 attachment half (a hostile attachment's behaviour inside `Combined.pdf` when opened).
- **The branch moved after the pin** (tip `7a7ecfe`, §1). Fix verification must re-pin; findings verified at `26b671a` may already be fixed or moved on the live branch.
- **Open weak notes, unfiled:** `whole()` false positives/negatives (no real-Office trigger); scan collapsed-quad toast wording (nit only).

## 10. Per-set table

Script-verified from the hunter tables by finding ID (§2). T28 is 3 counted of 4 written (T28-2 struck); T108 is 2 counted of 3 written (T108-3 struck); H1 is 32 counted of 33 written (H1-1 withdrawn); H6 is 7 counted of 8 written (H6-7 dupe); H7 is 7 counted of 8 written (H7-8 not counted). T137 is the empty sweep (§8).

| Set | C | H | M | ML | L | Total |
|---|---|---|---|---|---|---|
| h1-ask-pdfbrick.md | 0 | 0 | 4 | 15 | 13 | 32 |
| h2-pdf-text-redact-xml.md | 0 | 0 | 5 | 7 | 2 | 14 |
| h3-office-sheets-slides.md | 0 | 0 | 0 | 14 | 12 | 26 |
| h4-ai-mcp-rust.md | 0 | 0 | 0 | 5 | 5 | 10 |
| h5-ui-phone.md | 0 | 0 | 1 | 14 | 10 | 25 |
| h6-website-seo.md | 0 | 0 | 2 | 4 | 1 | 7 |
| h7-i18n-a11y.md | 0 | 0 | 0 | 4 | 3 | 7 |
| h8-tests-ci-release.md | 0 | 0 | 0 | 10 | 6 | 16 |
| h9-logic-sweep.md | 0 | 0 | 2 | 19 | 18 | 39 |
| t1-topup.md | 0 | 0 | 0 | 5 | 17 | 22 |
| t2-topup.md | 0 | 0 | 0 | 4 | 4 | 8 |
| t3-topup.md | 0 | 0 | 0 | 5 | 22 | 27 |
| t4-topup.md | 0 | 0 | 0 | 1 | 17 | 18 |
| t5-topup.md | 0 | 0 | 0 | 1 | 1 | 2 |
| t6-topup.md | 0 | 0 | 0 | 4 | 4 | 8 |
| t7-topup.md | 0 | 0 | 0 | 3 | 2 | 5 |
| t8-topup.md | 0 | 0 | 0 | 1 | 3 | 4 |
| t9-topup.md | 0 | 0 | 0 | 2 | 6 | 8 |
| t10-topup.md | 0 | 0 | 0 | 1 | 2 | 3 |
| t11-topup.md | 0 | 0 | 0 | 3 | 0 | 3 |
| t12-topup.md | 0 | 0 | 0 | 2 | 1 | 3 |
| t13-topup.md | 0 | 0 | 0 | 2 | 2 | 4 |
| t14-topup.md | 0 | 0 | 0 | 3 | 5 | 8 |
| t15-topup.md | 0 | 0 | 0 | 3 | 2 | 5 |
| t16-topup.md | 0 | 1 | 0 | 5 | 0 | 6 |
| t17-topup.md | 0 | 1 | 0 | 3 | 8 | 12 |
| t18-topup.md | 0 | 1 | 0 | 2 | 5 | 8 |
| t19-topup.md | 0 | 3 | 0 | 3 | 1 | 7 |
| t20-topup.md | 0 | 0 | 0 | 4 | 15 | 19 |
| t21-topup.md | 0 | 1 | 0 | 2 | 2 | 5 |
| t22-topup.md | 0 | 2 | 0 | 0 | 3 | 5 |
| t23-topup.md | 0 | 2 | 0 | 1 | 1 | 4 |
| t24-topup.md | 0 | 2 | 0 | 1 | 1 | 4 |
| t25-topup.md | 0 | 0 | 0 | 2 | 1 | 3 |
| t26-topup.md | 0 | 2 | 0 | 1 | 1 | 4 |
| t27-topup.md | 0 | 3 | 1 | 0 | 0 | 4 |
| t28-topup.md | 0 | 0 | 1 | 2 | 0 | 3 |
| t29-topup.md | 0 | 1 | 1 | 1 | 0 | 3 |
| t30-topup.md | 0 | 0 | 0 | 3 | 0 | 3 |
| t31-topup.md | 0 | 0 | 0 | 7 | 0 | 7 |
| t32-topup.md | 0 | 0 | 0 | 9 | 0 | 9 |
| t33-topup.md | 0 | 0 | 0 | 2 | 1 | 3 |
| t34-topup.md | 0 | 0 | 1 | 0 | 0 | 1 |
| t35-topup.md | 0 | 1 | 0 | 2 | 0 | 3 |
| t36-topup.md | 0 | 0 | 0 | 2 | 0 | 2 |
| t37-topup.md | 0 | 0 | 0 | 3 | 2 | 5 |
| t38-topup.md | 0 | 0 | 1 | 2 | 2 | 5 |
| t39-topup.md | 0 | 0 | 0 | 1 | 4 | 5 |
| t40-topup.md | 0 | 0 | 0 | 2 | 4 | 6 |
| t41-topup.md | 0 | 0 | 0 | 4 | 2 | 6 |
| t42-topup.md | 0 | 0 | 0 | 3 | 6 | 9 |
| t43-topup.md | 0 | 0 | 0 | 1 | 4 | 5 |
| t44-topup.md | 0 | 0 | 0 | 5 | 7 | 12 |
| t45-topup.md | 0 | 0 | 0 | 1 | 7 | 8 |
| t46-topup.md | 0 | 0 | 0 | 2 | 3 | 5 |
| t47-topup.md | 0 | 0 | 0 | 2 | 0 | 2 |
| t48-topup.md | 0 | 0 | 0 | 4 | 2 | 6 |
| t49-topup.md | 0 | 0 | 0 | 3 | 4 | 7 |
| t50-topup.md | 0 | 0 | 0 | 1 | 6 | 7 |
| t51-topup.md | 0 | 0 | 0 | 3 | 6 | 9 |
| t52-topup.md | 0 | 0 | 0 | 2 | 2 | 4 |
| t53-topup.md | 0 | 0 | 0 | 2 | 3 | 5 |
| t54-topup.md | 0 | 0 | 0 | 0 | 3 | 3 |
| t55-topup.md | 0 | 0 | 0 | 0 | 3 | 3 |
| t56-topup.md | 0 | 0 | 0 | 1 | 6 | 7 |
| t57-topup.md | 0 | 0 | 0 | 0 | 8 | 8 |
| t58-topup.md | 0 | 0 | 0 | 0 | 10 | 10 |
| t59-topup.md | 0 | 0 | 0 | 2 | 8 | 10 |
| t60-topup.md | 0 | 0 | 0 | 4 | 10 | 14 |
| t61-topup.md | 0 | 0 | 0 | 1 | 17 | 18 |
| t62-topup.md | 0 | 0 | 0 | 1 | 19 | 20 |
| t63-topup.md | 0 | 0 | 0 | 2 | 21 | 23 |
| t64-topup.md | 0 | 0 | 0 | 2 | 11 | 13 |
| t65-topup.md | 0 | 0 | 0 | 4 | 25 | 29 |
| t66-topup.md | 0 | 0 | 0 | 0 | 14 | 14 |
| t67-topup.md | 0 | 0 | 0 | 0 | 9 | 9 |
| t68-topup.md | 0 | 0 | 0 | 2 | 27 | 29 |
| t69-topup.md | 0 | 0 | 0 | 1 | 9 | 10 |
| t70-topup.md | 0 | 0 | 0 | 1 | 18 | 19 |
| t71-topup.md | 0 | 0 | 0 | 0 | 11 | 11 |
| t72-topup.md | 0 | 0 | 0 | 1 | 14 | 15 |
| t73-topup.md | 0 | 0 | 0 | 0 | 7 | 7 |
| t74-topup.md | 0 | 0 | 0 | 0 | 25 | 25 |
| t75-topup.md | 0 | 0 | 0 | 1 | 23 | 24 |
| t76-topup.md | 0 | 0 | 0 | 0 | 40 | 40 |
| t77-topup.md | 0 | 0 | 0 | 1 | 22 | 23 |
| t78-topup.md | 0 | 0 | 0 | 0 | 25 | 25 |
| t79-topup.md | 0 | 0 | 0 | 2 | 23 | 25 |
| t80-topup.md | 0 | 0 | 0 | 4 | 21 | 25 |
| t81-topup.md | 0 | 0 | 0 | 3 | 22 | 25 |
| t82-topup.md | 0 | 0 | 0 | 4 | 21 | 25 |
| t83-topup.md | 0 | 0 | 0 | 3 | 22 | 25 |
| t84-topup.md | 0 | 0 | 0 | 3 | 12 | 15 |
| t85-topup.md | 0 | 0 | 0 | 0 | 9 | 9 |
| t86-topup.md | 0 | 0 | 0 | 0 | 5 | 5 |
| t87-topup.md | 0 | 0 | 0 | 0 | 8 | 8 |
| t88-topup.md | 0 | 0 | 0 | 0 | 5 | 5 |
| t89-topup.md | 0 | 0 | 0 | 3 | 3 | 6 |
| t90-topup.md | 0 | 0 | 0 | 0 | 4 | 4 |
| t91-topup.md | 0 | 0 | 0 | 0 | 2 | 2 |
| t92-topup.md | 0 | 0 | 0 | 0 | 1 | 1 |
| t93-topup.md | 0 | 0 | 0 | 0 | 3 | 3 |
| t94-topup.md | 0 | 0 | 0 | 0 | 1 | 1 |
| t95-topup.md | 0 | 0 | 0 | 0 | 2 | 2 |
| t96-topup.md | 0 | 0 | 0 | 1 | 2 | 3 |
| t97-topup.md | 0 | 0 | 0 | 2 | 0 | 2 |
| t98-topup.md | 0 | 0 | 0 | 1 | 3 | 4 |
| t99-topup.md | 0 | 0 | 0 | 0 | 2 | 2 |
| t100-topup.md | 0 | 0 | 0 | 0 | 4 | 4 |
| t101-topup.md | 0 | 0 | 1 | 1 | 2 | 4 |
| t102-topup.md | 0 | 0 | 0 | 0 | 2 | 2 |
| t103-topup.md | 0 | 0 | 0 | 0 | 1 | 1 |
| t104-topup.md | 0 | 0 | 0 | 0 | 6 | 6 |
| t105-topup.md | 0 | 0 | 0 | 0 | 7 | 7 |
| t106-topup.md | 0 | 0 | 0 | 0 | 8 | 8 |
| t107-topup.md | 0 | 0 | 0 | 0 | 6 | 6 |
| t108-topup.md | 0 | 0 | 0 | 0 | 2 | 2 |
| t109-topup.md | 0 | 0 | 0 | 0 | 4 | 4 |
| t110-topup.md | 0 | 0 | 0 | 0 | 2 | 2 |
| t111-topup.md | 0 | 0 | 0 | 0 | 1 | 1 |
| t112-topup.md | 0 | 0 | 0 | 0 | 2 | 2 |
| t113-topup.md | 0 | 0 | 0 | 0 | 7 | 7 |
| t114-topup.md | 0 | 0 | 0 | 0 | 2 | 2 |
| t115-topup.md | 0 | 0 | 0 | 0 | 5 | 5 |
| t116-topup.md | 0 | 0 | 0 | 0 | 1 | 1 |
| t117-topup.md | 0 | 0 | 0 | 0 | 4 | 4 |
| t118-topup.md | 0 | 0 | 0 | 0 | 4 | 4 |
| t119-topup.md | 0 | 0 | 0 | 0 | 3 | 3 |
| t120-topup.md | 0 | 0 | 0 | 0 | 2 | 2 |
| t121-topup.md | 0 | 0 | 0 | 0 | 4 | 4 |
| t122-topup.md | 0 | 0 | 0 | 1 | 2 | 3 |
| t123-topup.md | 0 | 0 | 0 | 0 | 5 | 5 |
| t124-topup.md | 0 | 0 | 0 | 1 | 0 | 1 |
| t125-topup.md | 0 | 0 | 0 | 0 | 1 | 1 |
| t126-topup.md | 0 | 0 | 0 | 0 | 1 | 1 |
| t127-topup.md | 0 | 0 | 0 | 3 | 3 | 6 |
| t128-topup.md | 0 | 0 | 0 | 1 | 1 | 2 |
| t129-topup.md | 0 | 0 | 0 | 0 | 1 | 1 |
| t130-topup.md | 0 | 0 | 0 | 0 | 1 | 1 |
| t131-topup.md | 0 | 0 | 0 | 1 | 3 | 4 |
| t132-topup.md | 0 | 0 | 0 | 1 | 0 | 1 |
| t133-topup.md | 0 | 0 | 0 | 0 | 3 | 3 |
| t134-topup.md | 0 | 0 | 0 | 0 | 1 | 1 |
| t135-topup.md | 0 | 0 | 0 | 0 | 1 | 1 |
| t136-topup.md | 0 | 0 | 0 | 0 | 1 | 1 |
| t137-topup.md | 0 | 0 | 0 | 0 | 0 | 0 |
| **TOTAL** | **0** | **20** | **20** | **284** | **920** | **1,244** |

## Files

- **This report:** `~/workspace/your_files/PDFBrick-1.1-round3-bug-hunt.md`
- **Hunter tables:** `~/workspace/pdfbrick-review/hunters8/` — `h1`–`h9`, `t1`–`t137`, `gate-round3.md` (also in the zip below)
- **Tables zip:** `~/workspace/your_files/PDFBrick-1.1-round3-hunter-tables.zip`
- **Prior rounds (exclusion set):** `~/workspace/your_files/PDFBrick-0.6.0-bug-hunt.md`, `PDFBrick-0.7.0-bug-hunt.md`, `PDFBrick-0.7.1-readiness-check.md`, `PDFBrick-0.8.0-final-readiness-check.md`, `PDFBrick-1.1-bug-hunt.md`, `PDFBrick-1.1-round2-bug-hunt.md`, `PDFBrick-workflow-studio-415fb36-review.md`; tables in `~/workspace/pdfbrick-review/hunters1/`–`hunters7/` and `~/workspace/pdfbrick-review/workflow-studio/`
