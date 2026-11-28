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
