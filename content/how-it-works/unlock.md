---
tool: unlock
title: How Remove password works
question: Can a PDF password be removed without knowing it?
checked_against: [src/tools/protect/unlock.ts]
---

## Can a PDF password be removed without knowing it?

<figure><svg class="how-fig" viewBox="0 0 360 128" role="img" aria-label="With its password, the file is decrypted into a new unlocked copy." font-family="inherit"><path d="M22 14 H68 L80 26 V90 H22 Z" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1" stroke-linejoin="round"/><path d="M68 14 V26 H80" fill="none" stroke="var(--accent,#A6321F)" stroke-width="1"/><text x="30" y="34" font-size="10" fill="var(--accent,#A6321F)" text-anchor="start" font-weight="400">x7#Q9f</text><text x="30" y="48" font-size="10" fill="var(--accent,#A6321F)" text-anchor="start" font-weight="400">k2@vL0</text><text x="30" y="62" font-size="10" fill="var(--accent,#A6321F)" text-anchor="start" font-weight="400">Zr8!mP</text><text x="30" y="76" font-size="10" fill="var(--accent,#A6321F)" text-anchor="start" font-weight="400">q4&amp;Tn</text><g transform="translate(51 96) scale(0.8)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><text x="51" y="118" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">locked</text><path d="M92 52 L124 52 M118.7 54.9 L124 52 L118.7 49.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="150" cy="52" r="8" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><path d="M158 52 h20 m-6 0 v6 m-6 -6 v5" stroke="var(--accent,#A6321F)" stroke-width="2.4" stroke-linecap="round"/><text x="160" y="82" font-size="11" fill="var(--muted,#636366)" text-anchor="middle" font-weight="400">your password</text><path d="M196 52 L228 52 M222.7 54.9 L228 52 L222.7 49.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M240 14 H286 L298 26 V90 H240 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M286 14 V26 H298" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><path d="M250 34 h38.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><path d="M250 41 h38.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><path d="M250 48 h38.0" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><path d="M250 55 h22.8" stroke="var(--muted,#636366)" stroke-width="3" stroke-linecap="round"/><text x="269" y="118" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">unlocked copy</text></svg><figcaption>No. You give the password; PDFBrick saves an unlocked copy.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Pick the file → Type its password → PDFium decrypts → Open the copy" font-family="inherit"><circle cx="45.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="45.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="45.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Pick</text><text x="45.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">the file</text><path d="M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="135.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="135.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="135.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Type its</text><text x="135.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">password</text><path d="M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="225.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="225.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">3</text><text x="225.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">PDFium</text><text x="225.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">decrypts</text><path d="M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="315.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="315.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">4</text><text x="315.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Open</text><text x="315.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">the copy</text></svg></figure><p class="note">Opens but cannot print or copy? Leave the box empty.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- PDFium works in a background worker, so the window stays usable.
- Opens an unlocked copy in a new tab. The locked file is not changed.

## If it fails

- **Password did not open it**: Check the password; capitals count.
- **"Could not be read as a PDF"**: The file is damaged or not a PDF. Try Repair PDF.

## Read more

### Two kinds of lock

An open password scrambles the whole file: without it, nothing can be read. A permissions lock lets anyone open the file but limits printing, copying or changes.

### You need the password

PDFBrick cannot guess or break a password. You type it; PDFium uses it to unscramble the file and saves an unlocked copy, opened in a new tab.

### Permissions only

If the file opens without a password but will not print or copy, leave the box empty: the copy has no limits.

### On your device

The password never leaves your computer or phone, and PDFBrick does not keep it.
