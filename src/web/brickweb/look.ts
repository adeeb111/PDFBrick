// The colours and fonts of a whole website, read from its style sheets, its pages' own styles and its older markup, and
// changed everywhere at once.
import { attr, elements, isSheet } from './page';
import { isPage } from './archive';
import { inside, setAttr, splice, type Edit } from './refs';
import { rulesOf } from './css';
import type { Draft } from './draft';

export type RGB = [number, number, number];
const NAMES: Record<string, string> = { black: '#000000', silver: '#c0c0c0', gray: '#808080', grey: '#808080', white: '#ffffff', maroon: '#800000', red: '#ff0000', purple: '#800080', fuchsia: '#ff00ff', magenta: '#ff00ff', green: '#008000', lime: '#00ff00', olive: '#808000', yellow: '#ffff00', navy: '#000080', blue: '#0000ff', teal: '#008080', aqua: '#00ffff', cyan: '#00ffff', orange: '#ffa500', darkgray: '#a9a9a9', lightgray: '#d3d3d3', darkblue: '#00008b', darkred: '#8b0000', darkgreen: '#006400', gold: '#ffd700', pink: '#ffc0cb', brown: '#a52a2a', navajowhite: '#ffdead', beige: '#f5f5dc', ivory: '#fffff0', tan: '#d2b48c', tomato: '#ff6347', crimson: '#dc143c', indigo: '#4b0082', steelblue: '#4682b4', whitesmoke: '#f5f5f5' };
const hx = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
/** An opaque colour as #rrggbb; null for one that is not (or is seen through). */
export function hexOf(c: string): string | null {
  const v = c.trim().toLowerCase(); if (NAMES[v]) return NAMES[v];
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v); if (m) return `#${m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1]}`;
  m = /^rgb\(\s*(\d+)\s*[,\s]\s*(\d+)\s*[,\s]\s*(\d+)\s*\)$/.exec(v); return m ? `#${hx(+m[1])}${hx(+m[2])}${hx(+m[3])}` : null;
}
const rgb = (h: string): RGB => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as RGB;
/** How far apart two colours look (0 the same, about 100 black and white). */
export function apart(a: string, b: string): number {
  const lab = (h: string) => { const [r, g, l] = rgb(h).map(v => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }); const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); const x = f((r * 0.4124 + g * 0.3576 + l * 0.1805) / 0.95047), y = f(r * 0.2126 + g * 0.7152 + l * 0.0722), z = f((r * 0.0193 + g * 0.1192 + l * 0.9505) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
  const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
const COLOUR = new RegExp(`#[0-9a-f]{6}(?![0-9a-z_-])|#[0-9a-f]{3}(?![0-9a-z_-])|\\brgb\\(\\s*\\d+\\s*[,\\s]\\s*\\d+\\s*[,\\s]\\s*\\d+\\s*\\)|(?<![\\w-])(?:${Object.keys(NAMES).join('|')})(?![\\w-])`, 'gi');
const TAKES = /^(?:color|background|background-color|border(?:-\w+)*|outline(?:-color)?|fill|stroke|box-shadow|text-shadow|text-decoration(?:-color)?|caret-color|accent-color|column-rule(?:-color)?|--[\w-]+)$/i;
/** Each declaration's value in a piece of CSS given to `to`. */
function values(css: string, to: (name: string, value: string) => string): string {
  return css.replace(/((?:^|[;{\s]))(--[\w-]+|[a-z-]+)(\s*:\s*)([^;{}]+)/gi, (all, lead, name, colon, value) => { const now = to(name, value); return now === value ? all : `${lead}${name}${colon}${now}`; });
}
const noUrls = (v: string, f: (x: string) => string) => v.split(/(url\([^)]*\)|"[^"]*"|'[^']*')/i).map((x, i) => (i % 2 ? x : f(x))).join('');
const bodies = (css: string, f: (b: string) => string) => splice(css, rulesOf(css).map(r => { const b = css.slice(...r.body), now = /^@keyframes|^@-/i.test(r.head) ? b.replace(/\{[^{}]*\}/g, x => `{${f(x.slice(1, -1))}}`) : f(b); return now === b ? null : [r.body[0], r.body[1], now] as Edit; }).filter((x): x is Edit => !!x));
const OLD = ['bgcolor', 'color', 'text', 'link', 'vlink', 'alink', 'bordercolor'];

/** Every style in the website given to `f` (declarations as they are written), and old colour attributes to `old`. */
async function styles(d: Draft, f: (css: string) => string, old: (v: string) => string, step: (part: number) => boolean | void = () => {}): Promise<number> {
  const all = [...d.paths()]; let n = 0, i = 0;
  for (const p of all) {
    if (step(i++ / all.length) === false) return n;
    const page = isPage(p, d.info(p)); if (!page && !isSheet(p, d.info(p))) continue;
    const was = await d.text(p); let now = was;
    if (!page) now = bodies(was, f);
    else {
      const edits: Edit[] = [];
      for (const e of elements(was)) {
        const st = attr(e, 'style'); if (st) { const x = f(st); if (x !== st) edits.push(...setAttr(e, 'style', x)); }
        for (const k of OLD) { const v = attr(e, k); if (v && (k !== 'color' || e.tagName === 'font') && (k !== 'text' && k !== 'link' || e.tagName === 'body')) { const x = old(v); if (x !== v) edits.push(...setAttr(e, k, x)); } }
        if (e.tagName === 'style') { const at = inside(e); if (at) { const css = was.slice(...at), x = bodies(css, f); if (x !== css) edits.push([...at, x]); } }
      }
      if (edits.length) now = splice(was, edits);
    }
    if (now !== was) { d.put(p, now); n++; }
  }
  return n;
}
export interface Looks { colours: [hex: string, uses: number][]; fonts: [name: string, uses: number][] }
/** A font list's first name, without its quotes. */
const first = (v: string) => v.replace(/!important/i, '').split(',')[0].trim().replace(/^["']|["']$/g, '');
export async function looksOf(d: Draft, step?: (part: number) => boolean | void): Promise<Looks> {
  const c = new Map<string, number>(), f = new Map<string, number>(), add = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  await d.step('read', () => styles(d, css => { values(css, (name, v) => { if (TAKES.test(name)) noUrls(v, x => { for (const m of x.match(COLOUR) ?? []) { const h = hexOf(m); if (h) add(c, h); } return x; }); if (/^font-family$/i.test(name) && !/^(inherit|initial|unset|var\()/i.test(v.trim())) add(f, first(v)); return v; }); return css; }, v => { const h = hexOf(v); if (h) add(c, h); return v; }, step), () => false);
  const by = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]);
  return { colours: by(c), fonts: by(f) };
}
/** Colours given others, everywhere they are used. */
export function recolour(d: Draft, to: Map<string, string>, step?: (part: number) => boolean | void): Promise<number> {
  const one = (m: string) => { const h = hexOf(m), x = h ? to.get(h) : undefined; return x ?? m; };
  return styles(d, css => values(css, (name, v) => (TAKES.test(name) ? noUrls(v, x => x.replace(COLOUR, one)) : v)), one, step);
}
/** A font given another everywhere; the fonts listed after it stay as they were. */
export function refont(d: Draft, from: string, to: string, step?: (part: number) => boolean | void): Promise<number> {
  return styles(d, css => values(css, (name, v) => { if (!/^font-family$/i.test(name) || first(v).toLowerCase() !== from.toLowerCase()) return v; const rest = v.includes(',') ? v.slice(v.indexOf(',')) : /!important/i.test(v) ? ' !important' : ''; return to + rest; }), v => v, step);
}
/** Colours that look alike (under 4 apart), each given the one of them used most. */
export function alike(colours: [string, number][]): Map<string, string> {
  const keep: string[] = [], out = new Map<string, string>();
  for (const [h] of colours) { const k = keep.find(x => apart(x, h) < 4); if (k) out.set(h, k); else keep.push(h); }
  return out;
}
