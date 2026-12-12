// A drawing page turned into simple primitives. The editor draws them as SVG and the PDF
// flattener writes the same primitives as vector PDF, so what you see is what gets saved.
import { StandardFontEmbedder, StandardFonts } from 'pdf-lib';
import { styled, bow, usedTypes } from './linktypes';
import { bbOf, type BB, type DPage, type DBox, type DInk, type DLink, type DTable } from './model';
import { elbowRoute, straightRoute, type Pt, type Route } from './geometry';
import { locale } from '../i18n/i18n';
import { GLYPH, GFILL, GHOLE, GTOP } from './glyphs';
import './device-sets'; /* the Developer pack's icons join GLYPH */

/** op: how solid a shape's outline and fill are (0 to 1; none: solid), as SVG's fill- and stroke-opacity and the
 *  PDF's ca and CA draw it. */
export type Prim = ({ op?: number }) & (
  | { t: 'rect'; id: string; x: number; y: number; w: number; h: number; r: number; stroke: string; fill: string | null; sw: number; double?: boolean }
  | { t: 'ellipse'; id: string; cx: number; cy: number; rx: number; ry: number; stroke: string; fill: string | null; sw: number }
  | { t: 'poly'; id: string; pts: Pt[]; stroke: string; sw: number; dash?: 'dash' | 'dot'; arrowEnd?: boolean; arrowStart?: boolean; alpha?: number; smooth?: boolean; fill?: string; /** closed outlines cut out of the fill (even-odd) */ holes?: Pt[][] }
  | { t: 'text'; id: string; x: number; y: number; s: string; size: number; color: string; bold?: boolean; anchor: 'start' | 'middle'; mono?: boolean }
  | { t: 'image'; id: string; x: number; y: number; w: number; h: number; src: string }
  /** a shaped word of rich text, laid out by the browser (Edit text boxes); y is the baseline */
  | { t: 'run'; id: string; x: number; y: number; s: string; size: number; color: string; font: string; spacing?: number; /** the width the word has on screen: drawn no wider (narrowed) */ fit?: number;
    /** a word inside a link, and its width, for the link's area */ href?: string; w?: number;
    /** the first word of a heading (h1 to h3): the document's bookmarks */ outline?: { level: number; title: string; /** a cross-reference's name for the heading (Write) */ hid?: string } }
  /** a rich text box; the browser lays it out (foreignObject on screen, runs in the PDF) */
  | { t: 'frame'; id: string; x: number; y: number; w: number; h: number; html: string; border?: string; fill?: string }
  /** a device icon: SVG path data on a 24 x 24 grid, drawn into the square (x, y, size) */
  | { t: 'glyph'; id: string; x: number; y: number; size: number; d: string; hole?: string; top?: string; filled: boolean; color: string });

export const INK = '#16181D';
/** The colour words and lines have on this page when they were given none: light on a slide with a dark background. */
export const pageInk = (p: DPage) => { const c = p.covers?.find(q => q.id.startsWith('CV:bg'))?.fill, n = c && /^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : 0xffffff; return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 110 ? '#F2F4F7' : INK; };
export const NOTE_FILL = '#FFF4C2', NOTE_INK = '#3D3517';

/** How far round a right-angle link's two boxes other boxes are looked at as things to route round (points). */
const ROUTE_NEAR = 240;

