// Makes Ask PDFBrick's Linux pack from tldr-pages (CC BY 4.0): the English pages for common and Linux commands, as one
// JSON file in src-tauri/resources/packs, shipped in the installer. Run by the Windows, Linux and Store builds.
import { mkdir, writeFile, rename, readdir, readFile, rm, mkdtemp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const DIR = new URL('../src-tauri/resources/packs/', import.meta.url);
const REPO = 'https://github.com/tldr-pages/tldr';
/** The tldr commit the pack is made from. A commit cannot change under its name, as a release download can (tldr
 *  replaces its release files as pages change, so a pinned tag's zip did not stay the same). Change both together. */
export const COMMIT = '6784e8f8d8b1559968caf7ca454b1bc1d08f56a6';
/** SHA-256 of the linux.json made from that commit: the pack that goes in the installer is the one that was checked. */
export const SHA256 = '8b3e0541f5770876ccf989c7cc80285a9470f82587355266afb0d78f96648098';
/** The most the pages read may weigh, as fetch-meaning caps its files: more stops the build. */
export const MOST = 80 * 1024 * 1024;

/** Stops when the pages read come to more than MOST. */
export function capped(size) {
  if (Number.isFinite(size) && size > MOST) throw new Error(`tldr pages: larger than expected (${size} bytes)`);
}

/** The pack is the one that was checked, or the build stops before it is written. */
export function pinned(json) {
  const sum = createHash('sha256').update(json).digest('hex');
  if (sum !== SHA256) throw new Error(`linux.json from tldr ${COMMIT.slice(0, 7)}: not the pack that was checked (sha256 ${sum})`);
  return sum;
}

/** The pack's JSON from the pages, by path: a Linux page wins over the common page of the same name. */
export function pack(files) {
  const seen = new Map();
  for (const path of Object.keys(files).sort()) {
    const p = page(files[path].replace(/\r\n/g, '\n'));
    if (p && (!seen.has(p.name) || path.includes('/linux/'))) seen.set(p.name, p);
  }
  const pages = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return { count: pages.length, json: JSON.stringify({ source: 'tldr-pages, CC BY 4.0, https://github.com/tldr-pages/tldr', pages }) };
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

/** git, with no line-end changes, so every machine reads the same bytes; each run gets two tries on a network hiccup. */
function git(cwd, ...args) {
  const run = () => execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.eol=lf', '-c', 'advice.detachedHead=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'inherit'], timeout: 300_000 }).toString().trim();
  try { return run(); } catch { return run(); }
}

async function main() {
  const work = await mkdtemp(join(tmpdir(), 'tldr-'));
  try {
    git(work, 'init', '-q');
    git(work, 'remote', 'add', 'origin', REPO);
    git(work, 'fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', COMMIT);
    git(work, 'sparse-checkout', 'set', '--no-cone', 'pages/common/*.md', 'pages/linux/*.md');
    git(work, 'checkout', '-q', 'FETCH_HEAD');
    if (git(work, 'rev-parse', 'HEAD') !== COMMIT) throw new Error('tldr: not the pinned commit');
    const files = {};
    let size = 0;
    for (const sub of ['common', 'linux']) {
      for (const f of await readdir(join(work, 'pages', sub))) {
        if (!f.endsWith('.md')) continue;
        const text = await readFile(join(work, 'pages', sub, f), 'utf8');
        size += text.length;
        capped(size);
        files[`pages/${sub}/${f}`] = text;
      }
    }
    const { count, json } = pack(files);
    if (count < 1000) throw new Error(`only ${count} pages: tldr is not what was expected`);
    console.log(`linux.json from tldr ${COMMIT.slice(0, 7)}: ${count} commands, sha256 ${pinned(json)}`);
    await mkdir(DIR, { recursive: true });
    await writeFile(new URL('linux.json.part', DIR), json);
    await rename(new URL('linux.json.part', DIR), new URL('linux.json', DIR));
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
