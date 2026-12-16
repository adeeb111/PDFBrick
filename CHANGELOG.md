# Changelog

Facts only: what each version opens, makes and checks. Created by Adeeb Khan.

## 1.2.0 (16 December 2026)

### Setup
- The setup card no longer stops answering while it unpacks. In 0.6.0 to 1.1.0 Windows could say "PDFBrick is not
  responding" and offer to close the setup half way
- The card shows each step and ticks it when it is done, when installing and when removing
- An older version is updated in place: one entry in Windows' list of apps, settings kept. The program file is swapped
  in whole at the end, so a setup stopped part way leaves the old one working

### WebBrick: a website in one file (.brickweb)
- Opened without unpacking: scripts off, nothing fetched, every file checked against its hash when read
- Changes go to a draft: before and after, taken back by step, kept as a new version or thrown away
- Check: links, missing and unused files, trackers, weight, search, accessibility, phone layout, contrast
- Improve: phones, tables, old markup, trackers, colours and fonts everywhere, a shared top, menu and foot
- Web archives (WACZ, WARC) open as websites; two versions compared side by side
- Out as a .zip, a folder, or a PDF with links, searchable words and bookmarks (up to 1,000 pages; it says when pages
  were left out)
- A save into a folder that is stopped part way, by a crash or a power cut, is taken back the next time the folder is
  opened
- The "ready to go online" mark holds for the website and the tests it passed; changing either removes it
- Films up to 1 GB play in the page

### Saving and redacting
- Every page is compared before a change to a PDF is kept, its colours and transparency too
- A save replaces only the version it was made from; a file another program changed meanwhile is put back
- A chart, SmartArt, embedded file, video or pivot table that would be lost is asked about before saving over the file
- Redact: a Confidential choice, where attached files go and no older version or crash copy is kept
- Crash copies together take at most 1 GB
- The check after Redact says when Ask's memory, the search index or the crash copy could not be cleared
- A page that could not be drawn for the comparison is counted and said, not passed over
- An automation that was stopped knows its results by their contents, not their names

### Assistant and releases
- Ask answers with the newest MindBot (15 December). When several files of one kind fit, such as two bills, it answers from the newest and says so
- Fixed: Ask said "There is no text to sum up there" for an open Word or PowerPoint file. It reads them now
- Fixed: a file opened from Explorer while Sheets or a website was in front opened behind it without a word. PDFBrick says so and offers to show it
- AI apps are kept to the Documents folder unless another is named. `pdfbrick mcp --any-folder` allows every file
- Each build carries a public statement of the commit it was made from

## 1.1.0 (14 December 2026)

### Office files without Office
- Word, PowerPoint and Excel files saved back into their own file: what was not changed stays as Office wrote it
- Write: headers and footers, footnotes, sections, tracked changes, comments, cross-references, citations, equations
- Sheets: sort and filter, conditional formatting, data validation, tables, pivot tables, spilled formulas, charts
- Sheets in French and Spanish: formulas typed and shown with the names used there (SOMME, BUSCARV); the file keeps the
  English names, as Excel's files do, and English names still work
- Slides: masters and layouts, charts, transitions, presenter view
- Slides: F5 presents from the first slide, Shift+F5 from this one; speaker notes in a strip under the slide, never
  drawn on it, and left out of every PDF, print and share of the deck
- Sheets: Save and a saved or unsaved mark; a CSV is saved back into its own file; cells keep their line breaks
  (Alt+Enter adds one) and their style when their value changes
- Word, PowerPoint and Excel to PDF without Office, in PDFBrick Web too
- Notes: notebooks of their own (BrickNote)

### PDF
- Split and Extract make a new file without the whole document's attached files (Merge keeps them); named
  destinations are kept for the pages carried
- Form answers in and out: JSON, CSV, XFDF and FDF
- Inspect: Structure, Fonts (Font Doctor), Size, Preflight, earlier versions saved inside a PDF, Before sending, Side by side, Sources
- Bengali, Hindi and other joined scripts stored wrongly in a PDF (Word with Vrinda or Nirmala UI) read from the shapes drawn
- Text read letter by letter, so copying, searching and editing keep the words; OCR in 37 languages