/** Whether a line from a to b goes through a box (however thin). */
export function crosses(a: Pt, b: Pt, o: { left: number; right: number; top: number; bottom: number }): boolean {
  if ((a.x <= o.left && b.x <= o.left) || (a.x >= o.right && b.x >= o.right) || (a.y <= o.top && b.y <= o.top) || (a.y >= o.bottom && b.y >= o.bottom)) return false;
  if (b.x > o.left && b.x < o.right && b.y > o.top && b.y < o.bottom) return true;
  const dx = b.x - a.x, dy = b.y - a.y;
  let t0 = 0, t1 = 1;
  if (dx) { const u = (o.left - a.x) / dx, v = (o.right - a.x) / dx; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
  if (dy) { const u = (o.top - a.y) / dy, v = (o.bottom - a.y) / dy; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
  return t1 > t0;
}
/** What linkRoute needs from a page, worked out once when many links are routed (toPrims). */
export interface RouteCtx { byId: Map<string, DBox>; rects: (BB & { id?: string })[]; grid: Map<string, number[]> }
const CELL = 200;
export function routeCtx(p: DPage): RouteCtx {
  const rect = (x: number, y: number, w: number, h: number) => ({ left: x, right: x + w, top: y, bottom: y + h });
  const rects = [...p.boxes.map(b => ({ ...bbOf(b), id: b.id })),
    ...p.tables.map(t => rect(t.x, t.y, t.cols.reduce((a, c) => a + c, 0), ROW_H(t) * t.rows.length)),
    ...p.pics.map(i => rect(i.x, i.y, i.w, i.h)), ...(p.frames ?? []).map(f => rect(f.x, f.y, f.w, f.h))];
  // which things lie in each 200 pt square, so the ones near a line are found without going through them all
  const grid = new Map<string, number[]>();
  rects.forEach((r, i) => {
    const x1 = Math.floor(r.left / CELL), x2 = Math.floor(r.right / CELL), y1 = Math.floor(r.top / CELL), y2 = Math.floor(r.bottom / CELL);
    if ((x2 - x1 + 1) * (y2 - y1 + 1) > 400) { const k = 'big'; const g = grid.get(k); if (g) g.push(i); else grid.set(k, [i]); return; }
    for (let x = x1; x <= x2; x++) for (let y = y1; y <= y2; y++) { const k = `${x} ${y}`, g = grid.get(k); if (g) g.push(i); else grid.set(k, [i]); }
  });
  return { byId: new Map(p.boxes.map(b => [b.id, b])), rects, grid };
}
function nearRects(ctx: RouteCtx, a: BB): (BB & { id?: string })[] {
  const seen = new Set<number>(ctx.grid.get('big') ?? []);
  const x1 = Math.floor(a.left / CELL), x2 = Math.floor(a.right / CELL), y1 = Math.floor(a.top / CELL), y2 = Math.floor(a.bottom / CELL);
  if ((x2 - x1 + 1) * (y2 - y1 + 1) > ctx.grid.size) return ctx.rects;
  for (let x = x1; x <= x2; x++) for (let y = y1; y <= y2; y++) for (const i of ctx.grid.get(`${x} ${y}`) ?? []) seen.add(i);
  return [...seen].map(i => ctx.rects[i]);
}

export function linkRoute(p: DPage, l: DLink, ctx?: RouteCtx): Route | null {
  const A = ctx ? ctx.byId.get(l.a) : p.boxes.find(b => b.id === l.a), B = ctx ? ctx.byId.get(l.b) : p.boxes.find(b => b.id === l.b);
  if (!A || !B) return null;
  // a link from a box to itself: a small loop off its top right corner
  if (A.id === B.id) {
    const x = A.x + A.w / 2, y = A.y - A.h / 2, r = Math.max(8, Math.min(18, A.h / 2));
    return { pts: [{ x: x - r, y }, { x: x - r, y: y - r * 1.6 }, { x: x + r * 1.6, y: y - r * 1.6 }, { x: x + r * 1.6, y: y + r }, { x, y: y + r }], mid: { x: x + r * 1.6, y: y - r * 1.6 }, axis: null };
  }
  if (l.curve === 'elbow') {
    // routed round boxes, and round tables, pictures and text frames on the page too
    const c = ctx ?? routeCtx(p), not = (o: { id?: string }) => o.id !== A.id && o.id !== B.id;
    // only what lies near the two boxes is routed round (a page of thousands of boxes took seconds per redraw); a route
    // that still reaches past that area is worked out again with everything
    const a = bbOf(A), b = bbOf(B), m = ROUTE_NEAR + Math.abs(l.em || 0);
    const area = { left: Math.min(a.left, b.left) - m, right: Math.max(a.right, b.right) + m, top: Math.min(a.top, b.top) - m, bottom: Math.max(a.bottom, b.bottom) + m };
    const near = nearRects(c, area).filter(o => not(o) && o.right > area.left && o.left < area.right && o.bottom > area.top && o.top < area.bottom);
    if (near.length >= c.rects.length - 2) return elbowRoute(A, B, l, c.rects.filter(not));
    const r = elbowRoute(A, B, l, near);
    const inside = r.pts.every(q => q.x > area.left + 24 && q.x < area.right - 24 && q.y > area.top + 24 && q.y < area.bottom - 24);
    return inside ? r : elbowRoute(A, B, l, c.rects.filter(not));
  }
  const r = straightRoute(A, B, l);
  /* a straight line never runs under a third box (TopoDraw's dodge, hunt T2-007): it bends, the least that clears
     every box, and gets its straight shape back when the boxes move away. Lines pinned to ports are left as drawn */
  if (l.ja || l.jb || l.radio || styled(l).curved) return r;
  const c = ctx ?? routeCtx(p), a = r.pts[0], z = r.pts[1];
  const area = { left: Math.min(a.x, z.x) - 4, right: Math.max(a.x, z.x) + 4, top: Math.min(a.y, z.y) - 4, bottom: Math.max(a.y, z.y) + 4 };
  const others = nearRects(c, area).filter(o => o.id !== A.id && o.id !== B.id && o.right > area.left && o.left < area.right && o.bottom > area.top && o.top < area.bottom);
  if (!others.length) return r;
  const hits = (pts: Pt[]) => others.filter(o => pts.some((q, i) => i > 0 && crosses(pts[i - 1], q, o))).length;
  const line = Array.from({ length: 31 }, (_, i) => ({ x: a.x + (z.x - a.x) * i / 30, y: a.y + (z.y - a.y) * i / 30 }));
  if (!hits(line)) return r;
  const L = Math.hypot(z.x - a.x, z.y - a.y) || 1, nx = -(z.y - a.y) / L, ny = (z.x - a.x) / L;
  const curve = (k: number) => { const v = { x: (a.x + z.x) / 2 + nx * k * L, y: (a.y + z.y) / 2 + ny * k * L }; return Array.from({ length: 31 }, (_, i) => { const t = i / 30, u = 1 - t; return { x: u * u * a.x + 2 * t * u * v.x + t * t * z.x, y: u * u * a.y + 2 * t * u * v.y + t * t * z.y }; }); };
  let best: Pt[] | null = null, bestN = hits(line);
  for (const g of [0.12, 0.18, 0.25, 0.33, 0.42, 0.52, 0.65]) {
    for (const side of [1, -1]) { const pts = curve(g * side), n = hits(pts); if (n < bestN) { best = pts; bestN = n; } }
    if (best && !bestN) break;
  }
  return best ? { pts: best, mid: best[15], axis: null } : r;
}

type FontName = Parameters<typeof StandardFontEmbedder.for>[0];
const fonts = { reg: StandardFontEmbedder.for(StandardFonts.Helvetica as unknown as FontName), bold: StandardFontEmbedder.for(StandardFonts.HelveticaBold as unknown as FontName) };
const charW = new Map<string, number>();
/** How wide a line is in the font the PDF draws box text in (Helvetica), letter by letter as the PDF places them;
 *  a letter that font lacks counts as 0.6 em, a wide letter (Chinese, Japanese, Korean) as 1 em. */
export function textWidth(t: string, size: number, bold = true): number {
  let n = 0;
  for (const ch of t) {
    const key = (bold ? 'b' : 'r') + ch;
    let w = charW.get(key);
    if (w === undefined) {
      if (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFF00-\uFF60]/.test(ch)) w = 1;
      else { try { w = (bold ? fonts.bold : fonts.reg).widthOfTextAtSize(ch, 1); } catch { w = 0.6; } }
      charW.set(key, w);
    }
    n += w;
  }
  return n * size;
}

function boxPrims(b: DBox, ink: string): Prim[] {
  // fill 'none': a see-through shape (an outline only, as PowerPoint shapes can be)
  const stroke = b.color || '#1F5FD6', fill = b.fill === 'none' ? null : b.fill ?? '#FFFFFF', sw = 1.5;
  /* the shape fades, its words stay solid */
  const op = b.op !== undefined && b.op < 1 ? { op: Math.max(0, b.op) } : {};
  const out: Prim[] = [];
  if (b.icon && GLYPH[b.icon]) {
    // a device: the icon fills the box, its name sits under it (a clear area behind keeps it readable over lines)
    const size = Math.min(b.w, b.h), fs = b.fs || 10;
    out.push({ t: 'rect', id: b.id, x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h, r: 4, stroke: 'none', fill: b.fill ?? null, sw: 0, ...op });
    out.push({ t: 'glyph', id: b.id, x: b.x - size / 2, y: b.y - size / 2, size, d: GLYPH[b.icon], hole: GHOLE[b.icon], top: GTOP[b.icon], filled: GFILL.has(b.icon), color: stroke, ...op });
    // up to three lines under the icon; a longer name ends its third line with …
    const nl = (b.text || '').split('\n').filter(Boolean), shown = nl.length > 3 ? [...nl.slice(0, 2), `${nl[2]}…`] : nl;
    shown.forEach((s, i) => out.push({ t: 'text', id: b.id, x: b.x, y: b.y + b.h / 2 + fs * 1.15 + i * fs * 1.25, s, size: fs, color: ink, bold: b.b ?? true, anchor: 'middle' }));
    return out;
  }
  if (b.shape === 'circle') out.push({ t: 'ellipse', id: b.id, cx: b.x, cy: b.y, rx: b.w / 2, ry: b.h / 2, stroke, fill, sw, ...op });
  else if (b.shape === 'stamp') out.push({ t: 'ellipse', id: b.id, cx: b.x, cy: b.y, rx: b.w / 2, ry: b.h / 2, stroke, fill, sw: 2, ...op });
  else if (b.shape === 'diamond' || b.shape === 'slant') {
    const l = b.x - b.w / 2, r = b.x + b.w / 2, t = b.y - b.h / 2, d = b.y + b.h / 2, k = Math.min(b.w * 0.18, b.h * 0.6);
    const pts = b.shape === 'diamond' ? [{ x: b.x, y: t }, { x: r, y: b.y }, { x: b.x, y: d }, { x: l, y: b.y }, { x: b.x, y: t }] : [{ x: l + k, y: t }, { x: r, y: t }, { x: r - k, y: d }, { x: l, y: d }, { x: l + k, y: t }];
    out.push({ t: 'poly', id: b.id, pts, stroke, sw, fill: fill ?? undefined, ...op });
  }
  // a thin bar (a waterfall, a legend key) keeps square ends: the corner never rounds more than a quarter of a side
  else out.push({ t: 'rect', id: b.id, x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h, r: b.shape === 'router' ? b.h / 2.5 : Math.min(6, b.w / 4, b.h / 4), stroke, fill, sw, double: b.shape === 'router' || b.shape === 'server' || b.shape === 'switch', ...op });
  const size = b.fs || 11, bold = b.b ?? true;
  // the text wraps to the box's width, and lines that do not fit its height end in … (never spilling over the
  // outline onto its neighbours). Lines are measured in the font the PDF draws them in; a word longer than the box is
  // broken where it reaches the edge
  const em = (t: string) => textWidth(t, size, bold);
  const room = Math.max(size * 3, b.w - 10);
  const pieces = (w: string) => { if (em(w) <= room) return [w]; const out: string[] = []; let cur = ''; for (const ch of w) { if (cur && em(cur + ch) > room) { out.push(cur); cur = ch; } else cur += ch; } if (cur) out.push(cur); return out; };
  const wrap = (t: string) => { const out: string[] = []; let cur = ''; for (const w of t.split(' ').flatMap(pieces)) { const next = cur ? `${cur} ${w}` : w; if (em(next) <= room || !cur) cur = next; else { out.push(cur); cur = w; } } out.push(cur); return out; };
  const props = Object.entries(b.props || {}).filter(([, v]) => v).slice(0, 3).map(([k, v]) => `${k}: ${v}`);
  let lines = (b.text || '').split('\n').filter((s, _i, a) => s || a.length === 1).flatMap(wrap);
  const fit = Math.max(1, Math.floor((b.h - 4) / (size * 1.3)) - props.length);
  if (lines.length > fit) { lines = lines.slice(0, fit); lines[fit - 1] = `${lines[fit - 1].replace(/.$/u, '')}…`; }
  const all = [...lines, ...props];
  const lh = size * 1.3, top = b.y - ((all.length - 1) * lh) / 2 + size * 0.35;
  all.forEach((s, i) => out.push({ t: 'text', id: b.id, x: b.x, y: top + i * lh, s, size: i < lines.length ? size : size * 0.85, color: i < lines.length ? (b.shape === 'stamp' ? stroke : fill ? INK : ink) : fill || ink === INK ? '#5B6270' : ink, bold: i < lines.length && (b.b ?? true), anchor: 'middle' }));
  return out;
}

/** A wireless link as TopoDraw draws it (topogram 40_radio_links): a wave between the two boxes that swells in and out,
 *  and three broadcast arcs off each end like a radio symbol. Plain polylines, so the PDF draws the same thing. */
export function radioPrims(id: string, a: Pt, b: Pt, color: string, op?: number): Prim[] {
  const o = op !== undefined && op < 1 ? { op: Math.max(0, op) } : {};
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy), out: Prim[] = [];
  if (L < 8) return out;
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux, gap = Math.min(22, L / 4), start = gap, end = L - gap;
  const wave: Pt[] = [];
  for (let t = start; t <= end + 0.01; t += 1.5) {
    const amp = 4 * Math.min(1, (t - start) / 14, (end - t) / 14), off = amp * Math.sin((t - start) / 4.5);
    wave.push({ x: a.x + ux * t + nx * off, y: a.y + uy * t + ny * off });
  }
  if (wave.length > 1) out.push({ t: 'poly', id, pts: wave, stroke: color, sw: 1.6, ...o });
  for (const [p, dir] of [[a, 1], [b, -1]] as const) {
    const ang = Math.atan2(dy * dir, dx * dir), cx = p.x + Math.cos(ang) * 2, cy = p.y + Math.sin(ang) * 2;
    for (let k = 0; k < 3; k++) {
      const R = 5 + k * 5, arc: Pt[] = [];
      for (let i = 0; i <= 8; i++) { const t = ang - 0.7 + (1.4 * i) / 8; arc.push({ x: cx + Math.cos(t) * R, y: cy + Math.sin(t) * R }); }
      out.push({ t: 'poly', id, pts: arc, stroke: color, sw: 1.3, alpha: 0.95 - k * 0.28, ...o });
    }
  }
  return out;
}

