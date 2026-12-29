# PDFBrick: The Theory of Everything

*How every part of PDFBrick works, in plain words, with where to find it in the code. For version 1.4.*

## 1. The idea in one breath

PDFBrick does the work where the file already is: on your own
computer or phone. It is one program that reads, edits, makes and checks documents, and it never needs a server.

It comes two ways, built from the same code:

- **The Windows app**: installed for you alone, no administrator rights, works with no internet at all.
- **PDFBrick Web**: the same app in a browser, at pdfbrick.com/app. It loads once, then works offline too.

Everything below is detail behind those two lines.

## 2. Five promises the design follows

| Promise | What it means in the code |
|---|---|
| **Your files stay with you** | No server receives files. Tools turn bytes into bytes on the device. The PDF engine has its font download switched off, so even rendering makes no network call. |
| **One place changes a document** | Tools never edit a file directly. They describe a change; the Document Controller runs it on a copy, checks the result, then keeps it. |
| **No admin rights** | On Windows the installer writes to your user folder, and printing, scanning and fonts use what a normal user may do. On Linux the AppImage needs no installing; a .deb asks for the password, as every package does. |
| **Readable source** | TypeScript in `src/`, one folder per part, a comment at the top of every file saying what it is for. Apache-2.0. |
| **Plain words** | Messages say what happened and what to do, never an error code alone. A damaged file is called damaged, with where it breaks. |

## 3. The big picture

A file goes down this path, top to bottom:

1. **Your file**: a PDF, Word, Excel, a photo, a capture …
2. **Opening** (`src/formats`): checked by its contents, read in a worker, turned into a PDF, a document, a sheet
   or a drawing.
3. **Document Controller** (`src/core`): the only code that changes a document. Each change is a new revision;
   Undo steps back.
4. **Tools (86)** (`src/tools`) ask the controller for changes. The **PDFium renderer** (`src/engine`, WebAssembly)
   only reads, to draw the pages you see.
5. **Workspaces**: Read, Edit, Draw, Tools, Inspect · Write, Sheets, Slides · Story · Terminal.
6. **Save / Save as** (PDF, Word, Excel, PowerPoint, pictures) → your device.

## 4. The parts, one by one

### 4.1 The Document Controller (`src/core/controller.ts`)

Every change to a PDF is an **Operation**: a short name, a label for the history ("Rotated pages 2–3") and a pure
function, old bytes in, new bytes out.

The controller runs it on a copy, makes sure the result still opens as a PDF,
and only then keeps it as a new **revision**. Undo moves back one revision; nothing is thrown away until you close the
file.

Why it matters: a tool that fails or hits a broken file can never leave your document half-changed.

### 4.2 Page work (`src/core/ops.ts`, `pages-tools.ts`, `pages-more.ts`, `place.ts`)

Merging, splitting, rotating, booklets, pages per sheet, stamps, forms, cropping to the ink: these are built on
**pdf-lib**, a library that reads and writes PDF structure. Pages are copied as they are, not drawn again, so text stays
text and pictures keep their quality.

`carry.ts` makes sure a new file made from some pages takes their bookmarks,
form and page labels along.

### 4.3 Drawing the pages (`src/engine/pdfium.ts`)

What you see on screen is drawn by **PDFium**, an open-source PDF engine, compiled to WebAssembly. It only reads:
it mirrors the controller's current revision and never writes. Its font fallback is off, so it makes no network calls.

### 4.4 Opening files from other programs (`src/formats/`)

`registry.ts` declares every kind of file PDFBrick opens once: its name, extensions, what it becomes and how to
recognise it **by its contents**, not only its name.

Each reader takes untrusted bytes and gives back plain data
(rows, a document, a drawing). Readers run in a **worker**, away from the window, with a time limit, so a hostile or
broken file cannot freeze the app.

Archives are measured before they are unpacked (`zip.ts`), so a small file that
would expand to gigabytes is refused. `passport.ts` keeps a record of what each file was and what was left out.

