# Microsoft Store listing (English), for 1.4

Ready to paste into Partner Center. Adeeb, 23 December 2026: the Store gets the MSIX, never the .exe, as AdeeboMeter
does, and the listing shows **the PDF tools only**, so that nothing in it can be somebody else's name or product. One plain sentence says that it
also opens documents, spreadsheets and presentations, because a listing must describe the app truthfully (10.1).

## Search terms

Replace **all** the old terms with these, one per box:

1. `pdf`
2. `annotate`
3. `redact`
4. `ocr`
5. `watermark`
6. `offline`

Why these: the Store refused the 1.0 listing under policy 10.1.3 because "PDF to Word" is the title of somebody else's
app. The rule is at most seven unique terms, relevant to the product, and no product titles by other publishers.

- No "X to Y" terms, and no task phrases such as "PDF editor", "PDF converter", "merge PDF" or "sign PDF": these are
  easily the title of another app.
- No product names: Word, Excel, PowerPoint, Office, Acrobat, Google and the like.
- The same terms go into every language the listing has, or their plain translations under the same two rules.
- If one is refused again, delete that term and resubmit: fewer is allowed.

## Short description

Free PDF tools for Windows. Merge, split, sign, fill in, redact and search PDFs on your own PC. No account, no ads, no
upload.

## Description

Open a PDF, pick what you want done, and save.

The work happens on your own PC. There is no account and no advertising, and your files are not uploaded.

AI is optional. The Ask panel can write text with generative AI, only with an AI service or a local model that you set up
yourself. Text from your files then goes to the service you chose, and PDFBrick shows it to you first unless you turn
that off. AI answers can be wrong. Report a bad answer with Settings, About, Report a problem.

- Pages: merge, split, rotate, reorder, crop and delete pages.
- Forms and signing: fill in forms, add your signature, a date or a stamp.
- Mark up: highlight, write notes, and draw on a page.
- Redact: take text and pictures out of the file for good, not only cover them.
- Scans: make scanned pages searchable.
- Protect: add or change a password, page numbers and watermarks.
- Compress: make a large PDF smaller.
- Inspect: see what takes up space, which fonts are missing and what is hidden in the file before you send it.

It also opens and edits documents, spreadsheets and presentations.

In English, French, Spanish, Arabic, Bengali and Simplified Chinese; the Ask panel is in English only. Open source under the Apache 2.0 licence.

## Product features (one per box)

- Merge, split, rotate and reorder pages
- Fill in forms and sign
- Highlight, write notes and draw on a page
- Redact text and pictures for good
- Make scanned pages searchable
- Passwords, page numbers and watermarks
- Make a large PDF smaller
- See what is hidden in a PDF
- Works offline, with no account
- Six languages, light and dark

## What's new in this version

A Protect tab has passwords, certificates, signing and redacting in one place. A PDF locked for your certificate opens with
your certificate file, and you can lock one for other people without a password to share. Photos of more kinds go into PDFs.
Send a file from your phone to the PC by scanning a code. If a PDF's author does not allow editing, copying or printing,
PDFBrick keeps to that.

## Before submitting

- Search terms: the old list is gone in every language, and "PDF to Word" is in none of them.
- Screenshots show the released version, and PDF screens only: no documents, spreadsheets, presentations, no "PDF to …"
  tile, no other product's name. So not the start screen: a PDF open, Organize pages, Sign, Redact, Inspect.
- The description says nothing the released version does not do.
- The package is the MSIX (below), uploaded in Partner Center, not a link.

## What Partner Center asks (Store Policies 7.20, read 23 December 2026)

- Privacy policy (10.5.1, always needed for a desktop app): `https://pdfbrick.com/privacy.html`.
- Generative AI (11.16): say yes, and that the person brings their own service or local model. The description says it too.
- Notes for certification: "No account is needed. The PDF tools work offline. From my phone and Print
  counter need the internet: a small service introduces the phone and the PC, and files go straight between them, encrypted.
  Protect for people (experimental) needs a rights server that the user runs. AI in the Ask panel is optional and off until the
  tester sets up an AI service or a local model. Uses the WebView2 runtime that comes with Windows. Microsoft Office or
  LibreOffice is used for some conversions when it is on the PC; it is not required."
- Age rating (11.11): the IARC questions. For Adeeb to answer again for 1.4; what is true of it: no chat, no purchases, no
  advertising, and nothing people make is published. New since the last answers: From my phone and the Print counter send
  files between two devices, Workspaces share a folder the person chooses, and the photo map reads the place saved in a
  photo, on the PC only. The app never asks for the PC's own location.
- Donate opens PayPal in the browser and unlocks nothing (10.8).
- Limits: short description under 270 characters, a feature under 200, What's new under 1500 (empty for a first
  submission). Screenshots PNG, 1366 x 768 or larger, at least four. An app tile icon of 300 x 300.
- A reserved name is kept for three months.

## Package: MSIX, as AdeeboMeter (15 December 2026)

Until 1.1.0 the Store took an .exe installer from a download link. Partner Center wants a link that does not redirect,
and every GitHub release link does, so PDFBrick moves to an MSIX package that is uploaded and hosted by Microsoft.

- Partner Center keeps a product's type, so the MSIX is a new app: delete the old PDFBrick product (an EXE/MSI app, never
  published), then create a new app and reserve the name (PDFBrick was taken in the Store,
  so there it is PDFBrick Pro) (Apps and games > New product > MSIX or PWA app).
- Its Product identity page gives Package/Identity/Name, Package/Identity/Publisher and PublisherDisplayName. If they
  differ from the defaults at the top of `msix/pack.ps1` (`AdeebKhan.PDFBrickPro`, AdeeboMeter's publisher, `Adeeb Khan`),
  change them there and build the package again.
- The package: Actions > Store package > Run workflow (ref: main) makes the artifact `pdfbrick-msix` with
  `PDFBrick-<version>-x64.msix`. Upload it under Packages. Microsoft signs it after review: it needs no Certum signature.
- Restricted capability: runFullTrust (a classic desktop app). In the submission's capability box: "PDFBrick is a
  desktop app (Tauri and WebView2) that opens, edits and saves the documents the person chooses."
- Inside the package, the right-click entries, Open with and Start with Windows come from the manifest
  (`msix/AppxManifest.xml`), and the Store brings updates (no Check for updates in that copy). See
  `src-tauri/src/store.rs`.

## Microsoft's names

- Not in the app's name, search terms, short description, icons, description or screenshots.
- No Microsoft logo, product icon or font in the pictures or the app. Take screenshots with PDFBrick's window only: no
  taskbar, desktop or other apps.
- Inside the app, "PDF to Word" and the like stay: they say what the tool makes. The notice in Settings › About and in
  NOTICE says whose the names are.
- Copyright and trademark box: `© 2026 Adeeb Khan. Microsoft and Windows are trademarks of the Microsoft group of
  companies. PDFBrick is not affiliated with Microsoft.`
