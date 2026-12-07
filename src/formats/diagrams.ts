// Diagrams from other drawing tools, opened as editable Draw pages: draw.io / diagrams.net files (.drawio, .dio, and
// the PNG and SVG pictures draw.io saves with the diagram inside), Excalidraw scenes, SVG pictures and Mermaid
// flowcharts. Shapes become boxes, connectors become lines that stay attached, labels become text; what has no match
// (a custom stencil, a gradient) comes in as its nearest plain shape and is counted, never silently dropped.
import { inflateSync, strFromU8 } from 'fflate';
import type { DPage, DBox, DLink, DText, DInk, Shape } from '../draw/model';

export interface DiagramPage { name: string; w: number; h: number; page: DPage; skipped: number }
const blank = (): DPage => ({ boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] });
const MARGIN = 40;
let seq = 0;
const nid = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;
const plain = (html: string) => html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\n{2,}/g, '\n').trim();
const colour = (c: string | undefined) => (c && /^#[0-9a-f]{3,8}$/i.test(c) ? c.slice(0, 7).toUpperCase() : undefined);

/** Moves everything so the drawing starts at the margin, and sizes the page round it (at least A4 across). */
function fit(p: DPage, name: string, skipped: number): DiagramPage {
  const xs: number[] = [], ys: number[] = [];
  for (const b of p.boxes) { xs.push(b.x - b.w / 2, b.x + b.w / 2); ys.push(b.y - b.h / 2, b.y + b.h / 2); }
  for (const t of p.texts) { xs.push(t.x, t.x + t.text.length * (t.size ?? 12) * 0.55); ys.push(t.y - (t.size ?? 12), t.y); }
  for (const k of p.ink) for (const [x, y] of k.pts) { xs.push(x); ys.push(y); }
  for (const pc of p.pics) { xs.push(pc.x, pc.x + pc.w); ys.push(pc.y, pc.y + pc.h); }
  const L = xs.length ? Math.min(...xs) : 0, T = ys.length ? Math.min(...ys) : 0;
  const R = xs.length ? Math.max(...xs) : 595, B = ys.length ? Math.max(...ys) : 842;
  const dx = MARGIN - L, dy = MARGIN - T;
  for (const b of p.boxes) { b.x += dx; b.y += dy; }
  for (const t of p.texts) { t.x += dx; t.y += dy; }
  for (const k of p.ink) for (const q of k.pts) { q[0] += dx; q[1] += dy; }
  for (const pc of p.pics) { pc.x += dx; pc.y += dy; }
  return { name, w: Math.max(595, Math.ceil(R - L + 2 * MARGIN)), h: Math.max(420, Math.ceil(B - T + 2 * MARGIN)), page: p, skipped };
}

// ---------------------------------------------------------------- draw.io
/** The diagram XML a draw.io file carries: plain, or compressed (base64, raw deflate, then URL-encoded). */
function diagramXml(d: Element): string | null {
  const model = d.getElementsByTagName('mxGraphModel')[0];
  if (model) return new XMLSerializer().serializeToString(model);
  const packed = (d.textContent ?? '').trim(); if (!packed) return null;
  try {
    const bin = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
    return decodeURIComponent(strFromU8(inflateSync(bin)));
  } catch { return null; }
}
/** The mxfile inside a .drawio file, or inside the PNG (a zTXt/tEXt "mxfile" chunk) or SVG (its content attribute) that
 *  draw.io saves with the diagram in it. */
export function mxfileOf(bytes: Uint8Array): string | null {
  const head = strFromU8(bytes.subarray(0, 8)), isPng = bytes[0] === 0x89 && head.includes('PNG');
  if (isPng) {
    for (let i = 8; i + 8 < bytes.length;) {
      const len = (bytes[i] << 24 | bytes[i + 1] << 16 | bytes[i + 2] << 8 | bytes[i + 3]) >>> 0, type = strFromU8(bytes.subarray(i + 4, i + 8));
      if (type === 'tEXt' || type === 'zTXt') {
        const data = bytes.subarray(i + 8, i + 8 + len), z = data.indexOf(0), key = strFromU8(data.subarray(0, z));
        if (key === 'mxfile') {
          const raw = type === 'zTXt' ? strFromU8(inflateSync(data.subarray(z + 2))) : strFromU8(data.subarray(z + 1), true);
          return decodeURIComponent(raw);
        }
      }
      i += 12 + len;
    }
    return null;
  }
  const text = strFromU8(bytes);
  if (/^\s*<svg\b/i.test(text.replace(/^\s*<\?xml[^>]*>/, '')) || /<svg\b/i.test(text.slice(0, 2000))) {
    const m = /\bcontent="([^"]*)"/.exec(text); if (!m) return null;
    return m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#10;/g, '\n').replace(/&amp;/g, '&');
  }
  return /<mxfile\b|<mxGraphModel\b/.test(text) ? text : null;
}
export const isDrawio = (name: string, bytes: Uint8Array) => /\.(drawio|dio)$/i.test(name) || /\.drawio\.(png|svg)$/i.test(name) || (/\.xml$/i.test(name) && /<mxfile\b|<mxGraphModel\b/.test(strFromU8(bytes.subarray(0, 4000))));

