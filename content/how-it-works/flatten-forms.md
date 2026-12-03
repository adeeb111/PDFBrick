---
tool: flatten-forms
title: How Flatten forms works
question: What does "flatten" mean for a form?
checked_against: [src/tools/edit/flatten-forms.ts, src/core/pages-more.ts]
---

## What does "flatten" mean for a form?

<figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="gone: editable fields; kept: answers stay, printed as text" font-family="inherit"><text x="22" y="24" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">editable fields</text><path d="M18 20 h98" stroke="var(--accent,#A6321F)" stroke-width="1.6"/><circle cx="200" cy="20" r="6" fill="var(--good,#2E7D4F)"/><path d="M197.3 20 l1.8 1.8 l3.6 -3.9" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><text x="212" y="24" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="400">answers stay</text><circle cx="200" cy="40" r="6" fill="var(--good,#2E7D4F)"/><path d="M197.3 40 l1.8 1.8 l3.6 -3.9" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><text x="212" y="44" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="400">printed as text</text><text x="22" y="64" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="500">gone</text><text x="196" y="64" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="500">kept</text></svg><figcaption>Answers become part of the page; nobody can change them.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Read the fields → Draw the answers in → Remove the fields" font-family="inherit"><circle cx="60.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="60.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="60.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Read the</text><text x="60.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">fields</text><path d="M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="180.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="180.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="180.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Draw the</text><text x="180.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">answers in</text><path d="M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="300.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="300.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">3</text><text x="300.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Remove</text><text x="300.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">the fields</text></svg></figure><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- Works on a copy. Your file changes only if the result opens cleanly.
- Undo (Ctrl+Z) takes it back.

## If it fails

- **"No form fields"**: There is nothing to flatten.

## Read more

### Fixed answers

Each field's answer is drawn into the page and the field removed, so the form looks the same everywhere and cannot be edited.