### Your files
- Add folders once: every file is listed by its name at once, then read for its words a little at a time, small
  files first; sorted into categories (Bills, Statements, Letters…); one index for Your files, the search and Ask
- Rechecked every 3 days or every week, or with Recheck; shows when it was last checked
- Files kept only in the cloud are listed by name and never downloaded, unless Read files kept in the cloud is on
- Clearing the index, redacting a file, recycling it or removing its folder while it is being read never puts its
  words back; a changed file that cannot be read is said, and keeps only its name until it is read again

### Ask PDFBrick
- A panel at the side of every screen (Ctrl+.): questions about the files in your folders, each answer with its file and
  page; no AI model needed, and nothing leaves the computer without one
- Ask is a pilot, answered by MindBot on this PC: it reads the open files (every tab) and Your files; it asks which
  folders it may read only when you press Add folders, with none ticked
- Questions about a workbook (open in Sheets, attached, or named): totals, averages, counts, the highest and lowest, by
  a column or a month, worked out by Sheets' own formulas, with the formula shown
- Questions about PDFBrick itself: what it does, how it works, and its source code, file by file
- Requests ("combine the March invoices into one PDF") become a flow of bricks to check before it runs

### Assistant and other AI apps
- The Assistant (Windows app) works with an AI service or a local model the person sets up; a window shows exactly what
  is sent, and nothing goes before Send
- `pdfbrick mcp`: an AI app on the PC can use PDFBrick's tools, kept to chosen folders with `--folder`

### Saving
- Windows app: every file a tool makes goes through Save as and is written to the folder chosen, never quietly to
  Downloads; the message says where, and **Open** opens that file, so Ctrl+S saves back into it
- Ctrl+S on a Word, PowerPoint or Excel file opened from disk saves back into it in its own format; when PDFBrick
  would drop parts of the file, it asks once, with Save a copy as the default; a file changed elsewhere is never
  written over
- Windows offers PDFBrick in Open with for .docx, .pptx, .xlsx and .xlsm (never made the default); uninstalling
  removes it
- After a tool saves one file PDFBrick opens, the message has **Open**

### Learn how this tool works
- A card for each of the 82 tools: a question, a drawing, the steps, While it runs, If it fails and Read more, each
  line checked against the tool's code; follows the accent colour and dark mode; a sheet on phones

### Updates and privacy
- Settings › About › **Check for updates**: one look at the newest GitHub release, only when pressed; every copy,
  the Store's included, downloads the new version from pdfbrick.com
- Privacy page: the Assistant, the update check, and the Store installer served through Cloudflare

## 1.0.0 (2026-12-02)

The first stable release. Three rounds of release testing of 0.8.0 (first-time-user and senior testing on Windows, the
web and phones, plus independent code reviews), all fixed.

### Final release testing
- Chinese, Japanese and Korean text and symbols such as ✓ in PDFs made by Write and in filled form fields (fonts are
  included; PDFBrick Web fetches them only when such text is used); a warning names any character still left out
- Closing a file with changes asks Save, Don't save or Cancel; Cancel is the default
- Office files keep their own name on the tab; Save as offers PDF, Word, PowerPoint or Excel
- Phones: Fill in a form, Go to page, Search, a way back from Full layout, 40 px tap targets
- Office conversion cleans outside links by content (renamed files, RTF fields and templates, linked objects, every
  attribute holding an outside address); a part it cannot check is not converted
- An operation that runs too long now stops its work, not only its wait
- Installing while PDFBrick is open asks to close it; uninstalling removes every right-click entry and the list of
  opened files; the publisher reads Adeeb Khan
- Translations: Draw, Write, Sheets, Slides, Story and Inspect named in French, Spanish and Bengali

### Saving and files
- A tab never saves over a newer save of its file made outside PDFBrick; it asks first
- Damaged PDFs open as a "(repaired)" copy with the pages that could be read; a cut-off file gets a plain message;
  password-protected files are never called damaged
- Ctrl+Shift+S is Save as; Word, Excel and other exports ask where to save, and a failed save says why
- Device names (CON, NUL, …) are refused as file names; crash copies of big files are made sooner and on close

