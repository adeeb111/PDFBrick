// Points the website's Linux downloads at a release (pages.yml): the newest finished version that has every Linux file, or,
// while there is none, the newest beta that has them. The pages say "beta" for a beta, and for 1.4, whose Linux app is one.
//   node scripts/linux-page.mjs [--releases releases.jsonl] [--now get.html-of-the-site-now] [--dir site]
// Without --releases (GitHub gave no answer) the site keeps the Linux version it offers now: only a list that was read and
// has no such release takes the downloads off the page.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const FILES = ['PDFBrick-linux-x64.deb', 'PDFBrick-linux-arm64.deb', 'PDFBrick-linux-x64.AppImage', 'PDFBrick-linux-arm64.AppImage', 'PDFBrick-kit.tar.gz'];
/** Finished versions whose Linux app is still a beta (1.4: not tried on a real Raspberry Pi or printer yet). */
const LINUX_BETA = /^1\.4\./;
const VERSION = /^v(\d+(?:\.\d+){1,3})(?:-beta\.(\d+))?$/;
/** a before b: by numbers, and a beta before the version it becomes. */
function order(a, b) {
  const p = v => { const m = VERSION.exec(`v${v}`); return [...Array.from({ length: 4 }, (_, i) => Number(m[1].split('.')[i] ?? 0)), m[2] === undefined ? Infinity : Number(m[2])]; };
  const x = p(a), y = p(b), i = x.findIndex((n, k) => n !== y[k]);
  return i < 0 ? 0 : x[i] - y[i];
}
/** The version whose files the pages link; '' when no release has them all, each with its checksum. */
export function pick(releases) {
  const whole = releases.filter(r => !r.draft && VERSION.test(r.tag_name ?? '')).filter(r => { const has = new Set((r.assets ?? []).filter(a => (a.state ?? 'uploaded') === 'uploaded').map(a => a.name)); return FILES.every(f => has.has(f) && has.has(`${f}.sha256`)); });
  const newest = l => l.map(r => r.tag_name.slice(1)).sort(order).at(-1) ?? '';
  return newest(whole.filter(r => !r.prerelease && !r.tag_name.includes('-'))) || newest(whole);
}
/** The version the site offers now. */
export const offered = html => /releases\/download\/v(\d+(?:\.\d+){1,3}(?:-beta\.\d+)?)\/PDFBrick-linux-x64\.deb/.exec(html)?.[1] ?? '';
/** A page with this version filled in, or with a line that the files are not ready. */
export function fill(html, v) {
  if (!v) return html.replace(/[^\n]*<!-- linux:files:start[\s\S]*?<!-- linux:files:end -->\n?/, '').replace(/<!-- linux:wait (.*?) -->/, '$1');
  const out = html.replaceAll('__PDFBRICK_LINUX_VERSION__', v);
  return v.includes('-') || LINUX_BETA.test(v) ? out : out.replace(/ ?<(\w+)\b[^<>]*\bdata-linux-beta\b[^<>]*>[^<]*<\/\1>/g, '');
}

function main(args) {
  const arg = k => { const i = args.indexOf(k); return i < 0 ? '' : args[i + 1]; };
  const list = arg('--releases'), now = arg('--now'), dir = arg('--dir') || 'site';
  let v;
  if (list) { v = pick(readFileSync(list, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))); if (!v) console.log('::warning::No release has all the Linux files: the page says they are not ready'); }
  else { v = now && existsSync(now) ? offered(readFileSync(now, 'utf8')) : ''; console.log(`::warning::The releases could not be read: Linux stays at ${v || 'not ready'}, as the site has it now`); }
  /* (both are read before either is written: one that is missing leaves the other as it was) */
  const pages = ['get.html', 'index.html'].map(f => join(dir, f)).map(at => [at, fill(readFileSync(at, 'utf8'), v)]);
  for (const [at, html] of pages) writeFileSync(at, html);
  if (v) console.log(`Linux points at ${v}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
