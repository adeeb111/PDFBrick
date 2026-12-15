# Microsoft Store listing for 1.1 (English)

Ready to paste into Partner Center when 1.1 is submitted. Draft: Adeeb checks it against the released version first.

## Search terms

Replace **all** the old terms with these seven, one per box:

1. `pdf`
2. `documents`
3. `spreadsheet`
4. `annotate`
5. `redact`
6. `ocr`
7. `offline`

Why these: the Store refused the 1.0 listing under policy 10.1.3 because "PDF to Word" is the title of somebody else's
app. The rule is at most seven unique terms, relevant to the product, and no product titles by other publishers.

- No "X to Y" terms, and no task phrases such as "PDF editor", "PDF converter", "merge PDF" or "sign PDF": these are
  easily the title of another app.
- No product names: Word, Excel, PowerPoint, Office, Acrobat, Google and the like.
- The same seven go into every language the listing has, or their plain translations under the same two rules.
- If one is refused again, delete that term and resubmit: fewer than seven is allowed.

## Short description

Read, edit, sign and convert PDFs, and write documents, spreadsheets and presentations. Free, open source, and your files
stay on your PC.

## Description

PDFBrick is a free PDF editor and a small office in one app. Open a file, pick what you want done, and save. The work
happens on your own PC: there is no account, no tracking and no upload.

PDF tools
Merge, split, compress, rotate and reorder pages. Fill in forms, sign, add passwords, page numbers and watermarks. Redact
text so it is really gone. Make scanned pages searchable. Turn PDFs into documents and pictures, and back.

Documents, spreadsheets and presentations
Write documents with headers, footnotes, comments and tracked changes. Make spreadsheets with formulas, charts and pivot
tables. Build presentations and show them with presenter view. DOCX, XLSX and PPTX files open and save in their own format.

Draw and take notes
Draw diagrams and sketches, on their own or on a PDF page, and keep notes in notebooks.

Look inside a PDF
See what takes up space, which fonts are missing, what is hidden in the file and what to check before you send it.

Private by design
Your files are not uploaded. The optional Assistant works only with an AI service or a local model that you set up yourself;
it shows exactly what would be sent, and nothing goes before you press Send.

In English, French, Spanish, Arabic, Bengali and Simplified Chinese. Open source under the Apache 2.0 licence.

## Product features (one per box)

- Merge, split, compress and reorder PDF pages
- Fill in forms, sign and add passwords
- Redact text and pictures for good
- Make scanned pages searchable
- Documents, spreadsheets and presentations in DOCX, XLSX and PPTX
- Diagrams, sketches and notes
- Works offline, with no account
- Six languages, light and dark

## What's new in this version

A new, calmer look in light and dark, with one row of tabs. Word-processing, spreadsheet and presentation files save back
into their own file and keep what you did not change. New: a database without code, charts and dashboards, visual notes, and
a website maker. Many fixes to saving, printing and languages.

## Before submitting

- Search terms: the old list is gone in every language, and "PDF to Word" is in none of them.
- Screenshots show the new 1.1 look, not 1.0.
- The description says nothing the released version does not do.
- The package is the 1.1 MSIX (below), uploaded in Partner Center, not a link.

## Package: MSIX, as AdeeboMeter (15 December 2026)

Until 1.1.0 the Store took an .exe installer from a download link. Partner Center wants a link that does not redirect,
and every GitHub release link does, so PDFBrick moves to an MSIX package that is uploaded and hosted by Microsoft.

- Partner Center keeps a product's type, so the MSIX is a new app: delete the old PDFBrick product (an EXE/MSI app, never
  published), then create a new app and reserve the name PDFBrick (Apps and games > New product > MSIX or PWA app).
- Its Product identity page gives Package/Identity/Name, Package/Identity/Publisher and PublisherDisplayName. If they
  differ from the defaults at the top of `msix/pack.ps1` (`AdeebKhan.PDFBrick`, AdeeboMeter's publisher, `Adeeb Khan`),
  change them there and build the package again.
- The package: Actions > Store package > Run workflow (ref: main) makes the artifact `pdfbrick-msix` with
  `PDFBrick-<version>-x64.msix`. Upload it under Packages. Microsoft signs it after review: it needs no Certum signature.
- Restricted capability: runFullTrust (a classic desktop app). In the submission's capability box: "PDFBrick is a
  desktop app (Tauri and WebView2) that opens, edits and saves the documents the person chooses."
- Inside the package, the right-click entries, Open with and Start with Windows come from the manifest
  (`msix/AppxManifest.xml`), and the Store brings updates (no Check for updates in that copy). See
  `src-tauri/src/store.rs`.

## Microsoft's names

- Not in the app's name, search terms, short description, icons or screenshot captions. The text above uses file formats
  (DOCX, XLSX, PPTX) instead of product names.
- No Microsoft logo, product icon or font in the pictures or the app. Take screenshots with PDFBrick's window only: no
  taskbar, desktop or other apps.
- Inside the app, "PDF to Word" and the like stay: they say what the tool makes. The notice in Settings › About and in
  NOTICE says whose the names are.
- Copyright and trademark box: `© 2026 Adeeb Khan. Microsoft and Windows are trademarks of the Microsoft group of
  companies. PDFBrick is not affiliated with Microsoft.`
