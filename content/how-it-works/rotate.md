---
tool: rotate
title: How Rotate pages works
question: Does rotating a PDF page redraw it?
checked_against: [src/tools/organize/rotate.ts, src/core/ops.ts]
---

## Does rotating a PDF page redraw it?

<figure><svg class="how-fig" viewBox="0 0 360 126" role="img" aria-label="Rotating changes one number on the page; nothing is redrawn." font-family="inherit"><path d="M30 20 H78 L90 32 V98 H30 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M78 20 V32 H90" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><path d="M40 38 h40.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><path d="M40 45 h40.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><path d="M40 52 h40.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><path d="M40 59 h24.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><text x="60" y="116" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">the page</text><rect x="120" y="44" width="96" height="30" rx="6" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)"/><text x="168" y="64" font-size="12" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">Rotate: 90</text><text x="168" y="92" font-size="11" fill="var(--muted,#636366)" text-anchor="middle" font-weight="400">one number changes</text><path d="M224 58 L248 58 M242.7 60.9 L248 58 L242.7 55.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(300 60) rotate(90)"><path d="M-39 -30 H27 L39 -18 V30 H-39 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M27 -30 V-18 H39" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/></g><g transform="translate(300 60) rotate(90)"><path d="M-24 -14 h40.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><path d="M-24 -7 h40.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><path d="M-24 0 h40.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><path d="M-24 7 h24.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/></g><text x="300" y="116" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">shown turned</text></svg><figcaption>No. One number on the page changes. Quality stays exact.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Pick pages → Change the turn → Done" font-family="inherit"><circle cx="60.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="60.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="60.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Pick</text><text x="60.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">pages</text><path d="M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="180.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="180.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="180.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Change the</text><text x="180.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">turn</text><path d="M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="300.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="300.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">3</text><text x="300.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Done</text></svg></figure><p class="note">A page listed twice is still turned once.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- Works on a copy. Your file changes only if the result opens cleanly.
- Instant: one number per page changes.
- Undo (Ctrl+Z) takes it back.

## If it fails

- **Some pages did not turn**: Only the pages listed turn. Check the Pages box.

## Read more

### A turn is one number

Every PDF page carries a number that says how it is turned: 0, 90, 180 or 270 degrees. Rotate changes that number and nothing else.

### Nothing is redrawn

Text stays text and pictures keep every dot, so a rotated page looks exactly as sharp as before.

### Turns add up

Turning a page a quarter clockwise twice makes it upside down. A page listed twice is still turned once.

### On your device

It runs on your computer or phone, and Undo turns it back.
