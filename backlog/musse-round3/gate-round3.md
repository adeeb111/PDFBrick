# Gate — round-2 and Workflow Studio Highs re-checked at dev-1.1 @ 26b671a

Verified in code by the coordinator (read-only, no live runs). Status only — none of these are counted as new findings.

## Round-2 Highs: 7 FIXED / 1 STILL OPEN

| # | Item | Status | Evidence at the pin |
|---|---|---|---|
| R2-1 | Version bump not done | STILL OPEN | package.json, src-tauri/tauri.conf.json, src-tauri/Cargo.toml all still `1.0.0`; no RELEASE-NOTES-1.1.0.md; CHANGELOG `## 1.1.0 (not released yet)`; windows.yml:113 still throws when RELEASE-NOTES-$ver.md is missing. Third round running. |
| R2-2 | SVG `<use>` dropped on import | FIXED | src/formats/svg-shapes.ts:79-81 handles `<use>` (href/xlink:href resolution, self-reference guard); header comment states parts used again are drawn where used, moved/turned/scaled. |
| R2-3 | `seo:check` fails (82 vs 80) | FIXED | Registry `t({` count is 82; geo/products/pdfbrick.json says "82 PDF tools"; HOW-TO-USE.md says "82 tools"; site/index.html says "82 PDF tools". All four sources agree. (Script not executed — no node_modules; the count mismatch that failed it is gone.) |
| R2-4 | Redaction blackouts misplaced on rotated/flipped pictures | FIXED | src/secure/redact.ts uses `shownMatrix` (display matrix incl. /Rotate and crop box) to map marks; picture path falls back to rasterising the page (raster set, lines 306-375). Commit 76ec5c9. |
| R2-5 | Damaged picture dict aborts redaction | FIXED | Same area: `blackOutImage(...).catch(() => null)` and `if (!xo \|\| !(ref instanceof PDFRef) \|\| !black) { raster.add(i); continue; }`; `redactPageText` wrapped in try/catch (redact.ts:287). Falls back to rasterising instead of throwing. |
| R2-6 | Read-aloud runs after its document is closed | FIXED | src/app/aloud.ts:68-69 `closed(id)` stops the run when its file closes; `isOpen(r.doc)` guards at :73 and :83. Commit 0958e36. |
| R2-7 | Solo `clear()` skips the unsaved check | FIXED | src/app/solo.ts:75 `clear` now calls `A.closeDoc(id, true)` for every open id. |
| R2-8 | Concurrent `openFiles()` opens one file in two tabs | FIXED | src/app/actions.ts: `beingOpened` map keyed by file key; `while (key && beingOpened.has(key)) await beingOpened.get(key)` — the second concurrent open waits for the first, then `openAt(key)` finds it already open. Commit 0958e36. |

## Workflow Studio Highs: 4 FIXED / 1 STILL OPEN

| # | Item | Status | Evidence at the pin |
|---|---|---|---|
| W-1 | Zip64 unpacked-size gate never binds | FIXED | src/bricks/limits.ts `unpackedSize` now handles the zip64 EOCD locator (0x07064b50), reads 64-bit sizes, reads the zip64 extra field (tag 1) for 0xFFFFFFFF entries, and returns Infinity (fail-closed) when the directory does not add up. |
| W-2 | Unvalidated COMMIT marker wedges all future runs | FIXED | src/bricks/safe.ts `marker()` validates the parsed JSON (v===2, name/safeName checks, safe integers, moves restricted to DONE/REVIEW/'In') and returns null on any failure; `recover()` wraps each run in try/catch ("tried again next time"). |
| W-3 | User-stopped run logged as "Done" | FIXED | src/bricks/run.ts:55-63 `done(stop)` handles `stop?.byYou`: half-done work is not a result; files still waiting go back with everything made from them; `stopped`/`byYou` carried in the result. |
| W-4 | Combine preserves active content (secureClean never called) | FIXED | src/bricks/builders.ts:207 imports secureClean; :232 applies it: `secureClean(await out.save(), { ...none, scripts: true })`. |
| W-5 | Rust path-gate symlink check never runs in CI | STILL OPEN | src-tauri/src/bricks.rs:201 still `#[cfg(unix)]` on the symlink test; `cargo test` runs only on windows-latest in all three workflows (windows.yml:54, discovery.yml:58, store.yml:54 — the ubuntu-latest job in discovery.yml:13 does not run cargo test); no TS test exercises the bricks `inside()` gate (no matches in tests/bricks-*.test.ts). |

## Installer signing: STILL UNSIGNED in CI

`.github/workflows/windows.yml` contains no signing step at all (zero matches for "sign"). The only signing is the manual Store flow in `store.yml` (Adeeb signs on his PC with Certum SimplySign); the normal PDFBrick-Setup.exe is never touched by it.