/** The link-type legend: only the types used on this page, in a framed list (it is saved and printed with the page). */
export function legendPrims(p: DPage, at: { x: number; y: number }): Prim[] {
  const used = usedTypes(p);
  if (!used.length) return [];
  const id = 'legend', w = 170, h = 12 + used.length * 18, out: Prim[] = [];
  out.push({ t: 'rect', id, x: at.x, y: at.y, w, h, r: 6, stroke: '#C9CED6', fill: '#FFFFFF', sw: 0.75 });
  used.forEach((t, k) => {
    const y = at.y + 15 + k * 18, seg = [{ x: at.x + 10, y }, { x: at.x + 42, y }];
    if (t.double) { out.push({ t: 'poly', id, pts: seg, stroke: t.color, sw: 6 }, { t: 'poly', id, pts: seg, stroke: '#FFFFFF', sw: 1.6 }); }
    else out.push({ t: 'poly', id, pts: seg, stroke: t.color, sw: t.width, dash: t.dash || undefined });
    out.push({ t: 'text', id, x: at.x + 50, y: y + 3.5, s: t.name, size: 10, color: INK, anchor: 'start' });
  });
  return out;
}

/** A line's words centred on its middle: no wider than the gap between its two ends (shortened with … when the gap is
 *  narrower), above the line, or under it when a box or another line's words are in the way. */
