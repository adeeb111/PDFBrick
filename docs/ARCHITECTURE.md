# PDFBrick's architecture

How the program is put together in 1.1, part by part, with the folder each part is in. Ask PDFBrick answers from this
file, `docs/THEORY-OF-EVERYTHING.md`, `HOW-TO-USE.md`, `README.md`, `CHANGELOG.md`, `docs/1.1-INVENTORY.md` and the
note at the top of every source file (collected by `scripts/knows.mjs` when the app is built).

## Architecture overview

PDFBrick is one TypeScript program (`src/`) with two homes. The desktop app (Windows, and Linux in beta) wraps it with Tauri 2:
a Rust program (`src-tauri/src/`) opens a window (WebView2, on Linux WebKitGTK) and does what a web page cannot, such as
files, printing, the tray, the folder index and, on Windows, scanning. PDFBrick Web is the same program in a browser, without the Rust side. Vite builds both. PDFs are
changed with pdf-lib and drawn with PDFium (WebAssembly). There is no server: files are read and written on the device.

## One core, every edition

Windows, Linux, PDFBrick Web, the Raspberry Pi version (`pi/`) and the kit (`kit/`) are built from one `src/`, on one
branch. A change there is in all of them at their next build. An edition's own folder holds only its start page and what it
leaves out; what it does differently it says in `src/core/edition.ts`, and shared code reads that instead of asking which
edition it is in. The core (`src/core`, `engine`, `formats`, `text`, `inspect`, `secure`, `rights` and the others named in
`tests/one-core.test.ts`) does not load the window (`src/app`, `ui`, `workspaces`, `mobile`), itself or through a file it
imports, so every edition can use it. The few files that still do are listed in that test, and the list only gets shorter.
Some reach it later, through a file they load only when it is needed (a message, a question): the test does not follow
those. GitHub builds every edition on each push to a `dev-` branch with code in it. PDFBrick Rights is a program and a repository of its own.

## How a change to a PDF is made

A tool never edits the open file. It gives the Document Controller (`src/core/controller.ts`) an operation: old bytes
in, new bytes out. The controller runs it on a copy, checks that the result opens, and keeps it as a new revision. Undo
goes back one revision. The renderer (`src/engine/pdfium.ts`) only reads the current revision.

## The kit: reading, photos and diagrams without a window

`kit/` is the part of PDFBrick that needs no window: `identify`, `readText`, `renderPage`, `draw`, `photoInfo`,
`openPhoto` and a PDF reader for a program that indexes documents. The app calls it through `src/core/kit.ts`, in a worker
of its own; `npm run kit` builds the same code into one folder (`kit/dist`) that runs in Node 22 on Linux and in a page.
`kit/src/types.ts` is what goes in and out (fields are added, never renamed), `client.ts` the limits and stopping,
`work.ts` loads each reader when it is first used. It uses the modules in `src/`, which is why those it reaches may not
touch the window and take `t()` from `src/i18n/say.ts`. A test fails when the app does not use one of its functions.

## Undo, redo and earlier versions

Every change to a PDF is a revision kept by the Document Controller, so Ctrl+Z goes back one change at a time and Ctrl+Y
goes forward, until the file is closed. Inspect ▸ Time Machine lists every change since the file was opened, and earlier
versions saved inside the PDF. Write, Sheets, Slides and Draw keep their own undo steps. Crash copies
(`src/core/recovery.ts`) bring unsaved work back after the app closed unexpectedly.
The version a save writes over is kept too (`src-tauri/src/kept.rs`): in Your files, right-click the file, choose
History and versions, then Put back.

## Privacy: how your files stay private

Files are read, changed and saved on your device; no server receives them. There is no account, no analytics and no
telemetry. The window may reach GitHub when you press Check for updates, and Crossref and OpenAlex when you press Find
papers in Research (the words you typed, or a DOI). Text goes to an
AI model only if you set one up; text from files is shown first unless the person turned that off (`ai.rs` `ask_first`).

## The shared workbook engine

Every part that reads a spreadsheet works it out with one engine. `src/office/formula.ts` is the formula language and
its functions (class `Calc`). `src/office/sheet-io.ts` reads and writes .xlsx files. `src/office/book-calc.ts` joins
them: `bookCalc` makes the calculator of a workbook, `gridsOf` gives its sheets as tables of values, and `shownText`
gives a cell's text as Sheets shows it. Sheets, PDF and Word output, mail merge, charts, dashboards, live values,
Collect, Database Studio and Ask PDFBrick all use it, so a total is the same everywhere.

## Ask PDFBrick

The side panel behind the Ask button and Ctrl+. (`src/agent/`). `chat.ts` decides what a message is: a sum, a question
about a workbook, about your files, about the open file, about PDFBrick, or something to do. `find.ts` searches your
indexed folders by words, and by meaning with a small table of word meanings (`meaning.ts`). `book-ask.ts` turns a
question about a workbook into a formula and the shared workbook engine works it out. `app-knows.ts` answers questions
about PDFBrick and its code. `agent.ts` and `understand.ts` turn a request into a stack of bricks that you check before
it runs. `evidence.ts` decides whether an answer is verified.

