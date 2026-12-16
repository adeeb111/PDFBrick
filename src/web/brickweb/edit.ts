// A website kept as one file, in Web Studio: a page and what it uses are taken out of the file when the page is shown and
// let go when it is left, only what was changed stays in memory, and Save writes a new version into the file.
import { elements, attr, Finder, SHOWS, srcset, cssUrls, decode, asUtf8, type Files } from './page';
import { isPage, writeArchive, type Archive, type Now } from './archive';
import { make, hold, type Held } from './place';
import { Archive as A } from './archive';
import { typeOf } from './types';
export { typeOf };
import { titleOf, textOf, type Site } from '../site';

declare const __APP_VERSION__: string;
export const generator = () => `PDFBrick ${typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : ''}`.trim();
export interface Web { a: Archive; held: Held; gone: Set<string>; /** the page it opens with, when that is another now */ start?: string; /** what could not be captured, when that changed */ missing?: import('./archive').Missing[]; /** told when a new version was saved */ saved?: (a: Archive, held: Held) => void }


export const filesOf = (a: Archive): Files => ({ paths: () => a.index.files.keys(), info: p => a.index.files.get(p), read: p => a.read(a.index.files.get(p)!), film: (p, type) => a.film(a.index.files.get(p)!, type) });
/** The website as it is now: what is in the file, with what was changed here in its place. */
export function nowOf(s: Site): Map<string, Now> {
  const out = new Map<string, Now>(); if (s.web) for (const [p, f] of s.web.a.index.files) if (!s.web.gone.has(p)) out.set(p, f);
  for (const [p, b] of s.files) {
    if (s.web && !s.changed.has(p)) continue;
    const was = s.web?.a.index.files.get(p), type = was?.type ?? typeOf(p);
    out.set(p, { bytes: b, type, ...(isPage(p) ? { title: titleOf(decode(b), p) } : {}), ...(was?.url ? { url: was.url } : {}) });
  }
  return out;
}
/** Takes a page and the files it shows out of the file, up to 60 MB; what an earlier page used and nobody changed goes. */
export async function ensure(s: Site, rel: string): Promise<void> {
  const w = s.web; if (!w) return;
  for (const p of [...s.files.keys()]) if (!s.changed.has(p)) s.files.delete(p);
  const f = new Finder({ paths: () => [...new Set([...w.a.index.files.keys(), ...s.files.keys()])].filter(p => !w.gone.has(p)), info: p => w.a.index.files.get(p), read: p => w.a.read(w.a.index.files.get(p)!) });
  let room = 60_000_000;
  const take = async (p: string | null): Promise<Uint8Array | null> => {
    if (!p) return null; const had = s.files.get(p); if (had) return had;
    const i = w.a.index.files.get(p); if (!i || i.size > room) return null;
    try { const b = await w.a.read(i); room -= b.length; s.files.set(p, b); return b; } catch { return null; }
  };
  const page = s.files.get(rel) ?? await (async () => {
    const raw = await w.a.read(w.a.index.files.get(rel)!), now = asUtf8(raw, true), b = now === decode(raw) ? raw : new TextEncoder().encode(now);
    s.files.set(rel, b); return b;
  })();
  const sheet = async (text: string, from: string, deep = 0): Promise<void> => { for (const u of cssUrls(text)) { const p = f.find(from, u), b = await take(p); if (p && b && /\.css$/i.test(p) && deep < 4) await sheet(decode(b), p, deep + 1); } };
  const all = elements(decode(page));
  for (const e of all) if (e.tagName === 'link' && /stylesheet/i.test(attr(e, 'rel') ?? '')) { const p = f.find(rel, attr(e, 'href') ?? ''), b = await take(p); if (p && b) await sheet(decode(b), p); }
  for (const e of all) {
    for (const [tag, k] of SHOWS) if (e.tagName === tag && !/^(video|audio)$/.test(tag) || e.tagName === tag && k === 'poster') { const u = attr(e, k); if (u) await take(f.find(rel, u)); }
    for (const u of srcset(attr(e, 'srcset') ?? '')) await take(f.find(rel, u));
    const st = attr(e, 'style'); if (st) await sheet(st, rel);
    if (e.tagName === 'style') await sheet(e.childNodes.map(c => ('value' in c ? c.value : '')).join(''), rel);
  }
}
/** Saves the website as one file: a new version over the file it was opened from, or (`as`, or a website that was never
 *  one file) a new file. False when the person cancelled. */
export async function saveWeb(s: Site, as = false, note = ''): Promise<boolean> {
  const w = s.web, files = nowOf(s), pages = [...files.keys()].filter(p => isPage(p));
  const start = w?.start && files.has(w.start) ? w.start : w && files.has(w.a.manifest.start) ? w.a.manifest.start : files.has('index.html') ? 'index.html' : pages[0];
  const sent = new Map([...s.changed].map(p => [p, s.files.get(p)]));
  const held = await make(w?.held ?? null, out => writeArchive(out, { name: s.name, start, files, missing: w?.missing, note, generator: generator(), was: w?.a }), w && !as && w.held.path ? { over: true } : { name: `${s.name.replace(/[\\/:*?"<>|]+/g, '-') || 'website'}.brickweb` });
  if (!held) return false;
  if (!w) { s.changed.clear(); return true; }
  w.held = held; w.a = await A.open(held.src); w.gone.clear(); delete w.start;
  /* (what was changed again while it was written is still to be saved) */
  for (const [p, b] of sent) if (s.files.get(p) === b) s.changed.delete(p);
  w.saved?.(w.a, held);
  return true;
}
/** A copy of a page under a new name, beside it, so every address in it still holds. */
export function copyPage(s: Site, from: string, name: string, title: string): string {
  const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '', html = textOf(s, from) ?? '';
  const t = title.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
  s.files.set(dir + name, new TextEncoder().encode(/<title[^>]*>[\s\S]*?<\/title>/i.test(html) ? html.replace(/(<title[^>]*>)[\s\S]*?(<\/title>)/i, (_m, a, z) => `${a}${t}${z}`) : html));
  s.changed.add(dir + name); return dir + name;
}
export { hold };
