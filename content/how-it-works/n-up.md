---
tool: n-up
title: How Pages per sheet works
question: How do several pages fit on one sheet of paper?
checked_against: [src/tools/organize/n-up.ts, src/core/place.ts]
---

## How do several pages fit on one sheet of paper?

<figure><svg class="how-fig" viewBox="0 0 360 144" role="img" aria-label=": 1, 2, 3, 4" font-family="inherit"><rect x="30" y="12" width="150" height="106" rx="3" fill="var(--surface,#fff)" stroke="var(--muted,#636366)" stroke-width="1"/><rect x="34" y="16" width="67" height="45" rx="2" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)" stroke-width=".8" stroke-dasharray="0"/><text x="67.5" y="42.5" font-size="11" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><rect x="109" y="16" width="67" height="45" rx="2" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)" stroke-width=".8" stroke-dasharray="0"/><text x="142.5" y="42.5" font-size="11" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><rect x="34" y="69" width="67" height="45" rx="2" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)" stroke-width=".8" stroke-dasharray="0"/><text x="67.5" y="95.5" font-size="11" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">3</text><rect x="109" y="69" width="67" height="45" rx="2" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)" stroke-width=".8" stroke-dasharray="0"/><text x="142.5" y="95.5" font-size="11" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">4</text></svg><figcaption>Each page shrinks to fit its cell.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Pick 2 to 16 → Shrink each page → Place in a grid → New file" font-family="inherit"><circle cx="45.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="45.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="45.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Pick</text><text x="45.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">2 to 16</text><path d="M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="135.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="135.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="135.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Shrink</text><text x="135.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">each page</text><path d="M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="225.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="225.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">3</text><text x="225.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Place in</text><text x="225.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">a grid</text><path d="M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="315.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="315.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">4</text><text x="315.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">New</text><text x="315.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">file</text></svg></figure><p class="note">Links still work, even across sheets.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- Makes a new file. The one open stays as it is.
- Each page is placed as it shows: turned, cropped, with form answers.

## If it fails

- **Text too small**: Fewer pages per sheet, or larger paper such as A3.

## Read more

### Placed, not printed

Each page is shrunk and placed in its cell as it shows on screen, so text stays sharp text.

### Order

Across then down, or down then across, with an optional thin border round each page.
