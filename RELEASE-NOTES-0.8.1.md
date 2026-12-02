Tester build for Windows 10 and 11. Installs per user, no admin rights needed. Replaces 0.8.0.

Download `PDFBrick-Setup.exe`. Windows may warn that the publisher is unknown, because the installer is not
code-signed yet: choose More info, then Run anyway.

## Fixed in 0.8.1
- Saving: never over a newer copy of the file saved by another program; Save as on Ctrl+Shift+S; exports ask where to
  save and say why when a save fails
- Damaged PDFs open as a "(repaired)" copy; password-protected files open normally
- Safer Redact, Secure Export and signature checks
- Search in one file or in every open file; right-to-left and phone screens; big files jump to a page faster

The full list is in CHANGELOG.md.

Report problems: https://github.com/adeeb111/PDFBrick/issues
