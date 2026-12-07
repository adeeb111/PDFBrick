/* Visual Notes' pages: the sections laid out in columns (each in the shortest column, never on top of another; a
   section that does not fit goes on to the next page, split between its blocks if it is taller than a page), then
   drawn as SVG on paper with a hand-drawn line: boxes that wobble a little, a star by each heading, doodles by the
   callouts, tables ruled by hand. The same writing always gives the same drawing (the wobble is seeded). */
import type { Page, Section, Block, Callout, Run } from './parse';
import { runs } from './parse';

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
export interface Drawn { svg: string; w: number; h: number }
/** The words the drawing shows of its own (callout titles), in the chosen language. */
export interface Words { remember: string; tip: string; takeaway: string; warning: string; definition: string; page: string }

/* ---------------------------------------------------------------- words in lines */
interface Word { t: string; w: number; b?: boolean; hl?: boolean; code?: boolean; space: number }
interface Line { words: Word[]; w: number }
/** Words with their marks wrapped to a width. */
function wrapRuns(rs: Run[], width: number, size: number, m: Measure): Line[] {
  const words: Word[] = [];
  for (const r of rs) for (const t of r.t.split(/(\s+)/)) {
    if (!t) continue;
    if (/^\s+$/.test(t)) { if (words.length) words[words.length - 1].space = m(' ', size, r); continue; }
    words.push({ t, w: m(t, size, r), ...(r.b ? { b: true } : {}), ...(r.hl ? { hl: true } : {}), ...(r.code ? { code: true } : {}), space: 0 });
  }
  const lines: Line[] = []; let cur: Line = { words: [], w: 0 };
  for (const wd of words) {
    /* a word longer than the line is cut where it must be */
    if (wd.w > width) { const per = Math.max(1, Math.floor((wd.t.length * width) / wd.w) - 1); for (let k = 0; k < wd.t.length; k += per) { const piece = { ...wd, t: wd.t.slice(k, k + per), w: m(wd.t.slice(k, k + per), size, wd), space: k + per >= wd.t.length ? wd.space : 0 }; if (cur.words.length && cur.w + piece.w > width) { lines.push(cur); cur = { words: [], w: 0 }; } cur.words.push(piece); cur.w += piece.w + piece.space; } continue; }
    if (cur.words.length && cur.w + wd.w > width) { lines.push(cur); cur = { words: [], w: 0 }; }
    cur.words.push(wd); cur.w += wd.w + wd.space;
  }
  if (cur.words.length) lines.push(cur);
  return lines.length ? lines : [{ words: [], w: 0 }];
}