MindBot answers the questions, built from one pinned commit (`vendor/mindbot/`, its commit in `vendor/MINDBOT-PIN.md`),
in a worker of its own (`src/mindbot/worker.ts`) with PDFBrick as its host. It reads only through
`src/mindbot/bridge.ts`, cannot change a file, and uses no AI model. A model chosen in Settings ▸ Intelligence answers
what MindBot would answer in words, from the passages that fit (`src/agent/model-answer.ts`), and writes in Edit
(`src/ai/assistant.ts`).

## AI models and what is sent

Off until you choose a model in Settings ▸ Intelligence (`src/ai/`, `src-tauri/src/ai.rs`). The page has no network of
its own: the Rust side writes the request, shows exactly what will go in a window of its own, and sends it only when
you press Send. A model on this PC needs no Send window. Keys are kept in the system keychain, never in the page.

## The automation engine: bricks and flows

A flow is a stack of bricks (`src/bricks/`). `registry.ts` lists the bricks, `builders.ts` holds those that build other
kinds of file, `run.ts` runs a flow over a basket of files and `dryrun.ts` says beforehand what each brick will find to
do. `folder.ts` is the one runner behind watched folders, the command line and Run on a folder. Workflow Studio
(`src/workflow/`) is its window.

## Safe runs on folders

One rule: an original is never deleted (`src/bricks/safe.ts`). A file is taken by renaming it into In\Processing, so two
runners never take the same file. Results are written to a hidden folder first, then a commit marker is put in place,
and only then are results and originals moved. A run that stops part way leaves everything done or nothing done.
Originals go to Done, and files that failed go to Review with the reason.

## Watched folders

In the desktop app a folder can be watched (`src/workflow/watch.ts`, `src-tauri/src/watch.rs`): every new file put in it
runs through a flow, with the same safe runner. Set it up in Workflow Studio. With the tray turned on
(`src-tauri/src/tray.rs`), closing the window hides it and watched folders keep running; the tray icon opens the window,
pauses watching or quits.

## When a run or workflow crashes or is stopped

A run writes a heartbeat while it works. The next run on the folder sees when an earlier one is dead. If it stopped
before its commit marker, its files go back to In and run again; if after, what was left is finished and nothing runs
twice. Files are never lost or done twice (`src/bricks/safe.ts`, `src/bricks/folder.ts`).

## Database Studio

Tables with typed fields, linked records and views: grid, board, calendar, gallery and form (`src/database/`,
`src/workspaces/database.ts`). Databases are kept on this computer and open and save as SQLite files.

## Notes (BrickNote)

Notebooks of sections and pages with text, checklists, tables, pictures, ink and files (`src/notes/`). Kept on this
computer as you type, and moved as one .bricknote file. Its Ask is the app's own Ask panel. `interop.ts` brings notes in from other note apps and out again.

## Web Studio and App Builder

Web Studio (`src/web/`) edits a web page as it looks or as code, and a site as a folder of pages. Scripts on a page do
not run while it is edited: parts they would bring in are uncovered, and a page they draw whole can be shown cut off from
the internet and your files (`page-view.ts`, `src-tauri/src/pageview.rs`). App Builder (`src/apps/`) makes small web apps from blocks, such as a quotation calculator,
and exports each as one HTML file that works offline.

## Publish and Visual Notes

Publish (`src/publish/`) puts Write documents together as a book, paper, thesis or magazine, with contents, one
reference list and an index, for screen or print. Visual Notes (`src/vnotes/`) makes pages that look hand-written from
plain boxes (`editor.ts`), or from pasted text.

## Research and Publish's data checks

Research (`src/research/`) keeps sources, findings and topics, writes citations, reads and writes BibTeX, and points out
numbers that disagree. Its Compile page (`compile.ts`) shows everything made from the project's data and whether it
still matches.

## Visualization Studio and dashboards

One window for every chart (`src/viz/`): sankey, network, treemap, timeline, gantt, calendar, heatmap, maps, box plots
and the kinds Sheets draws (`src/office/chart.ts`). The data comes from Sheets, a project workbook, a database table or
a file.

## Projects, Live Bricks and Document Fusion

What may be done with an open document is asked in one place, `src/core/rights.ts`: from the PDF's own lock
(`src/core/pdf-rights.ts`) or from a rights server. The controller holds changes back, `src/tools/allowed.ts` the tools,
and `src/app/going-out.ts` keeps the limits in what is saved. A document protected for people (`src/rights/`) is encrypted
here; the server, a project of its own, holds the key and never the document. `src-tauri/src/rights.rs` is the only part
that speaks to it. Certificate locks are opened and made in `src/secure/cert-unlock.ts` and `src/secure/cert-lock.ts`.

A project (.brick, `src/project/`) holds open documents, workbooks and the Story in one file. A Live Brick is a value or
chart from a project workbook placed on a page, slide, document or web page; it can be updated when the workbook
changes. Document Fusion (`src/inspect/fusion.ts`, `src/app/fusion.ts`) puts values found in PDFs and documents into
one workbook called Fused values.

## Your files and the Vault

