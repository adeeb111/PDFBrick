// Makes Ask PDFBrick's Linux pack from tldr-pages (CC BY 4.0): the English pages for common and Linux commands, as one
// JSON file in src-tauri/resources/packs, shipped in the installer. Run by the Windows and Store builds.
import { mkdir, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';

const DIR = new URL('../src-tauri/resources/packs/', import.meta.url);
/** The tldr release the pack is made from, fixed so every build ships the pages that were checked: change both together. */
export const TAG = 'v2.3';
export const SHA256 = '0b354128a9354d6d24c6c597dd31156e2944861b3f88b013ee8146f5de494d29';
const ZIP = `https://github.com/tldr-pages/tldr/releases/download/${TAG}/tldr.zip`;
/** The most tldr.zip may weigh, as fetch-meaning caps its files: a larger one stops the build before it is unzipped. */
export const MOST = 80 * 1024 * 1024;

/** Stops when the zip is larger than MOST, as the server says it is or as counted once it is here. */
export function capped(size) {
  if (Number.isFinite(size) && size > MOST) throw new Error(`tldr.zip: larger than expected (${size} bytes)`);
}

/** The zip is the one that was checked, or the build stops before it is unzipped. */
export function pinned(zip) {
  const sum = createHash('sha256').update(zip).digest('hex');
  if (sum !== SHA256) throw new Error(`tldr.zip ${TAG}: not the file that was checked (sha256 ${sum})`);
  return sum;
}

/** A page: "# tar", "> what it does", then "- what an example does:" and "`the command`" pairs. */
export function page(md) {
  const name = /^#\s+(.+)$/m.exec(md)?.[1]?.trim();
  if (!name) return null;
  const about = [...md.matchAll(/^>\s?(.*)$/gm)].map(m => m[1]).filter(l => !/^More information:/i.test(l)).join(' ').trim();
  const examples = [];
  const lines = md.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const w = /^-\s+(.+?):?\s*$/.exec(lines[i]);
    if (!w) continue;
    const code = lines.slice(i + 1).find(l => /^`.+`$/.test(l.trim()));
    if (code) examples.push([w[1].replace(/\[(\w+)\]/g, '$1'), code.trim().slice(1, -1).replace(/\{\{(.+?)\}\}/g, '$1')]);
  }
  return { name, about, examples };
}

async function main() {
  /* one more try after 15 s when the network or the server fails: a hiccup should not stop a release build */
  const once = () => fetch(ZIP, { redirect: 'follow' });
  let r = await once().catch(() => null);
  if (!r || r.status >= 500) { await new Promise(go => setTimeout(go, 15_000)); r = await once(); }
  if (!r.ok) throw new Error(`tldr.zip: ${r.status} ${r.statusText}`);
  capped(Number(r.headers.get('content-length') ?? NaN));
  const zip = new Uint8Array(await r.arrayBuffer());
  capped(zip.length);
  console.log(`tldr.zip ${TAG}: ${zip.length} bytes, sha256 ${pinned(zip)}`);
  const files = unzipSync(zip, { filter: f => /^pages\/(common|linux)\/[^/]+\.md$/.test(f.name) });
  const seen = new Map();
  for (const [path, bytes] of Object.entries(files)) {
    const p = page(strFromU8(bytes));
    /* a Linux page wins over the common page of the same name */
    if (p && (!seen.has(p.name) || path.includes('/linux/'))) seen.set(p.name, p);
  }
  const pages = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  if (pages.length < 1000) throw new Error(`only ${pages.length} pages: tldr.zip is not what was expected`);
  await mkdir(DIR, { recursive: true });
  await writeFile(new URL('linux.json.part', DIR), JSON.stringify({ source: 'tldr-pages, CC BY 4.0, https://github.com/tldr-pages/tldr', pages }));
  await rename(new URL('linux.json.part', DIR), new URL('linux.json', DIR));
  console.log(`linux.json: ${pages.length} commands`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
