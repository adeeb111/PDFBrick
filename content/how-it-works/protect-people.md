---
tool: protect-people
title: How Protect for people works
question: How can a PDF open for some people and not for others?
checked_against: [src/tools/protect/rights.ts, src/rights/client.ts, src/rights/format.ts, src/rights/licence.ts]
---

## How can a PDF open for some people and not for others?

<figure><svg class="how-fig" viewBox="0 0 360 108" role="img" aria-label="your PDF → the server has the key → opened" font-family="inherit"><path d="M18 14 H57.0 L68 25.0 V78 H18 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M57.0 14 V25.0 H68" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><text x="43" y="52" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="700">your PDF</text><path d="M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="108" y="22" width="144" height="48" rx="8" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)"/><text x="180" y="42" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="600">the server</text><text x="180" y="58" font-size="11" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="600">has the key</text><path d="M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M290 14 H329.0 L340 25.0 V78 H290 Z" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)" stroke-width="1" stroke-linejoin="round"/><path d="M329.0 14 V25.0 H340" fill="none" stroke="var(--accent,#A6321F)" stroke-width="1"/><text x="315" y="52" font-size="11" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">opened</text><text x="14" y="98" font-size="10.5" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">locked with its own key</text><text x="180" y="98" font-size="10.5" fill="var(--muted,#636366)" text-anchor="middle" font-weight="400">asked each time</text><text x="346" y="98" font-size="10.5" fill="var(--muted,#636366)" text-anchor="end" font-weight="400">for people you chose</text></svg><figcaption>The file travels locked; the key stays on your server.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Choose people → Lock it here → Send the copy → Take access away later" font-family="inherit"><circle cx="45.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="45.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="45.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Choose</text><text x="45.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">people</text><path d="M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="135.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="135.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="135.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Lock it</text><text x="135.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">here</text><path d="M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="225.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="225.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">3</text><text x="225.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Send</text><text x="225.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">the copy</text><path d="M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="315.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="315.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">4</text><text x="315.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Take access</text><text x="315.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">away later</text></svg></figure><p class="note">It opens in PDFBrick, or in a browser on your server&#x27;s page. For other PDF readers, use Add password.</p><p class="note">The document stays on your device. Your server gets its title, its key and the names.</p>

## While it runs

- The document is encrypted on this computer and never sent to the server.
- Makes a new file. The one open stays as it is.

## If it fails

- **"The server does not answer"**: Check the address and the connection. Nothing is saved until the server has the key.
- **Someone cannot open it**: They need an account on your server, and access that has not ended.

## Read more

### What the server gets

Its title, its key and the names of the people. The document itself stays on your computer and in the copies you send.

### Taking access away

It counts within about 5 minutes for a copy that is open online. For a person reading without the server it counts when the offline time you allowed ends.

### What it cannot do

Nothing can take back what a person has already printed, copied or photographed. If the server and its backup are lost, nobody can open the document again.
