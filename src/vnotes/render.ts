/* Visual Notes' pages: the sections laid out in columns (each in the shortest column, never on top of another; a
   section that does not fit goes on to the next page, split between its blocks if it is taller than a page), then
   drawn as SVG on paper with a hand-drawn line: boxes that wobble a little, a star by each heading, doodles by the
   callouts, tables ruled by hand. The same writing always gives the same drawing (the wobble is seeded). */
import type { Page, Section, Block, Callout, Run } from './parse';
import { flowOf, GUARD, runs } from './parse';
import { inkedDiagram, readDiagram } from '../draw/picture';
import { looksLikeMermaid, parseMermaid } from '../draw/mermaid';
import { t } from '../i18n/say';
import { measuredBy } from '../draw/measure';

export type PaperKind = 'ruled' | 'dotted' | 'grid' | 'plain';
export type FontId = 'kalam' | 'caveat' | 'patrick';
export interface Theme { id: string; paper: string; ink: string; accent: string; head: string; line: string; hl: string; box: string; dark?: boolean }
export const THEMES: Theme[] = [
  { id: 'notebook', paper: '#FDFDF7', ink: '#1D3FA3', accent: '#C62828', head: '#16181D', line: '#CFDBEE', hl: 'rgba(255,224,102,.65)', box: '#26324A' },
  { id: 'pencil', paper: '#F6F2E8', ink: '#2A2A2C', accent: '#8A4B12', head: '#2A2A2C', line: '#DDD6C6', hl: 'rgba(255,214,102,.55)', box: '#3A3A3E' },
  { id: 'marker', paper: '#FBFAF6', ink: '#1C1C1E', accent: '#A6321F', head: '#1C1C1E', line: '#E4E1DA', hl: 'rgba(255,226,92,.75)', box: '#1C1C1E' },
  { id: 'whiteboard', paper: '#FCFCFA', ink: '#1E293B', accent: '#1D4ED8', head: '#0F172A', line: '#E2E8F0', hl: 'rgba(147,197,253,.55)', box: '#334155' },
  { id: 'chalkboard', paper: '#26352D', ink: '#EEF2EC', accent: '#F6D776', head: '#FFFFFF', line: 'rgba(255,255,255,.08)', hl: 'rgba(246,215,118,.35)', box: '#DDE3DA', dark: true },
  { id: 'blueprint', paper: '#1E4F8F', ink: '#EBF4FF', accent: '#FFE08A', head: '#FFFFFF', line: 'rgba(255,255,255,.12)', hl: 'rgba(255,224,138,.3)', box: '#D6E6FF', dark: true },
];
export const FONTS: Record<FontId, { family: string; file: string; bold?: string; scale: number }> = {
  kalam: { family: 'PB Kalam', file: 'Kalam-Regular.woff2', bold: 'Kalam-Bold.woff2', scale: 1 },
  caveat: { family: 'PB Caveat', file: 'Caveat-Regular.woff2', bold: 'Caveat-Bold.woff2', scale: 1.22 },
  patrick: { family: 'PDFBrick Hand', file: 'PatrickHand-Regular.woff2', scale: 1.06 },
};
export const SIZES: Record<string, [number, number]> = { post: [1080, 1350], square: [1080, 1080], a4: [794, 1123], letter: [816, 1056], slide: [1280, 720] };
export interface Style { theme: string; paper: PaperKind; font: FontId; size: string; cols: 0 | 1 | 2 | 3; spiral: boolean; margin: boolean; footer: string; tag: string }
export const DEFAULT_STYLE: Style = { theme: 'notebook', paper: 'ruled', font: 'kalam', size: 'post', cols: 0, spiral: true, margin: false, footer: '', tag: '' };
/** Measures words: width in px at a size (bold, code). The page uses the browser's; tests a simple one. */
export type Measure = (s: string, size: number, o?: { bold?: boolean; code?: boolean }) => number;
export interface Drawn { svg: string; w: number; h: number; /** what to know about its diagrams: what of them is not drawn, or cannot be read */ told?: string[] }
/** The words the drawing shows of its own (callout titles), in the chosen language. */
export interface Words { remember: string; tip: string; takeaway: string; warning: string; definition: string; page: string }

/* ---------------------------------------------------------------- words in lines */
interface Word { t: string; w: number; b?: boolean; hl?: boolean; code?: boolean; space: number }
interface Line { words: Word[]; w: number }
const as = (r: { b?: boolean; code?: boolean }) => ({ bold: !!r.b, code: !!r.code });
/** A word's letters as they are seen (a Bengali letter with its signs, an emoji), so a cut never goes through one. */
const letters = (s: string): string[] => (typeof Intl !== 'undefined' && 'Segmenter' in Intl ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map(x => x.segment) : [...s]);
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/, LETTER = /\p{L}/u;
/** Whether writing reads from the right: more of its words are in Arabic, Hebrew or another such script than not. */
export function readsFromRight(text: string): boolean {
  let a = 0, b = 0; for (const w of text.split(/\s+/)) if (RTL.test(w)) a++; else if (LETTER.test(w)) b++;
  return a > b;
}
/** A line's words in the order they stand from the line's start: words of the other direction (an English name in an
 *  Arabic line, an Arabic word in an English one) keep their own order among themselves. `flip` marks the words written in
 *  the other direction. */
