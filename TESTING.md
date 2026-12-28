# Testing PDFBrick

## Get a tester build

Every push to `main` or to a `dev-<version>` branch (the one being worked on, for example `dev-1.1`) builds PDFBrick
for Windows and Linux, except one that changes only the website, `docs/` or `.md` files. There are two places to get it.

### On Windows (no admin rights needed)

| | Tester build (any push) | Release (a published version) |
| --- | --- | --- |
| Where | GitHub **Actions → Windows build**, newest run on the branch, **Artifacts** | GitHub **Releases**, the version's page |
| Download | `pdfbrick-windows` (a ZIP; signing in to GitHub is needed) | The files themselves |
| Inside | `PDFBrick-Setup.exe`, `PDFBrick-Setup.exe.sha256` and the release notes | `PDFBrick-Setup.exe` and `PDFBrick-Setup.exe.sha256` |

1. Download `PDFBrick-Setup.exe` (unzip `pdfbrick-windows` first for a tester build).
2. Check it: in PowerShell, `Get-FileHash PDFBrick-Setup.exe` must show the same SHA-256 as the first word of
   `PDFBrick-Setup.exe.sha256`.
3. Double-click it. It installs for your user only. Tester builds are not signed (finished versions are), so Windows may say
   the publisher is unknown: choose **More info**, then **Run anyway**.
4. Windows 10 and 11 already have WebView2. If it is missing, the installer adds it for your user.

### On Linux (beta), a Raspberry Pi too

The same pushes build it under **Actions → Linux build**; a release has the files themselves.

| Artifact | Inside, each with its `.sha256` |
| --- | --- |
| `pdfbrick-linux-x64` | `PDFBrick-linux-x64.deb`, `PDFBrick-linux-x64.AppImage` |
| `pdfbrick-linux-arm64` (Raspberry Pi OS 64-bit) | `PDFBrick-linux-arm64.deb`, `PDFBrick-linux-arm64.AppImage` |
| `pdfbrick-linux-kit` | `PDFBrick-kit.tar.gz`, for programs; needs Node 22 |

1. Check it, in the folder it is in: `sha256sum -c PDFBrick-linux-x64.deb.sha256` says OK. For a release's file,
   `gh attestation verify PDFBrick-linux-x64.deb --repo adeeb111/PDFBrick` shows which commit made it. Linux files are not
   signed.
2. The .deb (Ubuntu 22.04, Debian 12 or newer; asks for your password): `sudo apt install ./PDFBrick-linux-x64.deb`. The same line updates
   it. To remove it: `sudo apt remove pdfbrick`. Your settings stay.
3. The AppImage (no admin rights, nothing installed): `chmod +x PDFBrick-linux-x64.AppImage`, then
   `./PDFBrick-linux-x64.AppImage`. Without FUSE, put `APPIMAGE_EXTRACT_AND_RUN=1 ` in front of it.
4. The kit: `tar xzf PDFBrick-kit.tar.gz`, then follow `pdfbrick-kit/README.md`.

### Both

There is no portable ZIP. The `benchmarks` artifact next to `pdfbrick-windows` has that build's speed and memory
numbers. To try it in a browser: `npm ci`, `npm run dev`, then open http://localhost:1420. In a browser, installed
fonts, Office to PDF and the phone link are not available.

## Areas to try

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
| Saving (1.1) | Run PDF to Word: the app asks where to save; the message names the folder. Press **Open**, change a word, Ctrl+S: the .docx in that folder changes. Cancel the dialog: "Not saved." |
| Office files (1.1) | Double-click a .docx and choose PDFBrick in Windows' list. Edit, Ctrl+S: it saves back into the .docx. One with comments asks first, Save a copy the default. Change the file in Word meanwhile: the save asks, never overwrites. |
| Updates (1.1) | Settings › About › Check for updates: online it says the newest version (or Get it); offline it says so. |
| Learn cards (1.1) | On a tool's page, Learn how this tool works: pictures, steps, While it runs, If it fails. On a phone it is a sheet: swipe down. Try dark mode and another accent colour. |
| Linux: opening | Double-click a PDF, a .docx, a .heic and a .brick in the file manager. Settings: make PDFBrick the app for PDFs, and start it at sign-in; log out and in again. Then remove it: nothing of it is left in the menu. |
| Linux: printing | Settings of the printer (paper, both sides, pages) on a real printer, through CUPS. Cancel a job. |
| Linux: AI key | Add an AI service's key, close PDFBrick, open it: the key is there (GNOME's or KDE's password store). Without a store, PDFBrick says that it keeps the key only until it closes. |
| Linux: Office to PDF | With LibreOffice installed, turn a .docx and a .pptx into PDFs. |
| Linux: the AppImage | The same on a system that is not Ubuntu or Debian. Move the file, start it again, open a PDF with it. |
| Raspberry Pi | A long PDF, a 12-megapixel photo, a window on a small screen. |
| Everything else | New documents, sheets and slides; Edit, Draw, Tools, Inspect, Present, the phone link, recovery after closing PDFBrick by force. |

## Automatic checks

- `npm test`: unit, round-trip (Word, Excel, PowerPoint), damaged-file and 5G decoding tests.
- `npm run bench`: big synthetic files (CSV, Excel, HAR, GraphML, GEDCOM, CAMT, OPML, XML, CBZ, paper tables, a project)
  against speed and memory budgets (`bench/results.md`). The Windows build runs both and stops if either fails.
- `kit/example/check.mjs`: every function of the built kit, 300 PDF pages and a 12-megapixel picture against budgets.
  GitHub runs it on Linux x64 and ARM64.
- `scripts/linux-check.sh`: the .deb and the AppImage on clean Debian 12 and 13 and Ubuntu 22.04 and 24.04, x64 and ARM64:
  installed, updated, a PDF seen on the screen, removed. No check prints on paper or uses a real desktop or Raspberry Pi.

## Known limits

- **Office files:** Write, Sheets and Slides edit the common parts of Word, Excel and PowerPoint files, tracked changes,
  comments, pivot tables and transitions among them. SmartArt, animations inside a slide and macros cannot be edited;
  before a save that would change or drop something, PDFBrick names it and offers a copy.
- **Office to PDF:** uses Microsoft Office or LibreOffice installed on the PC; PDFBrick does not include them. Workflow
  Studio needs them too for Word and PowerPoint files.
- **SBI:** only unencrypted HTTP/2 can be read; SBI over TLS shows as TCP. A connection whose start is not in the
  capture shows "headers not readable" until new headers arrive.
- **Certificate signing:** RSA certificates (.p12/.pfx) only for signing; elliptic-curve signatures can be checked. No
  trusted timestamp, and no list of trusted authorities (a check names the issuer).
- **Watched folders:** run only while PDFBrick is open, in the desktop app.
- **Accessibility:** the check finds problems; it cannot add tags.
- **MOBI ebooks:** DRM-locked books, and Kindle books packed with HUFF/CDIC, cannot be opened.
- **Mail:** messages open without scripts, links or remote pictures.
- **Medical images (DICOM):** for looking at, not for diagnosis.
- **Edit PDF text:** covers the old line with an editable copy. The old text stays in the file until you use Redact.
- **Page tools and drawings:** rotate, remove and reorder pages first flatten editable drawings and text boxes into
  the pages (PDFBrick asks). Undo brings them back until the file is closed.

- **Linux (beta):** no scanning from a scanner, no Microsoft Office, no right-click menu entries.

Report a bug (Settings › Report a problem fills in the version and the system) with: what you did, what you expected, what happened, and the file if you can share it. Never send
customer documents.
