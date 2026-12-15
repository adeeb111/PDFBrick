// The sketch engine: what a hand-drawn page means. It reads a Draw page (pen strokes, boxes, words, tables, pictures)
// and finds the parts of a layout in it: boxes (sections and columns), a header and a footer, pictures (a box with an
// X through it), buttons (a small box with a word), headings and lines of text (scribbled lines), links (an underlined
// word) and tables (a grid). It works offline and by rules, so a guess can be wrong: the check step shows every part
// with a tag and lets the person correct it before anything is made. The same parts then become a web page, a sheet,
// slides, a document or a tidy drawing (sketch-out.ts).
import type { DPage, DInk } from './model';

export type Kind = 'box' | 'header' | 'footer' | 'picture' | 'heading' | 'text' | 'button' | 'link' | 'table' | 'skip';
export const KINDS: Kind[] = ['box', 'header', 'footer', 'picture', 'heading', 'text', 'button', 'link', 'table', 'skip'];

export interface Piece {
  /** lasting id: the first item it was read from (so a correction stays put while the drawing is the same) */
  id: string;
  kind: Kind;
  x: number; y: number; w: number; h: number;
  /** real words: typed text, or what the person gave in the check step; none for a scribble */
  text?: string;
  /** a scribbled paragraph: how many lines */
  lines?: number;
  /** a table's cells */
  rows?: string[][];
  /** a table whose first row is not a heading */
  plain?: boolean;
  /** where a button, link or picture goes */
  href?: string;
  /** a picture's own image (a picture on the page) */
  src?: string;
  /** the items it was read from */
  from: string[];
  /** a guess the rules were not sure of (shown as such in the check step) */
  unsure?: boolean;
}
export interface Fix { kind?: Kind; text?: string; href?: string }
export interface Node extends Piece { kids: Node[] }

// ---------------------------------------------------------------- strokes
interface R { x: number; y: number; w: number; h: number }
type Stroke = { id: string; k: 'rect' | 'oval' | 'h' | 'v' | 'diag' | 'scribble' | 'mark'; r: R; up?: boolean; thick: number };
const bbox = (pts: [number, number, number][]): R => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of pts) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return { x: a, y: b, w: c - a, h: d - b };
};
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** What one pen stroke is: a closed box or oval, a straight line (across, down or slanted), a scribbled line of
 *  text, or something else. */
export function strokeKind(k: Pick<DInk, 'id' | 'pts'>): Stroke {
  const pts = k.pts, r = bbox(pts), thick = pts.reduce((s, p) => s + (p[2] || 2), 0) / Math.max(1, pts.length);
  const out = (kk: Stroke['k'], up?: boolean): Stroke => ({ id: k.id, k: kk, r, thick, ...(up == null ? {} : { up }) });
  if (pts.length < 2) return out('mark');
  const a = pts[0], z = pts[pts.length - 1], chord = dist(a, z), big = Math.max(r.w, r.h);
  let len = 0; for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
  /* a scribble: wider than tall, going up and down as it goes along (counted past a little shake of the hand, so a
     smoothed wave counts and a wobbly straight line does not) */
  if (r.w > r.h * 2.2 && r.h >= 3 && r.h < 48 && turns(pts, Math.max(1.5, r.h * 0.25)) >= 3) return out('scribble');
  /* a line: every point close to the line from the first to the last */
  if (chord > 12) {
    const dx = (z[0] - a[0]) / chord, dy = (z[1] - a[1]) / chord;
    const dev = Math.max(...pts.map(p => Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx)));
    if (dev < Math.max(5, chord * 0.07) && len < chord * 1.1) {
      const ax = Math.abs(z[0] - a[0]), ay = Math.abs(z[1] - a[1]);
      return ax > ay * 4 ? out('h') : ay > ax * 4 ? out('v') : out('diag', (z[1] - a[1]) * (z[0] - a[0]) < 0);
    }
  }
  /* closed: it ends near where it began and went round */
  if (r.w > 14 && r.h > 10 && chord < Math.max(14, big * 0.22) && len > (r.w + r.h) * 1.5) {
    const m = Math.min(r.w, r.h) * 0.16 + 3;
    const edge = pts.filter(([x, y]) => Math.min(x - r.x, r.x + r.w - x, y - r.y, r.y + r.h - y) < m).length / pts.length;
    return out(edge > 0.72 ? 'rect' : 'oval');
  }
  return out('mark');
}
/** How often a stroke turns from going down to going up (or back), ignoring swings smaller than `min`. */
function turns(pts: [number, number, number][], min: number) {
  let n = 0, dir = 0, hi = pts[0][1], lo = pts[0][1];
  for (const [, y] of pts) {
    if (dir !== -1) { hi = Math.max(hi, y); if (hi - y > min) { if (dir === 1) n++; dir = -1; lo = y; continue; } }
    if (dir !== 1) { lo = Math.min(lo, y); if (y - lo > min) { if (dir === -1) n++; dir = 1; hi = y; } }
  }
  return n;
}

