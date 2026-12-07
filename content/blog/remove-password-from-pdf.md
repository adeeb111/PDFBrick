---json
{"title": "How to remove a password from a PDF you can open", "headline": "How to remove a password from a PDF", "description": "With PDFBrick, save a copy of a PDF without its password when you know it, and add a password back when you need one.", "published": "2026-12-02", "reviewed": "2026-12-02","version":"1.0.0", "minutes": 3, "tools": ["unlock", "protect", "secure-export"]}
---
# How to remove a password from a PDF

*For a file you can already open: a bank statement, a payslip, a form sent to you.*

## The short answer

Open the PDF in **Remove password**, type the password, and save. You get a copy that opens without asking. The original
stays as it was.

## You need the real password

<figure class="visual"><svg viewBox="0 0 360 115" role="img" aria-label="Locked file plus the password gives an unlocked copy">
<rect x="10" y="15" width="64" height="64" rx="8" fill="none" stroke="currentColor" stroke-width="2"/>
<rect x="28" y="42" width="28" height="22" rx="4" fill="currentColor"/><path d="M34 42v-7a8 8 0 0 1 16 0v7" fill="none" stroke="currentColor" stroke-width="3"/>
<text x="91" y="56" font-size="24" text-anchor="middle" fill="currentColor">+</text>
<rect x="108" y="27" width="104" height="40" rx="8" fill="none" stroke="currentColor" stroke-width="2"/><text x="160" y="53" font-size="15" text-anchor="middle" fill="currentColor">••••••••</text>
<text x="230" y="56" font-size="24" text-anchor="middle" fill="currentColor">=</text>
<rect x="248" y="15" width="64" height="64" rx="8" fill="none" stroke="var(--brick)" stroke-width="2.5"/>
<rect x="266" y="42" width="28" height="22" rx="4" fill="var(--brick)"/><path d="M272 42v-7a8 8 0 0 1 16 0" fill="none" stroke="var(--brick)" stroke-width="3"/>
<g font-size="15" fill="currentColor" text-anchor="middle"><text x="42" y="104">Locked</text><text x="160" y="104">Password</text><text x="290" y="104">Unlocked copy</text></g>
</svg></figure>

A PDF with an open password is encrypted: without the password, its contents are unreadable data. Removing the
password means opening it with the password, then saving a copy without encryption. PDFBrick does not guess or break
passwords.

## Steps

1. Open the PDF in PDFBrick.
2. Choose **Remove password**.
3. Type the password you were given.
4. Save the unlocked copy.

The work happens on your device. The file and the password are not sent anywhere.

## Want a password again later?

**Add password** adds a password (at least 6 characters) and encrypts the file with AES. You can also choose whether
printing, copying and changes are allowed. Write the password down: nobody can open the file without it.

## Before sharing the copy

An unlocked file is easy to pass on. **Secure Export** makes a copy without metadata, comments and attachments if you
only want to share what is on the pages.

<section class="sources"><h2>Sources</h2><ul>
<li><a href="https://www.iso.org/standard/75839.html">ISO 32000-2, the PDF standard (encryption)</a></li>
<li><a href="https://github.com/adeeb111/PDFBrick/blob/main/src/tools/protect/unlock.ts">PDFBrick's Unlock code</a></li>
</ul></section>