function labelPrim(p: DPage, l: DLink, pts: Pt[], mid: Pt, placed: { x1: number; y1: number; x2: number; y2: number }[], color: string): Prim {
  const room = Math.max(40, Math.abs(pts[pts.length - 1].x - pts[0].x) - 8);
  let s = l.label!;
  if (textWidth(s, 10, false) > room) { while (s.length > 1 && textWidth(`${s}…`, 10, false) > room) s = s.slice(0, -1).trimEnd(); s = `${s}…`; }
  const w = textWidth(s, 10, false);
  const hit = (q: { x1: number; y1: number; x2: number; y2: number }) => placed.some(o => o.x1 < q.x2 && o.x2 > q.x1 && o.y1 < q.y2 && o.y2 > q.y1) ||
    p.boxes.some(b => b.x - b.w / 2 < q.x2 && b.x + b.w / 2 > q.x1 && b.y - b.h / 2 < q.y2 && b.y + b.h / 2 + (b.icon ? (b.fs || 10) * 1.4 : 0) > q.y1);
  /* a line bowed downwards keeps its words under the bow, so two bowed lines between the same boxes never share a spot */
  const cy = (pts[0].y + pts[pts.length - 1].y) / 2, down = mid.y > cy + 1;
  const spots = (down ? [mid.y + 13, mid.y + 25, mid.y - 5, mid.y - 17] : [mid.y - 5, mid.y - 17, mid.y + 13, mid.y + 25]).map(y => ({ y, r: { x1: mid.x - w / 2, y1: y - 8, x2: mid.x + w / 2, y2: y + 2 } }));
  const at = spots.find(c => !hit(c.r)) ?? spots[0];
  placed.push(at.r);
  return { t: 'text', id: l.id, x: mid.x, y: at.y, s, size: 10, color, anchor: 'middle' };
}