export function inOrder<W extends { t: string }>(words: W[], rtl: boolean): { w: W; flip: boolean }[] {
  const kind = words.map(w => (RTL.test(w.t) ? 1 : LETTER.test(w.t) ? -1 : 0)), other = rtl ? -1 : 1, out: { w: W; flip: boolean }[] = [];
  for (let i = 0; i < words.length; i++) {
    if (kind[i] !== other) { out.push({ w: words[i], flip: false }); continue; }
    let end = i; for (let j = i + 1; j < words.length && kind[j] !== -other; j++) if (kind[j] === other) end = j;
    /* (the last word's closing mark belongs to the line, so it is written in the line's direction) */
    for (let j = end; j >= i; j--) out.push({ w: words[j], flip: j < end || !/[^\p{L}\p{M}\p{N}]$/u.test(words[j].t) });
    i = end;
  }
  return out;
}
/** Words with their marks wrapped to a width. */
function wrapRuns(rs: Run[], width: number, size: number, m: Measure): Line[] {
  const words: Word[] = [];
  for (const r of rs) for (const t of r.t.split(/(\s+)/)) {
    if (!t) continue;
    if (/^\s+$/.test(t)) { if (words.length) words[words.length - 1].space = m(' ', size, as(r)); continue; }
    words.push({ t, w: m(t, size, as(r)), ...(r.b ? { b: true } : {}), ...(r.hl ? { hl: true } : {}), ...(r.code ? { code: true } : {}), space: 0 });
  }
  const lines: Line[] = []; let cur: Line = { words: [], w: 0 };
  for (const wd of words) {
    /* a word longer than the line is cut where it must be */
    if (wd.w > width) { const ls = letters(wd.t), per = Math.max(1, Math.floor((ls.length * width) / wd.w) - 1); for (let k = 0; k < ls.length; k += per) { const bit = ls.slice(k, k + per).join(''), piece = { ...wd, t: bit, w: m(bit, size, as(wd)), space: k + per >= ls.length ? wd.space : 0 }; if (cur.words.length && cur.w + piece.w > width) { lines.push(cur); cur = { words: [], w: 0 }; } cur.words.push(piece); cur.w += piece.w + piece.space; } continue; }
    if (cur.words.length && cur.w + wd.w > width) { lines.push(cur); cur = { words: [], w: 0 }; }
    cur.words.push(wd); cur.w += wd.w + wd.space;
  }
  if (cur.words.length) lines.push(cur);
  return lines.length ? lines : [{ words: [], w: 0 }];
}

/* ---------------------------------------------------------------- the hand */
function seeded(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296 - 0.5; }; }
const f1 = (n: number) => n.toFixed(1), f2 = (n: number) => n.toFixed(3);
/** A line as a hand draws it: a slight bow and a little wobble at its ends. */
function handLine(x1: number, y1: number, x2: number, y2: number, rnd: () => number, amp: number): string {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, bow = rnd() * amp * Math.min(1.6, len / 120);
  const a = [x1 + rnd() * amp, y1 + rnd() * amp], b = [x2 + rnd() * amp, y2 + rnd() * amp];
  return `M${f1(a[0])},${f1(a[1])}Q${f1((a[0] + b[0]) / 2 + nx * bow)},${f1((a[1] + b[1]) / 2 + ny * bow)} ${f1(b[0])},${f1(b[1])}`;
}
/** A box as a hand draws it: four lines that do not quite meet, rounded at the corners. */
function handBox(x: number, y: number, w: number, h: number, rnd: () => number, amp: number, r = 8): string {
  const k = Math.min(r, w / 4, h / 4);
  return [handLine(x + k, y, x + w - k, y, rnd, amp), handLine(x + w, y + k, x + w, y + h - k, rnd, amp), handLine(x + w - k, y + h, x + k, y + h, rnd, amp), handLine(x, y + h - k, x, y + k, rnd, amp),
    `M${f1(x + w - k)},${f1(y)}Q${f1(x + w)},${f1(y)} ${f1(x + w)},${f1(y + k)}`, `M${f1(x + w)},${f1(y + h - k)}Q${f1(x + w)},${f1(y + h)} ${f1(x + w - k)},${f1(y + h)}`, `M${f1(x + k)},${f1(y + h)}Q${f1(x)},${f1(y + h)} ${f1(x)},${f1(y + h - k)}`, `M${f1(x)},${f1(y + k)}Q${f1(x)},${f1(y)} ${f1(x + k)},${f1(y)}`].join('');
}
/* (characters a picture's file may not hold, as pasted from some documents, are left out) */
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/* ---------------------------------------------------------------- doodles (drawn with the pen, 40 × 40) */
const DOODLE: Record<Callout | 'star', string> = {
  remember: 'M20 6a10 10 0 0 0-6 18c1.5 1.2 2 2.5 2 4h8c0-1.5.5-2.8 2-4A10 10 0 0 0 20 6zM16 32h8M17 36h6M20 1v2M6 8l2 1.5M34 8l-2 1.5M2 20h3M35 20h3M17 22l3-4 3 4',
  tip: 'M20 3l4.5 10.5L36 15l-8.5 7.5L30 34l-10-6-10 6 2.5-11.5L4 15l11.5-1.5z',
  takeaway: 'M6 6h28v28H6zM12 20l6 6 11-13',
  warning: 'M20 4L37 34H3zM20 15v9M20 29v1',
  definition: 'M6 8c5-2 10-2 14 1v25c-4-3-9-3-14-1zM34 8c-5-2-10-2-14 1v25c4-3 9-3 14-1z',
  star: 'M20 3l4.5 10.5L36 15l-8.5 7.5L30 34l-10-6-10 6 2.5-11.5L4 15l11.5-1.5z',
};

