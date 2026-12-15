// The addresses in a page or style sheet, changed in its own source: nothing else in the file moves.
import { attr, elements, Finder, isSheet, type El } from './page';
import { isPage } from './archive';
import { local } from '../assets';
import type { Draft } from './draft';

export type Edit = [from: number, to: number, text: string];
/** Makes changes to a text; one inside another is left out. (What is put in at a place goes before what is replaced there.) */
export function splice(text: string, edits: Edit[]): string {
  const parts: string[] = []; let at = 0;
  for (const [from, to, x] of [...edits].sort((a, b) => a[0] - b[0] || Number(b[0] === b[1]) - Number(a[0] === a[1]) || b[1] - a[1])) { if (from < at) continue; parts.push(text.slice(at, from), x); at = to; }
  return parts.join('') + text.slice(at);
}
export const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** An attribute given another value, or added to its element. */
export function setAttr(e: El, k: string, v: string): Edit[] {
  const l = e.sourceCodeLocation, had = l?.attrs?.[k]; if (had) return [[had.startOffset, had.endOffset, `${k}="${escAttr(v)}"`]];
  const s = l && ('startTag' in l && l.startTag ? l.startTag : l); if (!s) return [];
  const at = s.startOffset + 1 + e.tagName.length; return [[at, at, ` ${k}="${escAttr(v)}"`]];
}
/** An attribute taken out with the space before it. */
export function dropAttr(html: string, e: El, k: string): Edit[] { const l = e.sourceCodeLocation?.attrs?.[k]; if (!l) return []; let a = l.startOffset; while (/\s/.test(html[a - 1])) a--; return [[a, l.endOffset, '']]; }
/** The text between an element's tags; null when it is not closed in the source. */
export function inside(e: El): [number, number] | null { const l = e.sourceCodeLocation; return l?.startTag && l.endTag ? [l.startTag.endOffset, l.endTag.startOffset] : null; }

/** The address of one file as another gives it. */
export function relative(from: string, to: string): string {
  const a = from.split('/').slice(0, -1), b = to.split('/'); let i = 0; while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  const r = [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/').replace(/[%?#\s"'()<>\\]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
  return r;
}
type Change = (url: string) => string | null;
const CSS_URL = /(@import\s+)(['"])([^'"]+)\2|(url\(\s*)(['"]?)([^'")]+)\5(\s*\))/gi;
export const cssRefs = (css: string, to: Change): string => css.replace(CSS_URL, (all, imp, q, u, open, q2, v, close) => { const now = to(imp ? u : v); return now === null ? all : imp ? `${imp}${q}${now}${q}` : `${open}${q2}${now}${q2}${close}`; });
const KEYS: Record<string, string[]> = { a: ['href', 'ping'], area: ['href'], link: ['href'], img: ['src', 'longdesc'], source: ['src'], video: ['src', 'poster'], audio: ['src'], track: ['src'], input: ['src'], script: ['src'], iframe: ['src'], frame: ['src'], embed: ['src'], object: ['data'], form: ['action'], image: ['xlink:href', 'href'], use: ['xlink:href', 'href'], body: ['background'], table: ['background'], td: ['background'], th: ['background'] };
const valueOf = (e: El, k: string) => (k.includes(':') ? e.attrs.find(a => a.prefix && `${a.prefix}:${a.name}` === k)?.value : attr(e, k));
/** Every address in a page given to `to`, and the ones it answers for written in its place. */
export function pageRefs(html: string, to: Change): string {
  const edits: Edit[] = [];
  for (const e of elements(html)) {
    for (const k of KEYS[e.tagName] ?? []) { const u = valueOf(e, k), now = u === undefined ? null : to(u); if (now !== null && now !== u) edits.push(...setAttr(e, k, now)); }
    for (const k of ['srcset', 'imagesrcset']) { const s = attr(e, k); if (!s) continue; const now = s.split(/,\s+/).map(x => { const [u, ...size] = x.trim().split(/\s+/); return [to(u) ?? u, ...size].join(' '); }).join(', '); if (now !== s.split(/,\s+/).map(x => x.trim().replace(/\s+/g, ' ')).join(', ')) edits.push(...setAttr(e, k, now)); }
    const st = attr(e, 'style'); if (st && /url\(/i.test(st)) { const now = cssRefs(st, to); if (now !== st) edits.push(...setAttr(e, 'style', now)); }
    if (e.tagName === 'style') { const at = inside(e); if (at) { const css = html.slice(...at), now = cssRefs(css, to); if (now !== css) edits.push([...at, now]); } }
  }
  return edits.length ? splice(html, edits) : html;
}
const tail = (u: string) => /[?#][\s\S]*$/.exec(u)?.[0] ?? '';
/** Files given other paths, and every address that led to them (or from them) made right. Gives how many files changed. */
export async function move(d: Draft, moves: Map<string, string>, step: (part: number) => boolean | void = () => {}): Promise<number> {
  const f = new Finder(d), all = [...d.paths()], at = (p: string) => moves.get(p) ?? p; let n = 0, i = 0;
  const texts = new Map<string, string>();
  for (const p of all) {
    if (step(i++ / all.length) === false) return 0;
    const page = isPage(p, d.info(p)); if (!page && !isSheet(p, d.info(p))) continue;
    const was = await d.text(p), self = at(p);
    const to: Change = u => {
      if (!local(u)) return null;
      const x = f.follow(p, u), target = 'to' in x ? x.to : null; if (!target || u.trim().startsWith('#')) return null;
      if (at(target) === target && self === p) return null;
      /* (a page linked by its folder keeps being linked that way where it still can be) */
      if (target === p && self === p) return null;
      return relative(self, at(target)) + tail(u.trim());
    };
    const now = page ? pageRefs(was, to) : cssRefs(was, to); if (now !== was) { texts.set(p, now); n++; }
  }
  for (const [p, x] of texts) d.put(p, x);
  for (const [a, b] of moves) d.rename(a, b);
  return n;
}
