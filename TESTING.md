# Testing PDFBrick

## Get a tester build (no admin rights needed)

Every push to `main` or to the branch being worked on (`dev-0.6.0`) builds PDFBrick for Windows.

1. On GitHub, open **Actions → Windows build**, pick the newest run on that branch, and under **Artifacts** download
   `pdfbrick-windows`. The `benchmarks` artifact next to it has that build's speed and memory numbers.
2. Inside, pick either:
   - `PDFBrick_<version>_x64-setup.exe`: installs for your user only.
   - `pdfbrick-portable-win-x64.zip`: unzip and run `pdfbrick.exe`.
3. Windows 10 and 11 already have WebView2. If it is missing, the installer adds it for your user.

Released versions are on the Releases page instead. To try it in a browser: `npm ci`, `npm run dev`, then open
http://localhost:1420. In a browser, installed fonts, Office to PDF and the phone link are not available.

## What to try in 0.6.0

| Area | Try this |
| --- | --- |
| First run | Clear the app's data (or use a new Windows user): the start screen asks what you mostly do. Pick a view; then open **Learn PDFBrick** and press each lesson's button. |
| Opening by contents | Open a bank's CAMT.053 statement saved as `.xml`. Rename a PDF to `.docx` and open it: PDFBrick offers to open it as a PDF. Open a random `.xml`: it is refused with what it opens. |
| Brick Graph | In Sheets, Keep in project, then put a Live value and a chart on pages of two documents. In Sheets press **Used in**: both are listed and Show goes to them. Inspect ▸ Sources ▸ **All open documents**. Change the workbook and keep it: the bar asks before updating. |
| Universal Compare | Inspect ▸ Compare files with two versions of: an Excel file (cell by cell), a Visio or PDFBrick drawing (box and link changes, not moves), a CAMT statement, a GraphML graph, a GEDCOM tree, a Photoshop file, a photo. |
| Workflow Studio | Run a workflow on pictures, an Excel file, a `.cfg` or `.log` file and a PDF together: each becomes a PDF first and the log says so. |
| Paper to Data | Photograph a receipt in euros or taka: amounts show € or ৳. A receipt whose items do not add up is marked. |
| 5G core captures | Open a capture with PFCP (UDP 8805) and SBI (HTTP/2 on 7777, 8000 or 8080): session establishment with SEIDs, rules and causes; SBI requests with their service, the reply status and the key JSON fields. |
| Projects | Save a project with several documents (the window stays usable while it packs), reopen it. Open a damaged `.brick`: it lists what cannot be read and Cancel changes nothing. |
| Everything else | New documents, sheets and slides; Edit, Draw, Tools (43), Inspect, Present, the phone link, recovery after closing PDFBrick by force. |

## Automatic checks

- `npm test`: unit, round-trip (Word, Excel, PowerPoint), damaged-file and 5G decoding tests.
- `npm run bench`: big synthetic files through each reader against speed and memory budgets (`bench/results.md`).
  The Windows build runs both and stops if either fails.

## Known limits

- **Office files:** basic Word, PowerPoint and Excel features. Tracked changes, comments, SmartArt, animations, pivot
  tables and macros are not supported; complex files open simplified.
- **Office to PDF:** uses Microsoft Office or LibreOffice installed on the PC; PDFBrick does not include them. Workflow
  Studio needs them too for Word and PowerPoint files.
- **SBI:** only unencrypted HTTP/2 can be read; SBI over TLS shows as TCP. A connection whose start is not in the
  capture shows "headers not readable" until new headers arrive.
- **Certificate signing:** RSA certificates (.p12/.pfx) only for signing; elliptic-curve signatures can be checked. No
  trusted timestamp, and no list of trusted authorities (a check names the issuer).
- **Watched folders:** run only while PDFBrick is open, in the desktop app.
- **Accessibility:** the check finds problems; it cannot add tags.
- **MOBI ebooks:** DRM-locked books cannot be opened.
- **Mail:** messages open without scripts, links or remote pictures.
- **Medical images (DICOM):** for looking at, not for diagnosis.
- **Edit PDF text:** covers the old line with an editable copy. The old text stays in the file until you use Redact.
- **Page tools and drawings:** rotate, remove and reorder pages first flatten editable drawings and text boxes into
  the pages (PDFBrick asks). Undo brings them back until the file is closed.

Report a bug with: what you did, what you expected, what happened, and the file if you can share it. Never send
customer documents.
