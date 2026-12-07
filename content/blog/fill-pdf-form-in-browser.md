---json
{"title":"How to fill a PDF form in your browser","headline":"Fill it. Check it. Send the saved copy.","description":"Fill an interactive PDF form in PDFBrick Web on a phone or computer. Learn why scanned forms behave differently and check answers before sharing.","published":"2026-12-02","reviewed":"2026-12-02","version":"1.0.0","minutes":3,"tools":["fill-form","sign","flatten-forms"]}
---
# How to fill a PDF form in your browser

*You need to return a form, not print it just to type a few answers.*

## Start with the right kind of form

Open [PDFBrick Web](/app/), open the PDF and choose **Fill in a form**. PDFBrick lists the document's interactive fields so you can type answers, choose options and tick boxes.

If the document is only a scanned picture, it has no interactive fields to fill. A line that looks like a box on paper is not necessarily a PDF form field.

<figure class="visual"><svg viewBox="0 0 420 138" role="img" aria-label="A fillable form has interactive fields; a scan is a picture of the form"><g fill="none" stroke="currentColor" stroke-width="2"><rect x="24" y="12" width="156" height="94" rx="6"/><rect x="44" y="35" width="116" height="18" rx="3" stroke="var(--brick)"/><rect x="44" y="65" width="16" height="16" rx="2"/><path d="m47 72 4 4 7-8M72 73h76"/><rect x="240" y="12" width="156" height="94" rx="6"/><path d="M260 36h116M260 52h116M260 68h116M260 84h80" stroke-dasharray="4 3"/></g><g fill="currentColor" font-size="15" text-anchor="middle"><text x="102" y="130">Fields you can fill</text><text x="318" y="130">A picture needs another route</text></g></svg><figcaption>Similar on screen. Different underneath.</figcaption></figure>

## Fill and save

1. Open your PDF in the web app.
2. Choose **Fill in a form** and enter the answers in its fields.
3. Review any warnings about missing or invalid answers.
4. Save the filled PDF.
5. Reopen that saved file and check that your answers are present.

On a phone, attach the saved file from downloads or Files. Do not accidentally send the blank original from the message you received.

## Need a signature too?

Fill the answers first, then use **Sign** if the recipient accepts a drawn or typed signature. Follow the [phone signing walkthrough](sign-pdf-on-phone.html). If the recipient requests a certificate signature, use that required method instead.

## Should you flatten the form?

**Flatten forms** turns the field appearances into page content rather than leaving interactive fields. This can suit a final copy when the recipient does not need to edit its fields.

Keep an unflattened copy if you expect to change the answers. Flattening is not encryption and is not a guarantee against all future editing.

## If the form is a scan

**Fill in a form** cannot discover fields that are not there. Use PDFBrick's editing tools to place visible text on a scanned page, or ask the sender for a fillable version. OCR makes a scan searchable; it does not, by itself, create the form fields you need.

[Open PDFBrick Web](/app/) · [See the Fill form tool](/tools/fill-pdf-form.html) · [Quick PDF jobs](quick-pdf-edits-in-browser.html)

<section class="sources"><h2>How this guide was checked</h2><ul><li><a href="https://github.com/adeeb111/PDFBrick/blob/v1.0.0/src/tools/edit/fill-form.ts">Released Fill form implementation</a></li><li><a href="https://github.com/adeeb111/PDFBrick/blob/v1.0.0/src/tools/learn.ts">Interactive fields, scanned forms and signing methods</a></li></ul></section>
