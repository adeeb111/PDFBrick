# PDFBrick kit

PDFBrick's file reading for programs, with no window: what a file is, its words, a page as a picture, photos and
diagrams. One folder for every 64-bit Linux computer with Node 22 or newer, the Raspberry Pi too. Nothing else to
install, and it never goes online. What it says (names, notes, errors) is in English.

`node --version` tells which Node you have. The one in apt is older on Ubuntu 22.04 and 24.04 and on Debian 12
(Raspberry Pi OS bookworm): take 22 from https://nodejs.org/en/download.

Put `pdfbrick-kit` beside your program and a PDF called `file.pdf`, save this as `example.mjs`, then `node example.mjs`:

```js
import { readFile, writeFile } from 'node:fs/promises';
import { kit } from './pdfbrick-kit/kit.js';

const bytes = new Uint8Array(await readFile('file.pdf'));
const got = r => { if (!r.ok) throw new Error(r.error.message); return r; };
console.log(got(await kit.identify('file.pdf', bytes)).label);
for (const p of got(await kit.readText('file.pdf', bytes, { maxPages: 5 })).parts) console.log(p.where, p.text.slice(0, 100));
await writeFile('page-1.png', got(await kit.renderPage(bytes, 1, 900)).png);
await writeFile('diagram.svg', got(await kit.draw('flowchart LR\n  A[File] --> B[Words]')).svg);
kit.close();
```

## Every function

| Call | Gives |
| --- | --- |
| `identify(name, bytes, { quick })` | `kind`, `label`, `pages`, `size`, `fits` (the name fits what it is), `warnings`. `quick`: only the kind |
| `readText(name, bytes, { maxPages })` | `parts` (`where`, `page`, `text`), `pages`, `notes` (what was not read) |
| `renderPage(bytes, page, width, { maxPixels })` | `png`, `width`, `height`, `notes`. Pages count from 1 |
| `draw(text or { boxes, links }, options)` | `svg`, `width`, `height`, `parts`, `notes`. Text is Mermaid. Options: `theme` ('light', 'dark'), `width`, `height`, `maxBoxes`, `minText`, `font`, `idPrefix`, `words` |
| `photoInfo(bytes)` | `kind`, `width`, `height`, `date`, `camera`, `place`, `details`, `warnings` |
| `openPhoto(bytes, maxWidth, { as, ownColours })` | `png`, or `rgba` with `as: 'rgba'`; `width`, `height`, `notes` |
| `pdfReader().read(bytes, { maxPages, from, ms })` | `pages` (`page`, `lines`, `comments`, `form`), `total`, `empty` and `notes`, for an index. This one throws, with a `code` |
| `version()` | the kit's version and its functions |
| `close()` | ends the workers; calls still running answer 'cancelled' |

`bytes` is a `Uint8Array`; leave it unchanged until the call has answered.

**Answers.** All but `pdfReader`, `version` and `close` answer `{ v: 1, ok: true, … }` or
`{ v: 1, ok: false, error: { code, message } }`, and do not throw. `notes` and `warnings` say what is missing or odd: show them.
The codes: `empty`, `too-large`, `timeout`, `cancelled`, `locked` (it needs a password), `damaged`, `unsupported`,
`bad-input` (what your program gave cannot be used), `failed`.

**Limits.** Each call also takes `timeoutMs` (30 seconds unless you say; `pdfReader` 120; never more than 600), `maxBytes` (512 MB,
which is also the most) and `signal`, an `AbortSignal` that stops it. Two calls run at a time, others wait in line, and the
time counts from the call.

Free and open source (Apache-2.0): `LICENSE`, `NOTICE`, and `THIRD-PARTY-NOTICES.md` for what it includes.