// ---------------------------------------------------------------- reading the page
const inside = (a: R, b: R, slack = 6) => a.x >= b.x - slack && a.y >= b.y - slack && a.x + a.w <= b.x + b.w + slack && a.y + a.h <= b.y + b.h + slack;
const overlapX = (a: R, b: R) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
const overlapY = (a: R, b: R) => Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const area = (a: R) => a.w * a.h;
const PICWORDS = /^\s*(x|image|img|picture|photo|pic|bild|imagen|صورة|ছবি|图片|图像)\s*$/i;

/** The parts of the page's layout, with the person's corrections (`fixes`, by piece id) applied. */
export function recognise(p: DPage, fixes: Map<string, Fix> = new Map()): Piece[] {
  const live = <T extends { hide?: boolean }>(l: T[]) => l.filter(x => !x.hide);
  const strokes = live(p.ink).filter(k => k.kind === 'pen' || k.kind === 'marker').map(strokeKind);
  const used = new Set<string>();
  const out: Piece[] = [];
  const add = (q: Piece) => { out.push(q); for (const f of q.from) used.add(f); return q; };

  /* boxes made in Draw (or by Tidy shapes) count as drawn boxes; one that says "picture" is a picture */
  const drawnBoxes: (Stroke & { text?: string })[] = [];
  for (const b of live(p.boxes)) {
    const r = { x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h }, txt = b.text?.trim() ?? '';
    if (PICWORDS.test(txt)) { add({ id: b.id, kind: 'picture', ...r, from: [b.id] }); continue; }
    if (b.shape === 'box' || b.shape === 'circle' || b.shape === 'diamond' || b.shape === 'slant') drawnBoxes.push({ id: b.id, k: b.shape === 'circle' ? 'oval' : 'rect', r, thick: 2, ...(txt ? { text: txt } : {}) });
    else add({ id: b.id, kind: 'box', ...r, ...(txt ? { text: txt } : {}), from: [b.id] });
  }
  for (const x of live(p.texts)) {
    const size = x.size ?? 12, lines = x.text.split('\n'), w = Math.max(...lines.map(l => l.length)) * size * 0.55, h = lines.length * size * 1.25;
    add({ id: x.id, kind: size >= 19 || (x.b && size >= 14) ? 'heading' : 'text', x: x.x, y: x.y - size, w, h, text: x.text, from: [x.id] });
  }
  for (const tb of live(p.tables)) {
    const w = tb.cols.reduce((s, c) => s + c, 0), h = tb.rows.length * ((tb.fs ?? 10) * 2);
    add({ id: tb.id, kind: 'table', x: tb.x, y: tb.y, w, h, rows: tb.rows.map(r => [...r]), ...(tb.header ? {} : { plain: true }), from: [tb.id] });
  }
  for (const pc of live(p.pics)) add({ id: pc.id, kind: 'picture', x: pc.x, y: pc.y, w: pc.w, h: pc.h, src: pc.src, from: [pc.id] });

  /* drawn boxes; a box crossed by two slanted lines is a picture */
  const rects: (Stroke & { text?: string })[] = [...drawnBoxes, ...strokes.filter(s => s.k === 'rect' || s.k === 'oval')];
  const diags = strokes.filter(s => s.k === 'diag');
  for (const s of rects) {
    const xs = diags.filter(d => !used.has(d.id) && inside(d.r, s.r, 10) && d.r.w > s.r.w * 0.4 && d.r.h > s.r.h * 0.4);
    const cross = xs.find(a => xs.some(b => b !== a && b.up !== a.up));
    if (cross) { const other = xs.find(b => b !== cross && b.up !== cross.up)!; add({ id: s.id, kind: 'picture', ...s.r, from: [s.id, cross.id, other.id] }); }
  }
  /* an X drawn on its own is a picture spot as large as the X */
  for (const a of diags) {
    if (used.has(a.id)) continue;
    const b = diags.find(d => d !== a && !used.has(d.id) && d.up !== a.up && overlapX(a.r, d.r) > Math.min(a.r.w, d.r.w) * 0.6 && overlapY(a.r, d.r) > Math.min(a.r.h, d.r.h) * 0.6);
    if (b) { const x = Math.min(a.r.x, b.r.x), y = Math.min(a.r.y, b.r.y); add({ id: a.id, kind: 'picture', x, y, w: Math.max(a.r.x + a.r.w, b.r.x + b.r.w) - x, h: Math.max(a.r.y + a.r.h, b.r.y + b.r.h) - y, from: [a.id, b.id], unsure: true }); }
  }

  /* grids: a drawn box with lines across and down inside it, or lines on their own that cross */
  const hs = strokes.filter(s => s.k === 'h'), vs = strokes.filter(s => s.k === 'v');
  for (const s of rects) {
    if (used.has(s.id)) continue;
    const ih = hs.filter(l => !used.has(l.id) && inside(l.r, s.r, 8) && l.r.w > s.r.w * 0.6);
    const iv = vs.filter(l => !used.has(l.id) && inside(l.r, s.r, 8) && l.r.h > s.r.h * 0.6);
    if (ih.length + iv.length >= 2 && (ih.length || iv.length)) add(grid(s.id, s.r, ih, iv, [s.id]));
  }
  const freeH = hs.filter(l => !used.has(l.id)), freeV = vs.filter(l => !used.has(l.id));
  const crossing = (h: Stroke, v: Stroke) => v.r.x > h.r.x - 8 && v.r.x < h.r.x + h.r.w + 8 && h.r.y > v.r.y - 8 && h.r.y < v.r.y + v.r.h + 8;
  const gh = freeH.filter(h => freeV.filter(v => crossing(h, v)).length >= 2), gv = freeV.filter(v => gh.filter(h => crossing(h, v)).length >= 2);
  /* (lines that cross, directly or through others, make one grid: two drawn apart are two tables) */
  const left = new Set([...gh, ...gv]);
  while (left.size) {
    const group: Stroke[] = [[...left][0]]; left.delete(group[0]);
    for (const l of group) for (const o of [...left]) if (l.k !== o.k && (l.k === 'h' ? crossing(l, o) : crossing(o, l))) { group.push(o); left.delete(o); }
    const h = group.filter(l => l.k === 'h'), v = group.filter(l => l.k === 'v'); if (h.length < 2 || v.length < 2) continue;
    const x = Math.min(...group.map(l => l.r.x)), y = Math.min(...group.map(l => l.r.y));
    add(grid(h[0].id, { x, y, w: Math.max(...group.map(l => l.r.x + l.r.w)) - x, h: Math.max(...group.map(l => l.r.y + l.r.h)) - y }, h, v, []));
  }

  /* the other drawn boxes: a small one is a button, a larger one a part of the page */
  for (const s of rects) {
    if (used.has(s.id)) continue;
    const small = s.r.h <= 64 && s.r.w <= 280 && s.r.w >= s.r.h * 1.3 && !s.text?.includes('\n');
    add({ id: s.id, kind: small ? 'button' : 'box', ...s.r, ...(s.text ? { text: s.text } : {}), from: [s.id], ...(small ? { unsure: true } : {}) });
  }

  /* scribbled lines of text: strokes on one line joined; a taller or bolder one is a heading */
  const scr = strokes.filter(s => s.k === 'scribble' && !used.has(s.id)).sort((a, b) => a.r.y - b.r.y || a.r.x - b.r.x);
  const lines: { ids: string[]; r: R; thick: number }[] = [];
  for (const s of scr) {
    const l = lines.find(q => overlapY(q.r, s.r) > Math.min(q.r.h, s.r.h) * 0.5 && s.r.x - (q.r.x + q.r.w) < Math.max(30, q.r.h * 2.5) && q.r.x - (s.r.x + s.r.w) < Math.max(30, q.r.h * 2.5));
    if (l) { const x = Math.min(l.r.x, s.r.x), y = Math.min(l.r.y, s.r.y); l.r = { x, y, w: Math.max(l.r.x + l.r.w, s.r.x + s.r.w) - x, h: Math.max(l.r.y + l.r.h, s.r.y + s.r.h) - y }; l.ids.push(s.id); l.thick = Math.max(l.thick, s.thick); }
    else lines.push({ ids: [s.id], r: { ...s.r }, thick: s.thick });
  }
  const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] ?? 0; };
  const mh = med(lines.map(l => l.r.h)), mt = med(lines.map(l => l.thick));
  const heads = lines.filter(l => lines.length > 1 && (l.r.h >= mh * 1.5 || l.thick >= mt * 1.6));
  /* plain lines close under each other make one paragraph */
  const plain = lines.filter(l => !heads.includes(l)), paras: { ids: string[]; r: R; n: number }[] = [];
  for (const l of plain) {
    const q = paras.find(p => l.r.y - (p.r.y + p.r.h) < Math.max(14, l.r.h * 1.6) && l.r.y >= p.r.y && overlapX(p.r, l.r) > Math.min(p.r.w, l.r.w) * 0.5);
    if (q) { const x = Math.min(q.r.x, l.r.x); q.r = { x, y: q.r.y, w: Math.max(q.r.x + q.r.w, l.r.x + l.r.w) - x, h: l.r.y + l.r.h - q.r.y }; q.ids.push(...l.ids); q.n++; }
    else paras.push({ ids: [...l.ids], r: { ...l.r }, n: 1 });
  }
  for (const h of heads) add({ id: h.ids[0], kind: 'heading', ...h.r, from: h.ids });
  for (const q of paras) add({ id: q.ids[0], kind: 'text', ...q.r, lines: q.n, from: q.ids });

  /* an underlined word or line of text is a link */
  for (const l of hs.filter(s => !used.has(s.id))) {
    const over = out.find(q => (q.kind === 'text' || q.kind === 'heading') && l.r.y - (q.y + q.h) > -6 && l.r.y - (q.y + q.h) < 16 && overlapX(q, l.r) > Math.min(q.w, l.r.w) * 0.6);
    if (over) { over.kind = 'link'; over.from.push(l.id); used.add(l.id); }
  }

  /* a wide part across the top is the header, one across the bottom the footer */
  const parts = out.filter(q => q.kind !== 'skip');
  if (parts.length > 2) {
    const L = Math.min(...parts.map(q => q.x)), T = Math.min(...parts.map(q => q.y)), W = Math.max(...parts.map(q => q.x + q.w)) - L, H = Math.max(...parts.map(q => q.y + q.h)) - T;
    for (const q of parts.filter(q => q.kind === 'box' && q.w >= W * 0.7 && q.h < H * 0.25)) {
      if (q.y - T < H * 0.12) q.kind = 'header';
      else if (T + H - (q.y + q.h) < H * 0.12) q.kind = 'footer';
    }
  }
  /* the person's corrections win */
  for (const q of out) {
    const f = fixes.get(q.id); if (!f) continue;
    if (f.kind) { q.kind = f.kind; delete q.unsure; }
    if (f.text != null) q.text = f.text;
    if (f.href != null) q.href = f.href;
  }
  return out;
}

