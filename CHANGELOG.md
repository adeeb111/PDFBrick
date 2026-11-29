# Changelog

Facts only: what each version opens, makes and checks. Created by Adeeb Khan.

## Unreleased (next: 0.6.0)

### Fixed
- Opening a damaged project lists what cannot be read and asks before opening the rest; Cancel changes nothing
- Opening a project keeps live items at their saved values and asks before updating them
- A live item never follows a deleted sheet to a new sheet with the same name; it shows as a broken link instead
- Saving a project uses less memory
- Releases work like AdeeboMeter: pushes to main and dev-* make tester builds only; publishing a release attaches the files and sets its title and notes from RELEASE-NOTES-<version>.md

## 0.5.0 (2026-11-28)

Tester pre-release for Windows 10 and 11.

### New
- Views (Everyday, Office, Network engineer, Developer, Student and research, Media and design) set which packs, start tiles and tabs come first
- File Passport: every file opened from another format keeps a report of what came in and what was left out (Inspect ▸ Imports)
- Inspect ▸ Sources: where every chart, number and picture came from; live items ask before taking newer values
- Paper to Data: scanned or photographed receipts, statements and printed tables into a workbook, unsure values marked, receipt items checked against the printed total
- Formats: Photoshop, camera RAW previews, SPSS and Stata, MOBI, mail (.eml, .mbox), Parquet, Jupyter notebooks, DXF, DICOM, STL/OBJ/GLB, HAR, GraphML and GEXF, OPML, GEDCOM, CBZ, CAMT.053
- Draw: looks (Pencil, Whiteboard, Blueprint, Chalkboard, Notebook, Marker, Ink), wired and wireless network link types with a legend, ready network pieces
- Website at pdfbrick.com

### Fixed
- Readers run in a worker with a time limit and a 1 GB size limit; a file whose contents don't match its name is refused with what it really is
- Damaged-file tests for every reader; Office round-trip tests for Word, Excel and PowerPoint
- Project files are checked before unpacking and verified before saving