Kinds include Word, Excel, PowerPoint, EPUB and Kindle books, mail, CSV and JSON, Markdown, notebooks, photos (with
their details), camera RAW, Photoshop, 3D models, DICOM, CAD drawings, maps, bank statements and packet captures.

### 4.5 Write, Sheets and Slides (`src/office/`)

- **Write** (`flow.ts`, `docx-io.ts`): the document is one flowing text box laid out into pages at line boundaries.
  It opens and saves Word files.
- **Sheets** (`sheet.ts`, `formula.ts`, `sheet-io.ts`): a grid with formulas (=SUM, =IF, =VLOOKUP …) and charts. Only
  the rows on screen are drawn, so big sheets stay fast. Opens and saves Excel and CSV.
- **Slides** (`pptx-io.ts`): each slide is a page of text boxes, pictures, tables and charts on its layout and master,
  saved to and from PowerPoint as those, not as pictures.
- `losses.ts` tells you, when a file opens and again before it is saved, what an Office file holds that these basic
  editors do not keep, so nothing is lost without a word.

### 4.6 PDF to Word, PowerPoint and Excel (`src/rebuild/`)

Rebuild reads a PDF into a simple model (paragraphs with their formatting, tables found from aligned text, pictures
with their positions) and writes it as Word, PowerPoint or Excel. It runs offline.

Word, PowerPoint and Excel **to** PDF use Microsoft Office or LibreOffice when the PC has one
(`src-tauri/src/office.rs`). Without it, and in PDFBrick Web, PDFBrick lays the pages out itself (`office/own-pdf.ts`).

### 4.7 Draw (`src/draw/`)

Diagrams, network maps and sketches, on a blank page or on top of a PDF. Shapes, connectors, device icons, layers and
looks. A drawing stays editable inside the PDF, or can be flattened into the page when saved.

### 4.8 Security tools (`src/secure/`)

- **Redact** (`redact.ts`): marked text is removed from the page content, pictures under the marks are blacked out in
  their pixels, a black box is drawn, and then the page is read again to check the words are really gone. It also
  cleans bookmarks and alternative text.
- **Secure Export** (`clean.ts`): a copy without what leaks (metadata, scripts, attachments, comments, hidden layers,
  hidden text, earlier versions), then checked again.
- **Signatures** (`sign-pdf.ts`, `certs.ts`): signing with a certificate appends to the file, so earlier content and
  signatures stay byte for byte. Checking uses the browser's own cryptography.
- **Passwords**: PDFium encrypts with AES and removes encryption only with the real password. PDFBrick never guesses
  or breaks passwords.

### 4.9 Reading text from scans (OCR, `src/tools/optimize/ocr.ts`)

Each page is drawn at 300 dpi and read by **Tesseract** (an open-source reader that uses a neural network) running as
WebAssembly. The words are laid on the page as invisible text exactly over the picture, so the page looks the same
but can be searched and copied.

The Windows app carries the language data; PDFBrick Web fetches a language from
pdfbrick.com the first time it is used, then keeps it.

### 4.10 Inspect (`src/inspect/`)

**PDF Detective** reads what is inside a PDF besides what you see (scripts, attachments, hidden text, signatures,
media), and runs nothing. There are also an accessibility check, file fingerprints (SHA-256, SHA-1, MD5) and **Compare**,
which writes any two files as plain lines and shows the difference word by word.

### 4.11 Print Studio (`src/print/`)

Builds one print-ready PDF (pages stay vector, so they print sharp), runs **Print Doctor** to catch what usually goes
wrong on paper, and estimates ink and paper by measuring coverage pixel by pixel. The Windows app prints and shows the
queue through Windows itself (`src-tauri/src/print.rs`), no admin rights.

### 4.12 Story (`src/story/`)

