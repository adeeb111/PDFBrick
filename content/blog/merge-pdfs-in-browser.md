---json
{"title":"How to merge PDFs in your browser without uploading them","headline":"Several PDFs. One attachment.","description":"Combine PDFs into one file with PDFBrick Web on your phone or computer. Choose the order, merge locally and check the saved result.","published":"2026-12-02","reviewed":"2026-12-02","version":"1.0.0","minutes":3,"tools":["merge","organize","compress"]}
---
# How to merge PDFs in your browser without uploading them

*The cover letter is one PDF. The supporting pages are another. Send one complete file.*

## The short answer

Open [Merge PDF](/tools/merge-pdf.html), launch PDFBrick Web and choose the PDFs to combine. Put them in the intended order, create the merged file and save it. PDFBrick reads and combines the files on your device.

<figure class="visual"><svg viewBox="0 0 420 126" role="img" aria-label="Two PDF documents become one combined PDF"><g fill="none" stroke="currentColor" stroke-width="2"><rect x="20" y="20" width="72" height="76" rx="6"/><rect x="134" y="20" width="72" height="76" rx="6"/><path d="M103 55h20m-10-10v20M222 56h44m-8-8 8 8-8 8"/><rect x="292" y="14" width="80" height="88" rx="6" stroke="var(--brick)"/><path d="M34 38h44M34 50h44M148 38h44M148 50h44M306 32h50M306 44h50M306 64h50M306 76h50"/></g><g font-size="14" fill="currentColor" text-anchor="middle"><text x="56" y="119">Cover</text><text x="170" y="119">Supporting pages</text><text x="332" y="121">One attachment</text></g></svg><figcaption>Example: combine the cover first, then its supporting pages.</figcaption></figure>

## Combine the files

1. Open [PDFBrick Web](/app/) and choose **Merge PDF**.
2. Choose the PDFs you want in the finished document.
3. Check the file order before creating the result.
4. Save the merged PDF.
5. Reopen it and check the join: the last page of the first file and the first page of the next.

If individual pages need moving afterwards, use [Organize pages](fix-pdf-page-order-and-rotation.html).

## Will merging make it smaller?

Usually, no. PDFBrick copies the pages rather than compressing their pictures. Expect a result roughly the size of the input files added together; the exact size depends on the documents.

If the finished attachment is too large, [compress the merged PDF](compress-pdf-for-email.html) as a separate step. That lets you decide whether the smaller file still looks good enough.

## Three things worth checking

- **Page count:** does the output contain everything you intended?
- **Order:** are the cover and supporting pages in sequence?
- **Special content:** if the originals have forms, bookmarks or digital signatures, check what the recipient needs in the result. A merged copy is not a promise that the originals' signature validation carries across.

Keep the input PDFs until you have checked the result. Large collections may exceed a phone browser's memory; combine smaller groups or use the Windows app if needed.

[Open PDFBrick Web](/app/) · [More quick PDF jobs](quick-pdf-edits-in-browser.html)

<section class="sources"><h2>How this guide was checked</h2><ul><li><a href="https://github.com/adeeb111/PDFBrick/blob/v1.0.0/src/tools/organize/merge.ts">Released Merge PDF implementation</a></li><li><a href="https://github.com/adeeb111/PDFBrick/blob/v1.0.0/src/tools/learn.ts">Page-copying method and size expectations</a></li></ul></section>
