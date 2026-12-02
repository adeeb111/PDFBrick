Tester build for Windows 10 and 11. Installs per user, no admin rights needed. Replaces 0.7.0.

Download `PDFBrick-Setup.exe`. Windows may warn that the publisher is unknown, because the installer is not
code-signed yet: choose More info, then Run anyway.

## New in 0.8.0
- PDFBrick in French, Spanish, Arabic, Bengali and Simplified Chinese: the whole app, with a language menu at the top
  of the window. Arabic reads right to left everywhere, Sheets included
- Safer: PDFBrick reads only files you chose; Redact also cleans bookmarks and alternate text; Secure Export removes
  more (hidden layers, media, and bookmarks and alternate text when asked)
- Faster: big files open in seconds (a 108 MB file used to freeze the app); the Font menu opens at once

## Fixed
- Over 500 problems found by testing on a real PC and by an independent code review: saving and crash copies, undo,
  forms and signatures, Word, Excel and PowerPoint files, damaged files, printing, packets, phones and the website
- A save cut short never damages the file, and clearing crash copies keeps those of files open with unsaved changes

The full list is in CHANGELOG.md.

Report problems: https://github.com/adeeb111/PDFBrick/issues