/* ---------------------------------------------------------------- the hand */
function seeded(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296 - 0.5; }; }
const f1 = (n: number) => n.toFixed(1);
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
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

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
interface Ctx { W: number; H: number; base: number; lh: number; th: Theme; st: Style; m: Measure; words: Words; family: string; fs: number }
interface Placed { svg: string; h: number }
/** A block drawn at the top of a box `w` wide, with its height. */
function drawBlock(b: Block, x: number, y: number, w: number, c: Ctx, seed: string): Placed {
  const { lh, th, m } = c, size = c.base, rnd = seeded(seed), amp = 0.9;
  const textAt = (lines: Line[], x0: number, y0: number, sz: number, colour = th.ink, lhh = lh, room = 0) => lines.map((ln, i) => {
    /* a line in a right-to-left script (Arabic, Hebrew) is laid from the right, its words in their own order */
    const rtl = ln.words.some(wd => /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(wd.t));
    let xx = rtl ? x0 + Math.max(room, ln.w) : x0, out = '';
    const base = y0 + i * lhh + sz * 0.95;
    for (const wd of ln.words) {
      if (rtl) xx -= wd.w;
      if (wd.hl) out += `<rect x="${f1(xx - 2)}" y="${f1(base - sz * 0.82)}" width="${f1(wd.w + 4 + (wd.space && ln.words[ln.words.indexOf(wd) + 1]?.hl ? wd.space : 0))}" height="${f1(sz * 1.05)}" rx="3" fill="${th.hl}"/>`;
      out += `<text x="${f1(xx)}" y="${f1(base)}" font-size="${f1(wd.code ? sz * 0.86 : sz)}"${wd.b ? ` font-weight="700" fill="${th.accent}"` : ` fill="${colour}"`}${wd.code ? ' font-family="ui-monospace, Consolas, monospace"' : ''}>${esc(wd.t)}</text>`;
      xx = rtl ? xx - wd.space : xx + wd.w + wd.space;
    }
    return out;
  }).join('');
  switch (b.k) {
    case 'p': { const ls = wrapRuns(runs(b.text), w, size, m); return { svg: textAt(ls, x, y, size, th.ink, lh, w), h: ls.length * lh }; }
    case 'list': {
      let yy = y, svg = '';
      b.items.forEach((it, i) => {
        const ind = it.depth * size * 1.3, mark = b.ordered && !it.depth ? `${b.items.slice(0, i + 1).filter(q => !q.depth).length}.` : it.depth ? '–' : '•', mw = Math.max(m(mark, size), size * 0.9) + size * 0.4;
        const ls = wrapRuns(runs(it.text), w - ind - mw, size, m);
        /* a bullet is drawn (a hand's dot reads too small in most hand fonts) */
        svg += (mark === '•' ? `<circle cx="${f1(x + ind + size * 0.3)}" cy="${f1(yy + size * 0.62)}" r="${f1(size * 0.14)}" fill="${th.ink}"/>` : `<text x="${f1(x + ind)}" y="${f1(yy + size * 0.95)}" font-size="${f1(size)}" fill="${b.ordered ? th.accent : th.ink}">${mark}</text>`) + textAt(ls, x + ind + mw, yy, size, th.ink, lh, w - ind - mw);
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
        cells.forEach((ls, j) => { svg += textAt(ls, xs[j] + pad, yy + pad * 0.6, sz, i === 0 ? th.head : j === 0 ? th.accent : th.ink, tlh).replace(/<text /g, i === 0 ? '<text font-weight="700" ' : '<text '); });
        yy += rh;
        lines += handLine(x, yy, x + w, yy, rnd, 0.6);
      });
      for (const xx of xs) lines += handLine(xx, y, xx, yy, rnd, 0.6);
      lines += handLine(x, y, x + w, y, rnd, 0.6);
      return { svg: `${svg}<path d="${lines}" fill="none" stroke="${th.box}" stroke-width="1.2" stroke-linecap="round"/>`, h: yy - y };
    }
    case 'code': {
      const sz = size * 0.8, clh = sz * 1.35, per = Math.max(10, Math.floor((w - sz) / (sz * 0.6))), ls = b.text.split('\n').flatMap(l => (l.length > per ? l.match(new RegExp(`.{1,${per}}`, 'g'))! : [l]));
      const h = ls.length * clh + sz * 1.2;
      return { svg: `<path d="${handBox(x, y, w, h, rnd, amp, 6)}" fill="none" stroke="${th.box}" stroke-width="1.1" stroke-dasharray="6 5"/>${ls.map((l, i) => `<text x="${f1(x + sz * 0.6)}" y="${f1(y + sz * 0.6 + i * clh + sz)}" font-size="${f1(sz)}" font-family="ui-monospace, Consolas, monospace" fill="${th.ink}" xml:space="preserve">${esc(l)}</text>`).join('')}`, h };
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
        + `<g transform="translate(${f1(x + size * 0.6)},${f1(y + size * 0.5)}) scale(${f1(ic / 40)})"><path d="${DOODLE[b.kind]}" fill="${b.kind === 'remember' ? (th.dark ? 'none' : 'rgba(255,214,0,.45)') : 'none'}" stroke="${icol}" stroke-width="${f1(2.2 * 40 / ic * (ic / 40))}" stroke-linecap="round" stroke-linejoin="round"/></g>`
        + `<text x="${f1(tx)}" y="${f1(y + size * 0.4 + sz * 0.95)}" font-size="${f1(sz * 1.05)}" font-weight="700" fill="${th.accent}">${esc(title)}</text>`
        + textAt(ls, tx, y + size * 0.4 + lh, sz, th.ink, lh, tw), h };
    }
  }
}
/** A flow (A --> B, A -- yes --> B) drawn in rows by its steps: what comes first on the left. */
function flow(src: string, x: number, y: number, w: number, c: Ctx, rnd: () => number): Placed {
  const edges: { a: string; b: string; label: string }[] = [], names: string[] = [];
  const name = (s: string) => { const m = /^([\w-]+)\s*[[({]+\s*(.*?)\s*[\])}]+$/.exec(s.trim()); const id = m ? m[1] : s.trim(); const label = m ? m[2] : s.trim(); if (!names.includes(id)) names.push(id); labels.set(id, labels.get(id) && !m ? labels.get(id)! : label); return id; };
  const labels = new Map<string, string>();
  for (const l of src.split('\n')) {
    if (/^\s*(graph|flowchart)\b/i.test(l) || !l.trim()) continue;
    const parts = l.split(/\s*(?:--\s*(.+?)\s*-->|-->|->|==>)\s*/);
    if (parts.length < 2) { name(l); continue; }
    for (let i = 0; i + 2 < parts.length + 1; i += 2) { if (parts[i + 2] === undefined) break; edges.push({ a: name(parts[i]), b: name(parts[i + 2]), label: parts[i + 1] ?? '' }); }
  }
  if (!names.length) return { svg: '', h: 0 };
  const depth = new Map<string, number>(); for (const n of names) depth.set(n, 0);
  for (let k = 0; k < names.length; k++) for (const e of edges) if (e.a !== e.b && depth.get(e.b)! < depth.get(e.a)! + 1 && depth.get(e.a)! < names.length) depth.set(e.b, depth.get(e.a)! + 1);
  const layers = Math.max(...depth.values()) + 1, sz = c.base * 0.9, bh = sz * 2.1, gapX = w / layers;
  const byLayer = Array.from({ length: layers }, (_, i) => names.filter(n => depth.get(n) === i));
  const rowsN = Math.max(...byLayer.map(l => l.length)), gapY = bh * 1.7, h = rowsN * gapY;
  const pos = new Map<string, { cx: number; cy: number; bw: number }>();
  byLayer.forEach((l, i) => l.forEach((n, j) => { const bw = Math.min(gapX * 0.78, c.m(labels.get(n)!, sz) + sz * 1.4); pos.set(n, { cx: x + gapX * (i + 0.5), cy: y + (h - l.length * gapY) / 2 + gapY * (j + 0.5), bw }); }));
  let svg = '';
  for (const e of edges) {
    const a = pos.get(e.a)!, b = pos.get(e.b)!; if (!a || !b) continue;
    const x1 = a.cx + a.bw / 2, x2 = b.cx - b.bw / 2, y1 = a.cy, y2 = b.cy;
    const back = x2 <= x1, sx = back ? a.cx : x1, sy = back ? a.cy + bh / 2 : y1, ex = back ? b.cx : x2, ey = back ? b.cy + bh / 2 : y2;
    const d = back ? `M${f1(sx)},${f1(sy)}C${f1(sx)},${f1(sy + bh)} ${f1(ex)},${f1(ey + bh)} ${f1(ex)},${f1(ey)}` : handLine(sx, sy, ex - 2, ey, rnd, 0.8);
    const ang = back ? -Math.PI / 2 : Math.atan2(ey - sy, ex - sx), ah = sz * 0.55;
    svg += `<path d="${d}" fill="none" stroke="${c.th.ink}" stroke-width="1.6" stroke-linecap="round"/><path d="M${f1(ex - ah * Math.cos(ang - 0.45))},${f1(ey - ah * Math.sin(ang - 0.45))}L${f1(ex)},${f1(ey)}L${f1(ex - ah * Math.cos(ang + 0.45))},${f1(ey - ah * Math.sin(ang + 0.45))}" fill="none" stroke="${c.th.ink}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (e.label) svg += `<text x="${f1((sx + ex) / 2)}" y="${f1((sy + ey) / 2 - sz * 0.35 + (back ? bh * 0.75 : 0))}" font-size="${f1(sz * 0.8)}" text-anchor="middle" fill="${c.th.ink}">${esc(e.label)}</text>`;
  }
  for (const [n, p] of pos) svg += `<path d="${handBox(p.cx - p.bw / 2, p.cy - bh / 2, p.bw, bh, rnd, 0.8, bh / 2)}" fill="${c.th.paper}" stroke="${c.th.box}" stroke-width="1.6"/><text x="${f1(p.cx)}" y="${f1(p.cy + sz * 0.35)}" font-size="${f1(sz)}" text-anchor="middle" fill="${c.th.ink}">${esc(labels.get(n)!)}</text>`;
  return { svg, h };
}

/** A section's height (with its heading and box) at a width; drawn the same way, so the two always agree. */
function drawSection(s: Section, x: number, y: number, w: number, c: Ctx, seed: string): Placed {
  const { base } = c, head = s.title ? base * 1.9 : 0, pad = base * 0.75;
  const plainCallout = !s.title && s.blocks.length === 1 && s.blocks[0].k === 'callout';
  let yy = y + head + (plainCallout ? 0 : pad), body = '';
  for (const [i, b] of s.blocks.entries()) { const d = drawBlock(b, x + (plainCallout ? 0 : pad), yy, w - (plainCallout ? 0 : pad * 2), c, `${seed}.${i}`); body += d.svg; yy += d.h + base * 0.55; }
  if (s.blocks.length) yy -= base * 0.55;
  const h = yy - y + (plainCallout ? 0 : pad), rnd = seeded(seed);
  const star = s.title ? `<g transform="translate(${f1(x)},${f1(y + base * 0.18)}) scale(${f1(base * 1.05 / 40)})"><path d="${DOODLE.star}" fill="${c.th.accent}" stroke="${c.th.accent}" stroke-width="2" stroke-linejoin="round"/></g><text x="${f1(x + base * 1.5)}" y="${f1(y + base * 1.08)}" font-size="${f1(base * 1.2)}" fill="${c.th.head}">${esc(s.title)}</text>` : '';
  const box = plainCallout || !s.blocks.length ? '' : `<path d="${handBox(x, y + head, w, h - head, rnd, 1, 12)}" fill="none" stroke="${c.th.box}" stroke-width="1.5" stroke-linecap="round"/>`;
  return { svg: `<g data-line="${s.line}" pointer-events="bounding-box">${star}${box}${body}</g>`, h };
}

/** Draws the pages. Sections flow on to more pages when they do not fit (so there can be more pages than written). */
export function drawNotes(pages: Page[], st: Style, words: Words, m: Measure): Drawn[] {
  const [W, H] = SIZES[st.size] ?? SIZES.post, th = THEMES.find(x => x.id === st.theme) ?? THEMES[0], font = FONTS[st.font] ?? FONTS.kalam;
  const base = Math.round(Math.min(W, H * 1.25) * 0.0185 * font.scale), lh = base * 1.38;
  const ms: Measure = (s, z, o) => m(s, z, o);
  const c: Ctx = { W, H, base, lh, th, st, m: ms, words, family: font.family, fs: font.scale };
  const left = (st.spiral ? base * 3.2 : base * 1.8) + (st.margin ? base * 1.2 : 0), right = base * 1.8, top = base * 1.4, foot = st.footer ? base * 2.6 : base * 1.4;
  const cols = st.cols || (W >= 700 ? 2 : 1), gutter = base * 1.3, cw = (W - left - right - gutter * (cols - 1)) / cols;
  const out: { title: string; sub: string; svg: string[] }[] = [];
  for (const p of pages) {
    let pg = { title: p.title, sub: p.sub, svg: [] as string[] }, bottoms: number[] = [];
    const headH = (q: typeof pg) => (q.title ? base * 3.6 : 0) + (q.sub ? lh * 1.3 : 0) + base * 0.6;
    const start = () => { bottoms = Array(cols).fill(top + headH(pg)); };
    const newPage = () => { out.push(pg); pg = { title: p.title, sub: '', svg: [] }; start(); };
    start();
    const queue = [...p.sections];
    while (queue.length) {
      const s = queue.shift()!, wide = s.wide || cols === 1 || s.blocks.some(b => b.k === 'table' && Math.max(b.head.length, ...b.rows.map(r => r.length)) > 3 && cols > 1 && cw < base * 22);
      const w = wide ? W - left - right : cw, d = drawSection(s, 0, 0, w, c, `${p.title}|${s.title}|${s.line}`);
      const col = wide ? 0 : bottoms.indexOf(Math.min(...bottoms)), y = wide ? Math.max(...bottoms) : bottoms[col];
      const limit = H - foot, empty = bottoms.every(b => b === top + headH(pg));
      if (y + d.h > limit && !empty) { newPage(); queue.unshift(s); continue; }
      if (y + d.h > limit && empty && s.blocks.length > 1) {
        /* taller than a page: as many of its blocks as fit here, the rest goes on */
        let n = s.blocks.length - 1;
        while (n > 1 && y + drawSection({ ...s, blocks: s.blocks.slice(0, n) }, 0, 0, w, c, 'x').h > limit) n--;
        queue.unshift({ ...s, blocks: s.blocks.slice(n) });
        queue.unshift({ ...s, blocks: s.blocks.slice(0, n) });
        continue;
      }
      const x = wide ? left : left + col * (cw + gutter);
      pg.svg.push(drawSection(s, x, y, w, c, `${p.title}|${s.title}|${s.line}`).svg);
      const nb = y + d.h + base * 1.1;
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
      const tsz = base * 2.4, tw = m(pg.title, tsz, { bold: true }), cx = left + (W - left - right) / 2;
      head += `<text x="${f1(cx)}" y="${f1(top + tsz)}" font-size="${f1(tsz)}" font-weight="700" text-anchor="middle" fill="${th.head}">${esc(pg.title)}</text>`;
      head += `<path d="${handLine(cx - tw / 2, top + tsz * 1.25, cx + tw / 2, top + tsz * 1.25, rnd, 1.4)}" fill="none" stroke="${th.accent}" stroke-width="${f1(base * 0.18)}" stroke-linecap="round"/>`;
      if (pg.sub) head += `<text x="${f1(cx)}" y="${f1(top + base * 3.6 + base)}" font-size="${f1(base * 1.05)}" text-anchor="middle" fill="${th.ink}">${esc(pg.sub)}</text>`;
    }
    const tag = N > 1 ? `${st.tag ? `${st.tag} · ` : ''}${words.page.replace('{n}', String(i + 1)).replace('{all}', String(N))}` : st.tag;
    if (tag) { const tw = m(tag, base * 0.85) + base * 1.4, x0 = W - right - tw; head += `<path d="${handBox(x0, base * 0.5, tw, base * 1.6, rnd, 0.8, 6)}" fill="none" stroke="${th.box}" stroke-width="1.3"/><text x="${f1(x0 + tw / 2)}" y="${f1(base * 0.5 + base * 1.1)}" font-size="${f1(base * 0.85)}" text-anchor="middle" fill="${th.ink}">${esc(tag)}</text>`; }
    if (st.footer) head += `<path d="${handLine(left, H - base * 2.2, W - right, H - base * 2.2, rnd, 1)}" fill="none" stroke="${th.ink}" stroke-width="1.2"/><text x="${f1(left + (W - left - right) / 2)}" y="${f1(H - base * 0.9)}" font-size="${f1(base * 0.95)}" text-anchor="middle" fill="${th.ink}">${esc(st.footer)}</text>`;
    return { w: W, h: H, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="'${font.family}', 'Segoe Print', cursive">${bg}${head}${pg.svg.join('')}</svg>` };
  });
}
