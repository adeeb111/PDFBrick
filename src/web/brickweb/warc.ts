// Web archives made by other programs (.warc, .warc.gz, .wacz), turned into a website in one file: each page as it was
// answered, its addresses made to lead to the files beside it. What the archive does not hold is listed, not fetched.
import { Gunzip, Inflate, Unzlib } from 'fflate';
import { decode, elements, attr } from './page';
import { cssRefs, pageRefs, relative } from './refs';
import { isPage, pathOk, type Missing, type Now } from './archive';
import { fromBytes, readDirectory, readEntry } from './zip';

export interface Got { url: string; status: number; type: string; body: Uint8Array; at: string; to?: string }
const latin = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
const find = (b: Uint8Array, from: number, most = 262_144) => { const end = Math.min(b.length - 3, from + most); for (let i = from; i < end; i++) if (b[i] === 13 && b[i + 1] === 10 && b[i + 2] === 13 && b[i + 3] === 10) return i; return -1; };
const headers = (s: string) => { const m = new Map<string, string>(); for (const l of s.split('\r\n').slice(1)) { const k = l.indexOf(':'); if (k > 0) m.set(l.slice(0, k).trim().toLowerCase(), l.slice(k + 1).trim()); } return m; };
/** The most an archive may unpack to here. */
export const MOST = 400_000_000;
const join = (p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
/** What is left of all that one archive may unpack to: every layer of it counts, not only each part on its own (PB-S05). */
export interface Room { left: number }
const room = (): Room => ({ left: 2 * MOST });
/* fed a little at a time, so what comes out is counted, and stopped, while it unpacks */
function bounded(b: Uint8Array, r: Room, start: (take: (d: Uint8Array) => void) => { push(d: Uint8Array, last: boolean): void }): Uint8Array {
  const out: Uint8Array[] = [], most = Math.min(MOST, r.left); let n = 0;
  const g = start(d => { n += d.length; if (n > most) throw new Error('too-large'); if (d.length) out.push(d); });
  for (let i = 0; i < b.length; i += 65536) g.push(b.subarray(i, i + 65536), i + 65536 >= b.length);
  r.left -= n; return join(out);
}
/** Unpacks gzip, one piece or (as in .warc.gz) a piece for each record. */
export const gunzip = (b: Uint8Array, r: Room = room()): Uint8Array => bounded(b, r, take => new Gunzip(take));
/** The memory zstd asks for before the first byte is out (its window, or all of it when it says its size). */
function zstdAsks(b: Uint8Array): number {
  const d = b[4], whole = !!(d & 32), v = new DataView(b.buffer, b.byteOffset, b.byteLength), at = 5 + (whole ? 0 : 1) + [0, 1, 2, 4][d & 3];
  if (!whole) { const base = 2 ** (10 + (b[5] >> 3)); return base + (base / 8) * (b[5] & 7); }
  const k = d >> 6; return k === 0 ? b[at] : k === 1 ? v.getUint16(at, true) + 256 : k === 2 ? v.getUint32(at, true) : v.getUint32(at, true) + v.getUint32(at + 4, true) * 2 ** 32;
}
function unchunk(b: Uint8Array): Uint8Array { const out: Uint8Array[] = []; let i = 0; while (i < b.length) { let e = i; while (e < b.length && b[e] !== 13) e++; const n = parseInt(latin(b.subarray(i, e)), 16); if (!Number.isFinite(n) || n < 0) return i ? join(out) : b; if (!n) break; out.push(b.subarray(e + 2, e + 2 + n)); i = e + 4 + n; } return join(out); }
const tooLarge = (e: unknown) => (e as Error)?.message === 'too-large';
async function unpack(b: Uint8Array, how: string, r: Room): Promise<Uint8Array | null> {
  try {
    if (/^(x-)?gzip$/.test(how)) return b[0] === 0x1f && b[1] === 0x8b ? gunzip(b, r) : b;
    if (how === 'deflate') { try { return bounded(b, r, take => new Unzlib(take)); } catch (e) { if (tooLarge(e)) throw e; return bounded(b, r, take => new Inflate(take)); } }
    if (how === 'zstd') { if (b[0] !== 0x28) return b; if (zstdAsks(b) > Math.min(MOST, r.left)) throw new Error('too-large'); const { Decompress } = await import('fzstd'); return bounded(b, r, take => new Decompress(take)); }
  } catch (e) { if (tooLarge(e)) throw e; return null; }
  /* (Brotli cannot be unpacked here; archives usually keep such answers unpacked already) */
  if (how === 'br') { const s = latin(b.subarray(0, 512)); return /^[\x09\x0a\x0d\x20-\x7e]+$/.test(s) ? b : null; }
  return b;
}
/** The answers kept in a WARC file. */
export async function readWarc(b: Uint8Array, take: (g: Got) => void, lost: (url: string, why: string) => void, r: Room = room()): Promise<void> {
  if (b[0] === 0x1f && b[1] === 0x8b) b = gunzip(b, r);
  if (latin(b.subarray(0, 5)) !== 'WARC/') throw new Error('not-warc');
  let i = 0; const bodies = new Map<string, Got>(); let n = 0;
  while (i < b.length) {
    while (b[i] === 13 || b[i] === 10) i++; if (i >= b.length) break;
    const e = find(b, i); if (e < 0 || latin(b.subarray(i, i + 5)) !== 'WARC/') break;
    const h = headers(new TextDecoder().decode(b.subarray(i, e))), len = Number(h.get('content-length')), from = e + 4; if (!Number.isSafeInteger(len) || len < 0 || from + len > b.length) break; i = from + len;
    if (++n % 200 === 0) await new Promise(r => setTimeout(r));
    const kind = h.get('warc-type'), url = (h.get('warc-target-uri') ?? '').replace(/^<|>$/g, ''), at = h.get('warc-date') ?? ''; if (!/^https?:/i.test(url)) continue;
    if (kind === 'resource') { take({ url, status: 200, type: (h.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), body: b.slice(from, i), at }); continue; }
    if (kind === 'revisit') { const was = bodies.get(h.get('warc-payload-digest') ?? '\n') ?? bodies.get(h.get('warc-refers-to-target-uri') ?? '\n'); if (was) take({ ...was, url, at }); continue; }
    if (kind !== 'response') continue;
    const he = find(b, from); if (he < 0 || he > i) continue; const top = latin(b.subarray(from, he)), w = headers(top), status = Number(/^HTTP\/\S+\s+(\d+)/.exec(top)?.[1] ?? 0);
    let body: Uint8Array | null = b.subarray(he + 4, i); if (/chunked/i.test(w.get('transfer-encoding') ?? '')) body = unchunk(body);
    for (const x of (w.get('content-encoding') ?? '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean).reverse()) if (body) body = await unpack(body, x, r);
    if (!body) { lost(url, 'packed in a way that cannot be read here'); continue; }
    const g: Got = { url, status, type: (w.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), body: body.slice(), at, ...(status >= 300 && status < 400 && w.get('location') ? { to: w.get('location') } : {}) };
    /* a page that names its encoding only in its answer says so itself from now on */
    const cs = /charset\s*=\s*"?([\w-]+)/i.exec(w.get('content-type') ?? '')?.[1]; if (cs && !/^utf-?8$/i.test(cs) && /^text\/(html|css)/.test(g.type)) try { g.body = new TextEncoder().encode(new TextDecoder(cs).decode(g.body).replace(/(<meta\b[^>]*charset\s*=\s*["']?)[\w-]+/i, '$1utf-8')); } catch { /* an encoding nobody knows: as it is */ }
    bodies.set(h.get('warc-payload-digest') ?? url, g); bodies.set(url, g); take(g);
  }
}

const EXT: Record<string, string> = { 'text/html': 'html', 'application/xhtml+xml': 'xhtml', 'text/css': 'css', 'text/javascript': 'js', 'application/javascript': 'js', 'application/x-javascript': 'js', 'application/json': 'json', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'font/woff2': 'woff2', 'font/woff': 'woff', 'application/font-woff2': 'woff2', 'application/pdf': 'pdf', 'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/mpeg': 'mp3', 'text/plain': 'txt', 'application/xml': 'xml', 'text/xml': 'xml' };
const short = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); };
/** A path inside the website for an address, that every system can hold (the rules in docs/brickweb-1.md). `home`: the
 *  website's own host, whose files are at the top; another host's are in a folder of its own. */
export function pathFor(url: string, type: string, home: string, has: (p: string) => boolean): string {
  const u = new URL(url), host = u.host.toLowerCase().replace(/^www\./, ''); let p = u.pathname; try { p = decodeURIComponent(p); } catch { /* as written */ }
  const clean = (s: string) => s.normalize('NFC').replace(/[\\:*?"<>|\u0000-\u001f\u007f]/g, '-').replace(/^\.+/, '').replace(/[ .]+$/, '').slice(0, 80);
  const parts = p.split('/').map(clean).filter(Boolean), page = /^(text\/html|application\/xhtml)/.test(type), want = EXT[type];
  let name = p.endsWith('/') || !parts.length ? 'index.html' : parts.pop()!; const dot = /\.(\w{1,8})$/.exec(name)?.[1].toLowerCase();
  if (page && !/^x?html?$/.test(dot ?? '')) name += '.html'; else if (!page && want && !dot) name += `.${want}`;
  if (u.search) name = name.replace(/(\.\w+)?$/, (x: string) => `-${short(u.search)}${x}`);
  const dirs = parts.slice(0, 12), top = host === home ? [] : ['other-sites', clean(host.replace(/:/g, '-'))];
  let out = [...top, ...dirs, name].join('/'); if (!pathOk(out)) out = [...top, ...dirs.map(d => `${d}-`), `x-${name}`].join('/'); if (!pathOk(out)) out = `files/${short(url)}.${page ? 'html' : want ?? 'bin'}`;
  const base = out; for (let n = 2; has(out.toLowerCase()); n++) out = base.replace(/(\.\w+)?$/, (x: string) => `-${n}${x}`); return out;
}
const bare = (u: string) => u.replace(/#.*$/, '');
export interface Made { name: string; start: string; files: Map<string, Now>; missing: Missing[]; source: { url: string; captured?: string; scope: string; quality: string } }
/** Answers made into a website: files at their paths, addresses leading to them, and what is missing listed. */
export async function toSite(got: Got[], first: string | undefined, lost: Missing[] = [], step: (part: number) => boolean | void = () => {}): Promise<Made | null> {
  const last = new Map<string, Got>(), moved = new Map<string, string>(), failed = new Map<string, number>();
  for (const g of got) { const u = bare(g.url); if (g.to) { try { moved.set(u, bare(new URL(g.to, g.url).href)); } catch { /* leads nowhere */ } } else if (g.status >= 200 && g.status < 300 && g.status !== 204) last.set(u, g); else if (g.status >= 400) failed.set(u, g.status); }
  const real = (u: string) => { let x = bare(u); for (let i = 0; i < 10 && !last.has(x) && moved.has(x); i++) x = moved.get(x)!; if (last.has(x)) return x; for (const y of [x.endsWith('/') ? x.slice(0, -1) : `${x}/`, x.replace(/^http:/, 'https:'), x.replace(/^https:/, 'http:')]) if (last.has(y)) return y; return null; };
  const html = [...last.values()].filter(g => /^(text\/html|application\/xhtml)/.test(g.type)); if (!html.length) return null;
  const start = first && real(first) || html[0].url, home = new URL(start).host.toLowerCase().replace(/^www\./, ''), paths = new Map<string, string>(), used = new Set<string>(), dirs = new Set<string>();
  /* (no file may have the name of a folder) */
  for (const u of [bare(start), ...last.keys()]) { if (paths.has(u)) continue; const g = last.get(u)!; let p = pathFor(u, g.type, home, x => used.has(x)); while (used.has(p.toLowerCase()) || dirs.has(p.toLowerCase()) || [...taken(p.toLowerCase())].some(y => used.has(y))) p = p.replace(/\//g, '-/').replace(/(\.\w+)?$/, (x: string) => `-p${x}`); used.add(p.toLowerCase()); for (const d of taken(p.toLowerCase())) dirs.add(d); paths.set(u, p); }
  const files = new Map<string, Now>(), missing = new Map<string, Missing>(lost.map(m => [m.url, m])); let i = 0;
  for (const [u, p] of paths) {
    if (step(i++ / paths.size) === false) return null; if (i % 20 === 0) await new Promise(r => setTimeout(r));
    const g = last.get(u)!, page = isPage(p, { type: g.type }), sheet = /^text\/css/.test(g.type) || /\.css$/i.test(p); let bytes = g.body, title: string | undefined;
    if (page || sheet) {
      const text = decode(bytes), all = page ? elements(text) : [], base = all.find(e => e.tagName === 'base'), from = base && attr(base, 'href') ? new URL(attr(base, 'href')!, u).href : u;
      const links = new Set(all.filter(e => /^(a|area|form)$/.test(e.tagName)).flatMap(e => [attr(e, 'href') ?? '', attr(e, 'action') ?? '']));
      const to = (x: string) => { const v = x.trim(); if (!v || /^(#|data:|blob:|javascript:|mailto:|tel:|about:)/i.test(v)) return null; let full: string; try { full = new URL(v, from).href; } catch { return null; } const r = real(full), hash = /#.*$/.exec(full)?.[0] ?? ''; if (r) return r === u && hash ? hash : relative(p, paths.get(r)!) + hash; if (/^https?:/.test(full) && !links.has(x) && !missing.has(bare(full))) missing.set(bare(full), { url: bare(full), from: p, reason: failed.has(bare(full)) ? `HTTP ${failed.get(bare(full))}` : 'not in the archive' }); return full; };
      let now = page ? pageRefs(text, to) : cssRefs(text, to); if (base) now = now.replace(/<base\b[^>]*>/i, '');
      if (now !== text) bytes = new TextEncoder().encode(now.replace(/(<meta\b[^>]*charset\s*=\s*["']?)[\w-]+/i, '$1utf-8'));
      title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text)?.[1].replace(/\s+/g, ' ').trim().slice(0, 300);
    }
    files.set(p, { bytes, type: g.type || 'application/octet-stream', url: g.url, ...(title ? { title } : {}) });
  }
  return { name: new URL(start).host.replace(/^www\./, ''), start: paths.get(bare(start))!, files, missing: [...missing.values()].slice(0, 100_000), source: { url: start, captured: last.get(bare(start))?.at || undefined, scope: 'archive', quality: 'original' } };
}
function* taken(p: string) { for (let i = p.indexOf('/'); i > 0; i = p.indexOf('/', i + 1)) yield p.slice(0, i); }

/** A .wacz, .warc or .warc.gz file as a website. Null when it has no page in it. */
export async function openWebArchive(b: Uint8Array, step: (part: number) => boolean | void = () => {}): Promise<Made | null> {
  const got: Got[] = [], lost: Missing[] = [], r = room(); let first: string | undefined, total = 0;
  const take = (g: Got) => { total += g.body.length; if (total > MOST) throw new Error('too-large'); got.push(g); }, gone = (url: string, reason: string) => { lost.push({ url, reason }); };
  if (b[0] === 0x50 && b[1] === 0x4b) {
    const src = fromBytes(b), parts = await readDirectory(src), warcs = [...parts.keys()].filter(n => /^archive\/.*\.warc(\.gz)?$/i.test(n)); if (!warcs.length) return null;
    const pages = parts.get('pages/pages.jsonl'); if (pages && pages.size <= MOST / 8) for (const l of new TextDecoder().decode(await readEntry(src, pages)).split('\n').slice(0, 1000)) { try { const u = JSON.parse(l).url; if (typeof u === 'string') { first = u; break; } } catch { /* not a line of it */ } }
    for (const [i, n] of warcs.entries()) { if (step(0.5 * i / warcs.length) === false) return null; const e = parts.get(n)!; if (e.size > MOST || e.size > r.left) throw new Error('too-large'); r.left -= e.size; await readWarc(await readEntry(src, e), take, gone, r); }
  } else await readWarc(b, take, gone, r);
  return toSite(got, first, lost, p => step(0.5 + 0.5 * p));
}
