---
tool: office-to-pdf
title: How Word or PowerPoint to PDF works
question: Who draws the PDF: Office or PDFBrick?
checked_against: [src/tools/convert/office-to-pdf.ts, src/office/own-pdf.ts]
---

## Who draws the PDF: Office or PDFBrick?

<figure><svg class="how-fig" viewBox="0 0 360 122" role="img" aria-label="Your own Word or LibreOffice makes the PDF, offline, on your PC." font-family="inherit"><path d="M22 14 H68 L80 26 V90 H22 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M68 14 V26 H80" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><text x="51" y="60" font-size="12" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">DOCX</text><text x="51" y="112" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">your file</text><path d="M90 52 L116 52 M110.7 54.9 L116 52 L110.7 49.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="124" y="22" width="104" height="60" rx="8" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)"/><text x="176" y="46" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="600">Word or</text><text x="176" y="62" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="600">LibreOffice</text><text x="176" y="112" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">already on your PC</text><path d="M236 52 L262 52 M256.7 54.9 L262 52 L256.7 49.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M272 14 H318 L330 26 V90 H272 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M318 14 V26 H330" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><text x="301" y="60" font-size="12" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">PDF</text><text x="301" y="112" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">opens here</text></svg><figcaption>The program that made the file draws it best.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 126" role="img" aria-label="Links to things outside the file are cut first, so converting fetches nothing." font-family="inherit"><path d="M30 14 H82 L94 26 V98 H30 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M82 14 V26 H94" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><path d="M40 30 h44.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><path d="M40 37 h44.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><path d="M40 44 h26.4" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><text x="150" y="32" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">template on a server</text><path d="M146 28 h130" stroke="var(--accent,#A6321F)" stroke-width="1.6"/><text x="150" y="56" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">linked picture</text><path d="M146 52 h93" stroke="var(--accent,#A6321F)" stroke-width="1.6"/><text x="150" y="80" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">linked file</text><path d="M146 76 h75" stroke="var(--accent,#A6321F)" stroke-width="1.6"/><text x="62" y="116" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">before converting</text><text x="210" y="116" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">links cut: nothing fetched</text></svg><figcaption>Outside links are cut first: nothing is fetched.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Cut outside links → Office or PDFBrick draws it → Open it here" font-family="inherit"><circle cx="60.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="60.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="60.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Cut outside</text><text x="60.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">links</text><path d="M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="180.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="180.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="180.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Office or</text><text x="180.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">PDFBrick draws it</text><path d="M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="300.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="300.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">3</text><text x="300.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Open</text><text x="300.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">it here</text></svg></figure><p class="note">Office first, when it is on the PC. Without it, PDFBrick lays out Word, PowerPoint and Excel itself.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- Office works in the background, offline. Without it, PDFBrick lays the file out.
- The PDF opens in a new tab. Your file is not changed.

## If it fails

- **"Was not converted"**: The file is damaged, has a password, or is older than Office 97. Open it in Office and save it again.
- **Looks a little different**: PDFBrick laid it out. Office or LibreOffice gives an exact match.

## Read more

### The best renderer is the original

Word and PowerPoint files have their own layout rules. The program that made the file draws it most faithfully, so PDFBrick asks Microsoft Office or LibreOffice on your PC to make the PDF.

### Nothing fetched

Some files link to things elsewhere: a template on a server, a linked picture, a linked file. PDFBrick cuts those links first, so converting reaches out to nothing.

### Many formats

Word, PowerPoint and Excel files (old and new), OpenDocument, RTF, text and CSV.

### Without Office

With no Office or LibreOffice on the PC, and in the web and phone apps, PDFBrick lays out .docx, .pptx, .xlsx and .csv files itself, with the same engines as Write, Slides and Sheets. It says so, since the layout can differ a little. Older formats (.doc, .ppt, .xls, OpenDocument, RTF) still need Office or LibreOffice.

### On your device

Office, LibreOffice and PDFBrick all run offline; nothing is uploaded.
