# Plan

The living plan (architecture, licensing matrix, threat model, budgets, milestones, acceptance criteria, design rules, expansion plan) is kept in the shared doc "orkpdf — revised plan before implementation". Mockups: "orkpdf mockups" design canvas.

## Milestone 1 (Core) — status

| Item | State |
| --- | --- |
| Document Controller: revisions, undo/redo, validation before commit, time limits, atomic save, restore any version | Done, unit tested |
| Page tools: merge, split, rotate, remove, extract, reverse, drag to reorder | Done |
| Viewer (PDFium/EmbedPDF), thumbnails, zoom | Done (browser preview) |
| Search across open files: match case, whole word, regex, highlights | Done |
| Toolbox (grouped grid, favourites, last used, find a tool, tiles or list) | Done |
| Settings: theme, accent, density, text size, animations, page background | Done |
| Crash recovery (unsaved work kept locally, restore banner) | Done |
| Tauri 2 shell, per-user installer | Configured, not built |
| Save to the original file on disk (atomic temp-and-swap) | Next: needs the Tauri file plugin |
| Prototypes: WebView2 memory budget, phone link through Windows Firewall | Next |

## Milestone 2 (TopoDraw) — status

TopoDraw is ported as orkpdf's own module (`src/draw/`), keeping TopoDraw's page JSON so drawings can move between the apps. Topogram's page code is not copied; the drawing behaviour and algorithms are re-written without vis-network.

| Item | State |
| --- | --- |
| Page model, ports, right-angle routing (fewest boxes crossed), stroke smoothing, rough-shape snap | Done, unit tested |
| Draw workspace: select, move, resize, marquee, box, circle, router, text, note, line (straight / right-angle, ports), pen with pressure, highlighter, arrow pen, eraser, numbered stamps, undo/redo, tool keys | Done |
| Object fields (interfaces, addresses…) shown in the box and kept in the PDF | Done |
| Layers (drawing / notes, PDF page locked) | Done |
| Keep editable (vector art + drawing data in the PDF, never painted twice) or flatten | Done, unit tested on rotated pages |
| Blank drawing page / new blank drawing | Done |
| Page tools that move pages wait until drawings are flattened | Done (limitation, see below) |
| Still to port: lasso, handwriting to text, tables, templates, icons, format painter, presenter mode, draw.io / Visio export | Next |

Limitation: rotate, remove and reorder pages are blocked while a file has editable drawings; flatten first. Text in flattened drawings uses the PDF standard fonts, so characters outside Western European ones are saved as "?" (editable data keeps them).
