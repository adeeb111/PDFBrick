PDFBrick 1.4 for Windows 10 and 11. Installs per user, no admin rights needed. Replaces 1.3. For the first time there is an
app for Linux and Raspberry Pi too. That one is a beta: keep a copy of files that matter, and tell us what goes wrong
(Settings, Report a problem).

`PDFBrick-Setup.exe` is signed by Open Source Developer MdAhasanul Adeeb Khan. While PDFBrick is new, Windows may still ask
once: choose More info, then Run anyway.

## Which file
| Your computer | File |
| --- | --- |
| Windows 10 and 11 | `PDFBrick-Setup.exe` |
| Ubuntu 22.04 or newer, Debian 12 or newer | `PDFBrick-linux-x64.deb` |
| Raspberry Pi OS with a screen (64-bit) | `PDFBrick-linux-arm64.deb` |
| Another Linux | `PDFBrick-linux-x64.AppImage` or `PDFBrick-linux-arm64.AppImage` |
| Raspberry Pi or Linux without a window, for programs | `PDFBrick-kit.tar.gz` (needs Node 22, English) |

To install a .deb: `sudo apt install ./PDFBrick-linux-x64.deb`. An AppImage needs no installing: allow it to run, then
open it. It needs a Linux from 2022 or newer (glibc 2.35), and FUSE, which most desktops have; without it, start it with
`--appimage-extract-and-run`.

## New
- **Linux (beta):** the same app as on Windows. Scanning from a scanner, Microsoft Office itself and the
  file manager's right-click menu stay on Windows
- **Photos:** iPhone photos (HEIC) open directly, and go into PDFs, notes, drawings and the photo map. AVIF, TIFF, Photoshop
  and camera RAW too, up to 120 million pixels
- **Anything to Markdown:** in Tools, with pictures and videos. On Windows also by right-clicking a file, or many. On Linux
  also `pdfbrick --markdown FILE` in a terminal
- **Workspaces:** every version of a document is kept in a folder, and changed copies are brought together
- **Phone to PC:** scan a code and send any file, with nothing installed on the phone. The PC asks before it takes it
- **Print counter:** customers of a shop send a file from their phone and collect the print
- **Diagrams:** Mermaid colours stay on the page in Draw and in PowerPoint, Visio and draw.io files. Visual notes draw
  sequence diagrams and groups
- **On the phone:** a new Home, Write, Slides, Sheets and Scan

## Fixed
- Ask: a question about the invoice on screen is answered from it. With folders indexed, the total of another invoice
  could be given
- The library behind certificates and signatures (node-forge) is at 1.6.0: security holes made public on 28 December
- The Open window lists TIFF pictures, OpenDocument slides, and text and code files
- A workflow where a file failed stays in front with the reason
- Damaged JPEGs are shown past the damage, in PDFs too
- Sheets and Notes follow a change of language at once

## Known
- While PDFBrick reads new files into Your files, Ask can take 15 seconds and miss some of them
- Linux was tried with a virtual printer only, and not yet on a real Raspberry Pi
- Some very new or damaged photos do not open. PDFBrick says so
- A computer without a password store (some Raspberry Pi systems) keeps an AI key only until PDFBrick closes