/** A footer's date kept up to date. */
const today = (html: string) => html.replace(/(<span\b[^>]*data-field="datetime1"[^>]*>)[^<]*(?=<)/, (_w, a) => a + new Date().toLocaleDateString(locale()));
/** The page without its hidden items (Arrange ▸ Hide): they are not drawn, printed or exported; a hidden box takes its
 *  lines with it. The page itself when nothing is hidden. */
export function withoutHidden(p: DPage): DPage {
  if (!hasHidden(p)) return p;
  const gone = new Set([...p.boxes, ...p.texts, ...p.notes, ...p.links, ...p.ink, ...(p.tables ?? []), ...(p.pics ?? []), ...(p.frames ?? [])].filter(x => (x as { hide?: boolean }).hide).map(x => x.id));
  return { ...p, boxes: p.boxes.filter(x => !gone.has(x.id)), texts: p.texts.filter(x => !gone.has(x.id)), notes: p.notes.filter(x => !gone.has(x.id)), links: p.links.filter(x => !gone.has(x.id) && !gone.has(x.a) && !gone.has(x.b)), ink: p.ink.filter(x => !gone.has(x.id)), tables: (p.tables ?? []).filter(x => !gone.has(x.id)), pics: (p.pics ?? []).filter(x => !gone.has(x.id)), frames: (p.frames ?? []).filter(x => !gone.has(x.id)) };
}
const hasHidden = (p: DPage) => [p.boxes, p.texts, p.notes, p.links, p.ink, p.tables ?? [], p.pics ?? [], p.frames ?? []].some(l => (l as { hide?: boolean }[]).some(x => x.hide));

