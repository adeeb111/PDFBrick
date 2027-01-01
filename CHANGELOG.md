# Changelog

Facts only: what each version opens, makes and checks. Created by Adeeb Khan.

## 1.5.0 (in work)

### New
- Raspberry Pi: the program PDFBrick's page stands in can ask for a PDF of a Word, Excel, PowerPoint or CSV file, without
  anything being opened. It hears what the PDF leaves out, or why there is none
- A PDF that PDFBrick makes of a Word file has the file's charts, drawn from their numbers

### Fixed
- Raspberry Pi: pictures are in the PDFs it makes. All of them were missing, without a word

### Changed
- A PDF opened with its password keeps that password, and its author's limits, when it is saved. One opened with a
  certificate stays locked for the same people. Remove password takes either off. A project no longer takes in such a file,
  since it would hold it unlocked
- Every PDF locked with a password is opened again before it is handed over, in Tools, workflows and Save: when the lock did not
  work, it is an error and no file is made
- Add password and Lock for certificates never allow more than the author of the PDF does
- Signing in to a rights server asks for the code from the person's phone, for accounts that have one

## 1.4.0 (December 2026)

### New
- Linux (x64 and ARM64, with Raspberry Pi OS): .deb and AppImage. Printing through CUPS, AI keys in the desktop's password
  store, LibreOffice conversions held in a sandbox without network or the person's other files
- The kit: PDFBrick's readers and drawing without a window, for programs, on Node 22 (identify, readText, renderPage, draw,
  photoInfo, openPhoto)
- HEIC, AVIF, TIFF, Photoshop and camera RAW pictures open by their contents, up to 120 million pixels, and go into PDFs,
  notes, drawings and the photo map
- Anything to Markdown, with its pictures and videos: in Tools and with `pdfbrick --markdown`. On Windows from the right-click
  menu too
- Workspaces: every version of a document in a folder, and changed copies brought together
- Phone to PC: any file by a code on the screen, allowed on the PC. A print counter for shops
- Mermaid colours on the page in Draw and in PowerPoint, Visio and draw.io files; sequence diagrams and groups in Visual notes
- Phone: new Home, Write, Slides, Sheets and Scan
- A Protect tab: Password, Certificates, Sign, Redact, Clean copy and For people
- PDFs locked for people's certificates (Adobe.PubSec) open with the person's own .p12 or .pfx file, and can be made
  (AES-256, RSA certificates). Elliptic-curve certificates are not supported yet
- What a PDF's author does not allow (printing, copying, editing, comments, forms, pages) is kept to in the window, the
  Terminal, the command line and for AI. The password that changes its permissions lifts it. Reading always works.
  Folder search finds a PDF that does not allow copying by its name only
