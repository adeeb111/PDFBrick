// DXF (AutoCAD's exchange format, ASCII) into a Draw page: lines, polylines, circles, arcs, ellipses, splines (through
// their points), solids and texts, scaled to fit the page. Blocks (INSERT) are drawn where they are placed, with their
// scale and turn. Layers become line colours from the file's colour numbers. Binary DXF and DWG are not read.
import { uid, emptyPage, type DPage } from '../draw/model';

type Pair = [number, string];
interface Ent { type: string; g: Pair[] }
export interface DxfInfo { page: DPage; w: number; h: number; layers: string[]; counts: Record<string, number>; skipped: number; units: string }

// AutoCAD colour index: the first few named colours, and gray for the rest; 7 (white/black) is drawn dark
const ACI: Record<number, string> = { 1: '#D62828', 2: '#C9A100', 3: '#2E9E44', 4: '#139EA8', 5: '#1F5FD6', 6: '#B03AA8', 7: '#16181D', 8: '#6B7280', 9: '#9CA3AF' };
const UNITS: Record<number, string> = { 1: 'inches', 2: 'feet', 4: 'millimetres', 5: 'centimetres', 6: 'metres' };

function pairs(t: string): Pair[] {
  const L = t.replace(/^﻿/, '').split(/\r?\n/), out: Pair[] = [];
  for (let i = 0; i + 1 < L.length; i += 2) { const c = parseInt(L[i].trim(), 10); if (Number.isNaN(c)) throw new Error('this is not an ASCII DXF file (binary DXF and DWG are not read)'); out.push([c, L[i + 1]]); }
  return out;
}

function entities(P: Pair[], from: number, end: (p: Pair) => boolean): { list: Ent[]; at: number } {
  const list: Ent[] = []; let cur: Ent | null = null, i = from;
  for (; i < P.length && !end(P[i]); i++) {
    if (P[i][0] === 0) { cur = { type: P[i][1].trim(), g: [] }; list.push(cur); } else cur?.g.push(P[i]);
  }
  return { list, at: i };
}

const num = (e: Ent, c: number, d = 0) => { const p = e.g.find(x => x[0] === c); return p ? parseFloat(p[1]) : d; };
const str = (e: Ent, c: number) => e.g.find(x => x[0] === c)?.[1] ?? '';
const all = (e: Ent, c: number) => e.g.filter(x => x[0] === c).map(x => parseFloat(x[1]));