/** A grid's table: a row between each two lines across, a column between each two lines down; words written in a
 *  cell (typed text or a box's words) put in it. */
function grid(id: string, r: R, ih: Stroke[], iv: Stroke[], from: string[]): Piece {
  const ys = [r.y, ...ih.map(l => l.r.y + l.r.h / 2), r.y + r.h].sort((a, b) => a - b).filter((y, i, a) => i === 0 || y - a[i - 1] > 8);
  const xs = [r.x, ...iv.map(l => l.r.x + l.r.w / 2), r.x + r.w].sort((a, b) => a - b).filter((x, i, a) => i === 0 || x - a[i - 1] > 8);
  const rows = Array.from({ length: Math.max(1, ys.length - 1) }, () => Array.from({ length: Math.max(1, xs.length - 1) }, () => ''));
  return { id, kind: 'table', ...r, rows, from: [...from, ...ih.map(l => l.id), ...iv.map(l => l.id)], cells: { xs, ys } } as Piece & { cells: { xs: number[]; ys: number[] } };
}

/** The words written in a grid's cells go into its table (and are then part of it, not text of their own). */
function fillCells(given: Piece[]): Piece[] {
  /* (into copies of the grids: the same parts are made into a page, then a sheet, without their words added twice) */
  const pieces = given.map(q => (q.kind === 'table' && (q as Piece & { cells?: unknown }).cells ? { ...q, rows: q.rows!.map(r => [...r]), from: [...q.from] } : q));
  const tables = pieces.filter(q => q.kind === 'table' && (q as Piece & { cells?: unknown }).cells);
  const taken = new Set<Piece>();
  for (const tb of tables) {
    const { xs, ys } = (tb as Piece & { cells: { xs: number[]; ys: number[] } }).cells;
    for (const q of pieces) {
      if (q === tb || q.text == null || !inside(q, tb, 4)) continue;
      const cx = q.x + q.w / 2, cy = q.y + q.h / 2;
      const c = xs.findIndex((x, i) => i < xs.length - 1 && cx >= x && cx < xs[i + 1]), r = ys.findIndex((y, i) => i < ys.length - 1 && cy >= y && cy < ys[i + 1]);
      if (r >= 0 && c >= 0) { tb.rows![r][c] = tb.rows![r][c] ? `${tb.rows![r][c]} ${q.text}` : q.text; tb.from.push(...q.from); taken.add(q); }
    }
  }
  return pieces.filter(q => !taken.has(q));
}

