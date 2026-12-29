---
tool: cert-lock
title: How Lock for certificates works
question: How can a file open for certain people without a password?
checked_against: [src/tools/protect/cert-lock.ts, src/secure/cert-lock.ts, src/secure/cert-unlock.ts]
---

## How can a file open for certain people without a password?

<figure><svg class="how-fig" viewBox="0 0 360 108" role="img" aria-label="your PDF → their public certificates → locked" font-family="inherit"><path d="M18 14 H57.0 L68 25.0 V78 H18 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M57.0 14 V25.0 H68" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><text x="43" y="52" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="700">your PDF</text><path d="M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="108" y="22" width="144" height="48" rx="8" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)"/><text x="180" y="42" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="600">their public</text><text x="180" y="58" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="600">certificates</text><path d="M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M290 14 H329.0 L340 25.0 V78 H290 Z" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)" stroke-width="1" stroke-linejoin="round"/><path d="M329.0 14 V25.0 H340" fill="none" stroke="var(--accent,#A6321F)" stroke-width="1"/><text x="315" y="52" font-size="11" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">locked</text><text x="14" y="98" font-size="10.5" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">open here</text><text x="180" y="98" font-size="10.5" fill="var(--muted,#636366)" text-anchor="middle" font-weight="400">one key for each</text><text x="346" y="98" font-size="10.5" fill="var(--muted,#636366)" text-anchor="end" font-weight="400">only they open it</text></svg><figcaption>Each person opens it with their own certificate.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Choose their certificates → Choose what is allowed → Lock it here → Send the copy" font-family="inherit"><circle cx="45.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="45.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="45.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Choose their</text><text x="45.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">certificates</text><path d="M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="135.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="135.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="135.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Choose what</text><text x="135.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">is allowed</text><path d="M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="225.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="225.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">3</text><text x="225.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Lock it</text><text x="225.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">here</text><path d="M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="315.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="315.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">4</text><text x="315.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Send</text><text x="315.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">the copy</text></svg></figure><p class="note">Add your own certificate too, or you cannot open the copy yourself.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- The document is locked on this computer.
- Makes a new file. The one open stays as it is.

## If it fails

- **A certificate is refused**: It has expired, or its key is not RSA. Ask the person for a newer one.
- **Someone cannot open it**: They need the private certificate file (.p12 or .pfx) that belongs to the one you chose.

## Read more

### What to ask people for

Their public certificate: a .cer, .crt or .pem file. It is safe to send by e-mail. The private one never leaves them.

### How it is locked

AES-256, with the key to the document locked once for each person. This is a standard kind of lock that other PDF readers know too.

### What it cannot do

A copy cannot be taken back later. For that, use Protect for people.
