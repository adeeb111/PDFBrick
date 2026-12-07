---json
{"title":"Turn photos into one PDF in your browser","headline":"Your photos, ready as one PDF.","description":"Make a PDF from document photos with PDFBrick Web. Choose the image order and page size, save locally and check readability before sending.","published":"2026-12-02","reviewed":"2026-12-02","version":"1.0.0","minutes":3,"tools":["images-to-pdf","organize","ocr","compress"]}
---
# Turn photos into one PDF in your browser

*A few receipts. A photographed worksheet. One PDF is easier to keep together.*

## The quick route

Open [PDFBrick Web](/app/) and choose **Images to PDF**. Select your pictures, check their order and choose fitted pages, A4 or Letter. Create and save the PDF, then open it to check every page.

<figure class="visual"><svg viewBox="0 0 420 124" role="img" aria-label="Three photos become three pages in one PDF"><g fill="none" stroke="currentColor" stroke-width="2"><rect x="12" y="22" width="52" height="66" rx="5"/><rect x="74" y="22" width="52" height="66" rx="5"/><rect x="136" y="22" width="52" height="66" rx="5"/><path d="m20 69 12-14 10 9 14-19M82 69l12-14 10 9 14-19M144 69l12-14 10 9 14-19M202 55h39m-8-8 8 8-8 8"/><rect x="276" y="14" width="82" height="88" rx="5"/><rect x="288" y="22" width="82" height="88" rx="5"/><rect x="300" y="30" width="82" height="88" rx="5" stroke="var(--brick)"/></g><g fill="currentColor" font-size="15" text-anchor="middle"><text x="100" y="111">Choose the order</text><text x="341" y="80">One PDF</text></g></svg><figcaption>Each picture becomes a page. The order matters.</figcaption></figure>

## Make the document readable first

Before conversion, remove the blurred shot and keep the sharp one. Check that all four corners of the document are visible. A PDF container cannot restore text that the photo never captured.

1. Choose **Images to PDF** in the web app.
2. Select the pictures you want to keep together.
3. Put them in reading order.
4. Choose a page format: fitted, A4 or Letter.
5. Create the PDF and save the result.

For a single receipt, a fitted page may be enough. For a document intended for printing, A4 or Letter gives the pages a consistent paper size. Check the result rather than assuming the photo's orientation is correct.

## A PDF is not automatically searchable

The new PDF contains pictures of your documents. If you need to search or copy their words, run [Make searchable (OCR)](/tools/ocr-pdf.html) afterwards. In the browser, the selected OCR language downloads the first time it is used.

OCR can make mistakes. Check names, dates and amounts against the original picture.

## Why the result may still be large

PNG and JPEG images are embedded without recompressing them. Other supported image types are converted to JPEG. Keeping the original photo detail can mean a large PDF; combining the pictures is a different job from shrinking them.

If needed, [compress the finished PDF](compress-pdf-for-email.html), then zoom in to check small print. Keep your original pictures until the result is right.

[Try PDFBrick Web](/app/) · [Quick PDF jobs](quick-pdf-edits-in-browser.html)

<section class="sources"><h2>How this guide was checked</h2><ul><li><a href="https://github.com/adeeb111/PDFBrick/blob/v1.0.0/src/tools/convert/images-to-pdf.ts">Released Images to PDF implementation</a></li><li><a href="https://github.com/adeeb111/PDFBrick/blob/v1.0.0/src/tools/learn.ts">Image formats and OCR limitations</a></li></ul></section>
