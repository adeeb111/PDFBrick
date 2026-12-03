---
tool: fill-form
title: How Fill in a form works
question: Why does a fillable PDF stay fillable after you save it?
checked_against: [src/tools/edit/fill-form.ts, src/core/pages-tools.ts]
---

## Why does a fillable PDF stay fillable after you save it?

<figure><svg class="how-fig" viewBox="0 0 360 142" role="img" aria-label="Form fields filled in; worked-out fields calculated; answers checked before saving." font-family="inherit"><path d="M20 8 H128 L140 20 V134 H20 Z" fill="var(--surface,#fff)" stroke="var(--line,#E5E5EA)" stroke-width="1" stroke-linejoin="round"/><path d="M128 8 V20 H140" fill="none" stroke="var(--line,#E5E5EA)" stroke-width="1"/><text x="30" y="34" font-size="10" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Name</text><rect x="68" y="22" width="62" height="18" rx="3" fill="var(--surface,#fff)" stroke="var(--muted,#636366)" stroke-width=".8"/><text x="72" y="35" font-size="10" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="400">Sam Lee</text><text x="30" y="60" font-size="10" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Hours</text><rect x="68" y="48" width="62" height="18" rx="3" fill="var(--surface,#fff)" stroke="var(--muted,#636366)" stroke-width=".8"/><text x="72" y="61" font-size="10" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="400">7.5</text><text x="30" y="86" font-size="10" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Rate</text><rect x="68" y="74" width="62" height="18" rx="3" fill="var(--surface,#fff)" stroke="var(--muted,#636366)" stroke-width=".8"/><text x="72" y="87" font-size="10" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="400">40</text><text x="30" y="112" font-size="10" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Total</text><rect x="68" y="100" width="62" height="18" rx="3" fill="var(--accent-tint,#F6E9E4)" stroke="var(--accent,#A6321F)" stroke-width=".8"/><text x="72" y="113" font-size="10" fill="var(--accent,#A6321F)" text-anchor="start" font-weight="600">300.00</text><text x="160" y="40" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="600">Worked out for you</text><text x="160" y="56" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">Total = Hours × Rate</text><text x="160" y="86" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="start" font-weight="600">Checked before saving</text><text x="160" y="102" font-size="11" fill="var(--muted,#636366)" text-anchor="start" font-weight="400">needed, numbers, emails</text></svg><figcaption>Answers go into the form fields, not on top of the page.</figcaption></figure><figure><svg class="how-fig" viewBox="0 0 360 74" role="img" aria-label="Read the fields → You answer → Work out &amp; check → Write into the form" font-family="inherit"><circle cx="45.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="45.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">1</text><text x="45.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Read the</text><text x="45.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">fields</text><path d="M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="135.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="135.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">2</text><text x="135.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">You</text><text x="135.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">answer</text><path d="M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="225.0" cy="22" r="15" fill="var(--surface,#fff)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="225.0" y="27" font-size="13" fill="var(--accent,#A6321F)" text-anchor="middle" font-weight="700">3</text><text x="225.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Work out</text><text x="225.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">&amp; check</text><path d="M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="315.0" cy="22" r="15" fill="var(--accent,#A6321F)" stroke="var(--accent,#A6321F)" stroke-width="1.5"/><text x="315.0" y="27" font-size="13" fill="var(--on-accent,#fff)" text-anchor="middle" font-weight="700">4</text><text x="315.0" y="55" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">Write into</text><text x="315.0" y="69" font-size="12" fill="var(--text,#1D1D1F)" text-anchor="middle" font-weight="500">the form</text></svg></figure><p class="note">Fields that apply only in some cases appear when they do.</p><figure class="dev"><svg class="how-fig" viewBox="0 0 360 48" role="img" aria-label="Runs on your device. Nothing is uploaded." font-family="inherit"><rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><path d="M88 40 h60" stroke="var(--muted,#636366)" stroke-width="1.8" stroke-linecap="round"/><rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6"/><g transform="translate(204 22) scale(0.9)"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="var(--accent,#A6321F)" stroke-width="2.4"/><rect x="-10" y="-2" width="20" height="15" rx="3" fill="var(--accent,#A6321F)"/><circle cx="0" cy="5" r="2.2" fill="var(--on-accent,#fff)"/></g><path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="var(--muted,#636366)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="var(--accent,#A6321F)" stroke-width="2" stroke-linecap="round"/></svg><figcaption>On your device. Nothing uploaded.</figcaption></figure>

## While it runs

- Answers are checked before saving: needed ones, numbers and emails.
- The form stays fillable after you save.

## If it fails

- **"No fields to fill in"**: Use Form Studio or Make a fillable form to add fields.
- **"Only signature fields"**: Those are signed, not typed into: use Sign.

## Read more

### Fields, not ink

A fillable PDF has form fields: boxes the file knows by name. Your answers go into those fields, so the form stays fillable and others can read the answers.

### Worked out for you

Fields with a formula, such as a total, are calculated from your answers. Fields meant only for some cases appear when they apply.

### Checked first

Answers that are needed, numbers and emails are checked before saving, and anything missing is pointed out.

### Signature boxes

A signature field is signed, not typed into: use Sign. A PDF with no fields at all can get them with Form Studio.

### On your device

Your answers stay on your computer or phone.
