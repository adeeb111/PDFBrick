# How to use PDFBrick

*Everything you can do, screen by screen, in short steps. For version 1.4.*

## The idea

Open a file, pick what you want done, save. Nothing is uploaded: the work happens on your computer or phone.

You can use PDFBrick two ways:

| | The app | PDFBrick Web |
|---|---|---|
| Where | Windows 10 or 11, 64-bit; Linux and Raspberry Pi OS (beta) | Any current browser, at pdfbrick.com/app |
| Install | Windows: one file, no admin password. Linux: a .deb package, or an AppImage that needs no installing | Nothing to install |
| Offline | Always | After the first visit |
| Only here | Web pages to PDF, the Assistant, printing straight to a printer, watched folders, search your folders | Works on phones and Macs |

## First start

1. **Windows**: download `PDFBrick-Setup.exe` and double-click it. It installs for you only. A finished
   version is signed by Open Source Developer MdAhasanul Adeeb Khan; the notes of each version say whether its file is.
   Windows may ask once: choose **More info**, then **Run anyway**.
2. **Linux (beta)**: get the `.deb` for your PC or Raspberry Pi from pdfbrick.com/get, open a terminal in that folder,
   and run `sudo apt install ./PDFBrick-linux-x64.deb` (on a Raspberry Pi: `./PDFBrick-linux-arm64.deb`).
   On another Linux, take the `.AppImage`, allow it to run and open it. It needs a system from 2022 or newer (glibc 2.35).
   Scanning from a scanner, and the right-click menu of the file manager, are only in the Windows app.
3. **Browser**: open pdfbrick.com/app. To keep it like an app, use your browser's **Install** or **Add to Home Screen**.
4. On the start screen, choose **Open** or drop files on the window. Or pick a tile to start something new.

## Views

A view decides which tiles and tools come first. Change it at any time from the start screen; nothing is removed.

| View | Puts first |
|---|---|
| Everyday | PDFs, documents and scans |
| Office | Write, Sheets and Slides |
| Network engineer | Draw, Inspect and packet captures |
| Developer | Code, Markdown and notebooks |
| Student and research | References, maps and data |
| Media and design | Story, Draw, 3D and photos |
| Everything | All tools, formats and icons |

## The window

- **Tabs** along the top: one per open file. Ctrl+Tab moves between them.
- **Workspaces** for the file shown: Read, Edit, Draw, Tools, Inspect.
- **Search** box: type what you want ("compress", "sign", a word in your files).
- **Undo** steps back one change at a time, through your last 30 changes (fewer for very large files).

## Read

Zoom, turn pages, search, and read with aids (a ruler, focus). Photos (HEIC, camera RAW) open too. Books (EPUB and most
Kindle books) open here too, and the
**Library** remembers where you stopped. Mark passages to collect them or make study cards.

## Edit

Click text to change it, add text, pictures, links, comments and highlights. Fill forms. Move, rotate and delete
pages in the thumbnails. Ctrl+H replaces words.

The **Protect** tab has passwords, certificates (.p12 or .pfx), signing and redacting.

## Draw {#draw}

Diagrams, network maps and sketches, on a blank page or on top of a PDF.

1. Choose a shape or a device icon (P).
2. Drag to place it; drag from its edge to connect.
3. Save: the drawing stays editable, or flatten it into the page. **Save as → Visio file** makes a .vsdx.

## Tools

86 tools in groups: organise pages, convert, compress, secure, sign, OCR, stamps, forms and more.

1. Open the file.
2. Pick the tool (or type its name in Search).
3. Check the settings and choose **Run**. The result becomes a new revision; Undo takes it back.
4. A tool that makes a file: the app asks where to save it; a browser downloads it. **Open** opens it here.

**Learn how this tool works** on each tool's page: a picture of what happens, the steps, what runs while it works,
and what to do if it fails.

Each tool also has its own page on the website, with what it does and how.

## Inspect

- **PDF Detective**: what is inside besides what you see (scripts, attachments, hidden text, signatures), and the
  file's **fingerprints** (SHA-256, SHA-1, MD5).
- **Preflight**: is it ready to print or to keep? **Before sending**: totals, dates, references and rules of your own.
- **Fonts**: which fonts the file uses, and whether their letters can be copied and searched.
- **Structure**: the parts a PDF is made of. **Size**: what takes the room.
- **Smart compare** and **Compare files**: the difference word by word. F7 jumps to the next change. **Side by side**
  shows two files together.
- **Time Machine**: every change since you opened the file, and earlier versions saved inside the PDF. Compare one with
  now, or go back to it.
