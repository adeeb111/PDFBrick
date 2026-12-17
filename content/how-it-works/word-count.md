---
tool: word-count
title: How Word count works
question: How long does this PDF take to read?
checked_against: [src/tools/optimize/word-count.ts, src/core/pages-tools.ts]
---

## How long does this PDF take to read?

<figure><svg class="how-fig" viewBox="0 0 360 110" role="img" aria-label="Counted: Words 12,480; Pages 36; Reading time 54 min" font-family="inherit"><text x="20" y="18" font-size="12" fill="var(--accent,#A6321F)" text-anchor="start" font-weight="600">Counted</text><rect x="14" y="30" width="332" height="22" rx="4" fill="var(--track,#EBEBF0)"/><text x="24" y="45" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Words</text><rect x="170" y="37" width="100" height="8" rx="4" fill="var(--line,#E5E5EA)"/><rect x="170" y="37" width="100" height="8" rx="4" fill="var(--accent,#A6321F)"/><text x="336" y="45" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">12,480</text><rect x="14" y="54" width="332" height="22" rx="4" fill="var(--surface,#fff)"/><text x="24" y="69" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Pages</text><rect x="170" y="61" width="100" height="8" rx="4" fill="var(--line,#E5E5EA)"/><rect x="170" y="61" width="30" height="8" rx="4" fill="var(--accent,#A6321F)"/><text x="336" y="69" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">36</text><rect x="14" y="78" width="332" height="22" rx="4" fill="var(--track,#EBEBF0)"/><text x="24" y="93" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Reading time</text><rect x="170" y="85" width="100" height="8" rx="4" fill="var(--line,#E5E5EA)"/><rect x="170" y="85" width="50" height="8" rx="4" fill="var(--accent,#A6321F)"/><text x="336" y="93" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">54 min</text></svg><figcaption>Words, characters, pages, and reading time.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="PDFium reads text → Count → Show" font-family="inherit"><circle cx="60.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="60.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="60.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">PDFium</text><text x="60.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">reads text</text><path d="M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="180.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="180.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="180.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Count</text><path d="M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="300.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="300.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">3</text><text x="300.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Show</text></svg></figure><p class="note">Reading time at 230 words a minute.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## Count the words in a PDF

1. Open your PDF in PDFBrick and choose **Word count**.
2. Read the total and the count for each page. No file is uploaded.
3. If pages contain only pictures, use **Make searchable (OCR)** first, check the recognized text, then count again.

The report counts extracted text, not words visible inside an image. Reading time is an estimate at 230 words per minute. These illustration numbers are examples, not a measured document.

## While it runs

- PDFium works in a background worker, so the window stays usable.

## If it fails

- **Zero words**: The page may be a scan, a picture or blank. Check it visually; use OCR when there is text inside an image.

## Read more

### Per page too

The words on each page are listed, so empty or scanned pages show up.