### Safety
- Signatures inside another file never verify; weak certificate hashes are flagged
- Redact does not pass, and leaves the file as it was, while an attached file still has the words
- Redact also cleans comments, form fields, properties and alternate text, keeping its boxes and the file dates
- Secure Export and Detective catch XFA scripts, 3D content and hidden links; Office conversion never fetches linked files

### Screens and languages
- "Find in this file" searches only that file; the top box searches every open file
- Right-to-left arrows and Sheets cells; numbers, dates and notes in the chosen language
- Phones: one Back button in Sheets, the language row, Back on every screen
- A page jumped to in a big file is drawn first

## 0.8.0 (2026-12-02)

Everything since 0.7.0: a production-grade test on a real PC (524 findings) and an independent code review, both
fixed, and the whole app in five more languages. (0.7.1 was prepared but not released; its fixes are here.)

### Languages
- The whole app in French, Spanish, Arabic, Bengali and Simplified Chinese: every screen, message, tool, report and
  count (about 4,500 phrases each, plural forms per language); Automatic follows Windows
- A language menu at the top of the window, beside View: each language in its own name, one click from any screen;
  Settings ▸ Language sets the same choice, and nothing reloads (open files, undo and the Terminal stay)
- Arabic reads right to left everywhere: Sheets' grid (column A on the right), Compare, lists, arrows and undo; names
  and file names inside a sentence keep their order
- Dates, numbers and amounts are written the way the chosen language writes them; a PC set to Traditional Chinese gets
  English rather than the Simplified translation
- Left in English on purpose: Terminal commands and output, command-line text, file and format names, keys, text
  written into PDFs and template samples

### Safer
- PDFBrick reads only files you chose (Open, drag and drop, Recent, folders you granted)
- Redact also takes the words out of bookmark titles, alternate text and form answers under the marks, and its check
  looks there; Mark all says where else the words are
- Secure Export removes hidden layers fully, action chains, attached files, sounds and movies, thumbnails, flattened
  forms, and (new option) bookmarks and alternate text
- PDF Detective reports script, file and media links and actions; signatures: text added in the unsigned gap makes a
  signature not valid, and signed files keep their form so other readers see the signature
- Office to PDF leaves no copy behind, stops Office after a time-out and fetches nothing linked; the other office
  suite converts with a throwaway profile (no linked content, no macros)
- Photos in PDFs carry no camera details; file names written to disk drop direction marks and Windows device names

### Faster
- Calls between the window and the PC use the fast channel again: a 27 MB file reads in 2 s instead of 10 s, and a
  108 MB file opens (it froze the app before)
- The Font menu opens at once; Print Studio redraws after a change instead of before; Detective reads each page once;
  page pictures have a size limit; large reads and writes run off the window

### Saving and recovery
- A save cut short never damages the file; crash copies come back after a crash, and Clear crash copies keeps those of
  files open now with unsaved changes; the same work is not copied twice, big files less often
- Undo after flattening a drawing keeps it unsaved; undo history stays within its memory budget
- Projects: parts checked one by one, saved only when written

### Better results
- Page tools keep bookmarks, form fields and labels; Fit to paper keeps forms fillable; Booklet keeps bookmarks, links
  and the title
- Word, Excel and PowerPoint open and save: styles, lists, sections, number formats, hidden rows, notes, tables and
  shapes; Sheets formulas match Excel; Visio and draw.io import and export more faithfully
- Readers for damaged and cut-short files give plain messages; EPUB, statements, calendars, contacts, maps, DXF, 3D,
  Parquet and SPSS read more files right
- Packets: filters, capture files and protocol details read right; Make searchable copies Arabic and Indic text as read
- Print Studio: margins, posters, two-sided and page boxes; label sheets named by size

### App and phone
- The file's name in the window title, F11 full screen, file tabs by keyboard, Reset all settings
- Phone: Back closes what is on top before leaving; Sheets has a back arrow; a signature lands only on its page; pages
  redraw when the phone turns; Cancel in the page editor asks before throwing marks away
- Website: Download button on phones, offline pages, "nearby sharing" instead of product names

## 0.7.0 (2026-11-30)

Everything since 0.6.1, grouped by what it is for. (0.6.2 was prepared but not released; its fixes are here.)