const inkOp = (k: DInk) => (k.op !== undefined && k.op < 1 ? Math.max(0, k.op) : 1);
export function toPrims(p: DPage, opts: { notes?: boolean; drawing?: boolean } = {}): Prim[] {
  p = withoutHidden(p);
  const showNotes = opts.notes !== false, showDrawing = opts.drawing !== false, ink = pageInk(p), soft = ink === INK ? '#3F4652' : ink;
  const out: Prim[] = [];
  const on = (layer?: string) => (layer === 'notes' ? showNotes : showDrawing);
  // covers hide original page content under replaced text, so they come first
  for (const c of p.covers || []) out.push({ t: 'rect', id: c.id, x: c.x, y: c.y, w: c.w, h: c.h, r: 0, stroke: c.fill, fill: c.fill, sw: 0 });
  for (const pic of p.pics || []) if (on(pic.layer)) out.push({ t: 'image', id: pic.id, x: pic.x, y: pic.y, w: pic.w, h: pic.h, src: pic.src });
  // highlighter strokes sit under everything else
  for (const k of p.ink) if (k.kind === 'hl' && on(k.layer)) out.push({ t: 'poly', id: k.id, pts: k.pts.map(q => ({ x: q[0], y: q[1] })), stroke: k.col, sw: k.pts[0]?.[2] ?? 12, alpha: 0.35 * inkOp(k), smooth: true });
  const rc = routeCtx(p);
  // where line labels went, so a later one does not land on an earlier one
  const placed: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const curvedBetween = new Map<string, DLink[]>();
  for (const x of p.links) if (styled(x).curved) { const k = [x.a, x.b].sort().join(' '); const g = curvedBetween.get(k); if (g) g.push(x); else curvedBetween.set(k, [x]); }
  if (showDrawing) for (const l of p.links) {
    const r = linkRoute(p, l, rc);
    if (!r) continue;
    /* a see-through line: the line and its arrow heads fade, its words stay solid */
    const lop = l.op !== undefined && l.op < 1 ? { op: Math.max(0, l.op) } : {};
    if (l.radio) {
      out.push(...radioPrims(l.id, r.pts[0], r.pts[r.pts.length - 1], l.color || '#1F5FD6', l.op));
      if (l.label) {
        // the words sit clear of the wave, on its outer side (away from the middle of the drawing, where the other
        // lines run), or above it when there is nothing to go by
        const a = r.pts[0], b = r.pts[r.pts.length - 1], L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        let nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L;
        const n = p.boxes.length || 1, cx = p.boxes.reduce((t, q) => t + q.x, 0) / n, cy = p.boxes.reduce((t, q) => t + q.y, 0) / n;
        const out2 = ((a.x + b.x) / 2 - cx) * nx + ((a.y + b.y) / 2 - cy) * ny;
        if (Math.abs(out2) > 4 ? out2 < 0 : ny > 0) { nx = -nx; ny = -ny; }
        const side = Math.abs(ny) < 0.35;   /* a steep link: words beside it, not on it */
        const est = l.label.length * 5.2;    /* roughly how wide 10 pt words are */
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        out.push({ t: 'text', id: l.id, x: side ? (nx < 0 ? mx - 10 - est : mx + 10) : mx + nx * 12, y: side ? my + 3 : my + ny * 12 + (ny > 0 ? 8 : 0), s: l.label, size: 10, color: soft, anchor: side ? 'start' : 'middle' });
      }
      continue;
    }
    // a curved link bows gently, at most 40 pt off the line; two curved links between the same boxes bow to opposite
    // sides (and a third further out), so they never lie on top of each other
    let bowK = 0;
    if (styled(l).curved) {
      const twins = curvedBetween.get([l.a, l.b].sort().join(' ')) ?? [l];
      const k = twins.findIndex(x => x.id === l.id), len = r.pts.length === 2 ? Math.hypot(r.pts[1].x - r.pts[0].x, r.pts[1].y - r.pts[0].y) : 1;
      const base = Math.min(0.16, 80 / Math.max(1, len)) * (1 + Math.floor(k / 2) * 0.8);
      bowK = (k % 2 ? -base : base) * (l.a === twins[0].a ? 1 : -1);   /* measured the same way round for both directions */
    }
    const st = styled(l), pts = st.curved && r.pts.length === 2 ? bow(r.pts[0], r.pts[1], bowK) : r.pts;
    const arrows = { arrowEnd: l.arrow === 'to' || l.arrow === 'both', arrowStart: l.arrow === 'from' || l.arrow === 'both' };
    if (st.double) {
      // a double line: a band in the type's colour with a white line down its middle
      out.push({ t: 'poly', id: l.id, pts, stroke: st.color || ink, sw: 7, ...arrows, ...lop });
      out.push({ t: 'poly', id: l.id, pts, stroke: '#FFFFFF', sw: 2, ...lop });
    } else out.push({ t: 'poly', id: l.id, pts, stroke: st.color || ink, sw: st.width || 1.5, dash: st.dash || undefined, ...arrows, ...lop });
    const mid = pts !== r.pts ? pts[8] : r.mid;   /* a curved line's words sit on its curve */
    // a slanted straight line: its words beside it, on its upper side, not across it
    const slant = pts.length === 2 && Math.abs(pts[1].x - pts[0].x) > 8 && Math.abs(pts[1].y - pts[0].y) > 8;
    if (l.label && slant) {
      const a = pts[0], b = pts[1], up = (b.x - a.x) * (b.y - a.y) > 0;   /* falling to the right: words to its upper right */
      out.push({ t: 'text', id: l.id, x: mid.x + (up ? 6 : -6 - l.label.length * 5.2), y: mid.y - 6, s: l.label, size: 10, color: soft, anchor: 'start' });
    } else if (l.label && r.axis === 'x') out.push({ t: 'text', id: l.id, x: mid.x + 6, y: mid.y - 5, s: l.label, size: 10, color: soft, anchor: 'start' });
    else if (l.label) out.push(labelPrim(p, l, pts, mid, placed, soft));
  }
  for (const b of p.boxes) if (on(b.layer)) out.push(...boxPrims(b, ink));
  for (const tb of p.tables || []) if (on(tb.layer)) out.push(...tablePrims(tb));
  for (const f of p.frames || []) if (on(f.layer)) out.push({ t: 'frame', id: f.id, x: f.x, y: f.y, w: f.w, h: f.h, html: f.id.startsWith('FT:d') ? today(f.html) : f.html, border: f.border, fill: f.fill });
  for (const t of p.texts) if (on(t.layer)) t.text.split('\n').forEach((s, i) => out.push({ t: 'text', id: t.id, x: t.x, y: t.y + i * (t.size || 12) * 1.3, s, size: t.size || 12, color: t.color || ink, bold: t.b, anchor: 'start', mono: t.mono, ...(t.op !== undefined && t.op < 1 ? { op: Math.max(0, t.op) } : {}) }));
  if (showDrawing && p.legend) out.push(...legendPrims(p, p.legend));
  for (const k of p.ink) if (k.kind !== 'hl' && on(k.layer)) {
    /* a pen stroke whose width follows the pen's pressure is drawn as its own outline, so it looks as it was drawn */
    const shape = k.kind === 'pen' && !k.straight && !k.dash && !k.fill ? outline(k.pts) : null;
    const op = inkOp(k) < 1 ? { op: inkOp(k) } : {};
    if (shape) { out.push({ t: 'poly', id: k.id, pts: shape, stroke: k.col, sw: 0.4, fill: k.col, ...op }); continue; }
    out.push({ t: 'poly', id: k.id, pts: k.pts.map(q => ({ x: q[0], y: q[1] })), stroke: k.col, sw: avgW(k.pts) * (k.kind === 'marker' ? 2 : 1), smooth: !k.straight, arrowEnd: k.kind === 'arrow', ...(k.dash ? { dash: k.dash } : {}), ...(k.fill ? { fill: k.fill } : {}), ...(k.fill && k.holes?.length ? { holes: k.holes.map(h => h.map(q => ({ x: q[0], y: q[1] }))) } : {}), ...op });
  }
  if (showNotes) for (const n of p.notes) {
    const lines = wrap(n.text || ' ', 26);
    const h = 16 + lines.length * 14;
    out.push({ t: 'rect', id: n.id, x: n.x, y: n.y, w: 170, h, r: 4, stroke: '#E8D9A0', fill: NOTE_FILL, sw: 0.75 });
    lines.forEach((s, i) => out.push({ t: 'text', id: n.id, x: n.x + 10, y: n.y + 19 + i * 14, s, size: 10.5, color: NOTE_INK, anchor: 'start' }));
  }
  return out;
}

export const ROW_H = (t: DTable) => Math.round((t.fs || 10) * 2.1);

