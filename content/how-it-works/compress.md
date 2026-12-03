---
tool: compress
title: How Compress PDF works
question: Why can a 40 MB PDF shrink to 4 MB?
checked_against: [src/tools/optimize/compress.ts]
---

## Why can a 40 MB PDF shrink to 4 MB?

<figure><svg class="how-fig" viewBox="0 0 360 134" role="img" aria-label="Words weigh a few kilobytes; pictures are most of the file." font-family="inherit"><path d="M30 14 H88 L100 26 V106 H30 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M88 14 V26 H100" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><path d="M40 30 h50.0" stroke="var(--line,#E5E5EA)" stroke-width="3" stroke-linecap="round"/><path d="M40 37 h50.0" stroke="var(--line,#E5E5EA)" stroke-width="3" stroke-linecap="round"/><path d="M40 44 h30.0" stroke="var(--line,#E5E5EA)" stroke-width="3" stroke-linecap="round"/><rect x="40" y="56" width="50" height="38" rx="3" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)" stroke-width="1"/><path d="M43 91 L57.5 73.1 L67.5 82.6 L76.0 75.0 L87 91 Z" fill="var(--accent,#A6321F)" opacity=".55"/><circle cx="79.0" cy="66.64" r="3.4" fill="var(--accent,#A6321F)" opacity=".55"/><text x="65" y="124" font-size="11" fill="var(--muted,#636366)" text-anchor="middle" font-weight="400">one page</text><text x="140" y="34" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="500">Words</text><rect x="196" y="24" width="8" height="14" rx="2" fill="var(--muted,#636366)"/><text x="212" y="35" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">a few KB</text><text x="140" y="74" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="500">Pictures</text><rect x="196" y="64" width="150" height="14" rx="2" fill="var(--accent,#A6321F)"/><text x="271" y="98" font-size="11" fill="var(--muted,#636366)" text-anchor="middle" font-weight="400">most of the file</text></svg><figcaption>Words are tiny. Pictures are the weight.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 130" role="img" aria-label="Longest side kept: Light 4000 px, Recommended 2200 px, Strong 1300 px." font-family="inherit"><text x="14" y="31" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="500">Light</text><rect x="112" y="18" width="170" height="16" rx="3" fill="var(--accent,#A6321F)" opacity="1.00"/><text x="290" y="31" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">4000 px</text><text x="14" y="71" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="500">Recommended</text><rect x="112" y="58" width="94" height="16" rx="3" fill="var(--accent,#A6321F)" opacity="0.78"/><text x="213.5" y="71" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">2200 px</text><text x="14" y="111" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="500">Strong</text><rect x="112" y="98" width="55" height="16" rx="3" fill="var(--accent,#A6321F)" opacity="0.56"/><text x="175.25" y="111" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">1300 px</text></svg><figcaption>Pictures are redrawn no bigger than this.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Find pictures → Shrink to JPEG → Keep if 10% smaller → Pack tight" font-family="inherit"><circle cx="45.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="45.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="45.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Find</text><text x="45.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">pictures</text><path d="M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="135.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="135.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="135.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Shrink</text><text x="135.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">to JPEG</text><path d="M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="225.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="225.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">3</text><text x="225.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Keep if</text><text x="225.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">10% smaller</text><path d="M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="315.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="315.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">4</text><text x="315.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Pack</text><text x="315.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">tight</text></svg></figure><p class="note">Text and fonts are never touched: words stay sharp.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- Works on a copy. Your file changes only if the result opens cleanly.
- Goes picture by picture, and stops between pictures if time runs out.
- Stops after 2 minutes so nothing hangs; your file stays as it was.
- Undo (Ctrl+Z) takes it back.

## If it fails

- **"Already compact"**: Nothing more to save. Strong saves more by making pictures softer.
- **Only a little smaller**: Most of the weight is text and fonts, or print (CMYK) and masked pictures, which are left alone.
- **Stopped after 2 minutes**: A very large file: split it, then compress the parts.

## Read more

### What makes a PDF big

Text is cheap: a whole page of words takes a few kilobytes. Pictures are not. A scanned page or a phone photo can be 4000 pixels wide and stored far sharper than any screen or printer needs. In most heavy PDFs, the pictures are almost all of the weight.

### What happens inside

PDFBrick opens the file's inner parts with pdf-lib and walks through every object in it. For each picture it reads the width, height and colours. A picture bigger than needed is redrawn at a sensible size and saved again as a JPEG. The new copy is kept only if it is at least 10% smaller; otherwise the original stays. Parts no page uses any more are removed, and what is left is packed tightly.

### What it leaves alone

Text, fonts and drawings are not touched, so words stay sharp and searchable. Very small pictures, CMYK print photos (their colours would shift) and pictures with masks or transparency rules are left exactly as they were.

### The three levels

Light keeps pictures up to 4000 pixels on their longest side. Recommended keeps 2200, enough for screen and print. Strong keeps 1300 for the smallest file, with softer pictures.

### On your device

All of this runs inside PDFBrick on your computer or phone. The file is never uploaded, and the result shows the size before and after so you can see what was saved.
