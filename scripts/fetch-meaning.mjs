// Fetches the meaning model for Ask PDFBrick (Model2Vec potion-base-8M, MinishLab, MIT) into
// src-tauri/resources/meaning, to be shipped in the installer. Run by the Windows, Linux and Store builds before bundling;
// each file must be exactly the one that was tested (its SHA-256 is below).
import { mkdir, writeFile, rename, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const DIR = new URL('../src-tauri/resources/meaning/', import.meta.url);
const BASE = 'https://huggingface.co/minishlab/potion-base-8M/resolve/main/';
/** Each file with the SHA-256 it must have: what goes in the installer is the model that was tested, or the build stops. */
const SUMS = {
  'tokenizer.json': 'e67e803f624fb4d67dea1c730d06e1067e1b14d830e2c2202569e3ef0f70bb50',
  'model.safetensors': 'f65d0f325faadc1e121c319e2faa41170d3fa07d8c89abd48ca5358d9a223de2',
};
const FILES = Object.keys(SUMS);
const MOST = 80 * 1024 * 1024;

export function check(name, b) {
  if (name === 'tokenizer.json') { const j = JSON.parse(b.toString('utf8')); if (j?.model?.type !== 'WordPiece') throw new Error('tokenizer.json is not a WordPiece tokenizer'); return; }
  const n = Number(b.readBigUInt64LE(0)), head = JSON.parse(b.subarray(8, 8 + n).toString('utf8'));
  const e = head.embeddings;
  if (!e || e.shape?.length !== 2) throw new Error('model.safetensors has no embeddings table');
  /* the app reads only these two (src/agent/meaning.ts): any other would ship and fail on first use */
  if (e.dtype !== 'F32' && e.dtype !== 'F16') throw new Error(`model.safetensors stores its numbers as ${e.dtype}, which PDFBrick cannot read`);
  console.log(`  embeddings ${e.dtype} ${e.shape.join(' x ')}`);
}

/** The file is the one that was tested, and has the shape the app reads; its SHA-256 back. */
export function verify(name, b, sums = SUMS) {
  if (b.length > MOST) throw new Error(`${name}: larger than expected (${b.length} bytes)`);
  const sum = createHash('sha256').update(b).digest('hex');
  if (sum !== sums[name]) throw new Error(`${name} is not the file that was tested: sha256 ${sum}`);
  check(name, b);
  return sum;
}

/** The body, stopped as soon as it is larger than `most`: never kept in memory whole first. */
export async function bodyOf(r, name, most = MOST) {
  const parts = []; let size = 0;
  for await (const c of r.body) { size += c.length; if (size > most) throw new Error(`${name}: larger than expected (more than ${most} bytes)`); parts.push(c); }
  return Buffer.concat(parts);
}

/** One more try after `wait` ms when the network or the server fails or goes quiet: a hiccup should not stop a release
 *  build, and a download that hangs ends after `limit` ms. */
export async function get(url, name, { limit = 180_000, wait = 15_000 } = {}) {
  const once = async () => {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(limit) });
    if (!r.ok) throw Object.assign(new Error(`${name}: ${r.status} ${r.statusText}`), { final: r.status < 500 });
    return bodyOf(r, name);
  };
  try { return await once(); } catch (e) { if (e.final || /larger than expected/.test(e.message)) throw e; console.log(`${name}: ${e.message}; one more try`); }
  await new Promise(go => setTimeout(go, wait));
  return once();
}

async function main() {
  await mkdir(DIR, { recursive: true });
  for (const name of FILES) {
    /* a file already here is checked as a fetched one is: a stale, cut or replaced copy is fetched again */
    const have = process.argv[2] === '--again' ? null : await readFile(new URL(name, DIR)).catch(() => null);
    if (have?.length) {
      try { verify(name, have); console.log(`${name}: already here, and the one that was tested`); continue; }
      catch (e) { console.log(`${name}: ${e.message}; fetching it again`); }
    }
    const b = await get(BASE + name, name);
    const sum = verify(name, b);
    await writeFile(new URL(name + '.part', DIR), b);
    await rename(new URL(name + '.part', DIR), new URL(name, DIR));
    console.log(`${name}: ${b.length} bytes, sha256 ${sum}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