/** Cell box of a table in page points. */
export function cellRect(t: DTable, r: number, c: number) {
  const x = t.x + t.cols.slice(0, c).reduce((a, b) => a + b, 0);
  return { x, y: t.y + r * ROW_H(t), w: t.cols[c], h: ROW_H(t) };
}

function tablePrims(t: DTable): Prim[] {
  const out: Prim[] = [], rh = ROW_H(t), W = t.cols.reduce((a, b) => a + b, 0), H = rh * t.rows.length, fs = t.fs || 10;
  out.push({ t: 'rect', id: t.id, x: t.x, y: t.y, w: W, h: H, r: 0, stroke: '#9AA3AF', fill: '#FFFFFF', sw: 0.75 });
  if (t.header && t.rows.length) out.push({ t: 'rect', id: t.id, x: t.x, y: t.y, w: W, h: rh, r: 0, stroke: '#9AA3AF', fill: '#EEF1F5', sw: 0.75 });
  for (let r = 1; r < t.rows.length; r++) out.push({ t: 'poly', id: t.id, pts: [{ x: t.x, y: t.y + r * rh }, { x: t.x + W, y: t.y + r * rh }], stroke: '#C5CCD6', sw: 0.5 });
  let x = t.x;
  for (let c = 0; c < t.cols.length - 1; c++) { x += t.cols[c]; out.push({ t: 'poly', id: t.id, pts: [{ x, y: t.y }, { x, y: t.y + H }], stroke: '#C5CCD6', sw: 0.5 }); }
  t.rows.forEach((row, r) => row.forEach((words, c) => {
    /* (a cell is one line: a line break in it is a space, on the page as in the saved PDF) */
    const cell = words.replace(/\s*[\r\n\t]+\s*/g, ' ');
    if (!cell) return;
    const box = cellRect(t, r, c), max = Math.max(1, Math.floor((box.w - 8) / (fs * 0.55)));
    out.push({ t: 'text', id: t.id, x: box.x + 4, y: box.y + rh / 2 + fs * 0.35, s: cell.length > max ? cell.slice(0, max - 1) + '…' : cell, size: fs, color: INK, bold: t.header && r === 0, anchor: 'start' });
  }));
  return out;
}

/** A stroke whose width changes along it (pen pressure) as the outline of its two sides, smoothed, round at both
 *  ends; null when its width hardly changes (drawn as a plain line then). */
export function outline(pts: [number, number, number][]): Pt[] | null {
  if (pts.length < 4) return null;
  const ws = pts.map(q => q[2] || 2), lo = Math.min(...ws), hi = Math.max(...ws);
  if (hi / Math.max(0.1, lo) < 1.25) return null;
  /* widths eased over neighbours, so the edge does not jitter with the pressure reading */
  const w = ws.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - 2); j <= Math.min(ws.length - 1, i + 2); j++) { s += ws[j]; n++; } return s / n; });
  const left: Pt[] = [], right: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, h = w[i] / 2;
    left.push({ x: pts[i][0] + nx * h, y: pts[i][1] + ny * h }); right.push({ x: pts[i][0] - nx * h, y: pts[i][1] - ny * h });
  }
  /* round caps: half circles at each end */
  const cap = (c: [number, number, number], from: Pt, r: number) => { const a0 = Math.atan2(from.y - c[1], from.x - c[0]); return Array.from({ length: 6 }, (_, k) => { const a = a0 + (Math.PI * (k + 1)) / 7; return { x: c[0] + Math.cos(a) * r, y: c[1] + Math.sin(a) * r }; }); };
  const end = pts[pts.length - 1], start = pts[0];
  return [...left, ...cap(end, left[left.length - 1], w[w.length - 1] / 2), ...right.reverse(), ...cap(start, right[right.length - 1], w[0] / 2)];
}

const avgW = (pts: [number, number, number][]) => (pts.length ? pts.reduce((s, q) => s + (q[2] || 2), 0) / pts.length : 2);

export function wrap(s: string, n: number): string[] {
  const out: string[] = [];
  for (const para of s.split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/)) {
      if ((line + ' ' + w).trim().length > n && line) { out.push(line); line = w; } else line = (line + ' ' + w).trim();
    }
    out.push(line);
  }
  return out;
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

function arrowHead(a: Pt, b: Pt, size: number) {
  const ang = Math.atan2(b.y - a.y, b.x - a.x), s = size;
  const p1 = { x: b.x - s * Math.cos(ang - 0.45), y: b.y - s * Math.sin(ang - 0.45) };
  const p2 = { x: b.x - s * Math.cos(ang + 0.45), y: b.y - s * Math.sin(ang + 0.45) };
  return [p1, b, p2];
}
export { arrowHead };

export function polyPath(pts: Pt[], smooth?: boolean): string {
  if (!pts.length) return '';
  if (!smooth || pts.length < 3) return pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) d += ` Q${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)} ${((pts[i].x + pts[i + 1].x) / 2).toFixed(1)} ${((pts[i].y + pts[i + 1].y) / 2).toFixed(1)}`;
  const z = pts[pts.length - 1];
  return d + ` L${z.x.toFixed(1)} ${z.y.toFixed(1)}`;
}

