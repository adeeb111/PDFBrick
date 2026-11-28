# Testing orkpdf

## Get it (no admin rights needed)

1. On GitHub, open **Actions → Windows build** and download the newest `orkpdf-windows` artifact.
2. Pick either:
   - `orkpdf_0.1.0_x64-setup.exe`: installs for your user only.
   - `orkpdf-portable-win-x64.zip`: unzip and run `orkpdf.exe`.
3. Windows 10 and 11 already have WebView2. If it is missing, the installer adds it for your user.

To try it in a browser instead: `npm ci`, then `npm run dev`, then open http://localhost:1420.

## What to try

- **Home:** open several PDFs, use the thumbnails (click, Ctrl/Shift select, drag to reorder), merge, split, rotate, remove, extract, reverse, undo/redo, save.
- **Search (Ctrl+F):** across all open files, with match case, whole word and regex.
- **Draw:** box, router, line (straight and right-angle), pen, highlighter, eraser, stamp, text, note, table (G), lasso (Q), format painter (F).
  - Paste a screenshot, Excel cells and router CLI output.
  - Try the templates, the exports (SVG, PNG, draw.io) and Present (Tab, L, arrows, Esc).
  - Try "Keep editable", then save, reopen the file and edit the drawing.
- **Toolbox:** find a tool, favourites, tiles and list view.
- **Settings:** theme, accent, density, text size, motion.
- **Recovery:** make a change, kill the app, reopen it.

## Known limits

- Drawn text uses the PDF standard fonts. Characters outside Western European ones turn into "?" when drawn into the page; the editable data keeps them. Fonts and languages come with the Edit milestone.
- Rotate, remove and reorder pages stay blocked while a file has editable drawings. Flatten first.
- Not built yet: Edit, Rebuild (PDF to Office), Inspect, Workflow Studio, Secure Export, phone features.

Report a bug with: what you did, what you expected, what happened, and the PDF if you can share it. Never send customer documents.