export function readDxf(text: string, pageW = 842, pageH = 595): DxfInfo {
  const P = pairs(text);
  // the sections: HEADER (units), TABLES (layer colours), BLOCKS, ENTITIES
  const layerCol = new Map<string, number>(), blocks = new Map<string, { bx: number; by: number; ents: Ent[] }>();
  let ents: Ent[] = [], units = '';
  for (let i = 0; i < P.length; i++) {
    if (P[i][0] !== 0 || P[i][1].trim() !== 'SECTION') continue;
    const name = P[i + 1]?.[1].trim();
    const { list, at } = entities(P, i + 2, p => p[0] === 0 && p[1].trim() === 'ENDSEC');
    if (name === 'ENTITIES') ents = list;
    if (name === 'TABLES') list.filter(e => e.type === 'LAYER').forEach(e => layerCol.set(str(e, 2), Math.abs(num(e, 62, 7))));
    if (name === 'HEADER') { const k = P.slice(i, at).findIndex(p => p[1].trim() === '$INSUNITS'); if (k >= 0) units = UNITS[parseInt(P[i + k + 1]?.[1] ?? '', 10)] ?? ''; }
    if (name === 'BLOCKS') {
      let b: { name: string; bx: number; by: number; ents: Ent[] } | null = null;
      for (const e of list) {
        if (e.type === 'BLOCK') { b = { name: str(e, 2), bx: num(e, 10), by: num(e, 20), ents: [] }; blocks.set(b.name, b); }
        else if (e.type === 'ENDBLK') b = null; else b?.ents.push(e);
      }
    }
    i = at;
  }
  // POLYLINE is followed by VERTEX entities until SEQEND: fold them in
  const fold = (list: Ent[]) => { const out: Ent[] = []; let poly: Ent | null = null;
    for (const e of list) { if (e.type === 'POLYLINE') { poly = { type: 'POLYLINE', g: [...e.g] }; out.push(poly); } else if (e.type === 'VERTEX' && poly) poly.g.push([10, str(e, 10)], [20, str(e, 20)]); else if (e.type === 'SEQEND') poly = null; else out.push(e); }
    return out; };
  ents = fold(ents); blocks.forEach(b => { b.ents = fold(b.ents); });

  // every shape as polylines (and texts) in drawing units, y up
  type Shape = { pts: [number, number][]; col: string; closed?: boolean } | { text: string; x: number; y: number; h: number; col: string };
  const shapes: Shape[] = [], counts: Record<string, number> = {}, layers = new Set<string>();
  let skipped = 0;
  const colOf = (e: Ent, inherit?: string) => { const c = Math.abs(num(e, 62, 256)); const L = str(e, 8);
    if (c === 0 && inherit) return inherit; return ACI[c >= 1 && c <= 255 ? c : layerCol.get(L) ?? 7] ?? '#6B7280'; };
  const arcPts = (cx: number, cy: number, r: number, a0: number, a1: number) => { if (a1 <= a0) a1 += 360; const n = Math.max(8, Math.ceil((a1 - a0) / 6)), o: [number, number][] = [];
    for (let k = 0; k <= n; k++) { const a = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; };
  const emit = (list: Ent[], T: (x: number, y: number) => [number, number], s: number, depth: number, inherit?: string) => {
    for (const e of list) {
      const col = colOf(e, inherit); counts[e.type] = (counts[e.type] ?? 0) + 1; if (str(e, 8)) layers.add(str(e, 8));
      const t = (pts: [number, number][], closed = false) => shapes.push({ pts: pts.map(p => T(p[0], p[1])), col, closed });
      switch (e.type) {
        case 'LINE': t([[num(e, 10), num(e, 20)], [num(e, 11), num(e, 21)]]); break;
        case 'LWPOLYLINE': case 'POLYLINE': { const xs = all(e, 10), ys = all(e, 20), closed = (num(e, 70) & 1) === 1;
          const o = (e.type === 'POLYLINE' ? xs.slice(1) : xs).map((x, k) => [x, (e.type === 'POLYLINE' ? ys.slice(1) : ys)[k]] as [number, number]);
          if (o.length > 1) t(closed ? [...o, o[0]] : o); break; }
        case 'CIRCLE': t(arcPts(num(e, 10), num(e, 20), num(e, 40), 0, 360)); break;
        case 'ARC': t(arcPts(num(e, 10), num(e, 20), num(e, 40), num(e, 50), num(e, 51))); break;
        case 'ELLIPSE': { const cx = num(e, 10), cy = num(e, 20), mx = num(e, 11), my = num(e, 21), ratio = num(e, 40, 1), a0 = num(e, 41, 0), a1 = num(e, 42, Math.PI * 2);
          const R = Math.hypot(mx, my), rot = Math.atan2(my, mx), n = 72, o: [number, number][] = [];
          for (let k = 0; k <= n; k++) { const a = a0 + ((a1 - a0) * k) / n, x = R * Math.cos(a), y = R * ratio * Math.sin(a); o.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]); }
          t(o); break; }
        case 'SPLINE': { const xs = all(e, 11).length ? all(e, 11) : all(e, 10), ys = all(e, 21).length ? all(e, 21) : all(e, 20); if (xs.length > 1) t(xs.map((x, k) => [x, ys[k]])); break; }
        case 'SOLID': case '3DFACE': case 'TRACE': { const q: [number, number][] = [[num(e, 10), num(e, 20)], [num(e, 11), num(e, 21)], [num(e, 13), num(e, 23)], [num(e, 12), num(e, 22)]]; t([...q, q[0]], true); break; }
        case 'TEXT': case 'MTEXT': case 'ATTRIB': { const raw = str(e, 1) + e.g.filter(p => p[0] === 3).map(p => p[1]).join('');
          const text = raw.replace(/\\P/g, '\n').replace(/\\[A-Za-z][^;]*;/g, '').replace(/[{}]/g, '').replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').trim();
          if (text) { const [x, y] = T(num(e, 10), num(e, 20)); shapes.push({ text, x, y, h: num(e, 40, 2.5) * s, col }); } break; }
        case 'INSERT': { const b = blocks.get(str(e, 2)); if (!b || depth > 8) { skipped++; break; }
          const ix = num(e, 10), iy = num(e, 20), sx = num(e, 41, 1), sy = num(e, 42, 1), r = (num(e, 50) * Math.PI) / 180, c = Math.cos(r), sn = Math.sin(r);
          emit(b.ents, (x, y) => { const lx = (x - b.bx) * sx, ly = (y - b.by) * sy; return T(ix + lx * c - ly * sn, iy + lx * sn + ly * c); }, s * Math.abs(sx), depth + 1, col); break; }
        case 'POINT': case 'ATTDEF': case 'VIEWPORT': case 'HATCH': case 'DIMENSION': case 'IMAGE': case 'MLINE': case 'LEADER': case 'MULTILEADER': skipped++; break;
        default: skipped++;
      }
    }
  };
  emit(ents, (x, y) => [x, y], 1, 0);
  if (!shapes.length) throw new Error('no lines, shapes or text in it');

  // fit to the page with a margin, y flipped (DXF y goes up)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes) for (const [x, y] of 'pts' in s ? s.pts : [[s.x, s.y], [s.x, s.y + s.h]] as [number, number][]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const m = 36, k = Math.min((pageW - 2 * m) / Math.max(1e-9, x1 - x0), (pageH - 2 * m) / Math.max(1e-9, y1 - y0));
  const X = (x: number) => m + (x - x0) * k + ((pageW - 2 * m) - (x1 - x0) * k) / 2, Y = (y: number) => pageH - m - (y - y0) * k - ((pageH - 2 * m) - (y1 - y0) * k) / 2;
  const page = emptyPage();
  for (const s of shapes) {
    if ('pts' in s) page.ink.push({ id: uid('K:'), col: s.col, kind: 'pen', straight: true, pts: s.pts.slice(0, 5000).map(([x, y]) => [X(x), Y(y), 0.8] as [number, number, number]) });
    else page.texts.push({ id: uid('DT:'), text: s.text.slice(0, 2000), x: X(s.x), y: Y(s.y), size: Math.max(5, Math.min(36, s.h * k)), color: s.col });
  }
  return { page, w: pageW, h: pageH, layers: [...layers].sort(), counts, skipped, units };
}
