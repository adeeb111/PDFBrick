// A page of a website kept as one file, made whole to be looked at: its style sheets, pictures, films and fonts put in
// from the file. Nothing in it can run, and nothing it asks for can leave this computer: its scripts and whatever would
// move it on are taken out, its frame runs nothing, and its own rules let it load only what was put in here.
import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { local, join, withFiles, Assets, mimeOf, cssAddresses, joinSrcset, splitSrcset, viewOf } from '../assets';
import { readText } from '../../formats/registry';
import type { FileInfo } from './archive';

export type El = DefaultTreeAdapterMap['element'];
export const XHTML = 'http://www.w3.org/1999/xhtml';
/** Every element of a page, with its place in the source. Read as a frame that runs no scripts reads it: what stands in
 *  <noscript> is part of the page. */
export function elements(html: string): El[] {
  const out: El[] = [], todo: DefaultTreeAdapterMap['node'][] = [parse(html, { sourceCodeLocationInfo: true, scriptingEnabled: false })];
  /* (a list, not calls: a page can nest deeper than calls go) */
  while (todo.length) { const n = todo.pop()!; if ('tagName' in n) out.push(n); if ('childNodes' in n) for (let i = n.childNodes.length - 1; i >= 0; i--) todo.push(n.childNodes[i]); if ('content' in n) todo.push(n.content); }
  return out;
}
/** Where an element stands in the source, to take it out whole. A script or frame that is never closed holds all the rest. */
export const spanOf = (e: El, html: string): [number, number] | null => {
  const l = e.sourceCodeLocation; if (!l) return null;
  return [l.startOffset, l.startTag && !l.endTag && /^(script|iframe)$/.test(e.tagName) ? html.length : l.endOffset];
};
export const attr = (e: El, k: string) => e.attrs.find(a => a.name === k)?.value;
export const words = (e: El): string => e.childNodes.map(n => ('value' in n ? n.value : 'tagName' in n ? words(n) : '')).join('');
export const decode = (b: Uint8Array) => readText(b).text.replace(/^﻿/, '');