- **Sources**: where numbers taken from a workbook come from; see each new value before updating.

## Write, Sheets and Slides {#make}

| | Opens and saves | Good for |
|---|---|---|
| Write | Word (.docx) | Letters, reports |
| Sheets | Excel (.xlsx), CSV | Lists, budgets, formulas, charts |
| Slides | PowerPoint (.pptx) | Simple decks |

Older .doc, .xls and .ppt files open too, as a copy in today's format: PDFBrick says what did not come over, and the old
file stays as it is.

**New → From a sentence** makes slides, a spreadsheet, a document or a web page from what you type, with the model you
chose in Settings → Intelligence. The **map of the document**, in Write's navigation, shows it as a drawing: click a place to go there.

Two versions of a Word file: open them in **Compare**, then **Word file with the changes**.

**Ctrl+S** saves back into the Word, PowerPoint or Excel file you opened (in PDFBrick Web it is a download). If that file holds something
these editors do not keep, PDFBrick says so when it opens, and the first save offers **Save a copy** instead.

No Office on the PC? Double-click a .docx, .pptx or .xlsx and choose PDFBrick in the list your system shows.

## Anything to Markdown (1.4) {#markdown}

**Tools → Anything to Markdown** turns a document, a mail or a page with pictures into Markdown to copy or save.
Windows: also right-click one file, or many (Microsoft Store copy: not .bat, .ps1 or
.js). Linux: in a terminal, `pdfbrick --markdown FILE`.

## Notes {#notes}

Notebooks with sections and pages: text, checklists, tables, pictures, ink and files. Open them from the start screen.
Type `[[` to link to another page; each page lists the pages that link to it. Pages are kept on this computer as you type. A notebook saves as one file, and a page can go on to Write.

## Form answers

**Form answers in and out** (Tools) saves what is filled in a form as JSON, CSV, XFDF or FDF, or fills the form from such
a file. Answers go by the names of the fields.

## Ask PDFBrick {#ask}

Ask is off at first: turn it on in Settings → Intelligence. Then press **Ask** at the top, or Ctrl+. (Ctrl and the full stop). It works without any AI model and sends nothing.

| Ask | You get |
|---|---|
| "When does the office lease end?" | The line from your file, with its page |
| "Total of the Acme invoices" | The sum, and each invoice in it |
| "Total amount by region" with a workbook open in Sheets | The answer, and the formula that worked it out |
| "Combine the March invoices into one PDF" | A plan to check. It runs when you press **Run** |
| "How do I compress a PDF?" | The tool, ready to open |
| "How does undo work in PDFBrick?" | The answer from PDFBrick's own documents |

To ask about your files, add their folders first: **Your files → Folders** (in the app, not in PDFBrick Web). Answers can be wrong: open the
page it names to check. Ask answers on this PC without an AI model. Choose Claude or another model at the top of Ask and it answers instead. Text from your files is shown to you before it goes; a switch in **Settings → Intelligence** turns that off.

## The Assistant and AI apps {#assistant}

In the app, not in PDFBrick Web. Off until you turn it on.

1. **Settings → Intelligence**: choose an AI service with your own key, or a model running on your computer.
2. In a document, open **Edit → Assistant**: write, improve, check grammar, summarise, translate or ask.
3. A window shows exactly what will be sent. Nothing goes before you press **Send**.
4. Read the answer, then **Replace** or **Insert below**. Undo takes it back.

Other AI apps on your PC can use PDFBrick's tools too: **Settings → Intelligence → AI apps on this PC (MCP)** shows what
to copy into that app. It is kept to your Documents folder; put another folder after `--folder`
to change that. When an AI app has changed an Office file, PDFBrick shows each change as you open it: keep it or put the old
words back.

**Words AI never sees**, in the same place, is a list of names, amounts or anything else. PDFBrick sends a mark in their
place and covers them in page pictures. An AI app that opens a file by itself, without PDFBrick, still sees them.

## Your agent: an AI app that uses PDFBrick {#agent}

Your agent is an AI app of yours, such as Claude Desktop, that may use PDFBrick's tools (in the app, not in PDFBrick Web).

1. At the top of **Ask**, choose **Your agent**. Ask stays, and answers offline.
2. Press **Set up** and copy the text shown into the AI app's MCP settings.
3. Talk to your agent in its own app. It can search a folder you allow, fill in forms and redact. It makes new files;
   yours stay as they are.

PDFBrick sends nothing itself, but the AI app may send what it reads to its own provider. Choose **Offline** to stop it.

## Chart to table: the numbers of a chart {#chart-to-table}

