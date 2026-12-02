---json
{"title": "Is it safe to upload a PDF to an online tool?", "headline": "Is it safe to upload a PDF to an online tool?", "description": "What happens to a file you upload, which documents should never leave your device, and how to edit PDFs without uploading them.", "published": "2026-12-02", "reviewed": "2026-12-02", "minutes": 4, "tools": ["redact", "secure-export", "protect", "metadata"]}
---
# Is it safe to upload a PDF to an online tool?

*Often it is fine. For some documents, it is a risk you do not need to take.*

## The short answer

When you upload a file, a copy goes to someone else's computer. You then rely on their promise about how long it is
kept, who can see it, and where it is stored. For a menu or a flyer that hardly matters. For a passport, a payslip, a
contract or medical papers, it is better to do the work on your own device.

## Where your file goes

<figure class="visual"><svg viewBox="0 0 600 170" role="img" aria-label="Uploading sends a copy to a server; working locally keeps the file on your device">
<rect x="20" y="20" width="120" height="50" rx="10" fill="none" stroke="currentColor" stroke-width="2"/><text x="80" y="50" font-size="15" text-anchor="middle" fill="currentColor">Your PC</text>
<path d="M140 45h150" stroke="currentColor" stroke-width="2" stroke-dasharray="6 5"/><path d="M282 38l10 7-10 7" fill="none" stroke="currentColor" stroke-width="2"/>
<rect x="300" y="20" width="140" height="50" rx="10" fill="none" stroke="currentColor" stroke-width="2" opacity=".6"/><text x="370" y="50" font-size="15" text-anchor="middle" fill="currentColor" opacity=".8">A server</text>
<text x="460" y="50" font-size="14" fill="currentColor" opacity=".7">a copy you can't see</text>
<rect x="20" y="100" width="120" height="50" rx="10" fill="none" stroke="var(--brick)" stroke-width="2.5"/><text x="80" y="130" font-size="15" text-anchor="middle" fill="currentColor">Your PC</text>
<text x="160" y="130" font-size="14" fill="currentColor">the work happens here; nothing is sent</text>
</svg><figcaption>Top: uploading. Bottom: working on your own device.</figcaption></figure>

## Questions to ask before uploading

- **How long is it kept?** "Deleted after an hour" is a promise, not something you can check.
- **Where is it stored?** Your employer or your country may have rules about where data goes.
- **What else is inside?** A PDF can carry hidden text, earlier versions, comments and the author's name.
- **Is the connection the only risk?** HTTPS protects the file on the way, not after it arrives.

## Documents to keep on your device

- ID documents, bank statements, payslips and tax forms
- Contracts, legal and medical papers
- Anything from work marked confidential

## How to work without uploading

PDFBrick runs on your computer or in your browser, and the work happens on the device. You can check it yourself: in
the browser, open the developer tools, then the Network tab, and run a tool. No file is sent.

Before you share a PDF anywhere, two tools help:

- **Redact** removes text for good, not just covers it, and checks the words are really gone.
- **Secure Export** makes a copy without metadata, comments, attachments, hidden layers and earlier versions.

<section class="sources"><h2>Sources</h2><ul>
<li><a href="https://pdfbrick.com/privacy.html">PDFBrick privacy page</a></li>
<li><a href="https://github.com/adeeb111/PDFBrick">PDFBrick source code</a></li>
</ul></section>