// ---------------------------------------------------------------- layout
const CONTAINS: Kind[] = ['box', 'header', 'footer', 'button', 'link'];
/** The parts as a tree: each in the smallest box round it, the kids of each in reading order (rows top to bottom,
 *  left to right within a row). A button or link takes the words written in it as its own. */
export function layout(pieces: Piece[]): Node[] {
  const ps = fillCells(pieces).filter(q => q.kind !== 'skip');
  const nodes = ps.map(q => ({ ...q, from: [...q.from], kids: [] as Node[] }));
  const top: Node[] = [];
  for (const n of nodes) {
    const box = nodes.filter(m => m !== n && CONTAINS.includes(m.kind) && area(m) > area(n) && inside(n, m, 6)).sort((a, b) => area(a) - area(b))[0];
    (box ? box.kids : top).push(n);
  }
  for (const n of nodes) {
    if ((n.kind === 'button' || n.kind === 'link') && n.kids.length) {
      if (n.text == null) { const w = n.kids.find(k => k.text != null); if (w) n.text = w.text; }
      n.from.push(...n.kids.flatMap(k => k.from)); n.kids = [];
    }
    n.kids = order(n.kids);
  }
  return order(top);
}

/** Reading order: rows from the top; a part beside another (overlapping it up and down) is in its row. */
export function rows(ns: Node[]): Node[][] {
  const s = [...ns].sort((a, b) => a.y - b.y), out: { bottom: number; top: number; items: Node[] }[] = [];
  for (const n of s) {
    const r = out[out.length - 1];
    if (r && n.y < r.bottom - Math.min(n.h, r.bottom - r.top) * 0.4) { r.items.push(n); r.bottom = Math.max(r.bottom, n.y + n.h); }
    else out.push({ top: n.y, bottom: n.y + n.h, items: [n] });
  }
  return out.map(r => r.items.sort((a, b) => a.x - b.x));
}
const order = (ns: Node[]) => rows(ns).flat();
