// Check slides: what an audience would trip over before a talk. Items running off the slide, text too small to read
// from the back of a room, items nearly but not quite lined up, and text with too little contrast. Nearly lined-up
// items can be lined up in one go; the rest is said, slide by slide.
import type { DPage } from '../draw/model';

export type Issue = { page: number; kind: 'off' | 'small' | 'align' | 'contrast'; id: string; detail?: number };
/** A slide's items as rectangles (left, top, width, height), with their text size and colours when they have them. */
type Item = { id: string; kind: 'box' | 'frame' | 'pic'; l: number; t: number; w: number; h: number; sizes: number[]; colors: string[]; fill?: string };

const SMALL = 12, NEAR = 4;

function itemsOf(p: DPage): Item[] {
  const out: Item[] = [];
  const own = (l?: string, id?: string) => l !== 'notes' && !(id ?? '').startsWith('LY');
  for (const b of p.boxes) if (own(b.layer, b.id)) out.push({ id: b.id, kind: 'box', l: b.x - b.w / 2, t: b.y - b.h / 2, w: b.w, h: b.h, sizes: b.text.trim() ? [b.fs ?? 14] : [], colors: b.text.trim() ? [b.color ?? '#16181D'] : [], fill: b.fill });
  for (const f of p.frames) {
    if (!own(f.layer, f.id) || f.flow) continue;
    const text = f.html.replace(/<[^>]*>/g, '').trim();
    const sizes = text ? [...f.html.matchAll(/font-size:\s*([\d.]+)px/g)].map(m => Number(m[1])).filter(n => n > 0) : [];
    const colors = text ? [...f.html.matchAll(/(?:^|[;"\s])color:\s*(#[0-9a-fA-F]{6})/g)].map(m => m[1]) : [];
    out.push({ id: f.id, kind: 'frame', l: f.x, t: f.y, w: f.w, h: f.h, sizes: text && !sizes.length ? [14] : sizes, colors: text && !colors.length ? ['#16181D'] : colors, fill: f.fill });
  }
  for (const q of p.pics) if (own(q.layer, q.id)) out.push({ id: q.id, kind: 'pic', l: q.x, t: q.y, w: q.w, h: q.h, sizes: [], colors: [] });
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
      const back = it.fill && HEX6.test(it.fill) ? it.fill : bg && HEX6.test(bg) ? bg : '#FFFFFF';
      const worst = it.colors.filter(c => HEX6.test(c)).map(c => contrast(c, back)).sort((a, b) => a - b)[0];
      if (worst !== undefined && worst < 3) out.push({ page: i, kind: 'contrast', id: it.id, detail: Math.round(worst * 10) / 10 });
    }
    /* left edges a hair apart: one is lined up with the first of them */
    for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
      const d = Math.abs(items[a].l - items[b].l);
      if (d > 0.5 && d <= NEAR && !out.some(x => x.kind === 'align' && x.id === items[b].id)) out.push({ page: i, kind: 'align', id: items[b].id, detail: items[a].l });
    }
  });
  return out;
}

/** Lines up the items found nearly lined up: each moved so its left edge is where the other one's is. */
export function lineUp(p: DPage, issues: Issue[]): number {
  let n = 0;
  for (const x of issues) {
    if (x.kind !== 'align' || x.detail === undefined) continue;
    const b = p.boxes.find(q => q.id === x.id); if (b) { b.x = x.detail + b.w / 2; n++; continue; }
    const f = p.frames.find(q => q.id === x.id) ?? p.pics.find(q => q.id === x.id); if (f) { f.x = x.detail; n++; }
  }
  return n;
}
