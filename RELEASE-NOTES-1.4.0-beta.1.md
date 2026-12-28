A first try of PDFBrick 1.4, now for Windows, Linux and Raspberry Pi. It is a beta: keep a copy of files that matter, and
tell us what goes wrong (Settings, Report a problem). 1.3 stays the finished version.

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
- **Linux:** the same app as on Windows. Scanning from a scanner, Microsoft Office itself and the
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

## Known
- Linux was tried with a virtual printer only, and not yet on a real Raspberry Pi
- Some very new or damaged photos do not open. PDFBrick says so
- A computer without a password store (some Raspberry Pi systems) keeps an AI key only until PDFBrick closes
