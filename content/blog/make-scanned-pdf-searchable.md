---json
{"title": "How to make a scanned PDF searchable (OCR)", "headline": "How to make a scanned PDF searchable", "description": "Turn a scan into a PDF you can search and copy from, with OCR that runs on your own device. What works well and what does not.", "published": "2026-12-02", "reviewed": "2026-12-02","version":"1.0.0", "minutes": 4, "tools": ["ocr", "clean-scans", "pdf-to-word", "tables-to-excel"]}
---
# How to make a scanned PDF searchable

*A scan is a picture of a page. OCR reads the words in it, so you can search and copy them.*

## The short answer

Open the scan in **Make searchable (OCR)**, choose the document's language and run it. The pages look the same, but Ctrl+F now finds
words and you can copy text out.

## How it works

<figure class="visual"><svg viewBox="0 0 360 150" role="img" aria-label="A scanned page, the words read by OCR, and invisible text laid exactly over the picture">
<rect x="10" y="10" width="80" height="100" rx="6" fill="none" stroke="currentColor" stroke-width="2"/>
<g stroke="currentColor" stroke-width="5" opacity=".55"><path d="M22 32h56M22 48h48M22 64h56M22 80h38"/></g>
<path d="M98 60h22" stroke="currentColor" stroke-width="2"/><path d="M114 54l8 6-8 6" fill="none" stroke="currentColor" stroke-width="2"/>
<g font-size="14" fill="currentColor"><text x="130" y="42">Invoice</text><text x="130" y="64">Total 412.50</text><text x="130" y="86">Due 15 Jan</text></g>
<path d="M226 60h22" stroke="currentColor" stroke-width="2"/><path d="M242 54l8 6-8 6" fill="none" stroke="currentColor" stroke-width="2"/>
<rect x="260" y="10" width="90" height="100" rx="6" fill="none" stroke="var(--brick)" stroke-width="2.5"/>
<g stroke="currentColor" stroke-width="5" opacity=".55"><path d="M272 32h66M272 48h56M272 64h66M272 80h44"/></g>
<rect x="268" y="41" width="64" height="14" fill="var(--brick)" opacity=".25"/>
<g font-size="15" fill="currentColor" text-anchor="middle"><text x="50" y="138">Scan</text><text x="176" y="138">Words read</text><text x="305" y="138">Searchable</text></g>
</svg></figure>

1. Each page is drawn at 300 dpi.
2. **Tesseract**, an open-source reader, finds each word and where it sits.
3. The words are laid on the page as invisible text, exactly over the picture.

Pages that already have text are skipped.

## Steps

1. Open the scanned PDF in PDFBrick.
2. Choose **Make searchable (OCR)**.
3. Pick the language of the text.
4. Run it, then save. Try Ctrl+F to check.

In the Windows app, OCR works with no internet. In PDFBrick Web, the language data is downloaded once the first time
you use that language, then kept on your device. Your scan itself is never sent.

## For better results

- Scan at 300 dpi, straight and flat.
- **Clean up scans** straightens crooked pages and removes shadows before OCR.
- Handwriting and very small print may come out wrong; check important numbers.

## What next

- **PDF to Word** gives you an editable document.
- **Tables to Excel** pulls tables out into a sheet.

<section class="sources"><h2>Sources</h2><ul>
<li><a href="https://github.com/tesseract-ocr/tesseract">Tesseract OCR</a></li>
<li><a href="https://github.com/adeeb111/PDFBrick/blob/main/src/tools/optimize/ocr.ts">PDFBrick's OCR code</a></li>
</ul></section>
