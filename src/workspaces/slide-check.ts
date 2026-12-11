// Check slides: what an audience would trip over before a talk. Items running off the slide, text too small to read
// from the back of a room, items nearly but not quite lined up, and text with too little contrast. Nearly lined-up
// items can be lined up in one go; the rest is said, slide by slide.
import type { DPage } from '../draw/model';
import { INK } from '../draw/display';

export type Issue = { page: number; kind: 'off' | 'small' | 'align' | 'contrast'; id: string; detail?: number; /** lined up down the slide (its top moves), not across it */ down?: boolean };
/** A slide's items as rectangles (left, top, width, height), with their text size and colours when they have them. */
type Item = { id: string; kind: 'box' | 'frame' | 'pic' | 'other'; l: number; t: number; w: number; h: number; sizes: number[]; colors: string[]; fill?: string; /** kept as PowerPoint wrote it, or locked: never moved */ fixed?: boolean };

const SMALL = 12, NEAR = 4;

function itemsOf(p: DPage): Item[] {
  const out: Item[] = [];
  const own = (l?: string, id?: string) => l !== 'notes' && !(id ?? '').startsWith('LY');
  /* a box's words are drawn in ink at its own size or 11 (its colour is its outline's), on its fill or white */
  for (const b of p.boxes) if (own(b.layer, b.id)) out.push({ id: b.id, kind: 'box', l: b.x - b.w / 2, t: b.y - b.h / 2, w: b.w, h: b.h, sizes: b.text.trim() ? [b.fs || 11] : [], colors: b.text.trim() ? [INK] : [], fill: b.fill && b.fill !== 'none' ? b.fill : '#FFFFFF', fixed: !!b.lock || b.id.startsWith('KP') });
  for (const f of p.frames) {
    if (!own(f.layer, f.id) || f.flow) continue;
    const text = f.html.replace(/<[^>]*>/g, '').trim();
    /* the sizes of words there are (an empty paragraph's size is not read) */
    const d = new DOMParser().parseFromString(`<body>${f.html}</body>`, 'text/html');
    const sizes = text ? [...d.body.querySelectorAll<HTMLElement>('[style*="font-size"]')].filter(e => (e.textContent ?? '').trim()).map(e => parseFloat(e.style.fontSize)).filter(n => n > 0) : [];
    /* (colour set here is written rgb(r, g, b) by the browser; a file's is #rrggbb) */
    const colors = text ? [...f.html.matchAll(/(?:^|[;"\s])color:\s*(#[0-9a-fA-F]{6}|rgba?\(\s*\d+[,\s]+\d+[,\s]+\d+)/g)].map(m => (m[1].startsWith('#') ? m[1] : `#${m[1].replace(/^rgba?\(\s*/, '').split(/[,\s]+/).map(v => Math.min(255, Number(v)).toString(16).padStart(2, '0')).join('')}`)) : [];
    out.push({ id: f.id, kind: 'frame', l: f.x, t: f.y, w: f.w, h: f.h, sizes: text && !sizes.length ? [14] : sizes, colors: text && !colors.length ? ['#16181D'] : colors, fill: f.fill, fixed: !!f.lock || f.id.startsWith('KP') });
  }
  for (const q of p.pics) if (own(q.layer, q.id)) out.push({ id: q.id, kind: 'pic', l: q.x, t: q.y, w: q.w, h: q.h, sizes: [], colors: [], fixed: !!q.lock || q.id.startsWith('KP') });
  /* tables and single words: read for size and place, never moved */
  for (const x of p.tables) if (own(x.layer, x.id)) out.push({ id: x.id, kind: 'other', l: x.x, t: x.y, w: x.cols.reduce((a, b) => a + b, 0), h: (x.fs ?? 10) * 2.1 * x.rows.length, sizes: x.rows.some(r => r.some(c => c.trim())) ? [x.fs ?? 10] : [], colors: [], fixed: true });
  for (const x of p.texts) if (own(x.layer, x.id) && x.text.trim()) { const s = x.size ?? 12, lines = x.text.split('\n'); out.push({ id: x.id, kind: 'other', l: x.x, t: x.y - s, w: Math.max(...lines.map(l => l.length)) * s * 0.5, h: s * 1.3 * lines.length, sizes: [s], colors: [], fixed: true }); }
  return out;
}

const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
/** The contrast of two colours, 1 to 21 (WCAG). */
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const HEX6 = /^#[0-9a-fA-F]{6}$/;

/** What is wrong on each slide. `size`: the slide's size in points (a page may have its own). */
export function checkSlides(pages: DPage[], size: (i: number) => { w: number; h: number }): Issue[] {
  const out: Issue[] = [];
  pages.forEach((p, i) => {
    const { w: W, h: H } = size(i), items = itemsOf(p), bg = p.covers.find(c => c.id.startsWith('CV:bg'))?.fill;
    for (const it of items) {
      /* more than a little outside: an item meant to bleed off the edge is usually a picture, so pictures may */
      if (it.kind !== 'pic' && (it.l < -2 || it.t < -2 || it.l + it.w > W + 2 || it.t + it.h > H + 2)) out.push({ page: i, kind: 'off', id: it.id });
      const small = Math.min(...it.sizes);
      if (it.sizes.length && small < SMALL) out.push({ page: i, kind: 'small', id: it.id, detail: small });
      /* the colour behind the words: its own fill, or the top shape or picture under its middle, or the slide's */
      const cx = it.l + it.w / 2, cy = it.t + it.h / 2, inside = (r: { l: number; t: number; w: number; h: number }) => cx >= r.l && cx <= r.l + r.w && cy >= r.t && cy <= r.t + r.h;
      const under = [...p.covers.filter(c => !c.id.startsWith('CV:bg')).map(c => ({ l: c.x, t: c.y, w: c.w, h: c.h, fill: c.fill as string | undefined })), ...items.filter((o, n) => o !== it && (o.kind === 'box' || o.kind === 'pic' || (o.kind === 'frame' && !!o.fill && n < items.indexOf(it)))).map(o => ({ l: o.l, t: o.t, w: o.w, h: o.h, fill: o.kind === 'pic' ? 'pic' : o.fill }))].filter(inside).pop();
      if (!(it.fill && HEX6.test(it.fill)) && under?.fill === 'pic') continue;
      const back = it.fill && HEX6.test(it.fill) ? it.fill : under?.fill && HEX6.test(under.fill) ? under.fill : bg && HEX6.test(bg) ? bg : '#FFFFFF';
      /* (large words read at 3 to 1, others need 4.5: WCAG) */
      const worst = it.colors.filter(c => HEX6.test(c)).map(c => contrast(c, back)).sort((a, b) => a - b)[0];
      if (worst !== undefined && worst < (small >= 18 ? 3 : 4.5)) out.push({ page: i, kind: 'contrast', id: it.id, detail: Math.round(worst * 10) / 10 });
    }
    /* edges and middles a hair apart: each group of them is lined up on one (the first that stays, or one kept as it is) */
    const apart = (a: Item, b: Item) => a.l + a.w <= b.l || b.l + b.w <= a.l || a.t + a.h <= b.t || b.t + b.h <= a.t;
    for (const down of [false, true]) {
      const to = new Map<string, number>(), stays = new Set<string>(), pos = (q: Item) => to.get(q.id) ?? (down ? q.t : q.l), len = (q: Item) => (down ? q.h : q.w);
      for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
        /* the near edge, the middle and the far edge (0, 1/2, 1): a pair lined up on one of them is lined up. Items one
           over the other (words on a shape) only by their left edges; text's height is its words', so only by its top */
        const A = items[a], B = items[b], tall = [A, B].every(q => q.kind === 'box' || q.kind === 'pic'), at = (q: Item, f: number) => pos(q) + f * len(q);
        const ways = apart(A, B) ? (down && !tall ? [0] : [0, 0.5, 1]) : down ? [] : [0], gap = (f: number) => Math.abs(at(A, f) - at(B, f));
        if (!ways.length || ways.some(f => gap(f) <= 0.1)) continue;
        /* (near as they stand, too: 100, 103, 106 all go to 100, though 106 is 6 from where 103 goes) */
        const was = (f: number) => Math.abs((down ? A.t : A.l) + f * len(A) - (down ? B.t : B.l) - f * len(B));
        const f = ways.reduce((m, q) => (gap(q) < gap(m) ? q : m)); if (gap(f) > NEAR && was(f) > NEAR) continue;
        /* the one moved is never one kept as PowerPoint wrote it or locked (it can be the one lined up with) */
        let [keep, move] = B.fixed || (stays.has(B.id) && !stays.has(A.id)) ? [B, A] : [A, B];
        if (to.has(keep.id) && !to.has(move.id) && !move.fixed) { /* the first already moves: this one goes to the same edge */ }
        else if (to.has(move.id) || move.fixed) { if (keep.fixed || to.has(keep.id) || stays.has(keep.id)) continue; [keep, move] = [move, keep]; }
        const edge = at(keep, f) - f * len(move);
        stays.add(keep.id); to.set(move.id, edge);
        out.push({ page: i, kind: 'align', id: move.id, detail: edge, ...(down ? { down } : {}) });
      }
    }
  });
  return out;
}

/** Lines up the items found nearly lined up: each moved to where the other one's edge or middle is. */
export function lineUp(p: DPage, issues: Issue[]): number {
  let n = 0;
  for (const x of issues) {
    if (x.kind !== 'align' || x.detail === undefined) continue;
    const b = p.boxes.find(q => q.id === x.id); if (b) { if (x.down) b.y = x.detail + b.h / 2; else b.x = x.detail + b.w / 2; n++; continue; }
    const f = p.frames.find(q => q.id === x.id) ?? p.pics.find(q => q.id === x.id); if (f) { if (x.down) f.y = x.detail; else f.x = x.detail; n++; }
  }
  return n;
}