/** The text of a page or style sheet that says it is UTF-8, as it will be once saved (an older encoding is named in it). */
export function asUtf8(b: Uint8Array, page: boolean): string {
  const { text: raw, enc } = readText(b), text = raw.replace(/^﻿/, ''); if (!enc || enc === 'utf-8') return text;
  if (!page) return text.replace(/^@charset\s+["'][^"']*["'];?/i, '@charset "utf-8";');
  const says = /(<meta\b[^>]*charset\s*=\s*["']?)[\w-]+/i;
  return says.test(text) ? text.replace(says, '$1utf-8') : text.replace(/<head\b[^>]*>/i, m => `${m}<meta charset="utf-8">`);
}
export const isSheet = (p: string, f?: { type: string }) => /\.css$/i.test(p) || /^text\/css/.test(f?.type ?? '');
/** The website's files by the path a page gives: exactly, else whatever its letters' case (as Windows hosts do). */
export interface Files { paths(): Iterable<string>; info(p: string): FileInfo | { size: number; type: string } | undefined; read(p: string): Promise<Uint8Array>; /** a film too large for `read` (archive.ts) */ film?(p: string, type: string): Promise<Blob> }
export class Finder {
  private by = new Map<string, string>();
  constructor(readonly files: Files) { for (const p of files.paths()) this.by.set(p.toLowerCase(), p); }
  /** The file an address on page `from` leads to; null for one outside the website or not in it. */
  find(from: string, url: string): string | null {
    const u = url.trim(); if (!local(u)) return null;
    const at = join(u.startsWith('/') ? '' : from.toLowerCase(), u);
    return this.by.get(at) ?? null;
  }
  /** Where a link goes: a page or file of the website, a place on this page, outside, or nowhere. */
  follow(from: string, href: string): { to: string; hash: string } | { out: string } | { missing: string } {
    const h = href.trim(), m = /^([^?#]*)(?:\?[^#]*)?(?:#([\s\S]*))?$/.exec(h)!;
    let hash = m[2] ?? ''; try { hash = decodeURIComponent(hash); } catch { /* as written */ }
    if (h.startsWith('#') || !h) return { to: from, hash };
    if (!local(h)) return { out: h };
    if (!m[1]) return { to: from, hash };
    const at = join(m[1].startsWith('/') ? '' : from.toLowerCase(), m[1]);
    /* (a folder's address shows its first page; a page is often linked without its ending) */
    const to = this.by.get(at) ?? this.by.get(`${at ? `${at}/` : ''}index.html`) ?? this.by.get(`${at ? `${at}/` : ''}index.htm`) ?? this.by.get(`${at}.html`);
    return to ? { to, hash } : { missing: m[1] };
  }
}
export const srcset = (v: string) => splitSrcset(v).map(x => x.url);
export const cssUrls = (css: string) => { const out: string[] = []; cssAddresses(css, ({ url }) => { if (!url.startsWith('#')) out.push(url); return null; }); return out; };
/** Attributes that show a file in the page. */
export const SHOWS: [tag: string, key: string][] = [['img', 'src'], ['source', 'src'], ['video', 'src'], ['video', 'poster'], ['audio', 'src'], ['input', 'src'], ['track', 'src']];

const CSP = "default-src 'none'; img-src blob: data:; media-src blob: data:; style-src 'unsafe-inline'; font-src data:; form-action 'none'; base-uri 'none'; frame-src 'none'";
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** The most one page may put into memory, and one file of it. */
const PAGE = 200 << 20, FILE = 64 << 20;
/** The largest film or recording played in a page: it is read whole before it plays, but never into memory. */
const FILM = 2 ** 30;

export interface Whole { html: string; /** files it uses that could not be shown, with why */ left: string[]; free(): void }
/** `marks`: each element carries its number in the page's source, to be found again when it is clicked. */
export async function wholePage(f: Finder, rel: string, marks = false): Promise<Whole> {
  const html = decode(await f.files.read(rel)), els = elements(html), edits: [number, number, string][] = [], urls: string[] = [], left: string[] = [];
  const a = new Assets(true), done = new Map<string, Promise<string | null>>();
  let room = PAGE;
  const bytesOf = async (p: string) => { const n = f.files.info(p)?.size ?? 0; if (n > FILE || n > room) { left.push(p); return null; } room -= n; try { return await f.files.read(p); } catch { left.push(p); return null; } };
  const blob = (from: string, url: string) => { const p = f.find(from, url); if (!p) return Promise.resolve(null); let u = done.get(p); if (!u) { const type = media(p, f), n = f.files.info(p)?.size ?? 0, film = marks && n > FILE && n <= FILM && /^(video|audio)\//.test(type) && f.files.film; u = (film ? film(p, type).catch(() => { left.push(p); return null; }) : bytesOf(p).then(b => b && new Blob([b as Uint8Array<ArrayBuffer>], { type }))).then(b => { if (!b) return null; const x = URL.createObjectURL(b); urls.push(x); return x; }); done.set(p, u); } return u; };
  /* a style sheet with what it uses: read first, so it can be put in at once (fonts only load from inside a page) */
  const css = async (text: string, from: string, deep = 0): Promise<void> => {
    for (const u of cssUrls(text)) { const p = f.find(from, u); if (!p || a.find(p)) continue; const b = await bytesOf(p); if (!b) continue; a.add({ name: p.split('/').pop()!, path: p, bytes: b }); if (/\.css$/i.test(p) && deep < 4) await css(decode(b), p, deep + 1); }
  };
  const set = (e: El, k: string, v: string) => { const l = e.sourceCodeLocation?.attrs?.[k]; if (l) edits.push([l.startOffset, l.endOffset, `${k}="${esc(v)}"`]); };
  for (const [i, e] of els.entries()) {
    const l = e.sourceCodeLocation; if (!l) continue;
    if (marks && l.startTag && !/^(html|head|script|style|link|meta|base|title|iframe|frame)$/.test(e.tagName) || marks && e.tagName === 'img') { const at = (l.startTag ?? l).startOffset + 1 + e.tagName.length; edits.push([at, at, ` data-wb-n="${i}"`]); }
    /* (a comment in its place: with nothing there, what stood before and after could join into a tag) */
    const gone = () => edits.push([...spanOf(e, html)!, '<!---->']), equiv = (attr(e, 'http-equiv') ?? '').trim().toLowerCase();
    /* (a frame's rules stop it, but only after the browser has called its server) */
    if (/^(script|base|iframe|frame)$/.test(e.tagName) || (e.tagName === 'meta' && equiv)) { gone(); continue; }
    if (e.tagName === 'link') {
      const kind = (attr(e, 'rel') ?? '').toLowerCase().split(/\s+/), href = attr(e, 'href');
      const p = kind.includes('stylesheet') && !kind.includes('alternate') && attr(e, 'disabled') === undefined && href ? f.find(rel, href) : null, b = p ? await bytesOf(p) : null;
      /* (every other link goes too: one that only looks an address up early would tell somebody) */
      if (!p || !b) { gone(); continue; }
      const text = decode(b), media = attr(e, 'media'); await css(text, p);
      edits.push([l.startOffset, l.endOffset, `<style${media ? ` media="${esc(media)}"` : ''}>${withFiles(text, p, a).replace(/<\/style/gi, '<\\/style')}</style>`]);
      continue;
    }
    if (e.tagName === 'style' && l.startTag && l.endTag) { const text = html.slice(l.startTag.endOffset, l.endTag.startOffset); await css(text, rel); edits.push([l.startTag.endOffset, l.endTag.startOffset, withFiles(text, rel, a)]); continue; }
    for (const [tag, k] of SHOWS) { const u = e.tagName === tag ? attr(e, k) : undefined, d = u && await blob(rel, u); if (d) set(e, k, d + viewOf(u)); }
    const many = attr(e, 'srcset');
    if (many) set(e, 'srcset', joinSrcset(await Promise.all(splitSrcset(many).map(async x => { const d = await blob(rel, x.url); return d ? { ...x, url: d + viewOf(x.url) } : x; }))));
    const st = attr(e, 'style'); if (st && /url\(/i.test(st)) { await css(st, rel); set(e, 'style', withFiles(st, rel, a)); }
  }
  let out = html; let before = Infinity;
  for (const [from, to, x] of edits.sort((p, q) => q[0] - p[0] || q[1] - p[1])) { if (to > before) continue; out = out.slice(0, from) + x + out.slice(to); before = from; }
  /* the rules come before anything of the page's own, so they stand for all of it */
  const doctype = /^\s*(?:<!--[\s\S]*?-->\s*)*<!doctype[^>]*>/i.exec(out)?.[0] ?? '';
  out = `${doctype}<meta http-equiv="Content-Security-Policy" content="${esc(CSP)}"><meta http-equiv="x-dns-prefetch-control" content="off">${out.slice(doctype.length)}`;
  return { html: out, left, free: () => { for (const u of urls) URL.revokeObjectURL(u); } };
}
const MORE: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', vtt: 'text/vtt' };
const media = (p: string, f: Finder) => { const t = f.files.info(p)?.type ?? ''; return /^(image|video|audio)\/[\w.+-]+$/.test(t) ? t : MORE[(p.split('.').pop() ?? '').toLowerCase()] ?? mimeOf(p); };
