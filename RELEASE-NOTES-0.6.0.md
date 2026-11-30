Tester build for Windows 10 and 11. Installs per user, no admin rights needed.

Download `PDFBrick-Setup.exe`. Windows may warn that the publisher is unknown, because the installer is not
code-signed yet: choose More info, then Run anyway.

## New in 0.6.0
- Brick Graph: see every document a workbook feeds; compare any two files PDFBrick opens
- Make searchable (OCR) in 21 languages; one Settings page for every choice
- Workflow Studio takes any file in and has 18 steps; watched folders keep a run log
- Sheets: whole columns, ranges through sheets, defined names; Excel hidden sheets and frozen panes kept
- PowerPoint and Word round trips keep tables, pictures, tabs, small capitals and theme colours
- Draw: more shapes, wrapped box text, better Visio and Mermaid import
- Packet captures: 4G and 5G core signalling (S1AP, NGAP, GTPv2-C, Diameter, PFCP, SBI)

## Fixed
- About 630 findings from thirteen review rounds, each fix with a test
- Signatures made with SHA-1 or MD5 are no longer shown as trusted
- A workflow's password is kept in memory only; web pages convert without fetching anything
- Lower memory use and faster screens on large files

Known limits: a tester release, not production-ready. The English-only interface stays for now.

Report problems: https://github.com/adeeb111/PDFBrick/issues
