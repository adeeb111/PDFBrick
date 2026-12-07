---json
{"title":"Reorder and rotate PDF pages in your browser","headline":"The right pages. The right way up.","description":"Fix sideways PDF pages and put a document in order with PDFBrick Web. Short browser steps for phones and computers, with a final save check.","published":"2026-12-02","reviewed":"2026-12-02","version":"1.0.0","minutes":3,"tools":["organize","rotate","remove-pages"]}
---
# Reorder and rotate PDF pages in your browser

*A scan came back sideways. The cover is at the end. You do not need to scan it again.*

## The quick fix

Open the PDF in [PDFBrick Web](/app/) and choose **Organize pages**. Use the page thumbnails to put pages in order, turn the sideways ones and apply the arrangement. Save the result and reopen it before sending.

<figure class="visual"><svg viewBox="0 0 420 125" role="img" aria-label="Pages three, one and two rearranged into one, two and three"><g fill="none" stroke="currentColor" stroke-width="2"><rect x="10" y="20" width="48" height="66" rx="5"/><rect x="70" y="20" width="48" height="66" rx="5"/><rect x="130" y="20" width="48" height="66" rx="5"/><path d="M188 53h35m-8-8 8 8-8 8"/><rect x="234" y="20" width="48" height="66" rx="5" stroke="var(--brick)"/><rect x="294" y="20" width="48" height="66" rx="5"/><rect x="354" y="20" width="48" height="66" rx="5"/></g><g font-size="24" text-anchor="middle" fill="currentColor"><text x="34" y="61">3</text><text x="94" y="61">1</text><text x="154" y="61">2</text><text x="258" y="61">1</text><text x="318" y="61">2</text><text x="378" y="61">3</text></g><g font-size="15" text-anchor="middle" fill="currentColor"><text x="94" y="112">Wrong order</text><text x="318" y="112">Ready to read</text></g></svg><figcaption>Illustration: move the pages instead of rebuilding the document.</figcaption></figure>

## Put the pages in order

1. Open your PDF and choose **Organize pages**.
2. Look at the thumbnails. Identify the first page by its content, not just its current number.
3. Drag pages into the order you need.
4. Turn any sideways pages, then apply the arrangement.
5. Save and check the beginning, middle and end of the saved file.

Only need a turn? Use [Rotate pages](/tools/rotate-pdf.html) for a quarter turn either way or a half turn. Check which pages are selected before applying it.

## Why the text stays sharp

Reordering copies the PDF pages into the chosen order. Rotation changes a page's rotation setting. These operations do not turn every page into a new screenshot, so text and drawings are not blurred by re-rendering.

That does not repair an already blurry scan. It changes where the page sits and which way it faces.

## Check before you send

- Is every page facing the right way?
- Does the cover come first, followed by the intended sequence?
- Did you keep the pages the recipient needs?

Removing a page changes the document. Keep the original, especially if you may need to restore a page later. Editing a digitally signed PDF can affect its signature validation; use an unsigned source when possible.

[Try PDFBrick Web](/app/) · [Quick PDF jobs](quick-pdf-edits-in-browser.html)

<section class="sources"><h2>How this guide was checked</h2><ul><li><a href="https://github.com/adeeb111/PDFBrick/blob/v1.0.0/src/tools/learn.ts">Organize and Rotate methods in the released source</a></li><li><a href="https://github.com/adeeb111/PDFBrick/blob/v1.0.0/src/core/ops.ts">Page operations</a></li></ul></section>
