// TopoDraw editing features that don't need the DOM: clipboard, paste detection, eraser cuts,
// lasso, format painter, templates, exports and drawing text for search. Ported from TopoDraw
// 2.9.2 including the DR292 review fixes (locked items are skipped, tables are bounded, etc.).
import { uid, bbOf, parseTsv, type DPage, type DBox, type DText, type DTable, type DPic, type DInk, type DLink, type Shape } from './model';
import { toPrims, toSvg, ROW_H } from './display';
import { type Pt } from './geometry';

// ---------------------------------------------------------------- selection helpers
type AnyItem = { id: string; lock?: boolean };
export const allItems = (p: DPage): AnyItem[] => [...p.boxes, ...p.texts, ...p.notes, ...p.links, ...p.ink, ...p.tables, ...p.pics, ...p.frames];
export const isLocked = (p: DPage, id: string) => !!allItems(p).find(i => i.id === id)?.lock;

export const tableSize = (t: DTable) => ({ w: t.cols.reduce((a, b) => a + b, 0), h: ROW_H(t) * t.rows.length });

/** Point on a page that an item is anchored to (used for marquee, lasso and search). */
export function anchorOf(p: DPage, id: string): Pt | null {
  const b = p.boxes.find(x => x.id === id); if (b) return { x: b.x, y: b.y };
  const t = p.texts.find(x => x.id === id) ?? p.notes.find(x => x.id === id); if (t) return { x: t.x, y: t.y };
  const tb = p.tables.find(x => x.id === id); if (tb) { const s = tableSize(tb); return { x: tb.x + s.w / 2, y: tb.y + s.h / 2 }; }
  const pic = p.pics.find(x => x.id === id) ?? p.frames.find(x => x.id === id); if (pic) return { x: pic.x + pic.w / 2, y: pic.y + pic.h / 2 };
  return null;
}

// ---------------------------------------------------------------- clipboard
export interface Clip { kind: 'pdfbrick-drawing'; page: DPage }

export function copyItems(p: DPage, sel: Set<string>): Clip {
  const pick = <T extends { id: string }>(a: T[]) => structuredClone(a.filter(x => sel.has(x.id)));
  const boxes = pick(p.boxes), ids = new Set(boxes.map(b => b.id));
  return {
    kind: 'pdfbrick-drawing',
    page: {
      boxes, texts: pick(p.texts), notes: pick(p.notes), ink: pick(p.ink), tables: pick(p.tables), pics: pick(p.pics), frames: pick(p.frames), covers: [],
      // a line goes with the copy only when both its boxes do
      links: structuredClone(p.links.filter(l => sel.has(l.id) || (ids.has(l.a) && ids.has(l.b)))).filter(l => ids.has(l.a) && ids.has(l.b)),
    },
  };
}

/** Adds a copy of the clip to the page with new ids, offset by dx/dy. Returns the new ids. */
export function pasteClip(p: DPage, clip: Clip, dx: number, dy: number): string[] {
  const c = structuredClone(clip.page), map = new Map<string, string>(), out: string[] = [];
  const re = <T extends { id: string }>(x: T, pre: Parameters<typeof uid>[0]) => { const n = uid(pre); map.set(x.id, n); out.push(n); x.id = n; return x; };
  for (const b of c.boxes) { re(b, 'DB:'); b.x += dx; b.y += dy; delete b.lock; p.boxes.push(b); }
  for (const t of c.texts) { re(t, 'DT:'); t.x += dx; t.y += dy; p.texts.push(t); }
  for (const n of c.notes) { re(n, 'DN:'); n.x += dx; n.y += dy; p.notes.push(n); }
  // DR292: highlighter and arrow strokes keep their kind when copied
  for (const k of c.ink) { re(k, 'K:'); k.pts = k.pts.map(q => [q[0] + dx, q[1] + dy, q[2]]); p.ink.push(k); }
  for (const t of c.tables) { re(t, 'TB:'); t.x += dx; t.y += dy; delete t.lock; p.tables.push(t); }
  for (const i of c.pics) { re(i, 'DP:'); i.x += dx; i.y += dy; delete i.lock; p.pics.push(i); }
  for (const f of c.frames ?? []) { re(f, 'TF:'); f.x += dx; f.y += dy; delete f.lock; p.frames.push(f); }
  for (const l of c.links) { const a = map.get(l.a), b = map.get(l.b); if (!a || !b) continue; re(l, 'DL:'); l.a = a; l.b = b; p.links.push(l); }
  return out;
}

