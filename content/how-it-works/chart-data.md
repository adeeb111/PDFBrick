---
tool: chart-data
title: How Chart to table works
question: Can a chart in a PDF give back its numbers?
checked_against: [src/tools/optimize/chart-data.ts, src/inspect/chart-data.ts]
---

## Can a chart in a PDF give back its numbers?

<figure><svg class="how-fig" viewBox="0 0 360 110" role="img" aria-label="Read from the bars: Q1 40; Q2 55; Q3 72" font-family="inherit"><text x="20" y="18" font-size="12" fill="var(--accent,#A6321F)" text-anchor="start" font-weight="600">Read from the bars</text><rect x="14" y="30" width="332" height="22" rx="4" fill="var(--track,#EBEBF0)"/><text x="24" y="45" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Q1</text><text x="336" y="45" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">40</text><rect x="14" y="54" width="332" height="22" rx="4" fill="var(--surface,#fff)"/><text x="24" y="69" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Q2</text><text x="336" y="69" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">55</text><rect x="14" y="78" width="332" height="22" rx="4" fill="var(--track,#EBEBF0)"/><text x="24" y="93" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Q3</text><text x="336" y="93" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">72</text></svg><figcaption>Bar heights against the axis numbers become rows.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Find bars or lines → Read the axis numbers → One row a category → Copy or save CSV" font-family="inherit"><circle cx="45.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="45.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="45.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Find bars</text><text x="45.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">or lines</text><path d="M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="135.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="135.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="135.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Read the</text><text x="135.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">axis numbers</text><path d="M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="225.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="225.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">3</text><text x="225.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">One row</text><text x="225.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">a category</text><path d="M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="315.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="315.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">4</text><text x="315.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Copy or</text><text x="315.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">save CSV</text></svg></figure><p class="note">Experimental: each value is an estimate.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- Only reads the page in view; nothing in the file changes.
- The table says how far each value may be off.

## If it fails

- **"No bar or line chart"**: The chart is a picture (a scan or screenshot), which has no shapes to read.
- **"Stacked chart"**: Stacked bars are not read yet: their parts cannot be told apart reliably.

## Read more

### From the drawing

A chart made in Excel or PowerPoint and saved as PDF keeps its bars and lines as shapes. Their sizes, measured against the numbers on the value axis, give each value.

### An estimate

A value is only as exact as the drawing, so the table says how far off it may be. With no axis numbers, each value is a share of the tallest.
