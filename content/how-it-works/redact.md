---
tool: redact
title: How Redact works
question: Why is a black box not enough?
checked_against: [src/workspaces/redact.ts, src/secure/redact.ts]
---

## Why is a black box not enough?

<figure><svg class="how-fig" viewBox="0 0 360 118" role="img" aria-label="A black box leaves the text underneath; Redact removes it from the file." font-family="inherit"><path d="M20 66 l30 -24 h110 l-30 24 z" fill="#FFFFFF" stroke="var(--muted,#636366)" stroke-width=".6"/><text x="90" y="58" font-size="11" fill="#16181D" text-anchor="middle" font-weight="700">SECRET</text><path d="M20 38 l30 -24 h110 l-30 24 z" fill="#16181D" stroke="var(--muted,#636366)" stroke-width=".6"/><text x="90" y="92" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="600">Black box</text><text x="90" y="108" font-size="11" fill="var(--muted,#636366)" text-anchor="middle" font-weight="400">text still under it</text><circle cx="160" cy="92" r="10" fill="var(--accent,#A6321F)"/><path d="M156.0 88.0 l8.0 8.0 M164.0 88.0 l-8.0 8.0" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path d="M196 66 l30 -24 h110 l-30 24 z" fill="#FFFFFF" stroke="var(--muted,#636366)" stroke-width=".6"/><text x="266" y="58" font-size="11" fill="#16181D" text-anchor="middle" font-weight="700"></text><path d="M196 38 l30 -24 h110 l-30 24 z" fill="#16181D" stroke="var(--muted,#636366)" stroke-width=".6"/><text x="266" y="92" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="600">Redact</text><text x="266" y="108" font-size="11" fill="var(--muted,#636366)" text-anchor="middle" font-weight="400">text gone from the file</text><circle cx="336" cy="92" r="10" fill="var(--good,#2E7D4F)"/><path d="M331.5 92 l3.0 3.0 l6.0 -6.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><figcaption>A box only covers. Redact removes.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 112" role="img" aria-label="After redacting, PDFBrick searches the result; if marked text is found, nothing is saved." font-family="inherit"><path d="M30 12 H78 L90 24 V90 H30 Z" fill="#FFFFFF" stroke="var(--muted,#636366)" stroke-width="1" stroke-linejoin="round"/><path d="M78 12 V24 H90" fill="none" stroke="var(--muted,#636366)" stroke-width="1"/><rect x="38" y="34" width="44" height="10" fill="#16181D" stroke="var(--muted,#636366)" stroke-width=".6"/><path d="M38 56 h44.0" stroke="#D1D1D6" stroke-width="3" stroke-linecap="round"/><path d="M38 63 h44.0" stroke="#D1D1D6" stroke-width="3" stroke-linecap="round"/><path d="M38 70 h26.4" stroke="#D1D1D6" stroke-width="3" stroke-linecap="round"/><circle cx="150" cy="48" r="18" fill="none" stroke="var(--text,#1D1D1F)" stroke-width="2.4"/><path d="M163 61 l14 14" stroke="var(--text,#1D1D1F)" stroke-width="3" stroke-linecap="round"/><text x="150" y="104" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">search again</text><path d="M196 40 L226 30 M221.9 34.4 L226 30 L220.1 28.9" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M196 58 L226 70 M220.0 70.7 L226 70 L222.2 65.4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="242" cy="28" r="10" fill="var(--good,#2E7D4F)"/><path d="M237.5 28 l3.0 3.0 l6.0 -6.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><text x="258" y="32" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="400">nothing: saved</text><circle cx="242" cy="72" r="10" fill="var(--accent,#A6321F)"/><path d="M238.0 68.0 l8.0 8.0 M246.0 68.0 l-8.0 8.0" stroke="#fff" stroke-width="2" stroke-linecap="round"/><text x="258" y="76" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="400">found: not saved</text></svg><figcaption>Checked before saving.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Mark or find → Remove text → Black out pictures → Check again" font-family="inherit"><circle cx="45.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="45.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="45.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Mark</text><text x="45.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">or find</text><path d="M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="135.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="135.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="135.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Remove</text><text x="135.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">text</text><path d="M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="225.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="225.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">3</text><text x="225.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Black out</text><text x="225.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">pictures</text><path d="M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="315.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="315.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">4</text><text x="315.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Check</text><text x="315.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">again</text></svg></figure><p class="note">Comments, links and form fields on the mark go too.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- Removes, then searches the result again for what you marked.
- Your file changes only if that search finds nothing.
- Undo (Ctrl+Z) takes it back.

## If it fails

- **"The check found text"**: Nothing was changed. Tick Strongest: marked pages become pictures.
- **A word was not found**: Words split over lines or hyphenated are missed by search. Drag a box over them.

## Read more

### The box is only a lid

Drawing a black rectangle over words hides them from the eye, but the words are still in the file underneath. Anyone can copy them out or remove the box.

### Step 1: take the text out

PDFium removes the marked text from the page itself, so it is gone from the file, not just covered.

### Step 2: clear what sits on top

Comments, links and form fields on the marked area are removed with their contents.

### Step 3: black out pictures

Where a mark covers a picture, those dots are made black in the picture itself and stored without loss, so nothing of the original survives under the black. A logo used on other pages keeps its original there.

### Step 4: check before saving

PDFBrick reads the result again. If any marked text can still be found, the file is not changed and you are told. The Strongest option turns marked pages into pictures when you need certainty.

### On your device

The search, the removal and the check all run on your computer or phone. Nothing is uploaded.
