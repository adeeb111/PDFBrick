# Changelog

Facts only: what each version opens, makes and checks. Created by Adeeb Khan.

## 0.6.2 (2026-11-30)

### Fixed
- Questions wait for the answer again: in the desktop app the confirmations (closing a file with unsaved changes, Redact, Remove pages, Reverse page order, opening a link in a PDF, clearing saved data and the rest) went ahead without waiting for OK or Cancel. They are now asked in PDFBrick's own window, and a test keeps the browser's confirm, prompt and alert out of the code
- Closing the window with unsaved changes asks first (it closed at once), and a reload (F5) no longer freezes the window; crash recovery offers the files back
- Saving works where a filtering proxy (AdGuard and the like) blocks the app's internal channel: Save, and results written to watched folders, failed with "No file was sent"
- Typing a name or note (chart title, sheet name, print settings, passage note, a book's collections) works again

## 0.6.1 (2026-11-30)

### Fixed
- Tables read from a PDF keep their columns in order when a column only appears in later rows
- A release gets only the installer: 0.6.0 also had the web app's files attached by mistake
- No code line ends in a // note any more (code added after one was silently ignored); the Windows build stops on any new one

## 0.6.0 (2026-11-29)

### New
- Brick Graph: Used in, in Sheets, lists every document and page that shows the workbook; Inspect ▸ Sources can list every open document
- Compare files reads any format PDFBrick opens: workbooks cell by cell, drawings and Visio files box by box (moves are not changes), statements, graphs, family trees, Photoshop layers, photo details, DICOM fields, 3D models
- Workflow Studio takes any file in: pictures, workbooks, Word and PowerPoint (with Office or LibreOffice), and text files become PDFs first
- Packet captures: PFCP (N4) and the 5G service-based interface (HTTP/2 with its header table, the service, path, status and key JSON fields)
- A first-run welcome that picks a view, and Learn PDFBrick: nine short lessons, each with a button that does it
- A file whose name says one format and contents another is offered as what it is; CAMT.053 statements, graphs, outlines and maps saved as .xml open by their contents
- Paper to Data keeps the receipt's currency (€, £, ৳, ₹, ¥)
- Benchmarks: big synthetic files through every reader against speed and memory budgets, run in every Windows build
- Make searchable (OCR) reads 21 languages; each is downloaded once, when first used, in PDFBrick Web
- Settings: one page with every choice, including keys, memory and what is kept on this computer
- Draw: diamond and slanted boxes, wrapped box text, curved lines that bow apart; Visio text, colours and line weights
- Sheets: whole columns and rows (SUM(A:A)), ranges through sheets (Jan:Mar!B2) and Excel's defined names; hidden sheets and frozen panes kept
- PowerPoint: tables in text boxes become real PowerPoint tables with their cell formatting; GIF, BMP, WebP and SVG pictures, and turned pictures, come in
- Word: column widths both ways, more picture types, theme colours, tabs and small capitals
- Workflow Studio: Stamp, Flatten form fields, Remove comments, Fit to paper, Add blank pages, Booklet, Reverse and Dark copy steps
- A project inside a PDF keeps each file's bookmarks and attached files

### Fixed
- Excel files are read with the light XML reader: a 100,000-cell sheet now takes about a tenth of the time and a twentieth of the memory
- Saving a project packs it in a worker, so the window stays usable
- Thin boxes (waterfall bars, legend keys) keep square ends
- Opening a damaged project lists what cannot be read and asks before opening the rest; Cancel changes nothing
- Opening a project keeps live items at their saved values and asks before updating them
- A live item never follows a deleted sheet to a new sheet with the same name; it shows as a broken link instead
- Saving a project uses less memory
- Releases work like AdeeboMeter: pushes to main and dev-* make tester builds only; publishing a release attaches the files and sets its title and notes from RELEASE-NOTES-<version>.md
- Thirteen review rounds (about 630 findings) worked through: each fix has a test, and findings that were wrong are recorded as such
- Signatures made with SHA-1 or MD5 are shown as not trusted; the signer's name and reason are read from the signature itself
- The Add password step of a workflow keeps its password in memory only, never with the saved workflow
- Web pages are made self-contained before Office converts them, so the conversion fetches nothing
- Find and replace finds words that are part bold and part plain; long files are compared line by line
- Less memory and less waiting: one copy of each PDF in the page renderer, pictures decoded at their final size, page text and thumbnails reused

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
