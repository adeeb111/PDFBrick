---
tool: make-fillable
title: How Make a fillable form works
question: How does a printed form become fillable?
checked_against: [src/tools/edit/make-fillable.ts, src/core/pages-tools.ts]
---

## How does a printed form become fillable?

<figure><svg class="how-fig" viewBox="0 0 360 110" role="img" aria-label="Found in the text: Name: ________ text field; Date: ________ text field; ☐ Yes  ☐ No tick boxes" font-family="inherit"><text x="20" y="18" font-size="12" fill="var(--accent,#A6321F)" text-anchor="start" font-weight="600">Found in the text</text><rect x="14" y="30" width="332" height="22" rx="4" fill="var(--track,#EBEBF0)"/><text x="24" y="45" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Name: ________</text><text x="336" y="45" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">text field</text><rect x="14" y="54" width="332" height="22" rx="4" fill="var(--surface,#fff)"/><text x="24" y="69" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Date: ________</text><text x="336" y="69" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">text field</text><rect x="14" y="78" width="332" height="22" rx="4" fill="var(--track,#EBEBF0)"/><text x="24" y="93" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">☐ Yes  ☐ No</text><text x="336" y="93" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">tick boxes</text></svg><figcaption>Blank lines become fields; boxes become tick boxes.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="PDFium reads text → Find ____ and ☐ → Add fields" font-family="inherit"><circle cx="60.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="60.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="60.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">PDFium</text><text x="60.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">reads text</text><path d="M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="180.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="180.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="180.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Find ____</text><text x="180.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">and ☐</text><path d="M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="300.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="300.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">3</text><text x="300.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Add</text><text x="300.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">fields</text></svg></figure><p class="note">Form Studio can move, add and give rules to fields.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- PDFium works in a background worker, so the window stays usable.
- Works on a copy. Your file changes only if the result opens cleanly.
- Undo (Ctrl+Z) takes it back.

## If it fails

- **"No blank lines found"**: A scanned form has no text yet: run Make searchable (OCR) first.

## Read more

### Reading the form

PDFium reads the text and where it sits. Runs of underscores become text fields, and ☐ or [ ] become tick boxes.

### Then fill it

Fill in a form types into them, or Form Studio adjusts them.
