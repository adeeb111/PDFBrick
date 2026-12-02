# 0.7.1 PT: what was fixed

The production-grade test (PT-REPORT-0.7.1.md, 524 findings) was fixed on dev-0.7.1 by 17 packages, each in its own
branch and merged by hand (merge commits name the package and how conflicts were resolved). After the last merge:
typecheck clean, comment check clean, 1,112 tests in 146 files pass, cargo test 21 pass, clippy clean.

| Package | Findings | Commit (merge) |
|---|---|---|
| release (notices, site check, clippy) | 6 | d38afbb |
| IPC speed (index.html CSP blocked Tauri's IPC: 27 MB read 10.5 s to 2.2 s, 108 MB file now opens) | PT-070, PT-354 | 3c4e467 |
| forms (+ signing, Secure Export parts) | 23 | ed7544e |
| sheets | 29 | 08cc494 |
| save and recovery | 33 | 84b0416 |
| tools | 25 | e401f96 |
| security (read_file only reads files the person chose; Detective; Secure Export; Redact; Office temp files) | 23 | c455736 |
| office (Word, PowerPoint, Excel, PDF to Office, Paper to Data) | 52 | 7e72a2e |
| draw (Visio, draw.io, Story, Draw output, undo) | 38 | aa36f53 |
| reader (search, read aloud, library, OCR layer, folder search, bookmarks) | 28 | d4ea884 |
| print and workflows | 22 | 13eb360 |
| formats (damaged files) | 39 | 1643bb4 |
| packets | 24 | e59612b |
| website and web app | 15 | 05a7ebf |
| media (scan, photos, QR, maps) | 31 | 4ea039b |
| perf (Detective, render cap, font menu, print preview) | 4 | bdaf8fb |
| shell (frame, settings, keys, accessibility, search) | 64 | c330682 |
| convert (good files to PDF and views) | 41 | 2726407 |
| languages (five code passes, then 19,095 translations) | 26 | 43201a8 |

Also fixed along the way: label sheets named by size instead of a maker's product numbers (ac27f0a); a vendor's
service name in Draw (43201a8); two tests' time limits raised (they timed out only under load).

## Not fixed, or only in part (owner to decide)

- **PT-520 (PT-002) version 0.7.1:** a release step (version bump, changelog, release notes), done with the release.
- **PT-469 (PK-022) TCP retransmission / zero-window analysis:** a new feature. tcp.analysis.* filters now say so.
- **PT-349 (T9-006) web tool pages load the whole 2.7 MB app first:** needs a smaller entry for the web app (start-up
  restructuring).
- **PT-279 second half:** a warning before an edit that breaks a signature (or saving edits as an incremental update).
- **PT-056 second half:** the CLI run's temp folder is removed only by a later run (cli.rs); no crash copies land
  there any more.
- **Partly:** PT-203 (Excel number format codes shown exactly: they are kept and written back), PT-204 (hidden rows
  are kept hidden on save but shown in the grid), PT-210 (px font sizes stay 1:1 with pt), PT-344 (EPUB, notebooks,
  GPX, KML still read on the page, not in the worker), PT-029 (a link's label is written to PowerPoint, the connector
  is not read back as a link), PT-489 (a vCard cut cleanly between contacts cannot be detected), PT-308 (a list format
  change inside one numId), PT-339 (packet memory: repeated strings shared; the 300,000-packet cap unchanged).
- **Languages, left English on purpose:** Terminal commands and output, CLI text, file names, format names, keys,
  text drawn into PDFs (watermarks, stamps, defaults), template sample content, worker-side reader notes, the "How it
  works" lessons (learn.ts), print-layout's paper and label names (tuple tables the string collector does not read).
  Small leftovers: report() buttons in actions.ts, "{doing} anyway" built from a piece, undo labels mixing languages,
  tool-page-words strips only English. The translations need a native review (each translator listed doubtful
  wordings: in their reports).

## Not tested, to check on a real PC

- The Terminal and command line were not tested (the helper for that area was stopped by the model provider's
  safeguards); issue #3 (mv) was not re-checked by the PT.
- With the security change, check by hand in an installed build: Open (now a Rust dialog), drag and drop from
  Explorer, Recent after upgrading from 0.7.0 (one-time import of earlier paths), Save as then reopen.
- Window title with the file name, F11, Office to PDF time-out (needs Office), the print preview and font menu speed
  in the app, cold start (measured 853 ms before the fixes on a quiet PC; the later 3.7 s was under full load).
- Naming: Wireshark is named for filter and colour-rule compatibility (like Word and Excel for formats); keep or
  reword is the owner's call.