Your files (`src/library/`) sorts the files of the folders you add into categories by rules, with who, how much and
when. The Vault searches them with filters such as from, amount, after and due. Both use the folder index
(`src/search/folders.ts`, `src-tauri/src/index.rs`), which stays on this PC.

## Document tests and gates

Conditions a document must meet before it goes out, kept inside the file (`src/inspect/doc-tests.ts`). Print, Share and
Save as run them, and a failing test stops the document until it is fixed or let through.

## Packet captures

Captures (pcap and pcapng) are read by headers only, never payloads (`src/packets/`). It reads mobile core signalling
such as NGAP and PFCP, filters packets and draws a capture as a network map.

## Scan, Screenshot and Form Studio

Scan Studio (`src/phone/scan.ts`, `src/scan/`) turns a scanner, a phone camera or pictures into a PDF. Screenshot Studio
(`src/capture/`) captures, marks up and makes a how-to. Form Studio (`src/forms/`) places and changes a PDF's form
fields. Paper to Data (`src/paper/`) reads scanned tables and receipts into rows.

Files between a phone and a PC (`src/pair/`): the PC shows a QR code with a room and a key, the phone reads it, and the
two then talk directly (WebRTC). A small service (`services/pair`) only introduces them; what they say through it is locked
with the key, which is only in the code, and no file goes there. While `PAIR` in `src/pair/link.ts` is empty, nothing in
the app offers it.

Workspaces (`src/together/`) keep every version of a document in a folder that may be shared, and bring changed copies
together: `model.ts` is the tree of versions, `merge.ts` with `merge-word.ts`, `merge-cells.ts` and `merge-pdf.ts` finds what
joins by itself and what a person decides, `space.ts` is what can be done, `window.ts` the screens. Files are only added,
never written over. In the desktop app `together.rs` reads and writes the folder; in a browser it is IndexedDB.

The print counter (`src/counter/`) lets a shop's customers send a file from their phone and collect the print: `door.ts` is
the way from the poster's code to the shop's PC, `desk.ts` the orders and the printer without a screen, `shop.ts` the
shop's window, `visit.ts` the customer's page and `poster.ts` the poster. It uses the same direct link as `src/pair/`.
Orders and files are only in memory, and nothing prints before the shop presses Paid.

## The Rust side of the desktop app

`src-tauri/src/main.rs` starts the window and lists the commands the page may call. The others each do one thing:
`files.rs` files opened and saved, `index.rs` the folder index, `bricks.rs` and `watch.rs` folder runs and watched
folders, `tray.rs` the tray icon, `print.rs` printing, `scan.rs` scanners (Windows), `office.rs` Microsoft Office or LibreOffice
when installed (LibreOffice only on Linux), `ai.rs` AI models, `agents.rs` the door for other AI apps (MindBot's AppDoor, `vendor/appdoor/`; what they may ask for is in `abilities.json`), `cli.rs` the command line, `site.rs` web
site folders, `fonts.rs` fonts and `meaning.rs` the files behind meaning search.

## Text, fonts and the code editor

`src/text/` reads and writes the text of PDF pages: finding lines and words, joined scripts such as Bengali and Arabic,
embedding fonts, and replacing words in place. `src/code/` is the editor for code, logs and configuration files, which
are saved back exactly as they were written.

## Where things are kept

Settings and Ask's memory are in the app's own browser storage on this device. Notes, databases, the reading library and
crash copies are in IndexedDB. Keys for AI services are in the system keychain. Nothing is kept on a server.

## How to build PDFBrick from its source code

Run `npm install` once. `npm run dev` opens the app in a browser to develop, `npm run build` makes PDFBrick Web, and
`npm run tauri build` makes the app of the system it runs on (it needs Rust, and WebView2 on Windows or WebKitGTK on Linux). `npm test` runs the tests.

## How to add a tool to the code

Write `src/tools/<group>/<tool>.ts` exporting `run(ctx)`, then add one entry to `src/tools/registry.ts`. Its code loads
only when someone uses it. Save files through `ctx.download` or `ctx.saveFiles`, so the desktop app asks where. Add its
line in `src/tools/about.ts` and its Learn card in `tools/how-it-works/` (run `build.py`), then a test.

## How to add a file format to the code

Declare it in `src/formats/registry.ts`, write a reader that takes bytes and returns plain data, add it to
`src/formats/readers.ts` so it runs in the worker, and add its opener in `src/formats/open.ts`. Add a test file under
`tests/fixtures/` and a damaged-file case in `tests/fuzz.test.ts`, then run `npm run formats`.

## How to add a brick to the code

A brick is an entry in `src/bricks/registry.ts` (PDF steps of Workflow Studio are bricks as they are) or
`src/bricks/builders.ts` (bricks that read or build other files): its id, label, the kinds of file it takes and what it
does to each. The words people use for it go in `src/agent/words.ts`, so Ask PDFBrick can find it.

## Tests and checks

`npm test` runs the unit, round-trip and damaged-file tests in `tests/` with Vitest. `npm run typecheck` checks the
types, `npm run check:comments` finds notes that could swallow code, and `cargo test` in `src-tauri` tests the Rust
side. GitHub runs them on every push.
