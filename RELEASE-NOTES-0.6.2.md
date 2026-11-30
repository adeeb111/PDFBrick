Tester build for Windows 10 and 11. Installs per user, no admin rights needed. Replaces 0.6.1.

Download `PDFBrick-Setup.exe`. Windows may warn that the publisher is unknown, because the installer is not
code-signed yet: choose More info, then Run anyway.

## Fixed in 0.6.2
- Questions are asked again before PDFBrick acts. In 0.6.1 the desktop app went ahead without waiting for an answer:
  closing a file with unsaved changes, Redact, Remove pages, Reverse page order, opening a link in a PDF, clearing
  saved data in Settings and the other confirmations. Each now waits for OK or Cancel, in PDFBrick's own window.
- Closing PDFBrick with unsaved changes asks first (it closed at once), and reloading the window (F5) no longer
  freezes it; the unsaved files are offered back when it starts
- Saving works on computers where a filter such as AdGuard blocks the app's internal channel: Save stopped with
  "No file was sent" and the file stayed as it was
- Typing a name or note (a chart title, a sheet name, print settings, a passage note, a book's collections) works again

Everything in 0.6.0 and 0.6.1 is included: see their release notes.

Report problems: https://github.com/adeeb111/PDFBrick/issues