export type TextPaste = { k: 'table'; rows: string[][]; cut: string } | { k: 'cli'; text: string } | { k: 'text'; text: string };

/** Decides what plain text from the clipboard is: a table from Excel, CLI output, or words. */
export function classifyText(text: string): TextPaste {
  const t = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  const lines = t.split('\n');
  if (lines.length >= 1 && t.includes('\t') && lines.filter(l => l.includes('\t')).length >= Math.ceil(lines.length / 2)) {
    const { rows, cut } = parseTsv(t);
    if (rows[0]?.length > 1) return { k: 'table', rows, cut };
  }
  // router/terminal output: several lines with column alignment, prompts or ===/--- rules
  const cliish = lines.length >= 3 && lines.filter(l => /^\s{2,}\S|\s{3,}\S|^[=\-]{5,}|^[A-Z]:\S+[#>]|^\S+[#>]\s|^\*?[A-Z]:/.test(l)).length >= Math.ceil(lines.length / 3);
  return cliish ? { k: 'cli', text: t } : { k: 'text', text: t };
}

/** Makes a table item at x,y; column widths follow the longest cell, within limits. */
export function makeTable(rows: string[][], x: number, y: number, fs = 10, maxW?: number): DTable {
  const n = rows[0]?.length ?? 1;
  let cols = Array.from({ length: n }, (_, c) => Math.min(220, Math.max(40, Math.max(...rows.map(r => (r[c] ?? '').length)) * fs * 0.55 + 10)));
  const W = cols.reduce((a, b) => a + b, 0);
  if (maxW && W > maxW) cols = cols.map(w => Math.max(24, (w * maxW) / W));
  return { id: uid('TB:'), x, y, cols: cols.map(w => Math.round(w)), rows, header: rows.length > 1, fs };
}

/** DR292: a table pasted while a box is selected goes inside that box (box grows to fit). */
export function tableIntoBox(t: DTable, b: DBox) {
  const pad = 8, bb = bbOf(b), s0 = tableSize(t);
  const scale = Math.min(1, (Math.max(b.w, 160) - pad * 2) / s0.w);
  t.cols = t.cols.map(w => Math.round(w * scale));
  const s = tableSize(t);
  t.x = bb.left + pad; t.y = bb.top + 22; // leave room for the box's name
  const needH = s.h + 30, needW = s.w + pad * 2;
  if (b.h < needH || b.w < needW) { const left = bb.left, top = bb.top; b.w = Math.max(b.w, needW); b.h = Math.max(b.h, needH); b.x = left + b.w / 2; b.y = top + b.h / 2; }
  return t;
}

// ---------------------------------------------------------------- eraser
/** Cuts a stroke where the eraser touched it. Long two-point strokes are subdivided first, so the
 * eraser removes only the touched part instead of missing the line or deleting all of it (DR292). */
export function eraseStroke(k: DInk, pt: Pt, r: number): DInk[] | null {
  const dense: [number, number, number][] = [];
  for (let i = 0; i < k.pts.length; i++) {
    const a = k.pts[i]; dense.push(a);
    const b = k.pts[i + 1];
    if (!b) break;
    const steps = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / (r / 2));
    for (let s = 1; s < steps; s++) dense.push([a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps, a[2] + ((b[2] - a[2]) * s) / steps]);
  }
  if (!dense.some(q => Math.hypot(q[0] - pt.x, q[1] - pt.y) < r)) return null;
  const parts: [number, number, number][][] = [[]];
  for (const q of dense) {
    if (Math.hypot(q[0] - pt.x, q[1] - pt.y) < r) { if (parts.at(-1)!.length) parts.push([]); }
    else parts.at(-1)!.push(q);
  }
  return parts.filter(s => s.length >= 2).map((pts, i) => ({ ...k, id: i === 0 ? k.id : uid('K:'), pts }));
}

// ---------------------------------------------------------------- lasso
export function inPolygon(pt: Pt, poly: Pt[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Items inside a lasso loop. Locked items are skipped; boxes inside a picked box come along (DR292). */
export function lassoPick(p: DPage, poly: Pt[]): Set<string> {
  const sel = new Set<string>();
  for (const it of allItems(p)) {
    if (it.lock) continue;
    const a = anchorOf(p, it.id);
    if (a && inPolygon(a, poly)) sel.add(it.id);
  }
  for (const k of p.ink) if (!k.lock && k.pts.every(q => inPolygon({ x: q[0], y: q[1] }, poly))) sel.add(k.id);
  for (const outer of p.boxes.filter(b => sel.has(b.id))) {
    const o = bbOf(outer);
    for (const b of p.boxes) if (!b.lock && b.x > o.left && b.x < o.right && b.y > o.top && b.y < o.bottom) sel.add(b.id);
  }
  return sel;
}

/** Scales the picked items about a centre (lasso resize). */
export function scaleItems(p: DPage, sel: Set<string>, c: Pt, f: number) {
  const sx = (x: number) => c.x + (x - c.x) * f, sy = (y: number) => c.y + (y - c.y) * f;
  for (const b of p.boxes) if (sel.has(b.id) && !b.lock) { b.x = sx(b.x); b.y = sy(b.y); b.w *= f; b.h *= f; }
  for (const t of [...p.texts, ...p.notes]) if (sel.has(t.id)) { t.x = sx(t.x); t.y = sy(t.y); }
  for (const t of p.texts) if (sel.has(t.id)) t.size = (t.size || 12) * f;
  for (const k of p.ink) if (sel.has(k.id)) k.pts = k.pts.map(q => [sx(q[0]), sy(q[1]), q[2]]);
  for (const t of p.tables) if (sel.has(t.id) && !t.lock) { t.x = sx(t.x); t.y = sy(t.y); t.cols = t.cols.map(w => w * f); t.fs = (t.fs || 10) * f; }
  for (const i of p.pics) if (sel.has(i.id) && !i.lock) { i.x = sx(i.x); i.y = sy(i.y); i.w *= f; i.h *= f; }
}

// ---------------------------------------------------------------- format painter
export interface Fmt { color?: string; fill?: string; fs?: number; b?: boolean; shape?: Shape; dash?: DLink['dash']; arrow?: DLink['arrow']; width?: number }
export function formatOf(p: DPage, id: string): Fmt | null {
  const b = p.boxes.find(x => x.id === id); if (b) return { color: b.color, fill: b.fill, fs: b.fs, b: b.b, shape: b.shape };
  const l = p.links.find(x => x.id === id); if (l) return { color: l.color, dash: l.dash, arrow: l.arrow, width: l.width };
  const t = p.texts.find(x => x.id === id); if (t) return { color: t.color, fs: t.size, b: t.b };
  const k = p.ink.find(x => x.id === id); if (k) return { color: k.col };
  return null;
}
/** Applies a copied format to the target. Locked items are left alone (DR292). */
export function applyFormat(p: DPage, id: string, f: Fmt): boolean {
  if (isLocked(p, id)) return false;
  const b = p.boxes.find(x => x.id === id);
  if (b) { Object.assign(b, { color: f.color ?? b.color, fill: f.fill ?? b.fill, fs: f.fs ?? b.fs, b: f.b ?? b.b }); if (f.shape && f.shape !== 'stamp' && b.shape !== 'stamp') b.shape = f.shape; return true; }
  const l = p.links.find(x => x.id === id);
  if (l) { Object.assign(l, { color: f.color ?? l.color, dash: f.dash ?? l.dash, arrow: f.arrow ?? l.arrow, width: f.width ?? l.width }); return true; }
  const t = p.texts.find(x => x.id === id);
  if (t) { Object.assign(t, { color: f.color ?? t.color, size: f.fs ?? t.size, b: f.b ?? t.b }); return true; }
  const k = p.ink.find(x => x.id === id);
  if (k) { if (f.color) k.col = f.color; return true; }
  return false;
}

// ---------------------------------------------------------------- templates
export const TEMPLATES = [
  { id: 'ring', label: 'Ring', hint: 'Routers in a ring' },
  { id: 'spine-leaf', label: 'Spine and leaf', hint: '2 spines, 4 leaves' },
  { id: 'mpls', label: 'MPLS path', hint: 'PE, P, P, PE with CE ends' },
  { id: 'mobile-core', label: '4G / 5G core', hint: 'UE, RAN, core and data network' },
  { id: 'ptp', label: 'PTP tree', hint: 'Grandmaster, boundary and slave clocks' },
] as const;
export type TemplateId = typeof TEMPLATES[number]['id'];

/** Builds a template centred on cx,cy. Returns a page fragment to merge with pasteClip. */
export function template(id: TemplateId, cx: number, cy: number, color = '#1F5FD6'): Clip {
  const p: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] };
  const box = (text: string, x: number, y: number, shape: Shape = 'router', w = 96, h = 38) => { const b: DBox = { id: uid('DB:'), text, shape, x: cx + x, y: cy + y, w, h, color }; p.boxes.push(b); return b; };
  const link = (a: DBox, b: DBox, extra: Partial<DLink> = {}) => p.links.push({ id: uid('DL:'), a: a.id, b: b.id, color: '#16181D', width: 1.5, curve: '', ...extra });
  if (id === 'ring') {
    const n = 6, R = 150, rs = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2; return box(`R${i + 1}`, Math.cos(a) * R * 1.4, Math.sin(a) * R); });
    rs.forEach((r, i) => link(r, rs[(i + 1) % n]));
  } else if (id === 'spine-leaf') {
    const sp = [box('Spine 1', -90, -90, 'switch'), box('Spine 2', 90, -90, 'switch')];
    const lf = [-240, -80, 80, 240].map((x, i) => box(`Leaf ${i + 1}`, x, 90, 'switch'));
    for (const s of sp) for (const l of lf) link(s, l);
  } else if (id === 'mpls') {
    const ce1 = box('CE1', -330, 0, 'box', 70, 34), pe1 = box('PE1', -180, 0), p1 = box('P1', -60, 0), p2 = box('P2', 60, 0), pe2 = box('PE2', 180, 0), ce2 = box('CE2', 330, 0, 'box', 70, 34);
    link(ce1, pe1); link(pe1, p1, { label: 'LSP' }); link(p1, p2); link(p2, pe2); link(pe2, ce2);
    p.texts.push({ id: uid('DT:'), text: 'MPLS core', x: cx - 90, y: cy - 50, size: 12, color: '#5B6270', b: true });
  } else if (id === 'mobile-core') {
    const ue = box('UE', -330, 0, 'box', 60, 34), ran = box('eNB / gNB', -190, 0, 'box', 100, 38);
    const amf = box('MME / AMF', -20, -70, 'server', 100, 38), smf = box('SMF', 120, -70, 'server', 80, 38);
    const upf = box('SGW / UPF', 60, 50, 'server', 100, 38), dn = box('Data network', 250, 50, 'cloud', 110, 50);
    link(ue, ran, { dash: 'dash', label: 'Radio' }); link(ran, amf, { curve: 'elbow', label: 'N2 / S1-MME' }); link(amf, smf); link(ran, upf, { curve: 'elbow', label: 'N3 / S1-U' }); link(smf, upf, { dash: 'dot', label: 'N4' }); link(upf, dn, { label: 'N6 / SGi' });
  } else if (id === 'ptp') {
    const gm = box('Grandmaster', 0, -120, 'server', 110, 38);
    const bc = [box('Boundary clock 1', -150, 0, 'router', 130, 38), box('Boundary clock 2', 150, 0, 'router', 130, 38)];
    bc.forEach(b => link(gm, b, { curve: 'elbow', arrow: 'to' }));
    [[-230, 0], [-70, 0], [70, 1], [230, 1]].forEach(([x, k], i) => link(bc[k], box(`Slave ${i + 1}`, x, 120, 'box', 80, 34), { curve: 'elbow', arrow: 'to' }));
  }
  return { kind: 'pdfbrick-drawing', page: p };
}

