PDFBrick 1.2 for Windows 10 and 11. Installs per user, no admin rights needed. Replaces 1.1.

Download `PDFBrick-Setup.exe`. It is signed by Open Source Developer MdAhasanul Adeeb Khan. While PDFBrick is
new, Windows may still ask once: choose More info, then Run anyway.

## Fixed: the setup that stopped responding
In 0.6.0 to 1.1.0, Windows could say "PDFBrick is not responding" while the setup was working, and offer to close it.
The setup now keeps answering, and shows each step as it does it. It updates an older PDFBrick in place and keeps your
settings. If it is stopped part way, the old version still opens.

## New in 1.2
- WebBrick: a whole website in one file (.brickweb). Browse it offline, check it, improve it, and save it as a folder,
  a .zip or a PDF
- Redact has a Confidential choice: attached files go, and no older version or crash copy is kept

## Safer saving
- Every page is compared before a change to a PDF is kept
- A file changed by another program while you work is never overwritten
- PDFBrick asks before a save would lose a chart, SmartArt, embedded file, video or pivot table
- After Redact, the check says if any copy of the removed words could not be cleared on this PC

## Ask and opening files
- Ask can sum up an open Word or PowerPoint file, and answers with the newest MindBot
- A file opened from Explorer while a spreadsheet or website fills the window is no longer hidden behind it without a word

## Changed: AI apps and folders
An AI app connected to PDFBrick is now kept to your Documents folder unless its settings name another with `--folder`.

The full list is in CHANGELOG.md.

Report problems: https://github.com/adeeb111/PDFBrick/issues
