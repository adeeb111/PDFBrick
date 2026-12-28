# PDFBrick kit

PDFBrick's file reading for programs, with no window: what a file is, its words, a page as a picture, photos and
diagrams. One folder for every Linux computer with Node 22 or newer, the 64-bit Raspberry Pi too. Nothing else to
install, and it never goes online.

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

Free and open source (Apache-2.0): `LICENSE`, `NOTICE`, and `THIRD-PARTY-NOTICES.md` for what it includes.