Turns a bar or line chart in a PDF into a table (experimental).

1. Open the PDF at the page with the chart.
2. Choose **Tools → Chart to table**.
3. Check the numbers against the chart. A chart that is a picture, such as a scan, cannot be read.

## Get back an earlier version of a file {#earlier-version}

- **A file you saved over** (in the app): **Your files**, right-click the file, **History and versions**, then **Put
  back**. PDFBrick keeps the version that was there before each save, 2 GB at most.
- **A change since you opened the file**: Ctrl+Z, or **Inspect → Time Machine**.

## Work on a document with others: Workspaces

A workspace keeps every version of a file and joins the copies people send back. [See it in pictures](https://pdfbrick.com/workspaces.html).

## Choose who can open a PDF

**Tools > Protect and share > Protect for people** needs a small server you run yourself. [Download it and see how](https://pdfbrick.com/rights.html).

## Phone to PC, and a print counter

**From my phone**, on the start screen: scan the code, see the same number on both, press **Allow this phone**, choose the
files. **Print → Print counter**: a shop's customers send files to print from their phones.

## Studios

| Studio | For |
|---|---|
| Print Studio | Booklets, posters, labels, photos; checks before printing |
| Form Studio | Fillable forms with totals and checks |
| Scan Studio | Phone or pictures to PDF; a scanner too, on Windows |
| Screenshot Studio | Capture, mark up, make a how-to |
| Workflow Studio | The same steps on many files |
| Library, Study cards, Collected passages | Reading and study |

## WebBrick: websites {#webbrick}

A `.brickweb` file is a whole website in one file. Double-click it to browse it offline: nothing on its pages runs, and
nothing is fetched.

- **Check** finds broken links, missing files, trackers and layout problems.
- **Improve** changes colours, fonts, menus and tables on every page. Your changes wait in a draft until you press
  **Keep as new version**; the version before it stays in the file.
- **Export** saves the website as a .zip, a folder or a PDF.

Web archives (.wacz, .warc) open the same way.

## Terminal

`` Ctrl+` `` opens a small shell. Most tools are commands, with their settings as flags (the ones you work in a window,
such as Redact, Sign and Crop, say so); pipes and grep work. In your
system's own terminal, `pdfbrick run TOOL in.pdf` runs a tool with no window. In Windows it is called `pdfbrick.exe`.

## On a phone

PDFBrick Web has its own phone screens:

- **Home**: open a file or start something new.
- **Viewer**: Sign, Mark, Pages, Tools and Save along the bottom.
- **Write, Sheets, Slides and Draw** with phone toolbars.
- To get the Windows app for your PC, open **More → PDFBrick for PC** and send the link to your computer.

## Languages

English, French, Spanish, Arabic, Bengali and Simplified Chinese. Change it in Settings; Arabic lays everything out
right to left.

## Shortcuts

| Keys | Does |
|---|---|
| Ctrl+O, Ctrl+S, Ctrl+P | Open, save, print |
| Ctrl+Z, Ctrl+Y | Undo, redo |
| Ctrl+F | Find in the open files |
| Ctrl+Shift+F | Search your folders (in the app) |
| `` Ctrl+` `` | Terminal |
| Alt | Show a letter on every button |
| F11 | Full screen |

The full list is in **Settings → Keyboard shortcuts**.

## Privacy

- Your files never leave your device, unless you send one to another device yourself. Your questions to an AI you connect, and the text they need, do. PDFBrick shows you text from your files first, unless you turn that off.
- No account, no ads, no cookies. The app has no analytics; the website counts visits without cookies.
- The app goes online only when you ask it to: **Check for updates**, Research (Find papers), and an AI
  connection you set up. **From my phone** and the **Print counter** use a small service that sees no file;
  **Protect for people** uses your rights server. PDFBrick Web fetches OCR data once per language the first time you read text from a scan.

## Quick answers

**Is it free?** Yes, and open source (Apache-2.0).

**Do I need Microsoft Office?** No. Word, PowerPoint and Excel *to* PDF use Office or LibreOffice when the PC has one;
without, PDFBrick lays the pages out itself.

**How do I update?** Settings → About → **Check for updates**. A newer version opens pdfbrick.com to download it.

**Mac?** Use PDFBrick Web; it works offline after the first visit. **Linux?** There is an app, a beta: see First start.

**I made a mistake.** Ctrl+Z. Your last 30 changes can be undone while the file is open (fewer for very large files).

**The app closed unexpectedly.** Open it again and choose **Restore**. This brings back PDFs, documents, slides,
drawings and workbooks open in Sheets.
