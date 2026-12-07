---json
{"title": "How to sign a PDF on your phone", "headline": "How to sign a PDF on your phone", "description": "Sign a PDF with your finger in a browser, with no app to install and no upload, and when you need a certificate signature instead.", "published": "2026-12-02", "reviewed": "2026-12-02","version":"1.0.0", "minutes": 3, "tools": ["sign", "fill-form", "sign-cert", "flatten-forms"]}
---
# How to sign a PDF on your phone

*No app to install, no account, and the file stays on your phone.*

## The short answer

Open pdfbrick.com/app on your phone, open the PDF, tap **Sign**, draw your signature with your finger, place it and
save.

## Steps

<figure class="visual"><svg viewBox="0 0 360 108" role="img" aria-label="Four steps: open, draw, place, save">
<g fill="none" stroke="currentColor" stroke-width="2"><rect x="8" y="10" width="72" height="60" rx="10"/><rect x="98" y="10" width="72" height="60" rx="10"/><rect x="188" y="10" width="72" height="60" rx="10"/><rect x="278" y="10" width="72" height="60" rx="10" stroke="var(--brick)"/></g>
<path d="M30 28h28M30 38h28M30 48h18" stroke="currentColor" stroke-width="2"/>
<path d="M110 50c9-18 15 6 24-9s12 12 24-3" fill="none" stroke="currentColor" stroke-width="2.5"/>
<rect x="204" y="29" width="40" height="22" rx="4" fill="none" stroke="currentColor" stroke-dasharray="4 3"/>
<path d="M300 40l9 9 16-19" fill="none" stroke="var(--brick)" stroke-width="3"/>
<g font-size="15" fill="currentColor" text-anchor="middle"><text x="44" y="96">Open</text><text x="134" y="96">Draw</text><text x="224" y="96">Place</text><text x="314" y="96">Save</text></g>
</svg></figure>

1. On your phone, open **pdfbrick.com/app** in the browser.
2. Tap **Open** and choose the PDF (from Files, mail or downloads).
3. Tap **Sign**. Draw with your finger, or type your name.
4. Move and size the signature on the page.
5. Tap **Save** and share or download the signed copy.

To keep PDFBrick on your phone, open **More → Save as an app**. It then works offline.

## Fill the form first

If the PDF has boxes to fill, type in them before signing. To stop the answers being changed later, **Flatten forms**
turns them into part of the page.

## Picture signature or certificate?

| | Drawn signature | Certificate signature |
|---|---|---|
| What it is | A picture of your signature | Cryptographic proof of who signed |
| Shows changes after signing | No | Yes |
| Good for | Everyday forms, letters | Contracts and official papers that ask for it |

PDFBrick does both: **Sign** for a drawn signature, **Sign with certificate** when you have a certificate file.

## Is it legal?

In many countries an electronic signature is accepted for most everyday agreements, but some papers need a
handwritten or certified signature. Check with whoever asked you to sign.

<section class="sources"><h2>Sources</h2><ul>
<li><a href="https://github.com/adeeb111/PDFBrick/blob/main/src/tools/edit/sign.ts">PDFBrick's Sign code</a></li>
<li><a href="https://www.iso.org/standard/75839.html">ISO 32000-2, the PDF standard (digital signatures)</a></li>
</ul></section>
