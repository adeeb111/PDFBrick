---json
{"title": "How to sign a PDF on your phone", "headline": "How to sign a PDF on your phone", "description": "Sign a PDF with your finger in a browser, with no app to install and no upload, and when you need a certificate signature instead.", "published": "2026-12-02", "reviewed": "2026-12-02", "minutes": 3, "tools": ["sign", "fill-form", "sign-cert", "flatten-forms"]}
---
# How to sign a PDF on your phone

*No app to install, no account, and the file stays on your phone.*

## The short answer

Open pdfbrick.com/app on your phone, open the PDF, tap **Sign**, draw your signature with your finger, place it and
save.

## Steps

<figure class="visual"><svg viewBox="0 0 600 130" role="img" aria-label="Four steps: open, draw, place, save">
<g fill="none" stroke="currentColor" stroke-width="2"><rect x="10" y="15" width="120" height="80" rx="12"/><rect x="160" y="15" width="120" height="80" rx="12"/><rect x="310" y="15" width="120" height="80" rx="12"/><rect x="460" y="15" width="120" height="80" rx="12" stroke="var(--brick)"/></g>
<path d="M185 70c15-30 25 10 40-15s20 20 35-5" fill="none" stroke="currentColor" stroke-width="2.5"/>
<rect x="340" y="38" width="60" height="30" rx="4" fill="none" stroke="currentColor" stroke-dasharray="4 3"/>
<path d="M505 58l12 12 22-26" fill="none" stroke="var(--brick)" stroke-width="3"/>
<path d="M50 40h40M50 52h40M50 64h28" stroke="currentColor" stroke-width="2"/>
<g font-size="14" fill="currentColor" text-anchor="middle"><text x="70" y="118">Open</text><text x="220" y="118">Draw</text><text x="370" y="118">Place</text><text x="520" y="118">Save</text></g>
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
