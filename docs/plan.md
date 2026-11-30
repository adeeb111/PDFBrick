# Plan

This file is the plan's record in the repository: what was planned and where each item stands, checked against the code. The planning was drafted in a shared document ("PDFBrick — revised plan before implementation") and mockups on a design canvas; those were working drafts. Where they and this file differ, this file and the code are what count.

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
| Tauri 2 shell, per-user installer | Done: built by the Windows build workflow; installs per user, no admin rights |
| Save to the original file on disk (atomic temp-and-swap) | Done in the Windows app (save, save as, warns when another program changed the file) |
| Prototypes: WebView2 memory budget, phone link through Windows Firewall | Done: memory limits scale with the PC's memory. The phone link was done another way: a QR code opens PDFBrick Web on the phone, so nothing on the PC listens and Windows Firewall never asks |

## Milestone 2 (TopoDraw) — status

TopoDraw is ported as PDFBrick's own module (`src/draw/`), keeping TopoDraw's page JSON so drawings can move between the apps. Topogram's page code is not copied; the drawing behaviour and algorithms are re-written without vis-network.

| Item | State |
| --- | --- |
| Page model, ports, right-angle routing (fewest boxes crossed), stroke smoothing, rough-shape snap | Done, unit tested |
| Draw workspace: select, move, resize, marquee, box, circle, router, text, note, line (straight / right-angle, ports), pen with pressure, highlighter, arrow pen, eraser, numbered stamps, undo/redo, tool keys | Done |
| Object fields (interfaces, addresses…) shown in the box and kept in the PDF | Done |
| Layers (drawing / notes, PDF page locked) | Done |
| Keep editable (vector art + drawing data in the PDF, never painted twice) or flatten | Done, unit tested on rotated pages |
| Blank drawing page / new blank drawing | Done |
| Page tools that move pages wait until drawings are flattened | Done (limitation, see below) |
| TopoDraw 2.9.2 review fixes (DR292-001..015) that apply to PDFBrick: quote-aware TSV, 200 × 30 table limit with a message, short rows padded, table pasted into a selected box goes inside it, paste and format painter skip locked items, exports include only visible items, draw.io export with pictures only, SVG bounds include stroke width, arrow-pen head, eraser cuts long two-point strokes, lasso skips locked items and brings boxes inside picked boxes, lasso resize, right-angle lines route round boxes, highlighter/arrow strokes keep their kind when copied | Done, unit tested |
| Tables (tool, cell editing with Tab/Enter, rows/columns, header, Excel paste) | Done |
| Pictures and icons (insert PNG/JPEG/SVG/WebP/GIF, paste screenshots, resize keeping shape, saved as PDF images) | Done |
| Lasso, format painter, lock in place, copy / cut / paste of drawn items, CLI output pasted in a fixed-width font | Done |
| Templates: ring, spine and leaf, MPLS path, 4G / 5G core, PTP tree | Done |
| Presenter mode: full screen, laser pointer, Tab clean screen, arrow keys | Done |
| Exports: SVG, PNG, draw.io (visible items only) | Done |
| Handwriting to text | Done where Windows offers recognition (feature-detected; button is disabled otherwise) |
| Drawing words (box names, fields, labels, notes, table cells) in the global search | Done |

## Fonts and languages (Edit milestone; same engine for Draw text)

Requirement from Adeeb: font choices and languages, and fonts that behave like Microsoft Word.

- Font list = fonts installed on the PC (read from the Windows Fonts folder, no admin) plus bundled open fonts (Inter, Noto Sans / Serif / Mono).
- Languages: bundled Noto for Latin, Greek, Cyrillic, Bengali, Arabic (right to left), Devanagari. Chinese, Japanese and Korean use the PC's own fonts (bundling them adds about 60 MB).
- Word-style Font group: family, size, grow / shrink, bold, italic, underline, strikethrough, superscript / subscript, text colour, highlight, clear formatting; per-word bold / italic. Font dialog with character spacing. Paragraph group: alignment, line spacing, indents.
- Fonts embedded as subsets (only the characters used). Replaces the standard-font "?" limitation below.

Limitation: rotate, remove and reorder pages are blocked while a file has editable drawings; flatten first. Text in flattened drawings uses the PDF standard fonts, so characters outside Western European ones are saved as "?" (editable data keeps them).

## Status after 0.2 (all milestones built, ready for testing)

| Milestone | Built |
| --- | --- |
| Edit (Word-style) | Text boxes; Font, Paragraph and Styles groups; bullets and numbering; Word tables; pictures; Edit PDF text; installed and bundled fonts; Bengali, Arabic, Devanagari; HarfBuzz shaping and subsetting in the PDF |
| Toolbox | All PDF24 / iLovePDF tiles, including OCR (offline), compress, repair, PDF/A, protect/unlock, Office/HTML to PDF |
| Rebuild | PDF to Word, PowerPoint (flow, look-alike, exact), Excel; original PDF can be kept inside |
| Inspect | PDF Detective, Smart compare (text and visual), Time Machine |
| Workflow Studio | Chained steps, saved workflows, batch runs, merge step |
| Secure Export and redaction | Clean copies with a check; verified redaction with read-back test |
| Phone | Encrypted local link: scan, sign, present remote and laser, draw |
