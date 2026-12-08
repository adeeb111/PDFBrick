// Fetches the meaning model for Ask PDFBrick (Model2Vec potion-base-8M, MinishLab, MIT) into
// src-tauri/resources/meaning, to be shipped in the installer. Run by the Windows and Store builds before bundling;
// each file must be exactly the one that was tested (its SHA-256 is below).
import { mkdir, writeFile, rename, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const DIR = new URL('../src-tauri/resources/meaning/', import.meta.url);
const BASE = 'https://huggingface.co/minishlab/potion-base-8M/resolve/main/';
/** Each file with the SHA-256 it must have: what goes in the installer is the model that was tested, or the build stops. */
const SUMS = {
  'tokenizer.json': 'e67e803f624fb4d67dea1c730d06e1067e1b14d830e2c2202569e3ef0f70bb50',
  'model.safetensors': 'f65d0f325faadc1e121c319e2faa41170d3fa07d8c89abd48ca5358d9a223de2',
};
const FILES = Object.keys(SUMS);
const MOST = 80 * 1024 * 1024;

function check(name, b) {
  if (name === 'tokenizer.json') { const j = JSON.parse(b.toString('utf8')); if (j?.model?.type !== 'WordPiece') throw new Error('tokenizer.json is not a WordPiece tokenizer'); return; }
  const n = Number(b.readBigUInt64LE(0)), head = JSON.parse(b.subarray(8, 8 + n).toString('utf8'));
  const e = head.embeddings;
  if (!e || e.shape?.length !== 2) throw new Error('model.safetensors has no embeddings table');
  console.log(`  embeddings ${e.dtype} ${e.shape.join(' x ')}`);
}

await mkdir(DIR, { recursive: true });
for (const name of FILES) {
  const have = await stat(new URL(name, DIR)).catch(() => null);
  if (have?.size && process.argv[2] !== '--again') { console.log(`${name}: already here`); continue; }
  const r = await fetch(BASE + name, { redirect: 'follow' });
  if (!r.ok) throw new Error(`${name}: ${r.status} ${r.statusText}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > MOST) throw new Error(`${name}: larger than expected (${b.length} bytes)`);
  const sum = createHash('sha256').update(b).digest('hex');
  if (sum !== SUMS[name]) throw new Error(`${name} is not the file that was tested: sha256 ${sum}`);
  check(name, b);
  await writeFile(new URL(name + '.part', DIR), b);
  await rename(new URL(name + '.part', DIR), new URL(name, DIR));
  console.log(`${name}: ${b.length} bytes, sha256 ${sum}`);
}
