---json
{"title": "How to remove a password from a PDF you can open", "headline": "How to remove a password from a PDF", "description": "Save a copy of a PDF without its password when you know the password, why nothing honest can do it without one, and how to add a password back.", "published": "2026-12-02", "reviewed": "2026-12-02", "minutes": 3, "tools": ["unlock", "protect", "secure-export"]}
---
# How to remove a password from a PDF

*For a file you can already open: a bank statement, a payslip, a form sent to you.*

## The short answer

Open the PDF in **Remove password**, type the password, and save. You get a copy that opens without asking. The original
stays as it was.

## You need the real password

<figure class="visual"><svg viewBox="0 0 600 120" role="img" aria-label="Locked file plus the password gives an unlocked copy">
<rect x="20" y="20" width="90" height="80" rx="8" fill="none" stroke="currentColor" stroke-width="2"/>
<rect x="48" y="52" width="34" height="26" rx="4" fill="currentColor"/><path d="M55 52v-8a10 10 0 0 1 20 0v8" fill="none" stroke="currentColor" stroke-width="3"/>
<text x="140" y="66" font-size="28" fill="currentColor">+</text>
<rect x="180" y="40" width="150" height="40" rx="8" fill="none" stroke="currentColor" stroke-width="2"/><text x="255" y="66" font-size="16" text-anchor="middle" fill="currentColor">••••••••</text>
<text x="350" y="66" font-size="28" fill="currentColor">=</text>
<rect x="400" y="20" width="90" height="80" rx="8" fill="none" stroke="var(--brick)" stroke-width="2.5"/>
<rect x="428" y="52" width="34" height="26" rx="4" fill="var(--brick)"/><path d="M435 52v-8a10 10 0 0 1 20 0" fill="none" stroke="var(--brick)" stroke-width="3"/>
<text x="510" y="66" font-size="14" fill="currentColor">unlocked copy</text>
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
