---json
{"title": "How to make a PDF small enough to email", "headline": "How to make a PDF small enough to email", "description": "Why PDFs get big, how to shrink one without uploading it, and what to do when it is still too large.", "published": "2026-12-02", "reviewed": "2026-12-02","version":"1.0.0", "minutes": 4, "tools": ["compress", "split", "remove-pages"]}
---
# How to make a PDF small enough to email

*Most mail services stop at about 20–25 MB. Here is how to get under that, on your own computer.*

## The short answer

Open the PDF in **Compress PDF**, keep **Recommended**, and save. Scans and photo-heavy files usually shrink a lot.
A file of plain text barely changes, because there is little to remove.

## Why PDFs get big

<figure class="visual"><svg viewBox="0 0 360 112" role="img" aria-label="Pictures make up most of a large PDF; text and fonts are small">
<rect x="10" y="20" width="250" height="44" rx="8" fill="currentColor" opacity=".85"/><rect x="264" y="20" width="52" height="44" rx="8" fill="currentColor" opacity=".45"/><rect x="320" y="20" width="30" height="44" rx="8" fill="currentColor" opacity=".2"/>
<text x="22" y="47" font-size="16" fill="var(--paper)">Pictures and scans</text>
<g font-size="15" fill="currentColor" text-anchor="middle"><text x="290" y="86">Fonts</text><text x="335" y="106">Text</text></g>
</svg><figcaption>In a typical scanned or photo-heavy PDF, nearly all the size is pictures.</figcaption></figure>

Text is tiny. Fonts are small. **Pictures** are what make a PDF heavy: scans at high resolution, phone photos, slides
with large images. So the way to shrink a PDF is to make its pictures smaller, and leave the rest alone.

## Steps

1. Open your PDF in PDFBrick (the Windows app or PDFBrick Web).
2. Choose **Compress PDF**.
3. Pick a level: **Light** (best quality), **Recommended**, or **Strong** (smallest).
4. Save the new file and check its size.

## What happens to your file

- Pictures larger than 200 × 200 dots are scaled down: the longest side becomes 4000 (Light), 2200 (Recommended)
  or 1300 (Strong) dots.
- Each is saved again as JPEG at 85%, 72% or 55% quality.
- A new picture is kept only if it is at least 10% smaller.
- Text, fonts and drawings stay exactly as they were. Colours in CMYK pictures are not touched.

All of this happens on your device. The file is not uploaded.

## Still too big?

- **Split PDF** makes two or three files you can send in separate emails.
- **Remove pages** drops pages the reader does not need.
- Or share a link from your own cloud storage instead of attaching the file.

<section class="sources"><h2>Sources</h2><ul>
<li><a href="https://www.w3.org/Graphics/JPEG/itu-t81.pdf">ITU-T T.81, the JPEG standard</a></li>
<li><a href="https://github.com/adeeb111/PDFBrick/blob/main/src/tools/optimize/compress.ts">PDFBrick's Compress code</a></li>
</ul></section>