const styleOf = (s: string) => { const o: Record<string, string> = {}; for (const part of s.split(';')) { const i = part.indexOf('='); if (i > 0) o[part.slice(0, i)] = part.slice(i + 1); else if (part) o[part] = '1'; } return o; };

/** Every page of a draw.io file. */
export function readDrawio(xml: string): DiagramPage[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('this is not a draw.io diagram');
  const diagrams = [...doc.getElementsByTagName('diagram')];
  const models = diagrams.length ? diagrams.map(d => ({ name: d.getAttribute('name') ?? 'Page', xml: diagramXml(d) })) : [{ name: 'Page-1', xml }];
  const out: DiagramPage[] = [];
  for (const m of models) {
    if (!m.xml) continue;
    const g = new DOMParser().parseFromString(m.xml, 'application/xml');
    const cells = [...g.getElementsByTagName('mxCell')];
    const byId = new Map(cells.map(c => [c.getAttribute('id') ?? '', c]));
    const p = blank(); let skipped = 0;
    const ids = new Map<string, string>();
    /* a cell inside a group or container is placed relative to it */
    const origin = (c: Element | undefined): [number, number] => {
      let x = 0, y = 0;
      for (let k = 0; c && k < 20; k++) {
        const par = byId.get(c.getAttribute('parent') ?? '');
        if (!par || par.getAttribute('vertex') !== '1') break;
        const geo = par.getElementsByTagName('mxGeometry')[0];
        x += Number(geo?.getAttribute('x') ?? 0); y += Number(geo?.getAttribute('y') ?? 0); c = par;
      }
      return [x, y];
    };
    for (const c of cells) {
      if (c.getAttribute('vertex') !== '1') continue;
      const st = styleOf(c.getAttribute('style') ?? ''), geo = c.getElementsByTagName('mxGeometry')[0];
      if (!geo) continue;
      const parent = byId.get(c.getAttribute('parent') ?? '');
      /* a label on a line belongs to the line */
      if (parent?.getAttribute('edge') === '1') continue;
      const [ox, oy] = origin(c);
      const x = Number(geo.getAttribute('x') ?? 0) + ox, y = Number(geo.getAttribute('y') ?? 0) + oy, w = Number(geo.getAttribute('width') ?? 80), h = Number(geo.getAttribute('height') ?? 40);
      const label = plain(c.getAttribute('value') ?? '');
      if (st.text === '1' || (st.strokeColor === 'none' && st.fillColor === 'none')) {
        if (label) p.texts.push({ id: nid('DT:'), text: label, x, y: y + Math.min(h, (Number(st.fontSize) || 12) * 1.2), size: Number(st.fontSize) || 12, ...(colour(st.fontColor) ? { color: colour(st.fontColor) } : {}), b: (Number(st.fontStyle) & 1) === 1 } as DText);
        continue;
      }
      if (st.shape === 'image' || st.image) {
        let src = st.image ?? '';
        /* draw.io writes data:image/png,BASE64 without ";base64" */
        src = src.replace(/^data:image\/(png|jpeg|jpg|gif|svg\+xml),(?!.*;base64)/, (_w, k: string) => `data:image/${k === 'jpg' ? 'jpeg' : k};base64,`);
        if (/^data:image\//.test(src)) { p.pics.push({ id: nid('DP:'), x, y, w, h, src }); ids.set(c.getAttribute('id') ?? '', ''); }
        else skipped++;
        continue;
      }
      const shape: Shape = st.ellipse === '1' || st.shape === 'ellipse' || st.shape === 'doubleEllipse' ? 'circle' : st.rhombus === '1' || st.shape === 'rhombus' ? 'diamond' : st.shape === 'cloud' ? 'cloud' : st.shape === 'parallelogram' ? 'slant' : 'box';
      if (st.shape && !['ellipse', 'doubleEllipse', 'rhombus', 'cloud', 'parallelogram', 'rectangle', 'label', 'swimlane', 'process'].includes(st.shape)) skipped++;
      const id = nid('DB:');
      ids.set(c.getAttribute('id') ?? '', id);
      p.boxes.push({ id, text: label, shape, x: x + w / 2, y: y + h / 2, w, h, ...(colour(st.strokeColor) ? { color: colour(st.strokeColor) } : {}), ...(colour(st.fillColor) ? { fill: colour(st.fillColor) } : {}), ...(Number(st.fontSize) ? { fs: Number(st.fontSize) } : {}), ...((Number(st.fontStyle) & 1) === 1 ? { b: true } : {}) } as DBox);
    }
    for (const c of cells) {
      if (c.getAttribute('edge') !== '1') continue;
      const st = styleOf(c.getAttribute('style') ?? ''), cid = c.getAttribute('id') ?? '';
      const labels = [plain(c.getAttribute('value') ?? ''), ...cells.filter(x => x.getAttribute('parent') === cid).map(x => plain(x.getAttribute('value') ?? ''))].filter(Boolean);
      const a = ids.get(c.getAttribute('source') ?? ''), b = ids.get(c.getAttribute('target') ?? '');
      const dash = st.dashed === '1' ? 'dash' as const : '' as const;
      const end = st.endArrow !== 'none', start = !!st.startArrow && st.startArrow !== 'none';
      if (a && b) {
        p.links.push({ id: nid('DL:'), a, b, ...(labels.length ? { label: labels.join(' ') } : {}), ...(colour(st.strokeColor) ? { color: colour(st.strokeColor) } : {}), dash, arrow: end && start ? 'both' : end ? 'to' : start ? 'from' : '', curve: /orthogonal|elbow/i.test(st.edgeStyle ?? '') ? 'elbow' : '' } as DLink);
        continue;
      }
      /* a line not joined to two shapes: drawn as it is, from its points */
      const geo = c.getElementsByTagName('mxGeometry')[0], [ox, oy] = origin(c);
      const pt = (as: string) => { const e = [...(geo?.getElementsByTagName('mxPoint') ?? [])].find(x => x.getAttribute('as') === as); return e ? [Number(e.getAttribute('x') ?? 0) + ox, Number(e.getAttribute('y') ?? 0) + oy] as [number, number] : null; };
      const mids = [...(geo?.getElementsByTagName('Array')[0]?.getElementsByTagName('mxPoint') ?? [])].map(e => [Number(e.getAttribute('x') ?? 0) + ox, Number(e.getAttribute('y') ?? 0) + oy] as [number, number]);
      const centre = (id?: string) => { const bx = p.boxes.find(x => x.id === id); return bx ? [bx.x, bx.y] as [number, number] : null; };
      const s = centre(a) ?? pt('sourcePoint'), e = centre(b) ?? pt('targetPoint');
      if (!s || !e) { skipped++; continue; }
      p.ink.push({ id: nid('K:'), col: colour(st.strokeColor) ?? '#16181D', kind: end ? 'arrow' : 'pen', straight: true, ...(dash ? { dash } : {}), pts: [s, ...mids, e].map(([x, y]) => [x, y, 1.5]) } as DInk);
      if (labels.length) p.texts.push({ id: nid('DT:'), text: labels.join(' '), x: (s[0] + e[0]) / 2 + 4, y: (s[1] + e[1]) / 2 - 4, size: 11 } as DText);
    }
    out.push(fit(p, m.name, skipped));
  }
  if (!out.length) throw new Error('the diagram has no pages');
  return out;
}

// ---------------------------------------------------------------- Excalidraw
interface XEl { id: string; type: string; x: number; y: number; width: number; height: number; strokeColor?: string; backgroundColor?: string; text?: string; fontSize?: number; points?: [number, number][]; startBinding?: { elementId: string } | null; endBinding?: { elementId: string } | null; endArrowhead?: string | null; startArrowhead?: string | null; strokeStyle?: string; containerId?: string | null; isDeleted?: boolean; boundElements?: { id: string; type: string }[] | null }
/** An Excalidraw scene (.excalidraw, or the JSON it copies): rectangles, ellipses, diamonds, arrows and lines, text,
 *  free-hand strokes. */
export function readExcalidraw(json: string): DiagramPage[] {
  const scene = JSON.parse(json) as { type?: string; elements?: XEl[] };
  if (!Array.isArray(scene.elements)) throw new Error('this is not an Excalidraw scene');
  const els = scene.elements.filter(e => !e.isDeleted).slice(0, 20000), p = blank(); let skipped = 0;
  const ids = new Map<string, string>();
  const col = (c?: string) => (c && c !== 'transparent' ? colour(c) : undefined);
  const inside = new Map<string, string>();
  for (const e of els) if (e.type === 'text' && e.containerId) inside.set(e.containerId, e.text ?? '');
  for (const e of els) {
    if (e.type === 'rectangle' || e.type === 'ellipse' || e.type === 'diamond') {
      const id = nid('DB:'); ids.set(e.id, id);
      p.boxes.push({ id, text: inside.get(e.id) ?? '', shape: e.type === 'ellipse' ? 'circle' : e.type === 'diamond' ? 'diamond' : 'box', x: e.x + e.width / 2, y: e.y + e.height / 2, w: Math.abs(e.width), h: Math.abs(e.height), ...(col(e.strokeColor) ? { color: col(e.strokeColor) } : {}), ...(col(e.backgroundColor) ? { fill: col(e.backgroundColor) } : {}) } as DBox);
    } else if (e.type === 'text' && !e.containerId) p.texts.push({ id: nid('DT:'), text: e.text ?? '', x: e.x, y: e.y + (e.fontSize ?? 20), size: Math.round((e.fontSize ?? 20) * 0.75), ...(col(e.strokeColor) ? { color: col(e.strokeColor) } : {}) } as DText);
    else if (e.type === 'freedraw' && e.points?.length) p.ink.push({ id: nid('K:'), col: col(e.strokeColor) ?? '#16181D', kind: 'pen', pts: e.points.map(([x, y]) => [e.x + x, e.y + y, 2]) } as DInk);
    else if (e.type !== 'arrow' && e.type !== 'line' && e.type !== 'text') skipped++;
  }
  for (const e of els) {
    if (e.type !== 'arrow' && e.type !== 'line') continue;
    const a = ids.get(e.startBinding?.elementId ?? ''), b = ids.get(e.endBinding?.elementId ?? '');
    const end = e.type === 'arrow' && e.endArrowhead !== null, start = !!e.startArrowhead;
    const label = els.find(x => x.type === 'text' && x.containerId === e.id)?.text;
    if (a && b) { p.links.push({ id: nid('DL:'), a, b, ...(label ? { label } : {}), dash: e.strokeStyle === 'dashed' || e.strokeStyle === 'dotted' ? 'dash' : '', arrow: end && start ? 'both' : end ? 'to' : start ? 'from' : '' } as DLink); continue; }
    if (e.points?.length) p.ink.push({ id: nid('K:'), col: col(e.strokeColor) ?? '#16181D', kind: end ? 'arrow' : 'pen', straight: true, pts: e.points.map(([x, y]) => [e.x + x, e.y + y, 1.5]) } as DInk);
  }
  return [fit(p, 'Excalidraw', skipped)];
}

// ---------------------------------------------------------------- SVG
/** An SVG picture as shapes: rectangles, circles and ellipses as boxes, lines, polylines, polygons and paths as
 *  strokes, text as text. Transforms other than a move, gradients and filters are not read (counted). */
export function readSvgShapes(text: string): DiagramPage[] {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const svg = doc.documentElement;
  if (svg.nodeName.toLowerCase() !== 'svg') throw new Error('this is not an SVG picture');
  const p = blank(); let skipped = 0;
  const num = (e: Element, a: string) => Number(e.getAttribute(a) ?? 0) || 0;
  const paint = (e: Element, a: 'fill' | 'stroke') => { const st = /(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g, o: Record<string, string> = {}; let m; while ((m = st.exec(e.getAttribute('style') ?? ''))) o[m[1]] = m[2].trim(); return colour((o[a] ?? e.getAttribute(a) ?? '').trim()); };
  const walk = (el: Element, dx: number, dy: number) => {
    for (const e of [...el.children]) {
      const tag = e.nodeName.toLowerCase().replace(/^svg:/, '');
      const tr = e.getAttribute('transform') ?? '', mv = /^\s*translate\(\s*([-\d.]+)[ ,]*([-\d.]*)\s*\)\s*$/.exec(tr);
      if (tr && !mv) { skipped++; continue; }
      const ox = dx + (mv ? Number(mv[1]) : 0), oy = dy + (mv ? Number(mv[2] || 0) : 0);
      if (tag === 'g' || tag === 'a') { walk(e, ox, oy); continue; }
      if (tag === 'defs' || tag === 'style' || tag === 'title' || tag === 'desc' || tag === 'metadata' || tag === 'clippath' || tag === 'mask' || tag === 'lineargradient' || tag === 'radialgradient') continue;
      const stroke = paint(e, 'stroke'), fill = paint(e, 'fill');
      if (tag === 'rect') { const w = num(e, 'width'), h = num(e, 'height'); if (w > 0 && h > 0) p.boxes.push({ id: nid('DB:'), text: '', shape: 'box', x: ox + num(e, 'x') + w / 2, y: oy + num(e, 'y') + h / 2, w, h, ...(stroke ? { color: stroke } : {}), ...(fill ? { fill } : {}) } as DBox); continue; }
      if (tag === 'circle' || tag === 'ellipse') { const rx = tag === 'circle' ? num(e, 'r') : num(e, 'rx'), ry = tag === 'circle' ? num(e, 'r') : num(e, 'ry'); if (rx > 0 && ry > 0) p.boxes.push({ id: nid('DB:'), text: '', shape: 'circle', x: ox + num(e, 'cx'), y: oy + num(e, 'cy'), w: rx * 2, h: ry * 2, ...(stroke ? { color: stroke } : {}), ...(fill ? { fill } : {}) } as DBox); continue; }
      if (tag === 'text') { const tx = (e.textContent ?? '').trim(); if (tx) p.texts.push({ id: nid('DT:'), text: tx, x: ox + num(e, 'x'), y: oy + num(e, 'y'), size: Math.round(Number(e.getAttribute('font-size')?.replace('px', '')) || 12), ...(fill ? { color: fill } : {}) } as DText); continue; }
      let pts: [number, number][] = [];
      if (tag === 'line') pts = [[num(e, 'x1'), num(e, 'y1')], [num(e, 'x2'), num(e, 'y2')]];
      else if (tag === 'polyline' || tag === 'polygon') { const n = (e.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number); for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]); if (tag === 'polygon' && pts.length) pts.push(pts[0]); }
      else if (tag === 'path') pts = pathPoints(e.getAttribute('d') ?? '');
      else { skipped++; continue; }
      if (pts.length >= 2) p.ink.push({ id: nid('K:'), col: stroke ?? fill ?? '#16181D', kind: 'pen', straight: true, ...(fill && (tag === 'polygon' || /z\s*$/i.test(e.getAttribute('d') ?? '')) ? { fill } : {}), pts: pts.map(([x, y]) => [ox + x, oy + y, Number(e.getAttribute('stroke-width')) || 1.5]) } as DInk);
    }
  };
  /* a viewBox starting away from 0 0 moves the drawing back */
  const vb = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  walk(svg, vb.length === 4 ? -vb[0] : 0, vb.length === 4 ? -vb[1] : 0);
  return [fit(p, 'SVG', skipped)];
}
/** A path's points (lines and curves sampled), absolute and relative, for M L H V C S Q T Z. Arcs go straight. */
export function pathPoints(d: string): [number, number][] {
  const tok = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const out: [number, number][] = []; let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0;
  const n = () => Number(tok[i++]);
  const curve = (pts: [number, number][], q: boolean) => { const [p0, p1, p2, p3] = pts; for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; out.push(q ? [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]] : [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3![0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3![1]]); } };
  for (let guard = 0; i < tok.length && guard < 200000; guard++) {
    if (/[a-zA-Z]/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), bx = rel ? x : 0, by = rel ? y : 0;
    if (C === 'M') { x = bx + n(); y = by + n(); sx = x; sy = y; out.push([x, y]); cmd = rel ? 'l' : 'L'; }
    else if (C === 'L' || C === 'T') { x = bx + n(); y = by + n(); out.push([x, y]); }
    else if (C === 'H') { x = (rel ? x : 0) + n(); out.push([x, y]); }
    else if (C === 'V') { y = (rel ? y : 0) + n(); out.push([x, y]); }
    else if (C === 'C') { const a: [number, number] = [bx + n(), by + n()], b: [number, number] = [bx + n(), by + n()], e: [number, number] = [bx + n(), by + n()]; curve([[x, y], a, b, e], false); cx = b[0]; cy = b[1]; x = e[0]; y = e[1]; }
    else if (C === 'S') { const a: [number, number] = [2 * x - cx, 2 * y - cy], b: [number, number] = [bx + n(), by + n()], e: [number, number] = [bx + n(), by + n()]; curve([[x, y], a, b, e], false); cx = b[0]; cy = b[1]; x = e[0]; y = e[1]; }
    else if (C === 'Q') { const a: [number, number] = [bx + n(), by + n()], e: [number, number] = [bx + n(), by + n()]; curve([[x, y], a, e], true); x = e[0]; y = e[1]; }
    else if (C === 'A') { n(); n(); n(); n(); n(); x = bx + n(); y = by + n(); out.push([x, y]); }
    else if (C === 'Z') { x = sx; y = sy; out.push([x, y]); }
    else i++;
  }
  return out.slice(0, 20000);
}

// ---------------------------------------------------------------- Mermaid
/** A Mermaid flowchart (.mmd, .mermaid) laid out as a drawing. */
export async function readMermaid(text: string): Promise<DiagramPage[]> {
  const M = await import('../draw/mermaid');
  if (!M.looksLikeMermaid(text)) throw new Error('only Mermaid flowcharts (graph or flowchart) open here');
  const clip = M.mermaidClip(M.parseMermaid(text), 300, 300);
  return [fit(structuredClone(clip.page), 'Mermaid', 0)];
}
