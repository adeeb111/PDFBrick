# PDFBrick

PDFBrick is a free, open-source PDF editor and office workspace for Windows, with a beta for Linux and Raspberry Pi. It opens and
changes your files on your own computer.

Status: **1.4.0 stable release** for Windows. The Linux app is a beta.

[Download PDFBrick for Windows](https://github.com/adeeb111/PDFBrick/releases/latest). It needs 64-bit Windows 10 or 11
and no admin rights. The installer of a finished version is signed. Its SHA-256 checksum is next to it, and the
notes of each version say whether its file is signed. It is also in the
[Microsoft Store](https://apps.microsoft.com/detail/9PDW660Q2FMM), free, as PDFBrick Pro.

For Linux and Raspberry Pi: [pdfbrick.com/get](https://pdfbrick.com/get).

On a phone, a Mac or any other computer, use [PDFBrick Web](https://pdfbrick.com/app/) in the browser. The website is
[pdfbrick.com](https://pdfbrick.com). If something goes wrong, tell me in
[Issues](https://github.com/adeeb111/PDFBrick/issues).

## What it does

| Part | What you can do |
| --- | --- |
| PDF tools | 86 tools: merge, split, compress, convert, sign, fill forms, redact, read scans (OCR), add passwords and more |
| Write, Sheets, Slides | Make documents, spreadsheets and presentations, and save them as PDF, Word, Excel or PowerPoint. Old .doc, .xls and .ppt files open as today's kinds |
| Draw | Draw diagrams, network maps and sketches, on a blank page or on a PDF, and save them for Visio |
| Web Studio | Make a website |
| WebBrick | Open, check and improve a whole website kept in one `.brickweb` file |
| Projects | Keep files together, and update their numbers and charts when the workbook changes |
| AI apps on your PC | Off until you turn it on. 14 tools let them read, change, make and check PDF and Office files in a folder you choose, and you keep or undo each change |
| Ask PDFBrick | Ask questions about your own files. The answers are worked out on your PC |
| Other files | Open mail, bank statements, CAD, notebooks, packet captures and more |

Guides with pictures: [Workspaces](https://pdfbrick.com/workspaces.html), and [PDFBrick Rights](https://pdfbrick.com/rights.html), the small
server you download and run to choose who can open a PDF.

The app is in English, French, Spanish, Arabic, Bengali and Simplified Chinese. [HOW-TO-USE.md](HOW-TO-USE.md) goes
through it screen by screen, and [CHANGELOG.md](CHANGELOG.md) lists what changed in each version.

## When it goes online

The app works offline. It has no account and no telemetry, and it never uploads your files on its own. Only
these use the internet, and only when you ask:

- Check for updates asks GitHub for the newest version number.
- Find papers, in Research, sends the words you typed or a DOI to Crossref and OpenAlex.
- The Assistant sends text to an AI service you set up yourself. You see that exact text first, and it goes when you
  press Send.
- From my phone, and a shop's Print counter, ask a small service to introduce the phone and the PC. It sees their internet
  addresses, never a file.
- Protect for people sends a document's title, its key and the people's names to the rights server you chose.

Links you click open in your browser. PDFBrick Web loads once from pdfbrick.com and then works offline too. To read scans
it also has to fetch each language's data once.

## Build it

```
npm install
npm run dev        # browser preview at http://localhost:1420
npm test           # unit, round-trip and damaged-file tests
npm run typecheck
npm run check:comments   # no // note after code on the same line
npm run memory     # memory goes back when files are closed
npm run formats    # after changing src/formats/registry.ts: updates the Windows file list and the website table
npm run tauri build   # the Windows app (needs Rust)
```

The Windows app is Tauri 2 on WebView2, and its installer is per user (`src-tauri/`).
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the parts fit together, and
[TESTING.md](TESTING.md) is for trying a build.

### Branches and tester builds

Work goes to `dev-<next version>`. Each push there or to `main` makes a tester build, never a release. You find it under
Actions › Windows build › the run › Artifacts. A push that only changes `site/`, `docs/` or `.md` files makes no build.

The Linux files (.deb, AppImage) and the kit are under Actions › Linux build. To build them here, on Ubuntu 22.04 or
Debian 12 or newer, with Node 22 and Rust:

```
sudo apt install build-essential curl wget file pkg-config libssl-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf xdg-utils
npm ci
npm run bundle:fetch
npx tauri build
scripts/linux-files.sh src-tauri/target/release/bundle release-files
npm run kit && scripts/kit-files.sh release-files
```

### Making a release

The version changes only when a release is ready.

1. Set the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. Add `RELEASE-NOTES-<version>.md`, its `CHANGELOG.md` entry and its notes in `src/onboard/whatsnew.ts`.
3. Review `geo/products/pdfbrick.json`, then run `npm run seo` and `npm run notices` (the list of packages that ship).
4. Merge to `main` and publish a GitHub release tagged `v<version>`.

The build attaches the installer and its `.sha256` checksum, and sets the release's title and notes, which end with the
same SHA-256.

`.github/workflows/pages.yml` publishes the website and PDFBrick Web from `site/` on every push to `main` and after each
release build. The Download links there point at the newest released installer that is not newer than `main`'s version.

## How the code is laid out

| Folder | What lives there |
| --- | --- |
| `src/core/` | Document Controller (the only code that changes a document), page operations, crash recovery |
| `src/engine/` | PDFium renderer (read-only; mirrors the controller) |
| `src/tools/` | One module per tool plus `registry.ts`; the toolbox is built from the registry |
| `src/workspaces/` | Home, Tools, Settings and the Edit / Draw / Inspect tabs |
| `src/search/` | Search across all open files |
| `src/app/` | Shell, app state, actions shared by workspaces |
| `src/ui/` | Styles, icons, settings, views |
| `src/formats/` | The format registry, readers for other programs' files (run in a worker), File Passport |
| `src/office/` | Write, Sheets and Slides, and Word/Excel/PowerPoint import and export |
| `src/draw/` | Drawings, network shapes, looks, Visio import, picture-to-diagram |
| `src/web/` | Web Studio, and WebBrick (`.brickweb`) in `src/web/brickweb/` |
| `src/agent/`, `src/mindbot/` | Ask PDFBrick |
| `src/print/` | Print Studio |
| `src/secure/` | Redact, signatures, passwords and clean copies |
| `src/workflow/` | Workflow Studio |
| `src/i18n/` | The app's words in six languages |
| `src/project/` | Projects (.brick), live items and where they come from |
| `src/paper/` | Paper to Data: scanned tables and receipts into sheets |
| `src/onboard/` | First run, lessons, privacy, and the "Learn how this tool works" card |
| `tools/how-it-works/` | The Learn cards' drawings and words; `build.py` writes `src/tools/how.ts` and `content/how-it-works/` |

### Adding a tool

Write `src/tools/<group>/<tool>.ts` exporting `run(ctx)`, then add one entry to `src/tools/registry.ts`. Its code loads
only when someone uses it. A tool saves files through `ctx.download` or `ctx.saveFiles`: the Windows app then asks where,
and the message says where the file went, with Open.

Then give it a Learn card. Add it in `tools/how-it-works/batch3.py` (a question, a drawing, the steps, While it runs, If
it fails, Read more), check each part against the tool's code, and run `python3 tools/how-it-works/build.py`.

### Adding a file format

1. Declare it in `src/formats/registry.ts`.
2. Write a reader that takes bytes and returns plain data, and add it to `src/formats/readers.ts` so it runs in the worker.
3. Add its opener in `src/formats/open.ts`.
4. Add a synthetic test file under `tests/fixtures/` and a damaged-file case in `tests/fuzz.test.ts`.
5. Run `npm run formats`.

## Licence

Apache-2.0. The packages PDFBrick uses, and their licences, are in `THIRD-PARTY-NOTICES.md` and `sbom.cdx.json`. Fonts,
models and other files are only in the first.
