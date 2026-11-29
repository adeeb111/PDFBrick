Tester build for Windows 10 and 11. Installs per user, no admin rights needed.

Download `PDFBrick_<version>_x64-setup.exe`, or the portable zip if you cannot install. Windows may warn that the
publisher is unknown, because the installer is not code-signed yet: choose More info, then Run anyway.

## Fixed in 0.5.1
- Opening a damaged project lists what cannot be read and asks before opening the rest; Cancel changes nothing
- Opening a project keeps live items at their saved values and asks before updating them
- A live item never follows a deleted sheet to a new sheet with the same name; it shows as a broken link instead
- Saving a project uses less memory

## In 0.5.0
- Views: Everyday, Office, Network engineer, Developer, Student and research, Media and design
- File Passport: a report of what came in and what was left out of every imported file (Inspect ▸ Imports)
- Inspect ▸ Sources: where every chart, number and picture came from; live items ask before updating
- Paper to Data: scanned receipts, statements and printed tables into a sheet, unsure values marked
- New formats: Photoshop, camera RAW, SPSS and Stata, MOBI, mail, Parquet, notebooks, DXF, DICOM, 3D models, HAR,
  GraphML and GEXF, OPML, GEDCOM, CBZ, CAMT.053
- Drawing looks (Pencil, Whiteboard, Blueprint, Chalkboard) and network link types with a legend

Known limits: a tester release, not production-ready. Bank CAMT files saved as .xml must be renamed to .camt for now.

Report problems: https://github.com/adeeb111/PDFBrick/issues