/* ---------------------------------------------------------------- measuring and placing */
interface Ctx { W: number; H: number; base: number; lh: number; th: Theme; st: Style; m: Measure; words: Words; family: string; fs: number; rtl: boolean; told: Set<string> }
interface Placed { svg: string; h: number }
/* A page read from the right is laid out like any other and then mirrored as a whole (drawNotes); what must not be mirrored
   (words, doodles) is turned back here, at its place. */
/** Words at a place: from it onwards, or around it (`mid`). `flip`: in the other direction than the page. */
function put(c: Pick<Ctx, 'rtl'>, x: number, y: number, size: number, attrs: string, words: string, o: { mid?: boolean; flip?: boolean } = {}): string {
  const body = `font-size="${f1(size)}"${attrs}>${esc(words)}</text>`;
  if (!c.rtl) return `<text x="${f1(x)}" y="${f1(y)}"${o.mid ? ' text-anchor="middle"' : o.flip ? ' direction="rtl" text-anchor="end"' : ''} ${body}`;
  return `<text transform="matrix(-1 0 0 1 ${f1(x)} ${f1(y)})"${o.flip ? ` direction="ltr"${o.mid ? '' : ' text-anchor="end"'}` : ' direction="rtl"'}${o.mid ? ' text-anchor="middle"' : ''} ${body}`;
}
const doodleAt = (c: Pick<Ctx, 'rtl'>, x: number, y: number, size: number) => (c.rtl ? `matrix(${f2(-size / 40)} 0 0 ${f2(size / 40)} ${f1(x + size)} ${f1(y)})` : `translate(${f1(x)},${f1(y)}) scale(${f2(size / 40)})`);
/** A size at which words fit a width (never larger than asked). */
const fit = (words: string, size: number, width: number, m: Measure, bold = false) => { const w = m(words, size, { bold }); return w > width ? size * width / w : size; };
/** A block drawn at the top of a box `w` wide, with its height. */
function drawBlock(b: Block, x: number, y: number, w: number, c: Ctx, seed: string): Placed {
  const { lh, th, m } = c, size = c.base, rnd = seeded(seed), amp = 0.9;
  const textAt = (lines: Line[], x0: number, y0: number, sz: number, colour = th.ink, lhh = lh, bold = false) => lines.map((ln, i) => {
    const base = y0 + i * lhh + sz * 0.95, seq = inOrder(ln.words, c.rtl);
    let xx = x0, out = '';
    seq.forEach(({ w: wd, flip }, j) => {
      /* (the gap after a word is the one written there, whatever order the words stand in) */
      const space = ln.words[j].space;
      if (wd.hl) out += `<rect x="${f1(xx - 2)}" y="${f1(base - sz * 0.82)}" width="${f1(wd.w + 4 + (space && seq[j + 1]?.w.hl ? space : 0))}" height="${f1(sz * 1.05)}" rx="3" fill="${th.hl}"/>`;
      out += put(c, xx, base, wd.code ? sz * 0.86 : sz, `${wd.b || bold ? ' font-weight="700"' : ''} fill="${wd.b ? th.accent : colour}"${wd.code ? ' font-family="ui-monospace, Consolas, monospace"' : ''}`, wd.t, { flip });
      xx += wd.w + space;
    });
    return out;
  }).join('');
  switch (b.k) {
    case 'p': { const ls = wrapRuns(runs(b.text), w, size, m); return { svg: textAt(ls, x, y, size), h: ls.length * lh }; }
    case 'list': {
      let yy = y, svg = '', no = b.from ?? 0;
      b.items.forEach(it => {
        const ind = it.depth * size * 1.3, mark = b.ordered && !it.depth ? `${++no}.` : it.depth ? '–' : '•', mw = Math.max(m(mark, size), size * 0.9) + size * 0.4;
        const ls = wrapRuns(runs(it.text), w - ind - mw, size, m);
        /* a bullet is drawn (a hand's dot reads too small in most hand fonts) */
        svg += (mark === '•' ? `<circle cx="${f1(x + ind + size * 0.3)}" cy="${f1(yy + size * 0.62)}" r="${f1(size * 0.14)}" fill="${th.ink}"/>` : put(c, x + ind, yy + size * 0.95, size, ` fill="${b.ordered ? th.accent : th.ink}"`, mark)) + textAt(ls, x + ind + mw, yy, size);
        yy += ls.length * lh;
      });
      return { svg, h: yy - y };
    }
    case 'table': {
      const n = Math.max(b.head.length, ...b.rows.map(r => r.length)), sz = size * 0.86, pad = sz * 0.45, tlh = sz * 1.3;
      const want = Array.from({ length: n }, (_, j) => Math.max(m(b.head[j] ?? '', sz, { bold: true }), ...b.rows.map(r => m(r[j] ?? '', sz))) + pad * 2);
      const sum = want.reduce((s, v) => s + v, 0), cw = want.map(v => (sum <= w ? v * (w / sum) : Math.max(w / n / 2, v * (w / sum))));
      const k = w / cw.reduce((s, v) => s + v, 0); for (let j = 0; j < n; j++) cw[j] *= k;
      const rows = [b.head, ...b.rows];
      let yy = y, svg = '', lines = '';
      const xs = cw.reduce((a, v) => [...a, a[a.length - 1] + v], [x]);
      rows.forEach((r, i) => {
        const cells = cw.map((wj, j) => wrapRuns(runs(r[j] ?? ''), wj - pad * 2, sz, (s, z, o) => m(s, z, { ...o, bold: i === 0 || o?.bold })));
        const rh = Math.max(...cells.map(c2 => c2.length)) * tlh + pad * 1.2;
        if (i === 0) svg += `<path d="${handBox(x, yy, w, rh, rnd, 0.6, 2)}" fill="${th.dark ? 'rgba(255,255,255,.08)' : 'rgba(29,63,163,.07)'}" stroke="none"/>`;
        cells.forEach((ls, j) => { svg += textAt(ls, xs[j] + pad, yy + pad * 0.6, sz, i === 0 ? th.head : j === 0 ? th.accent : th.ink, tlh, i === 0); });
        yy += rh;
        lines += handLine(x, yy, x + w, yy, rnd, 0.6);
      });
      for (const xx of xs) lines += handLine(xx, y, xx, yy, rnd, 0.6);
      lines += handLine(x, y, x + w, y, rnd, 0.6);
      return { svg: `${svg}<path d="${lines}" fill="none" stroke="${th.box}" stroke-width="1.2" stroke-linecap="round"/>`, h: yy - y };
    }
    case 'code': {
      const sz = size * 0.8, clh = sz * 1.35, per = Math.max(10, Math.floor((w - sz) / (sz * 0.6))), ls = b.text.split('\n').flatMap(l => (l.length > per ? l.match(new RegExp(`.{1,${per}}`, 'gu'))! : [l]));
      const h = ls.length * clh + sz * 1.2;
      return { svg: `<path d="${handBox(x, y, w, h, rnd, amp, 6)}" fill="none" stroke="${th.box}" stroke-width="1.1" stroke-dasharray="6 5"/>${ls.map((l, i) => { const at = y + sz * 0.6 + i * clh + sz; return `<text ${c.rtl ? `transform="matrix(-1 0 0 1 ${f1(x + w - sz * 0.6)} ${f1(at)})"` : `x="${f1(x + sz * 0.6)}" y="${f1(at)}"`} font-size="${f1(sz)}" font-family="ui-monospace, Consolas, monospace" fill="${th.ink}" xml:space="preserve">${esc(l)}</text>`; }).join('')}`, h };
    }
    case 'flow': return flow(b.src, x, y, w, c, rnd);
    case 'callout': {
      const ic = size * 2, sz = size, title = c.words[b.kind], tx = x + ic + size * 0.8, tw = w - ic - size * 1.6;
      /* each line of the callout starts a line of its own */
      const ls = b.text.flatMap(t => wrapRuns(runs(t), tw, sz, m));
      const h = Math.max(ic + size, lh * (ls.length + 1) + size * 0.9);
      const fill = { remember: th.dark ? 'rgba(246,215,118,.12)' : 'rgba(255,232,140,.35)', tip: 'none', takeaway: th.dark ? 'rgba(246,215,118,.16)' : 'rgba(255,224,102,.42)', warning: th.dark ? 'rgba(255,120,120,.14)' : 'rgba(198,40,40,.08)', definition: th.dark ? 'rgba(160,200,255,.12)' : 'rgba(29,63,163,.07)' }[b.kind];
      const icol = b.kind === 'remember' || b.kind === 'takeaway' ? (th.dark ? th.accent : '#E0A800') : b.kind === 'warning' ? th.accent : b.kind === 'tip' ? (th.dark ? th.accent : '#2E7D32') : th.ink;
      return { svg: `<path d="${handBox(x, y, w, h, rnd, amp, 10)}" fill="${fill}" stroke="${b.kind === 'tip' ? icol : th.box}" stroke-width="1.4"${b.kind === 'tip' ? ' stroke-dasharray="7 5"' : ''}/>`
        + `<g transform="${doodleAt(c, x + size * 0.6, y + size * 0.5, ic)}"><path d="${DOODLE[b.kind]}" fill="${b.kind === 'remember' ? (th.dark ? 'none' : 'rgba(255,214,0,.45)') : 'none'}" stroke="${icol}" stroke-width="${f1(2.2 * 40 / ic * (ic / 40))}" stroke-linecap="round" stroke-linejoin="round"/></g>`
        + put(c, tx, y + size * 0.4 + sz * 0.95, sz * 1.05, ` font-weight="700" fill="${th.accent}"`, title, { flip: readsFromRight(title) !== c.rtl })
        + textAt(ls, tx, y + size * 0.4 + lh, sz), h };
    }
  }
}
/** What a diagram's writing says: Mermaid (a flowchart or a sequence), or boxes and arrows in the page's own simple marks. */
function planOf(src: string, told: string[]) {
  /* (a Mermaid diagram of a kind that is not drawn: its lines are shown, and it is said; a plain word like "pie" only when no arrows follow) */
  const kind = /^\s*(?:(?:classDiagram|stateDiagram|erDiagram|gantt|gitGraph|quadrantChart|requirementDiagram|\w+(?=-beta))(?:-v2|-beta)?|(?:pie|journey|mindmap|timeline|kanban)(?![\s\S]*->))[ \t]*(?:\n|$|title\b|showData\b)/.test(src);
  if (kind) try { parseMermaid(src); } catch (e) { told.push((e as Error).message); }
  const mermaid = looksLikeMermaid(src), shaped = !mermaid && !src.includes(GUARD) && /[\w-]\s*[[({]/.test(src);
  if (mermaid || shaped) try { const p = readDiagram(mermaid ? src : `flowchart LR\n${src}`, {}); if (shaped) p.free = true; if (p.told) told.push(p.told); return p; } catch (e) { /* (read the simple way, and a Mermaid text says why) */ if (mermaid) told.push((e as Error).message); }
  const { labels, edges } = flowOf(src); if (!labels.size) return null;
  return readDiagram({ boxes: [...labels].map(([id, label]) => ({ id, label, shape: 'round' })), links: edges.map(e => ({ from: e.a, to: e.b, label: e.label })) }, {});
}
/* (a page is measured several times before it is drawn, and drawn at every key: the last diagrams are kept) */
const kept = new Map<string, { d: ReturnType<typeof inkedDiagram> | null; told: string[] }>();
/** A diagram laid out by the app's own drawing code, its words measured in the page's hand font, in the page's colours. */
function inked(src: string, w: number, c: Ctx) {
  const key = [src, w.toFixed(1), c.base, c.family, c.th.id, c.m('Hand gloves', 100)].join('\n'), was = kept.get(key); if (was) { for (const x of was.told) c.told.add(x); return was.d; }
  const { ink, box, paper, accent } = c.th, of = { '#16181D': ink, '#3F4652': ink, '#5B6270': ink, '#1F5FD6': box, '#9AA3AF': box, '#C9CED6': box, '#8E95A1': box, '#C2C8D0': box, '#FFFFFF': paper, '#EEF1F5': paper, '#FFF7DB': paper, '#B7791F': accent, '#A6321F': accent };
  let d: ReturnType<typeof inkedDiagram> | null = null; const told: string[] = [];
  try { d = measuredBy((s, z) => c.m(s, z), () => { const p = planOf(src, told); return p && inkedDiagram(p, { width: w, size: c.base * 0.9, colours: { ground: paper, of } }); }); } catch { /* (nothing in it can be drawn) */ }
  if (kept.size > 40) kept.delete(kept.keys().next().value!);
  for (const x of told) c.told.add(x);
  kept.set(key, { d, told }); return d;
}
/** A line through points as a hand draws it: it drifts a little to either side, and ends where it should. */
function handPath(pts: { x: number; y: number }[], rnd: () => number, amp: number): string {
  if (pts.length === 2) return handLine(pts[0].x, pts[0].y, pts[1].x, pts[1].y, rnd, amp);
  const turn = rnd() * 6, n = pts.length - 1, q = pts.map((p, i) => { const k = Math.sin((i / n) * Math.PI) * amp; return { x: p.x + Math.sin(i * 0.7 + turn) * k, y: p.y + Math.cos(i * 0.6 + turn) * k }; });
  return `M${f1(q[0].x)},${f1(q[0].y)}${q.slice(1).map(p => `L${f1(p.x)},${f1(p.y)}`).join('')}`;
}
/** A diagram drawn with the page's pen. */
function flow(src: string, x: number, y: number, w: number, c: Ctx, rnd: () => number): Placed {
  const d = inked(src, w, c); if (!d) return { svg: '', h: 0 };
  const { box, scale: k } = d, X = (v: number) => x + (w - box.w * k) / 2 + (v - box.x) * k, Y = (v: number) => y + (v - box.y) * k, filled = new Set(d.prims.flatMap(q => ((q.t === 'rect' || q.t === 'ellipse' || q.t === 'poly') && q.fill ? [q.id] : [])));
  let svg = '';
  for (const q of d.prims) {
    if (q.t === 'text') {
      const said = q.s.replace(/[\u2068\u2069]/g, ''), kind = d.kinds.get(q.id), title = kind === 'label' && q.bold;
      const halo = filled.has(q.id) || kind === 'label' ? '' : ` stroke="${c.th.paper}" stroke-width="${f1(q.size * k * 0.3)}" stroke-linejoin="round" paint-order="stroke"`;
      svg += put(c, X(q.x), Y(q.y), q.size * k, `${title ? ' font-weight="700"' : ''} fill="${q.color}"${halo}`, said, { mid: q.anchor === 'middle', flip: readsFromRight(said) !== c.rtl }); continue;
    }
    if (q.t !== 'rect' && q.t !== 'ellipse' && q.t !== 'poly') continue;
    const pen = `fill="none" stroke="${q.stroke}" stroke-width="${f1(Math.max(1, Math.min(2.4, q.sw * k * 0.75)))}" stroke-linecap="round" stroke-linejoin="round"${q.dash ? ` stroke-dasharray="${q.dash === 'dot' ? '1 5' : '7 5'}"` : ''}`;
    if (q.t === 'rect') {
      const [rx, ry, rw, rh] = [X(q.x), Y(q.y), q.w * k, q.h * k];
      if (q.w <= 2) { svg += `<path d="${handLine(rx, ry, rx, ry + rh, rnd, 0.8)}" ${pen}/>`; continue; }
      if (q.fill) svg += `<rect x="${f1(rx)}" y="${f1(ry)}" width="${f1(rw)}" height="${f1(rh)}" rx="${f1(Math.min(q.r * k, rw / 4, rh / 4))}" fill="${q.fill}"/>`;
      svg += `<path d="${handBox(rx, ry, rw, rh, rnd, 0.8, Math.max(3, q.r * k))}${q.double && rw > 16 && rh > 16 ? handBox(rx + 4, ry + 4, rw - 8, rh - 8, rnd, 0.6, 3) : ''}" ${pen}/>`; continue;
    }
    if (q.t === 'ellipse') {
      const n = 36, pts = Array.from({ length: n + 1 }, (_, i) => ({ x: X(q.cx + q.rx * Math.cos((i / n) * 2 * Math.PI)), y: Y(q.cy + q.ry * Math.sin((i / n) * 2 * Math.PI)) }));
      if (q.fill) svg += `<ellipse cx="${f1(X(q.cx))}" cy="${f1(Y(q.cy))}" rx="${f1(q.rx * k)}" ry="${f1(q.ry * k)}" fill="${q.fill}"/>`;
      svg += `<path d="${handPath(pts, rnd, 1)}" ${pen}/>`; continue;
    }
    const pts = q.pts.map(p => ({ x: X(p.x), y: Y(p.y) })), n = pts.length - 1; if (n < 1) continue;
    if (q.fill) { svg += `<path d="M${pts.map(p => `${f1(p.x)},${f1(p.y)}`).join('L')}Z" fill="${q.fill}"/><path d="${pts.slice(1).map((p, i) => handLine(pts[i].x, pts[i].y, p.x, p.y, rnd, 0.8)).join('')}" ${pen}/>`; continue; }
    svg += `<path d="${handPath(pts, rnd, 0.9)}" ${pen}/>`;
    const size = c.base * 0.42 + 2, head = (i: number, step: number) => {
      const tip = pts[i]; let from = pts[i + step]; for (let j = i + step; pts[j]; j += step) { from = pts[j]; if (Math.hypot(tip.x - from.x, tip.y - from.y) > size) break; }
      const a = Math.atan2(tip.y - from.y, tip.x - from.x), leg = (o: number) => `${f1(tip.x - size * Math.cos(a + o))},${f1(tip.y - size * Math.sin(a + o))}`;
      svg += `<path d="M${leg(-0.45)}L${f1(tip.x)},${f1(tip.y)}L${leg(0.45)}" ${pen.replace(/ stroke-dasharray="[^"]*"/, '')}/>`;
    };
    if (q.arrowEnd) head(n, -1); if (q.arrowStart) head(0, 1);
  }
  return { svg, h: box.h * k };
}

/** A section's height (with its heading and box) at a width; drawn the same way, so the two always agree. */
function drawSection(s: Section, x: number, y: number, w: number, c: Ctx, seed: string): Placed {
  const { base } = c, hs = base * 1.2, title = s.title ? wrapRuns([{ t: s.title }], w - base * 1.5, hs, c.m) : [], head = title.length ? base * 1.9 + (title.length - 1) * hs * 1.25 : 0, pad = base * 0.75;
  const plainCallout = !s.title && s.blocks.length === 1 && s.blocks[0].k === 'callout';
  let yy = y + head + (plainCallout ? 0 : pad), body = '';
  for (const [i, b] of s.blocks.entries()) { const d = drawBlock(b, x + (plainCallout ? 0 : pad), yy, w - (plainCallout ? 0 : pad * 2), c, `${seed}.${i}`); body += b.at === undefined ? d.svg : `<g data-line="${b.at}" pointer-events="bounding-box">${d.svg}</g>`; yy += d.h + base * 0.55; }
  if (s.blocks.length) yy -= base * 0.55;
  const h = yy - y + (plainCallout ? 0 : pad), rnd = seeded(seed);
  const star = s.title ? `<g transform="${doodleAt(c, x, y + base * 0.18, base * 1.05)}"><path d="${DOODLE.star}" fill="${c.th.accent}" stroke="${c.th.accent}" stroke-width="2" stroke-linejoin="round"/></g>${title.map((ln, i) => { let xx = x + base * 1.5; return inOrder(ln.words, c.rtl).map(({ w: wd, flip }, j) => { const at = xx; xx += wd.w + ln.words[j].space; return put(c, at, y + base * 1.08 + i * hs * 1.25, hs, ` fill="${c.th.head}"`, wd.t, { flip }); }).join(''); }).join('')}` : '';
  const box = plainCallout || !s.blocks.length ? '' : `<path d="${handBox(x, y + head, w, h - head, rnd, 1, 12)}" fill="none" stroke="${c.th.box}" stroke-width="1.5" stroke-linecap="round"/>`;
  return { svg: `<g data-line="${s.line}" pointer-events="bounding-box">${star}${box}${body}</g>`, h };
}

/** A block cut in two after `n` of its parts (list items, table rows, lines, sentences); null when it has no second part. */
function partsOf(b: Block): number {
  return b.k === 'list' ? b.items.length : b.k === 'table' ? b.rows.length : b.k === 'code' ? b.text.split('\n').length : b.k === 'p' ? sentences(b.text).length : b.k === 'callout' ? b.text.flatMap(sentences).length : 1;
}
/** Whether a section has a block with more lines, rows or items than any page is high: it is not drawn whole just to find that
 *  out (each of a thousand items, for each of its pages). */
const endless = (s: Section, c: Ctx) => s.blocks.some(b => (b.k === 'list' || b.k === 'table' || b.k === 'code') && partsOf(b) > most(c));
/* (a line of code is the lowest of them, a little higher than the letters are large) */
const most = (c: Ctx) => Math.ceil(c.H / c.base) + 1;
/* sentences, or words when there is one sentence only; never inside **bold** or ==highlight== */
function sentences(t: string): string[] {
  const join = (l: string[]) => { const out: string[] = []; for (const x of l) { const last = out[out.length - 1]; if (last !== undefined && ((last.match(/\*\*/g)?.length ?? 0) % 2 || (last.match(/==/g)?.length ?? 0) % 2 || (last.match(/`/g)?.length ?? 0) % 2)) out[out.length - 1] = `${last} ${x}`; else out.push(x); } return out; };
  const s = join(t.split(/(?<=[.!?।؟。！？])\s+/)); return s.length > 1 ? s : join(t.split(/\s+/));
}
function cutBlock(b: Block, n: number): [Block, Block] {
  switch (b.k) {
    case 'list': return [{ ...b, items: b.items.slice(0, n) }, { ...b, items: b.items.slice(n), from: (b.from ?? 0) + b.items.slice(0, n).filter(q => !q.depth).length }];
    case 'table': return [{ ...b, rows: b.rows.slice(0, n) }, { ...b, rows: b.rows.slice(n) }];
    case 'code': { const l = b.text.split('\n'); return [{ ...b, text: l.slice(0, n).join('\n') }, { ...b, text: l.slice(n).join('\n') }]; }
    case 'p': { const l = sentences(b.text); return [{ ...b, text: l.slice(0, n).join(' ') }, { ...b, text: l.slice(n).join(' ') }]; }
    case 'callout': { const l = b.text.flatMap(sentences); return [{ ...b, text: [l.slice(0, n).join(' ')] }, { ...b, text: [l.slice(n).join(' ')] }]; }
    default: return [b, b];
  }
}

/** Draws the pages. Sections flow on to more pages when they do not fit (so there can be more pages than written). */
export function drawNotes(pages: Page[], st: Style, words: Words, m: Measure): Drawn[] {
  const [W, H] = SIZES[st.size] ?? SIZES.post, th = THEMES.find(x => x.id === st.theme) ?? THEMES[0], font = FONTS[st.font] ?? FONTS.kalam;
  const base = Math.round(Math.min(W, H * 1.25) * 0.0185 * font.scale), lh = base * 1.38;
  const ms: Measure = (s, z, o) => m(s, z, o);
  const written = pages.map(p => [p.title, p.sub, ...p.sections.map(s => [s.title, ...s.blocks.map(b => (b.k === 'p' ? b.text : b.k === 'list' ? b.items.map(i => i.text).join(' ') : b.k === 'table' ? [...b.head, ...b.rows.flat()].join(' ') : b.k === 'callout' ? b.text.join(' ') : ''))].join(' '))].join(' ')).join(' ');
  const c: Ctx = { W, H, base, lh, th, st, m: ms, words, family: font.family, fs: font.scale, rtl: readsFromRight(written), told: new Set() };
  const high = (s: Section, w: number) => (endless(s, c) ? Infinity : drawSection(s, 0, 0, w, c, 'x').h);
  const left = (st.spiral ? base * 3.2 : base * 1.8) + (st.margin ? base * 1.2 : 0), right = base * 1.8, top = base * 1.4, foot = st.footer ? base * 2.6 : base * 1.4;
  const cols = st.cols || (W >= 700 ? 2 : 1), gutter = base * 1.3, cw = (W - left - right - gutter * (cols - 1)) / cols;
  const out: { title: string; sub: string; svg: string[]; at?: number; told: Set<string> }[] = [];
  for (const p of pages) {
    let pg = { title: p.title, sub: p.sub, svg: [] as string[], at: p.at, told: new Set<string>() }, bottoms: number[] = [];
    const headH = (q: typeof pg) => (q.title ? base * 3.6 : 0) + (q.sub ? lh * 1.3 : 0) + base * 0.6;
    const start = () => { bottoms = Array(cols).fill(top + headH(pg)); };
    const newPage = () => { out.push(pg); pg = { title: p.title, sub: '', svg: [], at: p.at, told: new Set() }; start(); };
    start();
    const queue = [...p.sections];
    while (queue.length) {
      const s = queue.shift()!, wide = s.wide || cols === 1 || s.blocks.some(b => b.k === 'table' && Math.max(b.head.length, ...b.rows.map(r => r.length)) > 3 && cols > 1 && cw < base * 22);
      const w = wide ? W - left - right : cw, d = { h: high(s, w) };
      const col = wide ? 0 : bottoms.indexOf(Math.min(...bottoms)), y = wide ? Math.max(...bottoms) : bottoms[col];
      const limit = H - foot, empty = bottoms.every(b => b === top + headH(pg));
      if (y + d.h > limit && !empty) { newPage(); queue.unshift(s); continue; }
      if (y + d.h > limit && empty && s.blocks.length > 1) {
        /* taller than a page: as many of its blocks as fit here, the rest goes on */
        let n = s.blocks.length - 1;
        while (n > 1 && y + high({ ...s, blocks: s.blocks.slice(0, n) }, w) > limit) n--;
        queue.unshift({ ...s, blocks: s.blocks.slice(n) });
        queue.unshift({ ...s, blocks: s.blocks.slice(0, n) });
        continue;
      }
      if (y + d.h > limit && empty && s.blocks.length === 1 && partsOf(s.blocks[0]) > 1) {
        /* one block taller than a page: as much of it as fits (found by halving), the rest goes on */
        const b0 = s.blocks[0]; let lo = 1, hi = Math.min(partsOf(b0) - 1, b0.k === 'p' || b0.k === 'callout' ? Infinity : most(c));
        while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (y + high({ ...s, blocks: [cutBlock(b0, mid)[0]] }, w) <= limit) lo = mid; else hi = mid - 1; }
        const [one, rest] = cutBlock(b0, lo);
        queue.unshift({ ...s, blocks: [rest] });
        const x1 = wide ? left : left + col * (cw + gutter), part = drawSection({ ...s, blocks: [one] }, x1, y, w, c, `${p.title}|${s.title}|${s.line}`);
        pg.svg.push(part.svg);
        const nb = y + part.h + base * 1.1; if (wide) bottoms = bottoms.map(() => nb); else bottoms[col] = nb;
        continue;
      }
      const x = wide ? left : left + col * (cw + gutter);
      /* a block that cannot be cut (a flow diagram) and is taller than a page is drawn smaller, so none of it is lost */
      const k = y + d.h > limit && empty ? (limit - y) / d.h : 1; c.told.clear(); const drawn = drawSection(s, x, y, w, c, `${p.title}|${s.title}|${s.line}`).svg;
      pg.svg.push(k < 1 ? `<g transform="translate(${f1(x)} ${f1(y)}) scale(${k.toFixed(4)}) translate(${f1(-x)} ${f1(-y)})">${drawn}</g>` : drawn);
      for (const x of c.told) pg.told.add(x); if (k < 0.4) pg.told.add(t('A part here is too tall to be read on one page: make it into two.'));
      const nb = y + d.h * k + base * 1.1;
      if (wide) bottoms = bottoms.map(() => nb); else bottoms[col] = nb;
    }
    out.push(pg);
  }
  const N = out.length;
  return out.map((pg, i) => {
    const rnd = seeded(`${pg.title}|page|${i}`);
    let bg = `<rect width="${W}" height="${H}" fill="${th.paper}"/>`;
    if (st.paper === 'ruled') for (let yy = top + base * 3; yy < H - base; yy += lh) bg += `<line x1="0" y1="${f1(yy)}" x2="${W}" y2="${f1(yy)}" stroke="${th.line}" stroke-width="1"/>`;
    if (st.paper === 'grid') { for (let yy = base; yy < H; yy += base * 1.4) bg += `<line x1="0" y1="${f1(yy)}" x2="${W}" y2="${f1(yy)}" stroke="${th.line}"/>`; for (let xx = base; xx < W; xx += base * 1.4) bg += `<line x1="${f1(xx)}" y1="0" x2="${f1(xx)}" y2="${H}" stroke="${th.line}"/>`; }
    if (st.paper === 'dotted') { let dots = ''; for (let yy = base; yy < H; yy += base * 1.4) for (let xx = base; xx < W; xx += base * 1.4) dots += `M${f1(xx)},${f1(yy)}h.01`; bg += `<path d="${dots}" stroke="${th.dark ? 'rgba(255,255,255,.25)' : '#B9C2D0'}" stroke-width="${f1(base * 0.16)}" stroke-linecap="round"/>`; }
    if (st.margin) bg += `<line x1="${f1(left - base * 0.6)}" y1="0" x2="${f1(left - base * 0.6)}" y2="${H}" stroke="${th.dark ? 'rgba(255,150,150,.35)' : '#E7A3B4'}" stroke-width="1.5"/>`;
    if (st.spiral) { let s = ''; for (let yy = base * 1.6; yy < H - base; yy += base * 1.75) s += `<circle cx="${f1(base * 1.9)}" cy="${f1(yy)}" r="${f1(base * 0.32)}" fill="${th.dark ? '#111' : '#3A3D44'}"/><path d="M${f1(base * 0.2)},${f1(yy - base * 0.18)}C${f1(base * 0.9)},${f1(yy - base * 0.55)} ${f1(base * 1.9)},${f1(yy - base * 0.45)} ${f1(base * 2)},${f1(yy)}" fill="none" stroke="${th.dark ? '#9AA3AE' : '#555A63'}" stroke-width="${f1(base * 0.22)}" stroke-linecap="round"/>`; bg += `<rect x="0" y="0" width="${f1(base * 1.2)}" height="${H}" fill="${th.dark ? 'rgba(0,0,0,.25)' : 'rgba(0,0,0,.04)'}"/>${s}`; }
    let head = '';
    if (pg.title) {
      const room = W - left - right, full = base * 2.4, tsz = fit(pg.title, full, room, m, true), tw = m(pg.title, tsz, { bold: true }), cx = left + room / 2, other = (s: string) => readsFromRight(s) !== c.rtl;
      head += put(c, cx, top + full, tsz, ` font-weight="700" fill="${th.head}"`, pg.title, { mid: true, flip: other(pg.title) });
      head += `<path d="${handLine(cx - tw / 2, top + full * 1.25, cx + tw / 2, top + full * 1.25, rnd, 1.4)}" fill="none" stroke="${th.accent}" stroke-width="${f1(base * 0.18)}" stroke-linecap="round"/>`;
      if (pg.sub) head += put(c, cx, top + base * 3.6 + base, fit(pg.sub, base * 1.05, room, m), ` fill="${th.ink}"`, pg.sub, { mid: true, flip: other(pg.sub) });
    }
    if (head && pg.at !== undefined) head = `<g data-line="${pg.at}" pointer-events="bounding-box">${head}</g>`;
    const tag = N > 1 ? `${st.tag ? `${st.tag} · ` : ''}${words.page.replace('{n}', () => String(i + 1)).replace('{all}', () => String(N))}` : st.tag;
    if (tag) { const tw = m(tag, base * 0.85) + base * 1.4, x0 = W - right - tw; head += `<path d="${handBox(x0, base * 0.5, tw, base * 1.6, rnd, 0.8, 6)}" fill="none" stroke="${th.box}" stroke-width="1.3"/>${put(c, x0 + tw / 2, base * 0.5 + base * 1.1, base * 0.85, ` fill="${th.ink}"`, tag, { mid: true, flip: readsFromRight(tag) !== c.rtl })}`; }
    if (st.footer) head += `<path d="${handLine(left, H - base * 2.2, W - right, H - base * 2.2, rnd, 1)}" fill="none" stroke="${th.ink}" stroke-width="1.2"/>${put(c, left + (W - left - right) / 2, H - base * 0.9, fit(st.footer, base * 0.95, W - left - right, m), ` fill="${th.ink}"`, st.footer, { mid: true, flip: readsFromRight(st.footer) !== c.rtl })}`;
    return { w: W, h: H, ...(pg.told.size ? { told: [...pg.told] } : {}), svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="'${font.family}', 'Segoe Print', cursive">${c.rtl ? `<g transform="matrix(-1 0 0 1 ${W} 0)">` : ''}${bg}${head}${pg.svg.join('')}${c.rtl ? '</g>' : ''}</svg>` };
  });
}
