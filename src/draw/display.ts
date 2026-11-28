// A drawing page turned into simple primitives. The editor draws them as SVG and the PDF
// flattener writes the same primitives as vector PDF, so what you see is what gets saved.
import { bbOf, type DPage, type DBox, type DLink, type DTable } from './model';
import { elbowRoute, straightRoute, type Pt, type Route } from './geometry';

export type Prim =
  | { t: 'rect'; id: string; x: number; y: number; w: number; h: number; r: number; stroke: string; fill: string | null; sw: number; double?: boolean }
  | { t: 'ellipse'; id: string; cx: number; cy: number; rx: number; ry: number; stroke: string; fill: string | null; sw: number }
  | { t: 'poly'; id: string; pts: Pt[]; stroke: string; sw: number; dash?: 'dash' | 'dot'; arrowEnd?: boolean; arrowStart?: boolean; alpha?: number; smooth?: boolean; fill?: string }
  | { t: 'text'; id: string; x: number; y: number; s: string; size: number; color: string; bold?: boolean; anchor: 'start' | 'middle'; mono?: boolean }
  | { t: 'image'; id: string; x: number; y: number; w: number; h: number; src: string }
  /** a shaped word of rich text, laid out by the browser (Edit text boxes); y is the baseline */
  | { t: 'run'; id: string; x: number; y: number; s: string; size: number; color: string; font: string; spacing?: number }
  /** a rich text box; the browser lays it out (foreignObject on screen, runs in the PDF) */
  | { t: 'frame'; id: string; x: number; y: number; w: number; h: number; html: string; border?: string; fill?: string };

export const INK = '#16181D';
export const NOTE_FILL = '#FFF4C2', NOTE_INK = '#3D3517';

export function linkRoute(p: DPage, l: DLink): Route | null {
  const A = p.boxes.find(b => b.id === l.a), B = p.boxes.find(b => b.id === l.b);
  if (!A || !B) return null;
  if (l.curve === 'elbow') {
    const obstacles = p.boxes.filter(b => b.id !== A.id && b.id !== B.id).map(bbOf);
    return elbowRoute(A, B, l, obstacles);
  }
  return straightRoute(A, B, l);
}

function boxPrims(b: DBox): Prim[] {
  const stroke = b.color || '#1F5FD6', fill = b.fill ?? '#FFFFFF', sw = 1.5;
  const out: Prim[] = [];
  if (b.shape === 'circle') out.push({ t: 'ellipse', id: b.id, cx: b.x, cy: b.y, rx: b.w / 2, ry: b.h / 2, stroke, fill, sw });
  else if (b.shape === 'stamp') out.push({ t: 'ellipse', id: b.id, cx: b.x, cy: b.y, rx: b.w / 2, ry: b.h / 2, stroke, fill: '#FFFFFF', sw: 2 });
  else out.push({ t: 'rect', id: b.id, x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h, r: b.shape === 'router' ? b.h / 2.5 : 6, stroke, fill, sw, double: b.shape === 'router' || b.shape === 'server' || b.shape === 'switch' });
  const lines = (b.text || '').split('\n').filter((s, _i, a) => s || a.length === 1);
  const size = b.fs || 11;
  const props = Object.entries(b.props || {}).filter(([, v]) => v).slice(0, 3).map(([k, v]) => `${k}: ${v}`);
  const all = [...lines, ...props];
  const lh = size * 1.3, top = b.y - ((all.length - 1) * lh) / 2 + size * 0.35;
  all.forEach((s, i) => out.push({ t: 'text', id: b.id, x: b.x, y: top + i * lh, s, size: i < lines.length ? size : size * 0.85, color: i < lines.length ? (b.shape === 'stamp' ? stroke : INK) : '#5B6270', bold: i < lines.length && (b.b ?? true), anchor: 'middle' }));
  return out;
}

