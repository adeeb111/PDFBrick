---
tool: to-markdown
title: How Anything to Markdown works
question: Why turn files into Markdown?
checked_against: [src/tools/convert/to-markdown.ts, src/formats/to-markdown.ts, src/formats/md-pictures.ts, src/formats/video.ts]
---

## Why turn files into Markdown?

<figure><svg class="how-fig" viewBox="0 0 360 108" role="img" aria-label="files → headings, lists, tables found → .md" font-family="inherit"><path d="M28 8 H67.0 L78 19.0 V72 H28 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M67.0 8 V19.0 H78" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><path d="M23 11 H62.0 L73 22.0 V75 H23 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M62.0 11 V22.0 H73" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><path d="M18 14 H57.0 L68 25.0 V78 H18 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M57.0 14 V25.0 H68" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><text x="43" y="52" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="700">files</text><path d="M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="108" y="22" width="144" height="48" rx="8" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)"/><text x="180" y="42" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="600">headings, lists,</text><text x="180" y="58" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="600">tables found</text><path d="M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M290 14 H329.0 L340 25.0 V78 H290 Z" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)" stroke-width="1" stroke-linejoin="round"/><path d="M329.0 14 V25.0 H340" fill="none" stroke="var(--accent,#A6321F)" stroke-width="1"/><text x="315" y="52" font-size="11" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">.md</text><text x="14" y="98" font-size="10.5" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Word, Excel, PDF</text><text x="180" y="98" font-size="10.5" fill="var(--muted,#636366)" text-anchor="middle" font-weight="400">scans are read too</text><text x="346" y="98" font-size="10.5" fill="var(--muted,#636366)" text-anchor="end" font-weight="400">notes, wikis, AI</text></svg><figcaption>One clean text an AI tool reads well, from almost any file.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Read each file → Find structure → Write .md" font-family="inherit"><circle cx="60.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="60.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="60.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Read each</text><text x="60.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">file</text><path d="M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="180.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="180.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="180.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Find</text><text x="180.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">structure</text><path d="M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="300.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="300.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">3</text><text x="300.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Write</text><text x="300.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">.md</text></svg></figure><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- Makes a new file. The one open stays as it is.

## If it fails

- **"No words were found"**: The file holds no text, or a scan too faint to read.
- **A video cannot be played**: This device lacks its kind (some iPhone videos). Save it as MP4 (H.264) first.

## Read more

### Any file, any size

Documents, sheets, slides, data, maps, packet captures, code, logs, books, mail and ZIPs, also a ZIP in a ZIP. A file with no text in it, such as a program or a 3D model, says so. A very long text shows only its beginning; Save and Copy give all of it.

### What is kept

Headings, lists, tables, links and notes. Fonts, colours and page layout go.

### Short videos

A still for each scene, under its time, with the words on the screen read. Choose its subtitles (.srt or .vtt, same name) with it, and what is said goes under each scene; sound itself is not turned into words. The first hour is looked at.

### Pictures

Leave them out, or keep them in a folder beside the text: as they are, smaller, in 16 greys or in black and white. Each choice shows its size. A chart a PDF draws with lines is not a picture, so it is not among them.
