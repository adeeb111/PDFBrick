---
tool: toc
title: How Table of contents works
question: How can a tool write a contents page by itself?
checked_against: [src/tools/edit/toc.ts, src/core/pages-tools.ts]
---

## How can a tool write a contents page by itself?

<figure><svg class="how-fig" viewBox="0 0 360 110" role="img" aria-label="Headings found: 1  Introduction page 2;    1.1  Scope page 3; 2  Results page 7" font-family="inherit"><text x="20" y="18" font-size="12" fill="var(--accent,#A6321F)" text-anchor="start" font-weight="600">Headings found</text><rect x="14" y="30" width="332" height="22" rx="4" fill="var(--track,#EBEBF0)"/><text x="24" y="45" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">1  Introduction</text><text x="336" y="45" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">page 2</text><rect x="14" y="54" width="332" height="22" rx="4" fill="var(--surface,#fff)"/><text x="24" y="69" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">   1.1  Scope</text><text x="336" y="69" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">page 3</text><rect x="14" y="78" width="332" height="22" rx="4" fill="var(--track,#EBEBF0)"/><text x="24" y="93" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">2  Results</text><text x="336" y="93" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">page 7</text></svg><figcaption>Headings are lines in larger text than the body.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="PDFium reads text → Find big lines → Write contents → Link each line" font-family="inherit"><circle cx="45.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="45.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="45.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">PDFium</text><text x="45.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">reads text</text><path d="M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="135.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="135.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="135.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Find big</text><text x="135.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">lines</text><path d="M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="225.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="225.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">3</text><text x="225.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Write</text><text x="225.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">contents</text><path d="M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="315.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="315.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">4</text><text x="315.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Link each</text><text x="315.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">line</text></svg></figure><p class="note">Click an entry to go to its page.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- PDFium works in a background worker, so the window stays usable.
- Works on a copy. Your file changes only if the result opens cleanly.
- Undo (Ctrl+Z) takes it back.

## If it fails

- **"No headings found"**: All text is one size, or it is a scan: run OCR first.

## Read more

### Headings by size

Lines in text clearly larger than the body are headings; the largest are main headings. Up to three levels.

### Linked

The contents page goes at the start, and each line opens its page. Running it again replaces the old contents.