// ---------------------------------------------------------------- exports (visible items only)
/** Bounds of what is drawn, including stroke width (DR292: exported SVGs were cut at the edge). */
export function drawnBounds(p: DPage, opts: { notes: boolean; drawing: boolean }) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const add = (x: number, y: number, pad = 0) => { x1 = Math.min(x1, x - pad); y1 = Math.min(y1, y - pad); x2 = Math.max(x2, x + pad); y2 = Math.max(y2, y + pad); };
  for (const pr of toPrims(p, opts)) {
    if (pr.t === 'frame') { add(pr.x, pr.y); add(pr.x + pr.w, pr.y + pr.h); continue; }
    if (pr.t === 'run') { add(pr.x, pr.y - pr.size); add(pr.x + pr.s.length * pr.size * 0.55, pr.y + pr.size * 0.3); continue; }
    if (pr.t === 'rect' || pr.t === 'image') { const sw = pr.t === 'rect' ? pr.sw : 0; add(pr.x, pr.y, sw); add(pr.x + pr.w, pr.y + pr.h, sw); }
    else if (pr.t === 'glyph') { add(pr.x, pr.y); add(pr.x + pr.size, pr.y + pr.size); }
    else if (pr.t === 'ellipse') { add(pr.cx - pr.rx, pr.cy - pr.ry, pr.sw); add(pr.cx + pr.rx, pr.cy + pr.ry, pr.sw); }
    else if (pr.t === 'poly') pr.pts.forEach(q => add(q.x, q.y, pr.sw / 2 + (pr.arrowEnd || pr.arrowStart ? 8 : 0)));
    else { const w = pr.s.length * pr.size * 0.6; add(pr.anchor === 'middle' ? pr.x - w / 2 : pr.x, pr.y - pr.size); add(pr.anchor === 'middle' ? pr.x + w / 2 : pr.x + w, pr.y + pr.size * 0.3); }
  }
  if (!Number.isFinite(x1)) return null;
  const m = 8;
  return { x: x1 - m, y: y1 - m, w: x2 - x1 + 2 * m, h: y2 - y1 + 2 * m };
}

