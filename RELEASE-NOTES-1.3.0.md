PDFBrick 1.3 for Windows 10 and 11. Installs per user, no admin rights needed. Replaces 1.2.

Download `PDFBrick-Setup.exe`. It is signed by Open Source Developer MdAhasanul Adeeb Khan. While PDFBrick is
new, Windows may still ask once: choose More info, then Run anyway.

## Word, Excel and PowerPoint
- Old .doc, .xls and .ppt files open as today's kinds, without Office. What does not come over is named
- Two versions of a Word file as one with tracked changes, in Compare
- From a sentence: slides, a spreadsheet, a document or a web page, written by the AI model you chose. You see what is
  sent first
- Write shows a map of the document. Notes link to each other with `[[`
- Draw makes sequence diagrams and saves for Visio (.vsdx)

## One app, one top bar
- Sheets, Notes, Web Studio and the other studios open as tabs, under the same bar with Home, Search and Ask
- Sheets has a Home tab with fonts, borders, number formats and Sum. Right-click works on cells, rows, columns and tabs
- A right-click menu in every screen, with Close others and Close all on a file's tab
- Visual notes: say what the page is about or paste your text, and it is laid out like handwriting
- Draw keeps a signature, logo or banner to drop into Write, Slides and Notes

## Ask with your own model
- Connect Claude or another model with your key, or one on this PC, and it answers, summarizes and helps you write
- "This letter" looks only at the file that is open. You see text from your files before it is sent, or turn that off

## Fixed
- Word to PDF: pictures could be missing when PDFBrick made the PDF itself; Windows drawings (WMF, EMF) show now
- 86 problems found in 1.2 by a tester, in Excel files, OCR, printing, PDF tools, projects, Word, Slides and Web Studio
- Word files keep clause numbers, cross references, columns, sections and form answers when a word is changed
- PowerPoint files that are not wide screen keep their size when saved
- Sheets, Database and Dashboard read an amount such as 1.250 € the same way, and say so when it could be read two ways
- Unsaved work in Sheets is offered again after a crash
- Terminal: rm, mv, cp and > could remove or overwrite files that a shell leaves alone
- Compare and Remove repeated pages see a single changed digit
- Sheets: VLOOKUP and MATCH with blank rows below the table, MAXIFS, DSUM, percentiles and time totals gave wrong numbers
- Redact: words could stay in hidden parts of a file, or in a kept copy
- CSV files keep codes such as 00012 and 16-digit numbers as written
- Tables to Excel: amounts stay in their own column, with their minus sign
- Memory is given back when files are closed, and while a small one stays open
- An older save can no longer replace a newer one
- The last words typed are always saved, also with Ctrl+S right after typing
- Draw: words can be typed with a mouse again. Undo brings drawings back
- Long Word files open and save 2 to 4 times as fast. A PDF is read once when it opens, not four times
- Security: hostile PDFs, projects and web pages, and what an AI app connected to PDFBrick can do. The list is in
  CHANGELOG.md

## Your files
- Pick several files, gather them on a Shelf, preview with Space, and rename with Undo
- Small icons show what is locked, signed, a form or has attachments
- History shows a document's versions and the numbers that changed
- Correct who a file is from, and files like it follow

## Safer saving
- Before Save writes over a file, the version there is kept (Save as keeps none). Put it back from History (2 GB at most, on your PC)
- Redact leaves no kept copy behind. Clear them all in Settings › Privacy and data

## AI apps (off until you turn it on)
- Choose Your agent at the top of Ask. Ask stays, and answers offline
- An AI app can search a folder you choose, fill in a form and redact. New files only, yours stay as they are
- It can read, change, make and check Word, Excel and PowerPoint files. You keep or undo each change when you open the file
- Words AI never sees: names or amounts that get a mark in their place. An app that opens a file without PDFBrick still
  sees them
- It can run a workflow, but PDFBrick asks you first, in its own window. Enter and Escape mean no
- Long PDFs are read a few pages at a time

## Also new
- OCR reads scans that lie sideways or upside down, and passes quickly over photos without words
- Cancel for PDF to images, PDF to Word, Compress and about 20 more long tools
- Sheets knows bond, depreciation and matrix functions such as PRICE, YIELD, VDB and MDETERM
- Draw: Mermaid diagrams keep their parts (subgraph), each in its own direction
- Search finds short plurals: fee finds fees
- Ask a notebook: answers quoted from its pages and sources, each with a link to where it came from
- Convert reads the PDF back and says if words or numbers are missing
- Ask says how many files it searched when it finds nothing
- Chart to table (experimental): the numbers of a bar or line chart, below zero too

The full list is in CHANGELOG.md.

Report problems: https://github.com/adeeb111/PDFBrick/issues
