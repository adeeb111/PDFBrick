# PDFBrick

An offline workspace for Windows: PDF tools, documents, sheets, slides and drawings, and readers that turn files
from other programs (Office, mail, bank statements, CAD, notebooks, packet captures and more) into something you can
edit. It installs without admin rights and keeps your files on your PC.

**Network use.** The desktop app works fully offline and makes no network calls of its own: no accounts, uploads,
telemetry or update checks. Links you click (the website, GitHub) open in your browser. PDFBrick Web, the phone
version, loads once from pdfbrick.com and then also works offline; the desktop app only shows a QR code to it.

Website: https://pdfbrick.com

Status: **1.0.0 stable release.** Windows installer, with its SHA-256 checksum beside it:
[Releases](https://github.com/adeeb111/PDFBrick/releases). Report problems in
[Issues](https://github.com/adeeb111/PDFBrick/issues). Plan and decisions: `docs/plan.md`.

## Run it

```
npm install
npm run dev        # browser preview at http://localhost:1420
npm test           # unit, round-trip and damaged-file tests
npm run typecheck
npm run formats    # after changing src/formats/registry.ts: updates the Windows file list and the website table
npm run tauri build   # the Windows app (needs Rust)
```

The Windows app is Tauri 2 on WebView2 with a per-user installer (`src-tauri/`).

**Branches and releases** (the same as AdeeboMeter): work goes to `dev-<next version>`; each push there or to `main` makes
a tester build (Actions › Windows build › the run › Artifacts), never a release. The version changes only when a
release is ready: set it in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, add
`RELEASE-NOTES-<version>.md` and its `CHANGELOG.md` entry, merge to `main`, then publish a GitHub release tagged
`v<version>`. The build attaches the installer and its `.sha256` checksum and sets the release's title and notes (which end with the same SHA-256). The website and PDFBrick Web are
published from `site/` by `.github/workflows/pages.yml` on every push to main and after each release build; its Download links point at the newest released installer that is not newer than main's version.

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
| `src/project/` | Projects (.brick), live items and where they come from |
| `src/paper/` | Paper to Data: scanned tables and receipts into sheets |

To add a tool: write `src/tools/<group>/<tool>.ts` exporting `run(ctx)`, then add one entry to `src/tools/registry.ts`. Its code loads only when someone uses it.

To add a file format: declare it in `src/formats/registry.ts`, write a reader that takes bytes and returns plain data
(add it to `src/formats/readers.ts` so it runs in the worker), add its opener in `src/formats/open.ts`, a synthetic
test file under `tests/fixtures/`, and a damaged-file case in `tests/fuzz.test.ts`. Then run `npm run formats`.

## Licence

Apache-2.0. Third-party packages and their licences: `THIRD-PARTY-NOTICES.md` and `sbom.cdx.json`.
