---
tool: add-attachments
title: How Add attachments works
question: Why attach files inside a PDF?
checked_against: [src/tools/optimize/add-attachments.ts, src/core/pages-more.ts]
---

## Why attach files inside a PDF?

<figure><svg class="how-fig" viewBox="0 0 360 108" role="img" aria-label="report → files carried inside → PDF" font-family="inherit"><path d="M18 14 H57.0 L68 25.0 V78 H18 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M57.0 14 V25.0 H68" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><text x="43" y="52" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="700">report</text><path d="M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="108" y="22" width="144" height="48" rx="8" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)"/><text x="180" y="42" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="600">files carried</text><text x="180" y="58" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="600">inside</text><path d="M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M290 14 H329.0 L340 25.0 V78 H290 Z" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)" stroke-width="1" stroke-linejoin="round"/><path d="M329.0 14 V25.0 H340" fill="none" stroke="var(--accent,#A6321F)" stroke-width="1"/><text x="315" y="52" font-size="11" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">PDF</text><text x="14" y="98" font-size="10.5" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">+ spreadsheet</text><text x="346" y="98" font-size="10.5" fill="var(--muted,#636366)" text-anchor="end" font-weight="400">one file to send</text></svg><figcaption>The source files travel with the PDF.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Pick files → Attach them" font-family="inherit"><circle cx="90.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="90.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="90.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Pick</text><text x="90.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">files</text><path d="M110.0 22 L250.0 22 M244.7 24.9 L250.0 22 L244.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="270.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="270.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">2</text><text x="270.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Attach</text><text x="270.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">them</text></svg></figure><p class="note">Extract attachments takes them out.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- Works on a copy. Your file changes only if the result opens cleanly.
- Undo (Ctrl+Z) takes it back.

## If it fails

- **File too big**: Attachments add their full size to the PDF.

## Read more

### One file

Attach the spreadsheet or source behind a report so it travels with it.