/** SVG markup for primitives. `selected` ids get a selection outline. */
export function toSvg(prims: Prim[], selected: Set<string> = new Set()): string {
  return prims.map(p => {
    const sel = selected.has(p.id);
    const data = `data-id="${esc(p.id)}"`;
    const fo = p.op !== undefined && p.op < 1 ? ` fill-opacity="${p.op}" stroke-opacity="${p.op}"` : '';
    if (p.t === 'rect') {
      const inner = p.double ? `<rect x="${p.x + 3}" y="${p.y + 3}" width="${Math.max(0, p.w - 6)}" height="${Math.max(0, p.h - 6)}" rx="${Math.max(0, p.r - 3)}" fill="none" stroke="${p.stroke}" stroke-width="0.6"${fo} pointer-events="none"/>` : '';
      return `<rect ${data} x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${p.r}" fill="${p.fill ?? 'none'}" stroke="${p.stroke}" stroke-width="${p.sw}"${fo}${sel ? ' class="sel"' : ''}/>${inner}`;
    }
    if (p.t === 'glyph') {
      const k = p.size / 24, tr = `transform="translate(${p.x} ${p.y}) scale(${k})"`;
      const body = p.filled ? `<path d="${p.d} ${p.hole ?? ''}" fill="${p.color}" fill-rule="evenodd" stroke="none"/>${p.top ? `<path d="${p.top}" fill="${p.color}" fill-rule="evenodd"/>` : ''}`
        : `<path d="${p.d}" fill="none" stroke="${p.color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="none"/>`;
      return `<g ${data} ${tr}${p.op !== undefined && p.op < 1 ? ` opacity="${p.op}"` : ''}><rect width="24" height="24" fill="transparent"/>${body}</g>${sel ? `<rect x="${p.x - 3}" y="${p.y - 3}" width="${p.size + 6}" height="${p.size + 6}" rx="4" fill="none" class="sel" pointer-events="none"/>` : ''}`;
    }
    if (p.t === 'ellipse') return `<ellipse ${data} cx="${p.cx}" cy="${p.cy}" rx="${p.rx}" ry="${p.ry}" fill="${p.fill ?? 'none'}" stroke="${p.stroke}" stroke-width="${p.sw}"${fo}${sel ? ' class="sel"' : ''}/>`;
    if (p.t === 'image') return `<image ${data} x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" href="${esc(p.src)}" preserveAspectRatio="none"/>${sel ? `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="none" class="sel" pointer-events="none"/>` : ''}`;
    if (p.t === 'frame') return `<foreignObject ${data} x="${p.x}" y="${p.y}" width="${p.w}" height="${Math.max(p.h, 10)}"><div xmlns="http://www.w3.org/1999/xhtml" class="ork-frame" style="width:${p.w}px;${p.fill ? `background:${p.fill};` : ''}${p.border ? `outline:0.75px solid ${p.border};` : ''}">${p.html}</div></foreignObject>${sel ? `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="none" class="sel" pointer-events="none"/>` : ''}`;
    if (p.t === 'run') return `<text ${data} x="${p.x}" y="${p.y}" font-size="${p.size}" fill="${p.color}" font-family="${esc(p.font.split('|')[0])}">${esc(p.s)}</text>`;
    if (p.t === 'text') return `<text ${data} x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" font-size="${p.size}" fill="${p.color}" text-anchor="${p.anchor}"${p.op !== undefined && p.op < 1 ? ` fill-opacity="${p.op}"` : ''}${p.bold ? ' font-weight="600"' : ''}${p.mono ? ' font-family="Consolas, monospace"' : ''}${p.mono || /\s\s|^\s/.test(p.s) ? ' xml:space="preserve" style="white-space:pre"' : ''}>${esc(p.s)}</text>`;   /* spaces kept as typed, as the PDF keeps them */
    const dash = p.dash === 'dash' ? ' stroke-dasharray="6 4"' : p.dash === 'dot' ? ' stroke-dasharray="1.5 3"' : '';
    const so = (p.alpha || 1) * (p.op ?? 1), ao = so < 1 ? ` stroke-opacity="${+so.toFixed(3)}"` : '';
    const heads = [p.arrowEnd && p.pts.length > 1 ? arrowHead(p.pts[p.pts.length - 2], p.pts[p.pts.length - 1], 7 + p.sw) : null, p.arrowStart && p.pts.length > 1 ? arrowHead(p.pts[1], p.pts[0], 7 + p.sw) : null]
      .filter(Boolean).map(h => `<path d="${polyPath(h!)}" fill="none" stroke="${p.stroke}" stroke-width="${p.sw}" stroke-linecap="round" stroke-linejoin="round"${ao} pointer-events="none"/>`).join('');
    // a wide transparent twin makes thin lines easy to click
    // a filled shape (a diamond) is clicked anywhere inside it, and its fill hides what is behind
    // a filled shape's holes (a ring traced from a picture) are cut out of it: what is behind shows through them
    const holes = p.fill && p.holes?.length ? p.holes.map(h => ` ${polyPath(h)} Z`).join('') : '', d = polyPath(p.pts, p.smooth) + holes, eo = holes ? ' fill-rule="evenodd"' : '';
    return `<path ${data} d="${d}" fill="${p.fill ? 'transparent' : 'none'}"${eo} stroke="transparent" stroke-width="${Math.max(10, p.sw + 8)}" stroke-linecap="round"/>` +
      `<path d="${d}"${eo} fill="${p.fill ?? 'none'}" stroke="${p.stroke}" stroke-width="${p.sw}" stroke-linecap="round" stroke-linejoin="round"${ao}${p.fill && p.op !== undefined && p.op < 1 ? ` fill-opacity="${p.op}"` : ''}${dash}${sel ? ' class="sel"' : ''} pointer-events="none"/>` + heads;
  }).join('');
}