### Printing
- Print Studio: eight ways to print (standard, several a sheet, booklet with signatures, poster with cut lines, handouts, photos in passport sizes, labels and cards, engineering at scale); one vector print-ready PDF is the preview, Save as PDF and what prints
- Print Doctor checks paper fit, fonts, picture resolution, thin lines, pending redactions, blank and dark pages, content near the edge and QR codes too small; fixes change only the print copy
- Ink and paper estimate from the sheets themselves, against your own prices; presets, the printer's own queue and cancelling your jobs
- Marks for the printout only: highlights, boxes and black covers dragged on the preview; the file is not changed (a cover hides on paper only; Redact removes)
- The same part of every page; settings in sections that fold, each with a line of what it is set to
- Grayscale greys the pages themselves (text stays text, the file keeps its size); it shows in the preview and Save as PDF too
- Print several files as one job; watermark chips (Confidential, Draft and more)

### Reading
- Library with covers, collections and Continue reading on the start screen; it remembers your page per book
- Read aloud skips headers and footers, resumes at the sentence, jumps by chapter and has a sleep timer; reading ruler, spotlight, magnifier and auto-scroll
- Study cards (spaced repetition) printed as two-sided cards; collected passages and a Research Board
- A Home tab (the house) for the start screen while files stay open; pin a tab and it opens each time PDFBrick starts

### Forms, scans and screenshots
- Form Studio: place, move and resize fields; rules (calculations, what a field accepts, needed, show-if); answers in and out as JSON, CSV or XFDF; fill forms from a spreadsheet; compare filled forms
- Scan Studio: scanners through Windows' own scan window, page edges found, duplicates and blank pages caught, a new document at each QR separator sheet
- Screenshot Studio: capture or paste, mark boxes, arrows and steps, black out (burnt into the pixels), make a how-to PDF

### Automation
- Every tool runs from the Terminal by its name, with its window's settings as flags (TOOL --help); several files at once; --dry-run; results to tabs or a folder
- Folders you grant with mount pick appear in the Terminal as /mnt/NAME (read-only unless you allow writing; nothing is overwritten)
- pdfbrick.exe on the command line: pdfbrick run TOOL FILE.pdf -o OUT, pdfbrick check, pdfbrick flow, pdfbrick tools --json; exit codes for scripts; it never starts other programs
- check: what a document must be before it goes out (pages, text, fonts embedded, no personal details, no JavaScript, signed, fields filled, size), PASS or FAIL each
- Workflow Studio exports a workflow with a PowerShell script that runs it on a folder; record start in the Terminal keeps what you do in tool windows as a script
- jq, bc, numfmt, file, strings, xxd, hexdump and od in the Terminal

### Templates and app
- Posters and flyers: event poster, sale flyer, notice, lost sign, menu, workshop flyer with a QR code, business cards, folded card
- The Home workspace tab is called File; icons in menus and pickers; results as bars (Compress, blank pages, OCR); a Studios link on the start screen; a shorter Edit ribbon
- Network map from packet captures; project status card in Inspect ▸ Sources; the maple leaf in the logo, drawn simpler at small sizes

### Fixed
- Questions wait for the answer: in the desktop app closing a file with unsaved changes, Redact, Remove pages, Reverse, opening a link in a PDF and clearing saved data went ahead without asking
- Closing the window with unsaved changes asks first, and a reload (F5) no longer freezes the window; crash recovery offers the files back
- Saving works where a filter such as AdGuard blocks the app's internal channel (Save stopped with "No file was sent")
- Typing a name or note (chart title, sheet name, print settings, a passage note) works again
- Dark mode: the page box, main buttons, icons on accent and watermark chips are readable
- Remove comments and Fill a form with nothing to do leave the file unchanged; OCR says when every page already had text
- A long file scrolls without rewriting every thumbnail on each page turn

## 0.6.1 (2026-11-30)

### Fixed
- Tables read from a PDF keep their columns in order when a column only appears in later rows
- A release gets only the installer: 0.6.0 also had the web app's files attached by mistake
- No code line ends in a // note any more (code added after one was silently ignored); the Windows build stops on any new one

## 0.6.0 (2026-11-29)

Everything since 0.5.0, grouped by what it is for.