export function toPrims(p: DPage, opts: { notes?: boolean; drawing?: boolean } = {}): Prim[] {
  const showNotes = opts.notes !== false, showDrawing = opts.drawing !== false;
  const out: Prim[] = [];
  const on = (layer?: string) => (layer === 'notes' ? showNotes : showDrawing);
  // covers hide original page content under replaced text, so they come first
  for (const c of p.covers || []) out.push({ t: 'rect', id: c.id, x: c.x, y: c.y, w: c.w, h: c.h, r: 0, stroke: c.fill, fill: c.fill, sw: 0 });
  for (const pic of p.pics || []) if (on(pic.layer)) out.push({ t: 'image', id: pic.id, x: pic.x, y: pic.y, w: pic.w, h: pic.h, src: pic.src });
  // highlighter strokes sit under everything else
  for (const k of p.ink) if (k.kind === 'hl' && on(k.layer)) out.push({ t: 'poly', id: k.id, pts: k.pts.map(q => ({ x: q[0], y: q[1] })), stroke: k.col, sw: k.pts[0]?.[2] ?? 12, alpha: 0.35, smooth: true });
  if (showDrawing) for (const l of p.links) {
    const r = linkRoute(p, l);
    if (!r) continue;
    out.push({ t: 'poly', id: l.id, pts: r.pts, stroke: l.color || INK, sw: l.width || 1.5, dash: l.dash || undefined, arrowEnd: l.arrow === 'to' || l.arrow === 'both', arrowStart: l.arrow === 'from' || l.arrow === 'both' });
    if (l.label) out.push({ t: 'text', id: l.id, x: r.mid.x + (r.axis === 'x' ? 6 : 0), y: r.mid.y - 5, s: l.label, size: 10, color: '#3F4652', anchor: r.axis === 'x' ? 'start' : 'middle' });
  }
  for (const b of p.boxes) if (on(b.layer)) out.push(...boxPrims(b));
  for (const tb of p.tables || []) if (on(tb.layer)) out.push(...tablePrims(tb));
  for (const f of p.frames || []) if (on(f.layer)) out.push({ t: 'frame', id: f.id, x: f.x, y: f.y, w: f.w, h: f.h, html: f.html, border: f.border, fill: f.fill });
  for (const t of p.texts) if (on(t.layer)) t.text.split('\n').forEach((s, i) => out.push({ t: 'text', id: t.id, x: t.x, y: t.y + i * (t.size || 12) * 1.3, s, size: t.size || 12, color: t.color || INK, bold: t.b, anchor: 'start', mono: t.mono }));
  for (const k of p.ink) if (k.kind !== 'hl' && on(k.layer)) out.push({ t: 'poly', id: k.id, pts: k.pts.map(q => ({ x: q[0], y: q[1] })), stroke: k.col, sw: avgW(k.pts) * (k.kind === 'marker' ? 2 : 1), smooth: true, arrowEnd: k.kind === 'arrow' });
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
  t.rows.forEach((row, r) => row.forEach((cell, c) => {
    if (!cell) return;
    const box = cellRect(t, r, c), max = Math.max(1, Math.floor((box.w - 8) / (fs * 0.55)));
    out.push({ t: 'text', id: t.id, x: box.x + 4, y: box.y + rh / 2 + fs * 0.35, s: cell.length > max ? cell.slice(0, max - 1) + '…' : cell, size: fs, color: INK, bold: t.header && r === 0, anchor: 'start' });
  }));
  return out;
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
    if (p.t === 'rect') {
      const inner = p.double ? `<rect x="${p.x + 3}" y="${p.y + 3}" width="${Math.max(0, p.w - 6)}" height="${Math.max(0, p.h - 6)}" rx="${Math.max(0, p.r - 3)}" fill="none" stroke="${p.stroke}" stroke-width="0.6" pointer-events="none"/>` : '';
      return `<rect ${data} x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${p.r}" fill="${p.fill ?? 'none'}" stroke="${p.stroke}" stroke-width="${p.sw}"${sel ? ' class="sel"' : ''}/>${inner}`;
    }
    if (p.t === 'ellipse') return `<ellipse ${data} cx="${p.cx}" cy="${p.cy}" rx="${p.rx}" ry="${p.ry}" fill="${p.fill ?? 'none'}" stroke="${p.stroke}" stroke-width="${p.sw}"${sel ? ' class="sel"' : ''}/>`;
    if (p.t === 'image') return `<image ${data} x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" href="${esc(p.src)}" preserveAspectRatio="none"/>${sel ? `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="none" class="sel" pointer-events="none"/>` : ''}`;
    if (p.t === 'frame') return `<foreignObject ${data} x="${p.x}" y="${p.y}" width="${p.w}" height="${Math.max(p.h, 10)}"><div xmlns="http://www.w3.org/1999/xhtml" class="ork-frame" style="width:${p.w}px;${p.fill ? `background:${p.fill};` : ''}${p.border ? `outline:0.75px solid ${p.border};` : ''}">${p.html}</div></foreignObject>${sel ? `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="none" class="sel" pointer-events="none"/>` : ''}`;
    if (p.t === 'run') return `<text ${data} x="${p.x}" y="${p.y}" font-size="${p.size}" fill="${p.color}" font-family="${esc(p.font.split('|')[0])}">${esc(p.s)}</text>`;
    if (p.t === 'text') return `<text ${data} x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" font-size="${p.size}" fill="${p.color}" text-anchor="${p.anchor}"${p.bold ? ' font-weight="600"' : ''}${p.mono ? ' font-family="Consolas, monospace" xml:space="preserve"' : ''}>${esc(p.s)}</text>`;
    const dash = p.dash === 'dash' ? ' stroke-dasharray="6 4"' : p.dash === 'dot' ? ' stroke-dasharray="1.5 3"' : '';
    const heads = [p.arrowEnd && p.pts.length > 1 ? arrowHead(p.pts[p.pts.length - 2], p.pts[p.pts.length - 1], 7 + p.sw) : null, p.arrowStart && p.pts.length > 1 ? arrowHead(p.pts[1], p.pts[0], 7 + p.sw) : null]
      .filter(Boolean).map(h => `<path d="${polyPath(h!)}" fill="none" stroke="${p.stroke}" stroke-width="${p.sw}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>`).join('');
    // a wide transparent twin makes thin lines easy to click
    return `<path ${data} d="${polyPath(p.pts, p.smooth)}" fill="none" stroke="transparent" stroke-width="${Math.max(10, p.sw + 8)}" stroke-linecap="round"/>` +
      `<path d="${polyPath(p.pts, p.smooth)}" fill="none" stroke="${p.stroke}" stroke-width="${p.sw}" stroke-linecap="round" stroke-linejoin="round"${p.alpha ? ` stroke-opacity="${p.alpha}"` : ''}${dash}${sel ? ' class="sel"' : ''} pointer-events="none"/>` + heads;
  }).join('');
}
