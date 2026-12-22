// Web Studio: the files a page uses from beside it (its style sheets, pictures, fonts). PDFBrick reads only files the
// person chooses, so they are added by choosing them; then the editing view shows the page as it looks. They are put
// into the editing view only: the page keeps pointing at its files, and nothing about them is saved into it.
import type { Original } from './source';
import { read } from './charset';

/** A path the page gives that is a file beside it (not a web address, not inside the page). */
export const local = (url: string) => !!url.trim() && !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url.trim());
/** A local path made plain: no ./, no query or anchor, forward slashes, lower case for matching. */
export const plain = (url: string) => decode(url.trim().replace(/[?#].*$/, '')).replace(/\\/g, '/').replace(/^(\.\/)+/, '').toLowerCase();
/** %20 read as a space; a lone % ("50%off.png", a folder "100% done") kept as it is. */
/* (a / written as %2F is part of a name, not a folder) */
function decode(s: string) { try { return decodeURIComponent(s.replace(/%2f/gi, '%252F')); } catch { return s; } }
const base = (p: string) => p.split('/').pop() ?? p;
/** A path relative to another file's folder ("../img/a.png" from "css/site.css" is "img/a.png"). */
export function join(from: string, rel: string): string {
  if (!local(rel)) return rel;
  /* (one that starts with / is from the website's own top) */
  const parts = rel.trim().startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const seg of plain(rel).split('/')) { if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg); }
  return parts.join('/');
}

/* comments and plain strings are passed over; an @import (quoted or url(), with its media and its ;), or a url(), quoted or
   not (a quoted one may have brackets in its name) */
const DQ = String.raw`"((?:\\[\s\S]|[^"\\])*)"`, SQ = String.raw`'((?:\\[\s\S]|[^'\\])*)'`;
const CSS_TOKEN = new RegExp(String.raw`\/\*[\s\S]*?\*\/|@import\s+(?:url\(\s*)?(?:${DQ}|${SQ}|([^'")\s;]+))\s*\)?([^;]*)(?:;|$)|url\(\s*(?:${DQ}|${SQ}|([^'")(]+))\s*\)|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'`, 'gi');
const cssText = (s: string) => s.replace(/\\(?:([0-9a-f]{1,6})\s?|([\s\S]))/gi, (_m, h, c) => (h ? String.fromCodePoint(Math.min(0x10ffff, parseInt(h, 16)) || 0xfffd) : c));
/** Every address in some CSS, in order: `f` gives what stands in its place (null: left as it is). `put` writes another
 *  address in the same words. */
export function cssAddresses(css: string, f: (a: { url: string; /** what an @import is for (its media) */ imported?: string; put: (url: string) => string }) => string | null): string {
  return css.replace(CSS_TOKEN, (all: string, i1, i2, i3, media, u1, u2, u3) => {
    const imp = i1 ?? i2 ?? i3, raw: string | undefined = imp ?? u1 ?? u2 ?? u3; if (raw === undefined) return all;
    const url = cssText(raw).trim(); if (!url) return all;
    const at = all.indexOf(raw, /^(?:@import\s+)?(?:url\(\s*)?["']?/i.exec(all)![0].length);
    return f({ url, ...(imp !== undefined ? { imported: String(media ?? '') } : {}), put: v => all.slice(0, at) + v + all.slice(at + raw.length) }) ?? all;
  });
}
/** A list of pictures for an image (srcset), by HTML's own rule: an address runs to the next space, a comma at its end
 *  ends it, and the comma after a size starts the next one, with a space after it or not. */
export function splitSrcset(v: string): { url: string; size: string }[] {
  const out: { url: string; size: string }[] = []; let i = 0;
  while (i < v.length) {
    while (i < v.length && /[\s,]/.test(v[i])) i++;
    let j = i; while (j < v.length && !/\s/.test(v[j])) j++;
    if (j === i) break;
    const word = v.slice(i, j), url = word.replace(/,+$/, ''); i = j;
    let size = '';
    if (url === word) { let depth = 0; for (; i < v.length && (depth || v[i] !== ','); i++) { if (v[i] === '(') depth++; else if (v[i] === ')') depth--; size += v[i]; } }
    if (url) out.push({ url, size: size.trim() });
  }
  return out;
}
export const joinSrcset = (l: { url: string; size: string }[]) => l.map(x => (x.size ? `${x.url} ${x.size}` : x.url)).join(', ');

/** The local files a piece of CSS points to (pictures, fonts, other style sheets), relative to `from`. */
function cssNeeds(css: string, from = ''): string[] {
  const out: string[] = [];
  cssAddresses(css, ({ url }) => { if (local(url)) out.push(join(from, url)); return null; });
  return out;
}

/** The local files the page uses: its linked style sheets, pictures (src, srcset, poster), and what its CSS points to. */
export function needs(o: Original): { sheets: string[]; files: string[] } {
  const sheets: string[] = [], files: string[] = [];
  const add = (list: string[], u: string) => { const p = plain(u); if (local(u) && p && !list.includes(p)) list.push(p); };
  type N = { tagName?: string; attrs?: { name: string; value: string }[]; childNodes?: N[]; value?: string; nodeName: string };
  const walk = (n: N) => {
    const a = (k: string) => n.attrs?.find(x => x.name === k)?.value;
    if (n.tagName === 'link' && /\bstylesheet\b/i.test(a('rel') ?? '') && a('href')) add(sheets, a('href')!);
    for (const k of ['src', 'poster']) if (a(k) && n.tagName !== 'script' && n.tagName !== 'iframe') add(files, a(k)!);
    const set = a('srcset'); if (set) for (const x of splitSrcset(set)) add(files, x.url);
    const st = a('style'); if (st) for (const u of cssNeeds(st)) add(files, u);
    if (n.tagName === 'style') for (const u of cssNeeds((n.childNodes ?? []).map(c => c.value ?? '').join(''))) add(files, u);
    for (const c of n.childNodes ?? []) walk(c);
  };
  walk({ nodeName: '#document', childNodes: [(o.body as unknown as N)] });
  /* (the head too: style sheets are linked there) */
  const html = (o.body as unknown as { parentNode?: N }).parentNode;
  if (html) for (const c of html.childNodes ?? []) if (c.tagName === 'head') walk(c);
  return { sheets, files };
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', css: 'text/css' };
export const mimeOf = (name: string) => MIME[(name.split('.').pop() ?? '').toLowerCase()] ?? 'application/octet-stream';

/** The files added, found by the path the page uses: the whole path when it was chosen with one, else the name. */
export class Assets {
  private by = new Map<string, { name: string; path: string; bytes: Uint8Array }[]>();
  private urls = new Map<string, string>();
  /** `whole`: every file has its whole path (a site's folder), so a picture is found only where the page says it is. */
  constructor(private whole = false) {}
  /** A file added again (changed since) takes the place of the one before. */
  add(f: { name: string; path?: string; bytes: Uint8Array }) {
    const k = base(plain(f.name)), path = plain(f.path ?? f.name), list = (this.by.get(k) ?? []).filter(x => x.path !== path);
    list.push({ name: f.name, path, bytes: f.bytes }); this.by.set(k, list); this.urls.delete(path);
  }
  get size() { return [...this.by.values()].reduce((n, l) => n + l.length, 0); }
  get bytes() { return [...this.by.values()].reduce((n, l) => n + l.reduce((m, x) => m + x.bytes.length, 0), 0); }
  /** The file for a path: one whose own path ends the same way; else the only one of that name (two of the same name
   *  chosen without their folders cannot be told apart, so neither is guessed). */
  find(p: string) {
    const want = plain(p), list = this.by.get(base(want)); if (!list?.length) return null;
    const exact = list.find(x => x.path === want.replace(/^\/+/, '')); if (exact || this.whole) return exact ?? null;
    return list.find(x => x.path.endsWith(`/${want}`) || want.endsWith(`/${x.path}`)) ?? (list.length === 1 ? list[0] : null);
  }
  /** The file as an address the editing view may load (data: only). */
  url(p: string): string | null {
    const f = this.find(p); if (!f) return null;
    let u = this.urls.get(f.path);
    if (!u) { let s = ''; for (let i = 0; i < f.bytes.length; i += 0x8000) s += String.fromCharCode(...f.bytes.subarray(i, i + 0x8000)); u = `data:${mimeOf(f.name)};base64,${btoa(s)}`; this.urls.set(f.path, u); }
    return u;
  }
  text(p: string): string | null { const f = this.find(p); return f ? read(f.bytes).text : null; }
}

/** The local files a style sheet needs, and those of the sheets it imports (as far as they were added). */
export function sheetNeeds(p: string, a: Assets, depth = 0): string[] {
  const text = a.text(p); if (text === null || depth > 3) return [];
  return cssNeeds(text, p).flatMap(q => /\.css$/i.test(q) ? [q, ...sheetNeeds(q, a, depth + 1)] : [q]);
}

/** A sheet's text inside what its @import asked for: a layer, then supports(…), then the screens it is for. */
function imported(css: string, on: string): string {
  let rest = on.trim(), open = '', close = '';
  const wrap = (s: string) => { open += `${s}{`; close += '}'; };
  const layer = /^layer(?:\(\s*([^)]*?)\s*\))?(?=\s|$)/i.exec(rest);
  if (layer) { wrap(`@layer ${layer[1] ?? ''}`.trim()); rest = rest.slice(layer[0].length).trim(); }
  if (/^supports\(/i.test(rest)) {
    let i = 8, depth = 0; do { if (rest[i] === '(') depth++; else if (rest[i] === ')') depth--; i++; } while (depth && i < rest.length);
    wrap(`@supports ${rest.slice(8, i)}`); rest = rest.slice(i).trim();
  }
  if (rest) wrap(`@media ${rest}`);
  return `${open}${css}${close}`;
}

/** The part of a drawing an address asks for (icons.svg#cart), which goes with the drawing when it is put in. */
export const viewOf = (url: string) => /\.svg(?:\?[^#]*)?(#[^\s"'()<>]+)$/i.exec(url.trim())?.[1] ?? '';

/** CSS with each local file it points to put in from the files added (relative to `from`); others left as they are.
 *  An imported sheet is put in where it is imported (inside its layer, @supports or @media when it is imported with one). */
export function withFiles(css: string, from: string, a: Assets, depth = 0): string {
  return cssAddresses(css, ({ url, imported: on }) => {
    if (!local(url)) return null;
    const p = join(from, url);
    if (on !== undefined) { const inner = depth < 3 ? a.text(p) : null; return inner === null ? null : imported(withFiles(inner, p, a, depth + 1), on); }
    const d = a.url(p); return d ? `url("${d}${viewOf(url)}")` : null;
  });
}
