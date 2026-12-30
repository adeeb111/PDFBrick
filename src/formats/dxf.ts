// DXF (AutoCAD's exchange format, ASCII) into a Draw page: lines, polylines, circles, arcs, ellipses, splines (through
// their points), solids and texts, scaled to fit the page. Blocks (INSERT) are drawn where they are placed, with their
// scale and turn. Layers become line colours from the file's colour numbers. Binary DXF and DWG are not read.
import { uid, emptyPage, type DPage } from '../draw/model';
import { t } from '../i18n/i18n';

/** The most shapes a drawing and the blocks it places may come to. */
const MAX_PLACED = 2_000_000;
const tooMany = () => new Error(t('its blocks place more than {n} million shapes', { n: MAX_PLACED / 1e6 }));

type Pair = [number, string];
const [BS, LB, RB] = [1, 2, 3].map(c => String.fromCharCode(c));
/** A TEXT or MTEXT value as plain text: \P new lines, \U+00E9 letters, \S1/2; fractions, \{ \} \\ the marks
 *  themselves, and the formatting codes (\A1; \C1; \fArial|b0; \H2.5; \L \O \K ...) and grouping braces taken out. */
export function textOf(raw: string): string {
  return raw.replace(/\\\\/g, () => BS).replace(/\\\{/g, () => LB).replace(/\\\}/g, () => RB)
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\P/g, '\n').replace(/\\~/g, ' ').replace(/\\S([^;]*);/g, (_, f: string) => f.replace(/[\^#]/g, '/'))
    .replace(/\\[ACFfHQTWpab][^;]*;/g, '').replace(/\\[LlOoKkNX]/g, '').replace(/[{}]/g, '')
    .replace(/%%[uUoOkK]/g, '').replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%%/g, '%')
    .split(BS).join('\\').split(LB).join('{').split(RB).join('}').trim();
}
interface Ent { type: string; g: Pair[] }
export interface DxfInfo { page: DPage; w: number; h: number; layers: string[]; counts: Record<string, number>; skipped: number; units: string; /** texts turned in the file, drawn level here */ turned: number; /** shapes left out because a coordinate in them is not a number */ damaged: number; /** the file ends before its EOF marker */ cut: boolean }

// AutoCAD colour index: the first few named colours, and gray for the rest; 7 (white/black) is drawn dark
const ACI: Record<number, string> = { 1: '#D62828', 2: '#C9A100', 3: '#2E9E44', 4: '#139EA8', 5: '#1F5FD6', 6: '#B03AA8', 7: '#16181D', 8: '#6B7280', 9: '#9CA3AF' };
// every unit code AutoCAD defines for $INSUNITS (0 is unitless)
const UNITS: Record<number, string> = { 1: 'inches', 2: 'feet', 3: 'miles', 4: 'millimetres', 5: 'centimetres', 6: 'metres', 7: 'kilometres', 8: 'microinches', 9: 'mils', 10: 'yards', 11: 'ångströms', 12: 'nanometres', 13: 'microns', 14: 'decimetres', 15: 'decametres', 16: 'hectometres', 17: 'gigametres', 18: 'astronomical units', 19: 'light years', 20: 'parsecs', 21: 'US survey feet', 22: 'US survey inches', 23: 'US survey yards', 24: 'US survey miles' };

function pairs(src: string): Pair[] {
  const L = src.replace(/^﻿/, '').split(/\r?\n/), out: Pair[] = [];
  for (let i = 0; i + 1 < L.length; i += 2) {
    // a blank line where a group code belongs (a stray one, or the file's last line) is passed over; a blank value
    // after a code is a real (empty) value and is kept
    if (!L[i].trim()) { i--; continue; }
    const c = parseInt(L[i].trim(), 10); if (Number.isNaN(c)) throw new Error(t('this is not an ASCII DXF file (binary DXF and DWG are not read)')); out.push([c, L[i + 1]]); }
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
  // a whole DXF ends with an EOF marker; without it the file was cut short and its last items may be missing
  const cut = !P.some(p => p[0] === 0 && p[1].trim() === 'EOF');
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
    // the POLYLINE's own 10/20/30 (an optional dummy origin) are not a vertex: only the VERTEX records are
    for (const e of list) { if (e.type === 'POLYLINE') { poly = { type: 'POLYLINE', g: e.g.filter(p => p[0] !== 10 && p[0] !== 20 && p[0] !== 30 && p[0] !== 42) }; out.push(poly); } else if (e.type === 'VERTEX' && poly) { poly.g.push([10, str(e, 10)], [20, str(e, 20)]); if (str(e, 42)) poly.g.push([42, str(e, 42)]); } else if (e.type === 'SEQEND') poly = null; else out.push(e); }
    return out; };
  ents = fold(ents); blocks.forEach(b => { b.ents = fold(b.ents); });

  // every shape as polylines (and texts) in drawing units, y up
  type Shape = { pts: [number, number][]; col: string; closed?: boolean; dot?: boolean } | { text: string; x: number; y: number; h: number; col: string };
  const shapes: Shape[] = [], counts: Record<string, number> = {}, layers = new Set<string>();
  let skipped = 0, turned = 0, damaged = 0, placed = 0;
  // a true colour (group 420, 0xRRGGBB) wins over the colour number
  const colOf = (e: Ent, inherit?: string) => { const tc = parseInt(str(e, 420), 10); if (Number.isInteger(tc) && tc >= 0 && tc <= 0xffffff) return `#${tc.toString(16).padStart(6, '0').toUpperCase()}`;
    const c = Math.abs(num(e, 62, 256)); const L = str(e, 8);
    if (c === 0 && inherit) return inherit; return ACI[c >= 1 && c <= 255 ? c : layerCol.get(L) ?? 7] ?? '#6B7280'; };
  // a bulge between two polyline points is an arc: 1 is a half circle, its sign the way it turns
  const bulge = (a: [number, number], b: [number, number], k: number): [number, number][] => {
    const th = 4 * Math.atan(k), dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
    if (!d || !Number.isFinite(th)) return [b];
    const off = d / 2 / Math.tan(th / 2), cx = (a[0] + b[0]) / 2 - (dy / d) * off, cy = (a[1] + b[1]) / 2 + (dx / d) * off;
    const r = Math.hypot(a[0] - cx, a[1] - cy), a0 = Math.atan2(a[1] - cy, a[0] - cx), n = Math.max(4, Math.ceil(Math.abs(th) / (Math.PI / 30))), o: [number, number][] = [];
    for (let i = 1; i <= n; i++) { const t = a0 + (th * i) / n; o.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); }
    return o;
  };
  // angles are taken round to one turn first: a sweep is never more than a whole circle, however big the numbers
  const turn = (a: number) => ((a % 360) + 360) % 360;
  const arcPts = (cx: number, cy: number, r: number, a0: number, a1: number) => { a0 = turn(a0); a1 = turn(a1); if (a1 <= a0) a1 += 360; const n = Math.max(8, Math.ceil((a1 - a0) / 6)), o: [number, number][] = [];
    for (let k = 0; k <= n; k++) { const a = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; };
  const emit = (list: Ent[], T: (x: number, y: number) => [number, number], s: number, depth: number, inherit?: string) => {
    for (const e of list) {
      /* (blocks that place each other a hundred times each are more than any drawing) */
      if (++placed > MAX_PLACED) throw tooMany();
      // counted as the file has them: a block placed ten times is ten INSERTs, not ten copies of each line inside it
      const col = colOf(e, inherit); if (!depth) counts[e.type] = (counts[e.type] ?? 0) + 1;
      const had = shapes.length;
      // a coordinate that is not a number leaves that one shape out (and is counted), never the drawing's size
      const t = (pts: [number, number][], closed = false) => { if (!pts.every(p => Number.isFinite(p[0]) && Number.isFinite(p[1]))) { damaged++; return; } shapes.push({ pts: pts.map(p => T(p[0], p[1])), col, closed }); };
      switch (e.type) {
        case 'LINE': t([[num(e, 10), num(e, 20)], [num(e, 11), num(e, 21)]]); break;
        case 'LWPOLYLINE': case 'POLYLINE': { const closed = (num(e, 70) & 1) === 1;
          // vertices in order, each with the bulge of the segment that leaves it
          const vs: { x: number; y: number; b: number }[] = [];
          for (const [c, v] of e.g) { if (c === 10) vs.push({ x: parseFloat(v), y: NaN, b: 0 }); else if (c === 20 && vs.length) vs[vs.length - 1].y = parseFloat(v); else if (c === 42 && vs.length) vs[vs.length - 1].b = parseFloat(v) || 0; }
          if (vs.length < 2) break;
          const o: [number, number][] = [[vs[0].x, vs[0].y]];
          const seg = (i: number, j: number) => { const a: [number, number] = [vs[i].x, vs[i].y], b: [number, number] = [vs[j].x, vs[j].y]; o.push(...(vs[i].b ? bulge(a, b, vs[i].b) : [b])); };
          for (let i = 0; i + 1 < vs.length; i++) seg(i, i + 1);
          if (closed) seg(vs.length - 1, 0);
          t(o); break; }
        case 'CIRCLE': t(arcPts(num(e, 10), num(e, 20), num(e, 40), 0, 360)); break;
        case 'ARC': t(arcPts(num(e, 10), num(e, 20), num(e, 40), num(e, 50), num(e, 51))); break;
        case 'ELLIPSE': { const cx = num(e, 10), cy = num(e, 20), mx = num(e, 11), my = num(e, 21), ratio = num(e, 40, 1), a0 = num(e, 41, 0), a1 = num(e, 42, Math.PI * 2);
          // an arc that crosses 0 is written with its end before its start, as ARC's are: it goes on round, not back
          const T2 = Math.PI * 2, b0 = ((a0 % T2) + T2) % T2; let b1 = b0 + (((a1 - a0) % T2) + T2) % T2; if (b1 <= b0 + 1e-12) b1 += T2;
          const R = Math.hypot(mx, my), rot = Math.atan2(my, mx), n = 72, o: [number, number][] = [];
          for (let k = 0; k <= n; k++) { const a = b0 + ((b1 - b0) * k) / n, x = R * Math.cos(a), y = R * ratio * Math.sin(a); o.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]); }
          t(o); break; }
        case 'SPLINE': { const xs = all(e, 11).length ? all(e, 11) : all(e, 10), ys = all(e, 21).length ? all(e, 21) : all(e, 20); if (xs.length > 1) t(xs.map((x, k) => [x, ys[k]])); break; }
        // a 3DFACE keeps its corners in order round the edge; SOLID and TRACE keep the 3rd and 4th the other way
        case '3DFACE': { const q: [number, number][] = [[num(e, 10), num(e, 20)], [num(e, 11), num(e, 21)], [num(e, 12), num(e, 22)], [num(e, 13), num(e, 23)]]; t([...q, q[0]], true); break; }
        case 'SOLID': case 'TRACE': { const q: [number, number][] = [[num(e, 10), num(e, 20)], [num(e, 11), num(e, 21)], [num(e, 13), num(e, 23)], [num(e, 12), num(e, 22)]]; t([...q, q[0]], true); break; }
        // MTEXT's long text comes in 250-character pieces (group 3) before the last piece (group 1)
        case 'TEXT': case 'MTEXT': case 'ATTRIB': { const raw = e.g.filter(p => p[0] === 3).map(p => p[1]).join('') + str(e, 1);
          // turned text (rotation 50, or an MTEXT direction with a y part) is drawn level: counted so it is said
          if (((num(e, 50) % 360) + 360) % 360 > 0.01 || (e.type === 'MTEXT' && Math.abs(num(e, 21)) > 1e-9)) turned++;
          const text = textOf(raw);
          if (text) { const [x, y] = T(num(e, 10), num(e, 20)); if (!Number.isFinite(x) || !Number.isFinite(y)) { damaged++; break; } shapes.push({ text, x, y, h: (Number.isFinite(num(e, 40, 2.5)) ? num(e, 40, 2.5) : 2.5) * s, col }); } break; }
        case 'INSERT': { const b = blocks.get(str(e, 2)); if (!b || depth > 8) { skipped++; break; }
          const ix = num(e, 10), iy = num(e, 20), sx = num(e, 41, 1), sy = num(e, 42, 1), r = (num(e, 50) * Math.PI) / 180, c = Math.cos(r), sn = Math.sin(r);
          emit(b.ents, (x, y) => { const lx = (x - b.bx) * sx, ly = (y - b.by) * sy; return T(ix + lx * c - ly * sn, iy + lx * sn + ly * c); }, s * Math.abs(sx), depth + 1, col); break; }
        // a point (a survey point, a marker) is drawn as a small dot
        case 'POINT': { const x = num(e, 10), y = num(e, 20); if (!Number.isFinite(x) || !Number.isFinite(y)) { damaged++; break; } shapes.push({ pts: [T(x, y)], col, dot: true }); break; }
        case 'ATTDEF': case 'VIEWPORT': case 'HATCH': case 'DIMENSION': case 'IMAGE': case 'MLINE': case 'LEADER': case 'MULTILEADER': skipped++; break;
        default: skipped++;
      }
      // a layer is listed when something on it was drawn (one holding only hatching or dimensions is not)
      if (shapes.length > had && str(e, 8)) layers.add(str(e, 8));
    }
  };
  emit(ents, (x, y) => [x, y], 1, 0);
  if (!shapes.length) throw new Error(t('no lines, shapes or text in it'));

  // fit to the page with a margin, y flipped (DXF y goes up)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes) for (const [x, y] of 'pts' in s ? s.pts : [[s.x, s.y], [s.x, s.y + s.h]] as [number, number][]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const m = 36, k = Math.min((pageW - 2 * m) / Math.max(1e-9, x1 - x0), (pageH - 2 * m) / Math.max(1e-9, y1 - y0));
  const X = (x: number) => m + (x - x0) * k + ((pageW - 2 * m) - (x1 - x0) * k) / 2, Y = (y: number) => pageH - m - (y - y0) * k - ((pageH - 2 * m) - (y1 - y0) * k) / 2;
  const page = emptyPage();
  for (const s of shapes) {
    if ('pts' in s && s.dot) { const [cx, cy] = [X(s.pts[0][0]), Y(s.pts[0][1])]; page.ink.push({ id: uid('K:'), col: s.col, kind: 'pen', straight: true, pts: Array.from({ length: 9 }, (_, i) => [cx + 1.2 * Math.cos((i * Math.PI) / 4), cy + 1.2 * Math.sin((i * Math.PI) / 4), 1.2] as [number, number, number]) }); }
    else if ('pts' in s) page.ink.push({ id: uid('K:'), col: s.col, kind: 'pen', straight: true, pts: s.pts.slice(0, 5000).map(([x, y]) => [X(x), Y(y), 0.8] as [number, number, number]) });
    else page.texts.push({ id: uid('DT:'), text: s.text.slice(0, 2000), x: X(s.x), y: Y(s.y), size: Math.max(5, Math.min(36, s.h * k)), color: s.col });
  }
  return { page, w: pageW, h: pageH, layers: [...layers].sort(), counts, skipped, units, turned, damaged, cut };
}
