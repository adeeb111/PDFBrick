# Testing PDFBrick 0.3

## Get it (no admin rights needed)

1. On GitHub, open **Actions → Windows build → Run workflow**. When it finishes, download the `pdfbrick-windows` artifact.
2. Pick either:
   - `PDFBrick_0.3.0_x64-setup.exe`: installs for your user only.
   - `pdfbrick-portable-win-x64.zip`: unzip and run `pdfbrick.exe`.
3. Windows 10 and 11 already have WebView2. If it is missing, the installer adds it for your user.

To try it in a browser instead: `npm ci`, then `npm run dev`, then open http://localhost:1420. In a browser, the installed-fonts list, Office to PDF and the phone link are not available; everything else is.

## What to try

| Area | Try this |
| --- | --- |
| New and Office files | The + button or the start screen: Blank document (type, styles, tables, page numbers, page breaks; Save as Word and PDF), Blank presentation (title slide; add slides with Blank page in Draw; Present; Save as PowerPoint), Blank spreadsheet (type, formulas like =SUM(B2:B4) and =IF(…), AutoSum, bold, fill, number formats, sheets, freeze top row; Save as Excel, CSV, PDF). Open your own .docx, .pptx, .xlsx and .csv files the same way. |
| Home | Open several PDFs. Use the thumbnails (select, drag to reorder), merge, split, rotate, remove, undo/redo and save. Search across all files with Ctrl+F (match case, whole word, regex). |
| Edit | Draw a text box. Change the font (installed fonts and the PDFBrick fonts), size, bold/italic/underline, colour, highlight, bullets and numbering, alignment, line spacing and styles (Heading 1, Quote…). Type Bengali or Arabic. Insert a table (grid picker), Tab through cells, try table styles, merge cells, add rows and columns. Paste from Word or Excel. Use Edit PDF text to replace a line. Put into PDF, save, and open the file in another reader. |
| Draw | Shapes, lines (right-angle), pens, tables, pictures, lasso, format painter, templates, export (SVG, PNG, draw.io), Present (Tab, L, arrows). |
| Tools | Every tile: watermark, page numbers, Bates, crop, bookmarks, metadata, QR code, pages per sheet, remove blank pages, split by bookmarks, images to PDF, PDF to images, PDF to Word / PowerPoint / Excel (all three modes), Office to PDF (needs Microsoft Office or LibreOffice), PDF/A, compress, repair, OCR (English, Bengali), clean up scans, extract images, attachments and links, add or remove a password, redact, Secure Export, compare. |
| Workflow Studio | Run "Share safely" on two files, then build your own chain. |
| Inspect | PDF Detective on a file from outside, Smart compare of two versions, Time Machine (go back, compare with now). |
| Phone | Home → Use phone. Scan two pages, send a signature, turn pages while presenting, draw on a page. The phone and PC must be on the same Wi-Fi. |
| Recovery | Make a change, kill PDFBrick, reopen it. |

## Known limits

- **Office files:** basic Word, PowerPoint and Excel features only. Tracked changes, comments, charts, SmartArt, animations, pivot tables and macros are not supported; complex files open simplified. Spreadsheets have no charts.

- **Phone link:** if your PC's firewall or your Wi-Fi keeps devices apart (common on office and guest networks), the phone can't connect. Allowing it may need your IT team.
- **Office to PDF:** uses Microsoft Office or LibreOffice installed on the PC; PDFBrick does not include them.
- **PDF to Word and PowerPoint:** tables are found from aligned text, so tables without clear columns come out as paragraphs. Scanned pages need OCR first.
- **Edit PDF text:** covers the old line with an editable copy. The old text is still in the file until you use Redact.
- **Redaction:** text and pictures under the marks are removed and checked. Vector drawings under a mark stay hidden under the black box; use the strongest mode for those pages.
- **Page tools and drawings:** rotate, remove and reorder pages stay blocked while a file has editable drawings or text boxes. Flatten first.

Report a bug with: what you did, what you expected, what happened, and the PDF if you can share it. Never send customer documents.
