---
tool: sign-cert
title: How Sign with certificate works
question: What does a digital signature prove?
checked_against: [src/tools/protect/sign-cert.ts, src/secure/sign-pdf.ts]
---

## What does a digital signature prove?

<figure><svg class="how-fig" viewBox="0 0 360 110" role="img" aria-label="Digital signature: Signed by certificate holder; Signed bytes locked by a hash; Earlier signatures stay valid" font-family="inherit"><text x="20" y="18" font-size="12" fill="var(--accent,#A6321F)" text-anchor="start" font-weight="600">Digital signature</text><rect x="14" y="30" width="332" height="22" rx="4" fill="var(--track,#EBEBF0)"/><text x="24" y="45" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Signed by</text><text x="336" y="45" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">certificate holder</text><rect x="14" y="54" width="332" height="22" rx="4" fill="var(--surface,#fff)"/><text x="24" y="69" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Signed bytes</text><text x="336" y="69" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">locked by a hash</text><rect x="14" y="78" width="332" height="22" rx="4" fill="var(--track,#EBEBF0)"/><text x="24" y="93" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Earlier signatures</text><text x="336" y="93" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="end" font-weight="600">stay valid</text></svg><figcaption>It proves the signed part has not changed since.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Your .p12 or .pfx → Hash the file → Sign the hash → Add as an update" font-family="inherit"><circle cx="45.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="45.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="45.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Your .p12</text><text x="45.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">or .pfx</text><path d="M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="135.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="135.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="135.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Hash the</text><text x="135.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">file</text><path d="M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="225.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="225.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">3</text><text x="225.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Sign the</text><text x="225.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">hash</text><path d="M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="315.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="315.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">4</text><text x="315.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Add as an</text><text x="315.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">update</text></svg></figure><p class="note">Certificate and password never leave this computer.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- Added as an update: earlier signatures stay byte for byte.
- Drawings being edited are saved in first, so they are signed too.

## If it fails

- **"Not valid today"**: The certificate has expired or starts later.
- **"Not signed"**: Wrong certificate password, or not a .p12/.pfx file.

## Read more

### Proof, not a picture

A digital signature locks a fingerprint (hash) of the signed bytes with your certificate. Change one byte and the check fails.

### Incremental

It is appended to the file, so what was there before stays exactly as it was.
