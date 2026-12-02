---json
{"title": "How to make a scanned PDF searchable (OCR)", "headline": "How to make a scanned PDF searchable", "description": "Turn a scan into a PDF you can search and copy from, with OCR that runs on your own device. What works well and what does not.", "published": "2026-12-02", "reviewed": "2026-12-02", "minutes": 4, "tools": ["ocr", "clean-scans", "pdf-to-word", "tables-to-excel"]}
---
# How to make a scanned PDF searchable

*A scan is a picture of a page. OCR reads the words in it, so you can search and copy them.*

## The short answer

Open the scan in **Make searchable (OCR)**, choose the document's language and run it. The pages look the same, but Ctrl+F now finds
words and you can copy text out.

## How it works

<figure class="visual"><svg viewBox="0 0 600 150" role="img" aria-label="A scanned page, the words read by OCR, and invisible text laid exactly over the picture">
<rect x="20" y="15" width="110" height="120" rx="6" fill="none" stroke="currentColor" stroke-width="2"/>
<g stroke="currentColor" stroke-width="5" opacity=".55"><path d="M35 40h80M35 58h70M35 76h80M35 94h55"/></g>
<path d="M150 75h50" stroke="currentColor" stroke-width="2"/><path d="M192 68l10 7-10 7" fill="none" stroke="currentColor" stroke-width="2"/>
<g font-size="15" fill="currentColor"><text x="220" y="48">Invoice</text><text x="220" y="70">Total 412.50</text><text x="220" y="92">Due 15 Jan</text></g>
<path d="M330 75h50" stroke="currentColor" stroke-width="2"/><path d="M372 68l10 7-10 7" fill="none" stroke="currentColor" stroke-width="2"/>
<rect x="400" y="15" width="110" height="120" rx="6" fill="none" stroke="var(--brick)" stroke-width="2.5"/>
<g stroke="currentColor" stroke-width="5" opacity=".55"><path d="M415 40h80M415 58h70M415 76h80M415 94h55"/></g>
<rect x="412" y="51" width="76" height="14" fill="var(--brick)" opacity=".25"/>
<g font-size="13" fill="currentColor" text-anchor="middle"><text x="75" y="148">Scan</text><text x="265" y="148">Words read</text><text x="455" y="148">Same page, searchable</text></g>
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