### Reading and review
- PDFs open in a reading view: a simpler bar, contents, working links, back to the last page read, page tints, page layouts
- Highlight and note while reading; read aloud; a Read button wherever a PDF shows; zoom and hand tool
- PDFBrick can be the default PDF app on Windows; a full print window
- Locked PDFs open (after the password); find and replace finds words that are part bold and part plain

### Making documents
- Templates page on Home with Word, Excel and PowerPoint tabs: document, slide and drawing templates for each View
- Finishing touches for any document: logo, drawing, marks, page colour, password; Print
- Diagrams tab: diagrams for each View, and one-click dashboards from data
- Make searchable (OCR) reads 21 languages; each is downloaded once, when first used, in PDFBrick Web
- Paper to Data keeps the receipt's currency (€, £, ৳, ₹, ¥)
- Draw: diamond and slanted boxes, wrapped box text, curved lines that bow apart; Visio text, colours and line weights
- Sheets: whole columns and rows (SUM(A:A)), ranges through sheets (Jan:Mar!B2) and Excel's defined names; hidden sheets and frozen panes kept
- PowerPoint: tables in text boxes become real PowerPoint tables with their cell formatting; GIF, BMP, WebP and SVG pictures, and turned pictures, come in
- Word: column widths both ways, more picture types, theme colours, tabs and small capitals

### Projects and sources
- Brick Graph: Used in, in Sheets, lists every document and page that shows the workbook; Inspect ▸ Sources can list every open document
- A project can live inside a PDF, keeping each file's bookmarks and attached files; a newer project in a PDF is noted
- Opening a project keeps live items at their saved values and asks before updating them; it asks before a project's story replaces yours
- A live item never follows a deleted sheet to a new sheet with the same name; it shows as a broken link instead
- Opening a damaged project lists what cannot be read and asks before opening the rest; Cancel changes nothing
- Saving a project packs it in a worker with less memory, so the window stays usable

### Network
- Packet captures: PFCP (N4) and the 5G service-based interface (HTTP/2 with its header table, the service, path, status and key JSON fields)
- Wireshark display filters and colouring rules
- Device icons follow the View; ready network pieces in Draw

### Files and tools
- Compare files reads any format PDFBrick opens: workbooks cell by cell, drawings and Visio files box by box (moves are not changes), statements, graphs, family trees, Photoshop layers, photo details, DICOM fields, 3D models
- 30 more tools, among them certificate signing and checking, watched folders and Photos on a map
- Tools by question, a ? tip on every tile and tool, and "Try it in your browser"
- Workflow Studio takes any file in (pictures, workbooks, Word and PowerPoint, text become PDFs first) and has 18 steps, including Stamp, Flatten form fields, Remove comments, Fit to paper, Add blank pages, Booklet, Reverse and Dark copy
- A file whose name says one format and contents another is offered as what it is; CAMT.053 statements, graphs, outlines and maps saved as .xml open by their contents
- One search box for tools, files and text; next steps after each tool; progress and Cancel on long work; safe save, flatten and continue
- Terminal becomes a shell with text tools (grep, sed, awk, sort and more) working on files in its own ~

### App, setup and website
- A first-run welcome that picks a view, and Learn PDFBrick: short lessons, each with a button that does it
- Settings: one page with every choice, including keys, memory and what is kept on this computer
- Back and Forward; the tool row folds away
- Setup without the wizard: a small card while it installs; one download, PDFBrick-Setup.exe
- Report a problem fills in the bug form with the build's identity
- Benchmarks: big synthetic files through every reader against speed and memory budgets, run in every Windows build
- Website: the tool grid is the home page and opens each tool in the browser app; questions answered; works offline once opened

### Fixed
- Excel files are read with the light XML reader: a 100,000-cell sheet now takes about a tenth of the time and a twentieth of the memory
- Thirteen review rounds (about 630 findings) worked through: each fix has a test, and findings that were wrong are recorded as such
- Signatures made with SHA-1 or MD5 are shown as not trusted; the signer's name and reason are read from the signature itself
- The Add password step of a workflow keeps its password in memory only, never with the saved workflow
- Web pages are made self-contained before Office converts them, so the conversion fetches nothing
- Long files are compared line by line
- Less memory and less waiting: one copy of each PDF in the page renderer, pictures decoded at their final size, page text and thumbnails reused
- Thin boxes (waterfall bars, legend keys) keep square ends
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
