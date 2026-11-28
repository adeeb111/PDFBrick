# PDFBrick

An offline PDF editing, drawing, automation and inspection workspace for Windows.
It installs and runs without admin rights, makes no network calls, and keeps your files on your PC.

Website: https://adeeb111.github.io/PDFBrick/

Status: milestone 1 (Core) in progress. Plan and decisions: see `docs/plan.md`.

## Run it

```
npm install
npm run dev        # browser preview at http://localhost:1420
npm test           # Document Controller and page-operation tests
npm run typecheck
```

The Windows app (Tauri 2 on WebView2, per-user installer) is configured in `src-tauri/` but is not built yet.

## How the code is laid out

| Folder | What lives there |
| --- | --- |
| `src/core/` | Document Controller (the only code that changes a document), page operations, crash recovery |
| `src/engine/` | PDFium renderer (read-only; mirrors the controller) |
| `src/tools/` | One module per tool plus `registry.ts`; the toolbox is built from the registry |
| `src/workspaces/` | Home, Tools, Settings and the Edit / Draw / Inspect tabs |
| `src/search/` | Search across all open files |
| `src/app/` | Shell, app state, actions shared by workspaces |
| `src/ui/` | Styles, icons, settings |

To add a tool: write `src/tools/<group>/<tool>.ts` exporting `run(ctx)`, then add one entry to `src/tools/registry.ts`. Its code loads only when someone uses it.

## Licence

Apache-2.0. Third-party packages and their licences: `THIRD-PARTY-NOTICES.md` and `sbom.cdx.json`.
