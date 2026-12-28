// The kit in a few lines: what is a file, its words, a page as a picture, and a diagram.
//   npm run kit && node kit/example/run.mjs [a file of yours] [a folder for the pictures]
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { kit } from '../dist/kit.js';
import { pdf } from './make.mjs';

const [file, out = join(tmpdir(), 'pdfbrick-kit')] = process.argv.slice(2);
const name = file ? basename(file) : 'example.pdf', bytes = file ? new Uint8Array(await readFile(file)) : pdf([['Meeting notes', 'The room is booked for ten people.'], ['Next steps', 'Order the chairs.']]);
const got = r => { if (!r.ok) { console.error(`${r.error.code}: ${r.error.message}`); process.exit(1); } return r; };
await mkdir(out, { recursive: true });

const what = got(await kit.identify(name, bytes)); console.log(`${name}: ${what.label}${what.pages ? `, ${what.pages} pages` : ''}`, ...what.warnings);
const text = got(await kit.readText(name, bytes, { maxPages: 5 })); for (const p of text.parts) console.log(`[${p.where}] ${p.text.replace(/\s+/g, ' ').slice(0, 100)}`); for (const n of text.notes) console.log('note:', n);
if (what.kind === 'pdf') { const page = got(await kit.renderPage(bytes, 1, 900)); await writeFile(join(out, 'page-1.png'), page.png); }
const flow = got(await kit.draw('flowchart LR\n  A[File] --> B{Which kind?}\n  B -->|PDF| C[Read the words]\n  B -->|Photo| D[Open the picture]', { theme: 'dark', width: 900 })); await writeFile(join(out, 'diagram.svg'), flow.svg);
console.log('pictures are in', out); kit.close();