An ordered list of scenes (a picture, a PDF page or a text card) that comes out as a **video** (made with the browser
engine's own encoder, H.264 or VP9), a **scrolling story** (one web page, no scripts) or a printable **photo book**.

### 4.13 Workflows and the Terminal (`src/workflow/`, `src/terminal/`)

- **Workflow Studio** chains tools ("merge, then compress, then add a password") and runs them on many files. In the
  Windows app a watched folder can run a workflow on every new file.
- The **Terminal** (Ctrl+`) is a small shell: pipes, variables, grep, sed, awk, and every tool as a command with its
  settings as flags. `pdfbrick.exe run TOOL in.pdf` runs a tool with no window (`src-tauri/src/cli.rs`).

### 4.14 Reading and study (`src/reader/`)

A reading view with aids (a ruler, focus), a library that remembers where each book stopped, study cards with spaced
review (the SM-2 method) and collected passages for a Research Board. All kept on this device only.

### 4.15 Search (`src/search/`)

One box finds tools, open files, recent files and lessons as you type, and searches the text of every open file.
In the Windows app, **Search your folders** (Ctrl+Shift+F) builds a local index of folders you add.

### 4.16 Languages (`src/i18n/`)

Text is looked up by its English wording, so nothing ever shows blank. PDFBrick speaks English, French, Spanish,
Arabic (right to left everywhere, Sheets included), Bengali and Simplified Chinese.

## 5. Safety nets

| Net | What it does |
|---|---|
| **Revisions** | Every change is a new revision; Undo steps back; a failed change is never kept. |
| **Crash copies** (`src/core/recovery.ts`) | Unsaved work is copied to storage on this device a few seconds after each change, cleared on save or close, and offered back as Restore if the app closed unexpectedly. |
| **Safe saving** | A save cut short never damages the file. |
| **Workers and time limits** | File readers run apart from the window and are stopped if they loop. |
| **Size checks** | Archives and projects are measured before unpacking. |
| **Tests** | Unit, round-trip and damaged-file tests (`npm test`). |

## 6. What leaves your device (and what never does)

| | Windows app | PDFBrick Web |
|---|---|---|
| Your files | Never | Never |
| Account, analytics, telemetry | None | None (no cookies either) |
| Text you send with the Assistant | To the AI service you set up. Text from your files is shown first, unless you turn that off | Not there |
| Update checks | Only when you press Check for updates | The browser fetches the newest app when you are online |
| OCR language data | Built in | Fetched once per language from pdfbrick.com |
| Links you click | Open in your browser | Normal links |

The Windows app's window is locked down: its content rules allow only GitHub, for Check for updates, and Crossref and
OpenAlex, for Find papers in Research, and it has no network or shell
permission (`src-tauri/capabilities/default.json`). Files come in only through the open window, drag and drop or the
right-click menu.

## 7. PDFBrick Web, offline and on phones

- **Offline**: a service worker keeps every file of the build on the device after the first visit; the page is
  refreshed when online, so updates arrive. Save it as an app from the browser to open it like any other.
- **Tool pages** (`src/app/solo.ts`): a simple page per tool (choose a file, run, Done, Download) with the app hidden.
- **Phones** (`src/mobile/`): their own screens, not the PC window made smaller: a home screen, a viewer with Sign,
  Mark, Pages, Tools and Save along the bottom, and Write, Sheets, Slides and Draw with phone toolbars.

## 8. Honest limits

- Web pages to PDF need the Windows app. Word and PowerPoint to PDF without Office can come out a little different.
- PDF to Word rebuilds the text; complex layouts can come out different from the original.
- OCR reads clean, straight scans best; handwriting and very small print may come out wrong.
- A drawn signature is a picture. For a signature that proves who signed, use a certificate.
- The Windows installer is code-signed (Open Source Developer MdAhasanul Adeeb Khan, certificate by Certum); while it is
  new, Windows SmartScreen may still ask once before it runs.

## 9. Build and release

```
npm install
# the app in a browser, to develop
npm run dev
# the tests
npm test
# Windows app (Tauri 2, WebView2)
npm run tauri build
```

Work goes to a `dev-<version>` branch; each push makes a tester build. A release sets the version, adds release notes,
merges to `main` and is published on GitHub with the installer and its SHA-256 checksum. The website and PDFBrick Web
are published from `site/` on every push to `main`.