- Protect for people (experimental): a copy that chosen people or groups open, until a day, with the reader's name on the
  pages, and access that can be taken away. It needs a rights server of your own
  (https://github.com/adeeb111/pdfbrick-rights). The document never goes to the server

- Workflow Studio: Lock for certificates, Sign with certificate and Redact as steps. Your own certificate and its password are
  kept only until PDFBrick closes
- Protect for people also from the Terminal, the command line and AI apps: you sign in yourself (rights in ADDRESS in the
  Terminal), and nobody gets access without your yes

### Fixed
- Sheets: a code typed as 007, or a number of 16 digits or more, is text from the moment it is typed, as it is saved, so a
  total stays the same. A date worked out by a formula is a date in the Excel file too
- Bold set with the Bold button is kept in PowerPoint files
- What is drawn on a Word document cannot be kept in a Word file: PDFBrick says so and asks before saving
- A Word document's pictures stand in their place in Draw
- Database: Tab goes to the next cell, and a button pressed while a cell is being typed in does its work
- Save waits for a highlight that is still being put into the PDF. Repair mends files whose end is missing
- Damaged JPEGs are shown past the damage, in PDFs too
- Sheets and Notes follow a change of language at once
- The library behind certificates and signatures (node-forge) is at 1.6.0: security holes made public on 28 December
- The Open window on Windows lists TIFF pictures, OpenDocument slides, and text and code files, and opens them
- A workflow where a file failed stays in front with the reason, when its results open here
- The names of the main tabs stay on one line in a narrow window and on a phone
- Ask: a question about the invoice on screen is answered from it. With folders indexed, the open file was left out, and
  the total of another invoice could be given
- A PDF under a publisher's DRM is said to be protected, and by which system. It could be called damaged. Open in Acrobat
  is offered when Acrobat is on the PC, and otherwise another app
- Your files lists PDFs PDFBrick cannot read, and files over 100 MB, by name. They were left out

## 1.3.0 (December 2026)

Holds everything made for 1.2.1, which was not released.

### New
- Old Word, Excel and PowerPoint files (.doc, .xls, .ppt) open as today's kinds without Office on the PC: text, styles,
  tables, notes, tracked changes, formulas, charts and pictures, Windows drawings (WMF, EMF) too. What does not come over
  is named, and the old file stays as it is
- From a sentence: slides, a spreadsheet, a document or a web page, written by the model you chose and laid out by PDFBrick
- AI apps on your PC: `read_office`, `change_office`, `create_office`, `check_office` and `page_pictures`. When you open a
  file an AI app changed, each change is shown to keep or undo
- Words AI never sees: a list of names or amounts that get a mark in their place, and are covered in page pictures
- Two versions of a Word file as one with tracked changes, in Compare and with `pdfbrick office compare`
- Write: a map of the document's headings. Notes: links between pages with `[[`, and which pages link here
- Draw: sequence diagrams, flowcharts from Mermaid text, and saving as a Visio file (.vsdx)
- `pdfbrick office read`, `change`, `new`, `compare`, `check` and `pictures` on the command line
- Sheets, Notes, Web Studio, Story, Workflow and Data open as tabs under one top bar, with Home, Search and Ask
- Sheets: a Home tab with fonts, borders, number formats, merge and Sum; right-click on cells, rows, columns and sheet tabs;
  cells are clicked into a formula
- Ask: a connected model answers questions, also of two parts, summarizes and explains; a question about "this letter"
  looks at the open file only, and sends nothing of another file. What a choice still needs is shown in Ask
- Visual notes: a page from a sentence or pasted text, changed in plain boxes. Draw: a drawing kept for reuse as a
  signature, logo, banner or word art. A right-click menu in every screen; Close the other tabs, Close all tabs

### Fixed
- Windows drawings (WMF, EMF), GIF and BMP pictures in Word, Excel and PowerPoint files are shown and printed; they were
  left out
- Word to PDF by PDFBrick: a picture not read in time was missing from the PDF
- An AI app that asked for the settings of Word to PDF left Word running out of sight
- Paper to Data: a list with no total says which line had no amount read, instead of leaving it out of the sum unsaid
- Excel: a formula or number format with `[$$-409]` in it, or a cell with words such as `$'`, came back changed after a save
- A signature is put in the part of the page you are looking at, not further down the page
- Slides: New slide is on Home and Insert, not only under Layout
- Draw: a box or circle dragged from corner to corner is as large as you drew it
- A letter or slides left for the start screen come back ready to type in
- Search that finds nothing in a scan says so and offers to make it searchable
- The Home button stays in sight with many files open
- Uninstalling now and then left the earlier versions of saved files on the PC
- 86 findings on 1.2.0: Excel, Paper to Data and OCR, Print Studio, PDF page tools, projects, Brick Graph, Word, Slides,
  Web Studio and the page reader
- Excel answers match Excel 16 on 1,638 measured formulas; no NaN or Infinity reaches a file
- Sheets: nearest VLOOKUP, HLOOKUP, MATCH and LOOKUP took blank rows for 0; MAXIFS and MINIFS ignored * and ?; DSUM and its
  family, percentiles with blanks, ACCRINT, Treasury bills, GROWTH and LINEST were wrong; TRUE() in a file saved by
  LibreOffice gave #VALUE!; a `[h]:mm` total showed a date. Checked against LibreOffice on 1,990 formulas
- CSV: 00012 and 16-digit ids stay as written, also when saved back; 1.000 is a thousand where decimals have a comma
- Tables to Excel and Word: amounts stay in their column and keep their minus; no empty columns between; a cell of several
  lines stays in its row
- Redact: words in an app's own data, names, comments in the page content, or split over lines and pages are taken out or
  said; pages that cannot be read as text are named, cropped scans too; kept copies go after Undo, a crash or Save as too
- Secure Export: a comment to be removed no longer stays on the page when the form is flattened
- Combine leaves out a workbook's hidden rows and columns, and says so
- Grayscale copy keeps the paper white; page numbers and stamps land right on pages that leave their drawing state open
- PDFBrick Web: Save on a Word file gives a Word file, on a presentation a PowerPoint file. Print Studio prints PDFs locked against changes
- PowerPoint: speaker notes that LibreOffice keeps in a plain text box are shown, and notes typed there are saved
- Your files: a redacted file stays listed; Windows' hidden files are not; renaming many files is quick
- Word to PDF and printing by PDFBrick: underline and strike-through show on words with a font of their own; tracked changes
  ran the old and the new words together
- Word: a contents list stays as Word wrote it while its headings are unchanged. Long files open and save 2 to 4 times
  as fast
- The PDF engine is started afresh when the last file is closed, and in a quiet moment while files stay open, so its
  memory goes back to Windows
- Saving: every write is numbered, and an older one never replaces a newer one, also with PDFBrick open twice
- AND, OR and XOR with typed text answer as Excel does. YEARFRAC, DB, DDB, SYD, CUMIPMT and CUMPRINC corrected
- `pdfbrick check`: a locked file no longer passes checks nobody could make
- Compress no longer turns or stretches a photo that carries an EXIF orientation. Add picture and Watermark stand it upright
- Pages can be deleted when a page kept has a framed link to them (as LaTeX makes)
- Fill in a form: a list that keeps codes gets the code, not the words shown for it. Overlay is upright on turned pages
- Database, Studio, charts from a file and Dashboard: 1.250 and 0,125 are read as the file means them, not 1000 times off
- Sheets: paste brings the formats, so 00123 stays text; formulas on a table stay formulas when the file is opened again;
  Remove duplicates takes notes and links along; a pivot shows an error in its source
- Security: node-forge 1.4.5, parse5 8.1.1, Tauri 2.13; the unmaintained font reader replaced by skrifa

### Fixed after independent testers went through 1.3
- Highlighting: marks show at once on long books, undo takes them back in order, and the page stays where it was with one
  page at a time or two side by side
- Sheets: grid lines are even at every screen size. Save as opens in the file's own folder, and PDFBrick's windows stay in front
- A translation that writes 1,500 as 1 500 is no longer called a changed number
- AI apps: a tool that wrote a new file says so, and `list_tools` finds the converters by "convert". A chart asked for on cells
  without numbers is refused with the reason; it was left out unsaid
- AI apps: a hidden amount is hidden however it is written ($1,450.00, 1450 and 1.450,00), also in what `change_office`
  says of the old value. `read_office` splits a sheet whose first column is empty, and a very long row, over several
  answers. A cell formatted as text that holds =1+1 is no longer called a formula; `set_range` refuses a range as its start
- What is filled in in a PDF form is found by `read_text`, `search_files` and `pdfbrick check --contains`
- A mistyped `pdfbrick` command says so and ends with an error; `pdfbrick --version` says the version
- Paper to Data and charts: amounts in different currencies are never added together
- Word: notes, breaks and lists written by Word stay when the file is saved; what cannot stay is named before saving
- What is being typed counts: Ctrl+S, Save as, Close, Print, another tab or another tool take the last words along, in Write, PDF text, speaker
  notes and Sheets, the formula bar too. Sheets: after Save as an Excel file, Ctrl+S saves into that file
- Draw: words can be typed with a mouse again (text, notes, table cells, a box's label), and Escape drops them
- Slides: Read, Print and Save as PDF show the deck as it is after Ctrl+S, not the one before
- Edit PDF: double-clicking a line no longer makes two copies of it. A double click on a dialog's button stops there
- Sheets: a formula's open brackets are closed, as in Excel; one that can't be read is kept as text and said, so the file stays whole
- A form field clicked in Read opens Fill in a form there. A signature is scrolled into view. The Print window is centred
- Word: with Track my edits on, Ctrl+S and Save put the tracked words in the file; they said Saved without them. Comparing two
  versions names what differs in notes, headers, pictures, links and formatting, and marks one table row or list item alone
- Word: a picture between words keeps its crop, border and description. Arabic paragraphs are saved from right to left
- Redact: marks stand on their words on a page cropped past its edge; a phone number ends where its country's does; words
  set letter by letter are found
- Fill in a form: a form with many pages of fields is filled to the end. Secure Export names an answer it cannot draw
- Tables to Excel, CSV and Combine files: 1.250 € is 1250 and 1,659 € is 1.659 in a file with decimal commas; an amount that
  can be read two ways is named. kr, zł, R$, Kč and others are currencies of their own. Leading zeros and formulas stay
- Sheets: a pivot by date shows and filters dates; a filtered list copies only its visible rows; one copied cell fills the
  selection; deleting 2,000 of 20,000 rows takes about a second. The Database keeps € and % in Sheets and Excel
- Compare, and Remove repeated pages: one changed digit on a scan, a ticked box or another form answer makes a page
  different; both called such pages the same
- Saving a signed PDF that was changed asks first, as its signatures no longer match. Add password: the permissions need a
  password of their own. A long watermark is made to fit its page. Page ranges take 1–3 and other digits
- Amounts are read one way in Sheets, Database, Dashboard and Tables to Excel: €1.659 beside 40.00 stays a price per litre,
  1.250 EUR in a file with 12,50 EUR is a thousand and more. Where nothing tells, the app says so
- Dashboard leaves subtotal and total rows out of its sums and says so, and names values it could not read
- A CSV with 13/02 in its date column is read day first throughout. 5 typed in a percent cell is 5%
- Slides: a presentation in another size than wide screen (4:3, for one) keeps its size when saved; its shapes used to end up
  in the wrong place. Struck-out and raised letters, spacing, and cropped or turned pictures stay
- Track my edits: Replace all and new paragraphs are marked. Undo after Accept all brings the marks back in one step
- Ask: a new request no longer takes over steps of an earlier one, a watermark stops where your sentence goes on, and words
  that are not visible on the page are marked as such in an answer
- Word files: clause numbers (1.1, 1.2, 2.1), columns, sections and tables you did not touch stay as they were when another
  word is changed. An AI app sees the words of a paragraph that starts a page
- Terminal: rm, mv, cp and > refuse an empty name, a folder that is not there and the folder you stand in; they deleted or
  overwrote files. ls in a pipe, >&2, xargs with options, [[ ]] with patterns and mv of several files work
- Copy its text in Screenshot Studio keeps Arabic words in order. Pictures with a stored turn stand upright
- Words hidden from AI: amounts and cut-off names are covered in page pictures of Office files too, from the command line
  as well; names written with _ or - are known; a formula or Redact cannot take them apart
- AI apps: a new clause goes on in the list's own numbers, long tables come in parts, and replacing says where words are left
- Ask: a watermark keeps an "and" that belongs to it, and a file is only meant when its name is said
- Unsaved work in Sheets is offered again after a crash, as it already was for other files
- Sheets: results that are too long are rounded to the cell in place of ####, in a PDF too; a CSV keeps its own separator and
  decimal mark; copied cells arrive in Write and Slides as a table; a percent cell is edited as a percent
- Redact, and page pictures for AI, do not trust a page whose font gives wrong letters: the page is named, or left out
- PDF to Word and Markdown carry filled-in form answers, and leave out words that do not show on the page, saying so
- Secure Export takes out text outside the visible page, transparent text and answers in hidden fields. A second signature no
  longer covers the first, and names with accents are right in it. Extract attachments finds files in paper-clip comments
- Word: cross references still find a clause after it is edited, form answers (boxes, dates, lists) are saved as the form
  keeps them, and a file's own fonts are not replaced. Clause numbers on screen follow every edit
- Terminal: a line it does not fully understand is refused before anything runs. sed -i, tee, uniq and awk write only when all
  went well; the PDF commands use the file you name; set -e, -u and -C work; unsaved text in nano is asked about
- Ask names every word of a request it did not understand, and does not run a plan when such a word limits it ("except the
  first"). Totals count the open file too. "Nobody can print" holds: the password that opens a file no longer lifts its limits
- A PDF page whose size is written with its corners in another order keeps its words, links and answers when it is converted
- Dashboard: the running balance of a bank export is not added up; debits and credits are
- OCR keeps a plain word on a line it reads well, also when the engine gives it no certainty
- Slides: Undo goes back in the order things were done, also past a new, moved or deleted slide, and shows the slide it changed
- Slides: saving as PDF says that the speaker notes are not in it
- Sheets: a workbook counts as unsaved until Save as has written the file, and Ctrl+S meanwhile waits for it
- Sheets: a CSV in UTF-16 or Windows text is saved back in its own encoding
- Sheets: Enter after a row filled with Tab goes to the start of the next row
- Chart from Excel: every kind of chart can be picked
- Draw: a note left empty is no longer put in the saved file
- A PDF whose page is cut short says which page. Scan asks before it leaves out a page that looks scanned twice
- Web Studio: code typed in the pane is saved with the page. Notes to Markdown: Todo and TODO are two files on Windows
- Ask: rotate only landscape pages and compress, or compress and stamp the first page, is one plan
- Redo is not offered once something new was drawn after Undo, and Undo of Flatten keeps what is drawn next; both could lose it
- Ctrl+S follows the Editable or Flatten choice, as the Save button does. A new deck saved as PowerPoint saves back into it
- Draw: links of a picture go when the picture does, and follow the page they lead to. One captured state too large for the
  file no longer leaves out the others
- Sheets: cells cut in one workbook change no formula of another with a sheet of the same name. A cut that was undone is a
  copy, and text copied from another program is never taken for a formula copied before
- Sheets: a table's columns named like cells (Sales[Q1]) stay as they are when a formula is copied or rows are put in
- AI apps: items of a Word list keep the numbers they were read with, a change that is passed over leaves nothing half done,
  and a row and column are refused on a PowerPoint shape that is no table
- Undo and Redo bring the drawings of that step back, also after pages were moved. A Word or PowerPoint file restored after a crash saves back
  into its file, and says first what would go
- Two windows: Notes keeps both versions, and a window doesn't offer the other's crash copies. A tool started on one file never lands on another
- Dashboard, Database and Studio add up the real amounts, not the rounded ones shown; euros stay euros; a Total row at the end isn't counted twice
- Paper to Data: amounts in several currencies are never added together, wherever the paper says the currency: a column of its own, before or
  after the amounts, the end of the description, or $ beside €. Each currency gets its own sum, and the total is marked to check
- Forms: 2^3^2 is 64 and PRODUCT skips empty fields, as in Excel. The Sheets status bar leaves hidden rows out
- Charts from Excel: years as labels, stacked and 100 % charts, real dates. Pivots leave empty places empty. Name badges line up
- Flattening a big PDF again and again no longer fills the memory, and one Undo after it takes back one change. Closed files leave memory whole
- Secure Export takes the details out of JPEG 2000 pictures. Password fields print as stars. Bookmarks keep colour and bold
- Web Studio keeps the accents of websites that aren't in UTF-8. Tables without lines keep widely spaced rows
- Notes exports quotes, code and loose text; draw.io shapes with a link come in; RTF leaves footnotes and hidden text out and says so
- Terminal: find, grep, awk, sort and printf answer as on Linux, or say what they don't know
- Windows: a printer that doesn't answer no longer holds up the others; long answers from an own AI service aren't cut at 2 minutes
- AI apps: cancelling a call stops the job; an output ending that doesn't fit is refused
- French says vous and Bengali আপনি everywhere

### Safer with AI apps (MCP) and hostile files
- Files taken out of a PDF for an AI app are never scripts or programs, and are named as attachments. An AI app cannot
  write a file that other programs read as orders or settings
- A path to another PC is refused before Windows contacts it
- `read_text` says when a page holds invisible, white or tiny text, text off the page, or words written as orders to an AI
- Passwords in a call are no longer on a command line. Turning AI apps off stops what is running. Nothing is left in the
  temporary folder. Old Office files are not opened for an AI app
- Web page to PDF: comments made for Word and hidden addresses in styles can no longer fetch anything
- A project file could put its own form in the window, and small crafted files could freeze it. Neither works now
- The window cannot be led to another page. Uninstalling removes the kept copies
- Deleting pages writes the file once, not twice
- Redact finds words written as glyph numbers and in page templates. A web page in the preview calls no server
- Bates numbers run on over several files of one call. Tools that only open a window are not offered to AI apps
- A tool's settings can be read with its second file (`with`), and a wrong setting is answered with the right ones

### New for AI apps (MCP)
- Your agent is chosen at the top of Ask, beside Offline and the models. Ask no longer goes away while an AI app may use
  PDFBrick: it stays and answers offline
- Nine tools, three of them new for whole jobs: `search_files` (the file, the page and the words around each place),
  `fill_form`, and `redact` (all or nothing: if a word cannot be taken out everywhere it looks, no file is written)
- `run_workflow` runs a saved workflow only after a yes in a window of PDFBrick's own, which names the steps, the files
  and where results go. Enter, Escape and no answer in 2 minutes are no
- Answers come as data beside the text, with the paths of the new files. `read_text` gives a long PDF by page
- Looking up a tool or its settings answers at once. A wrong or misspelt argument is said, not ignored
- `pdfbrick read` prints a PDF's text by page, or where some words are

### Your files
- Pick several files; a Shelf for files from any folder; Space previews; status icons; collections; Rename with Undo;
  no 300-file limit
- History and versions: a document's versions, what changed at each step, and the same sender's other documents
- A file's sender can be corrected; files of the same layout or naming that sender follow

### Kept copies
- Before Save writes over a file, the version on disk is kept (2 GB in all, the oldest go first, files over 512 MB are
  not kept). Open or Put back from History; Remove them there, or Clear in Settings › Privacy and data
- After a save with words blacked out by Redact, no kept copy of that file stays

### Also new
- BrickNote: sources for each notebook, and Ask this notebook with citations; an answer saved to a page is marked when
  a source changes
- Convert reads the PDF back and checks its words and numbers against the original
- Ask and Your files say how many files a search covered, and why others were not
- Workflow runs show done and not done, with the reasons grouped
- Chart to table (experimental): the numbers of a bar or line chart drawn as shapes, bars below zero too
- OCR turns a scan that lies sideways or upside down, and names the pages it could not read well. A page that is only a
  photo is passed over in seconds, not read for minutes
- One Cancel for long tools: PDF to images, Word, PowerPoint, Excel and Markdown, Compress, Grayscale, Watermark and more.
  The document stays as it was
- Sheets: PRICE, YIELD, DURATION, the COUP and ODD functions, RECEIVED, VDB, MDETERM, MINVERSE, CELL (in part), AREAS, SHEET,
  unions of ranges, ENCODEURL, TRIMRANGE, PERCENTOF and others. Functions that need the internet or another program say so
- Mermaid: parts of a diagram (subgraph) are drawn, each in its own direction, parts in parts too. In every drawing, lines
  go round boxes and their words are not cut
- The command line and AI apps open PDFs locked only against changes, as the window does, and say so. A changed signed PDF
  is said to have lost its signature
- Opening a PDF reads the file once, not four times
- "1.234 €" is one thousand and more in a database column and on a chart's axis
- Search and Ask: fee finds fees, day finds days. The list of words is made again once after the update
- A tool and its brick in Workflow Studio offer the same choices, in the same words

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

The first stable release. Three rounds of release testing (first-time-user and senior testing on Windows, the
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