export function exportSvg(p: DPage, opts: { notes: boolean; drawing: boolean }): string | null {
  const bb = drawnBounds(p, opts);
  if (!bb) return null;
  const body = toSvg(toPrims(p, opts), new Set()).replace(/ data-id="[^"]*"/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bb.x} ${bb.y} ${bb.w} ${bb.h}" width="${Math.round(bb.w)}" height="${Math.round(bb.h)}" font-family="Inter, Helvetica, Arial, sans-serif"><rect x="${bb.x}" y="${bb.y}" width="${bb.w}" height="${bb.h}" fill="#fff"/>${body}</svg>`;
}

const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#xa;');

/** draw.io (diagrams.net) file. Works for pages with only pictures or areas too (DR292). */
export function exportDrawio(p: DPage, opts: { notes: boolean; drawing: boolean }, name = 'PDFBrick drawing'): string {
  const on = (l?: string) => (l === 'notes' ? opts.notes : opts.drawing);
  const cells: string[] = [];
  const shapeStyle: Record<string, string> = { box: 'rounded=1;', circle: 'ellipse;', router: 'rounded=1;arcSize=40;', server: 'shape=process;', switch: 'shape=process;', cloud: 'ellipse;shape=cloud;', stamp: 'ellipse;' };
  for (const b of p.boxes) if (on(b.layer)) cells.push(`<mxCell id="${xmlEsc(b.id)}" value="${xmlEsc(b.text)}" style="${shapeStyle[b.shape] || ''}whiteSpace=wrap;html=0;strokeColor=${b.color || '#1F5FD6'};fillColor=${b.fill || '#FFFFFF'};fontStyle=${b.b === false ? 0 : 1};" vertex="1" parent="1"><mxGeometry x="${b.x - b.w / 2}" y="${b.y - b.h / 2}" width="${b.w}" height="${b.h}" as="geometry"/></mxCell>`);
  if (opts.drawing) for (const l of p.links) cells.push(`<mxCell id="${xmlEsc(l.id)}" value="${xmlEsc(l.label || '')}" style="${l.curve === 'elbow' ? 'edgeStyle=orthogonalEdgeStyle;' : ''}endArrow=${l.arrow === 'to' || l.arrow === 'both' ? 'block' : 'none'};startArrow=${l.arrow === 'from' || l.arrow === 'both' ? 'block' : 'none'};${l.dash ? 'dashed=1;' : ''}strokeColor=${l.color || '#16181D'};" edge="1" parent="1" source="${xmlEsc(l.a)}" target="${xmlEsc(l.b)}"><mxGeometry relative="1" as="geometry"/></mxCell>`);
  for (const t of p.texts) if (on(t.layer)) cells.push(`<mxCell id="${xmlEsc(t.id)}" value="${xmlEsc(t.text)}" style="text;align=left;verticalAlign=top;fontSize=${t.size || 12};${t.mono ? 'fontFamily=Courier New;' : ''}${t.b ? 'fontStyle=1;' : ''}" vertex="1" parent="1"><mxGeometry x="${t.x}" y="${t.y - (t.size || 12)}" width="${Math.max(40, Math.max(...t.text.split('\n').map(s => s.length)) * (t.size || 12) * 0.6)}" height="${t.text.split('\n').length * (t.size || 12) * 1.3}" as="geometry"/></mxCell>`);
  if (opts.notes) for (const n of p.notes) cells.push(`<mxCell id="${xmlEsc(n.id)}" value="${xmlEsc(n.text)}" style="shape=note;whiteSpace=wrap;fillColor=#FFF4C2;strokeColor=#E2C94A;" vertex="1" parent="1"><mxGeometry x="${n.x}" y="${n.y}" width="160" height="60" as="geometry"/></mxCell>`);
  for (const t of p.tables) if (on(t.layer)) {
    const s = tableSize(t), html = `<table border="1" style="border-collapse:collapse">${t.rows.map((r, i) => `<tr>${r.map(c => `<${t.header && i === 0 ? 'th' : 'td'}>${c.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</${t.header && i === 0 ? 'th' : 'td'}>`).join('')}</tr>`).join('')}</table>`;
    cells.push(`<mxCell id="${xmlEsc(t.id)}" value="${xmlEsc(html)}" style="text;html=1;overflow=fill;" vertex="1" parent="1"><mxGeometry x="${t.x}" y="${t.y}" width="${s.w}" height="${s.h}" as="geometry"/></mxCell>`);
  }
  for (const i of p.pics) if (on(i.layer)) cells.push(`<mxCell id="${xmlEsc(i.id)}" value="" style="shape=image;aspect=fixed;image=${i.src.replace(';base64', '')};" vertex="1" parent="1"><mxGeometry x="${i.x}" y="${i.y}" width="${i.w}" height="${i.h}" as="geometry"/></mxCell>`);
  return `<mxfile host="PDFBrick"><diagram name="${xmlEsc(name)}"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel></diagram></mxfile>`;
}

// ---------------------------------------------------------------- search
/** Every piece of words in a drawing: box names, fields, lines, texts, notes, table cells. */
export function drawingTexts(p: DPage): { id: string; text: string; at: Pt }[] {
  const out: { id: string; text: string; at: Pt }[] = [];
  for (const b of p.boxes) { out.push({ id: b.id, text: b.text, at: { x: b.x, y: b.y } }); for (const [k, v] of Object.entries(b.props || {})) out.push({ id: b.id, text: `${k}: ${v}`, at: { x: b.x, y: b.y } }); }
  for (const t of p.texts) out.push({ id: t.id, text: t.text, at: { x: t.x, y: t.y } });
  for (const n of p.notes) out.push({ id: n.id, text: n.text, at: { x: n.x, y: n.y } });
  for (const l of p.links) if (l.label) { const a = p.boxes.find(b => b.id === l.a), b = p.boxes.find(x => x.id === l.b); if (a && b) out.push({ id: l.id, text: l.label, at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }); }
  for (const f of p.frames) { const d = typeof DOMParser !== 'undefined' ? new DOMParser().parseFromString(f.html, 'text/html').body.textContent ?? '' : f.html.replace(/<[^>]+>/g, ' '); out.push({ id: f.id, text: d.replace(/\s+/g, ' ').trim(), at: { x: f.x, y: f.y + 10 } }); }
  for (const t of p.tables) t.rows.forEach((r, ri) => r.forEach((c, ci) => { if (c) out.push({ id: t.id, text: c, at: { x: t.x + t.cols.slice(0, ci).reduce((a, b) => a + b, 0) + 4, y: t.y + ri * ROW_H(t) } }); }));
  return out.filter(x => x.text.trim());
}

export type { DText, DPic };
