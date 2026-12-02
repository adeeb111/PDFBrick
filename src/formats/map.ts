// Routes, places and areas (GPX, KML, GeoJSON) as a drawing: the shapes in their true proportions (no background map -
// that would need the internet), each named, with distance and climb worked out from the coordinates.
import { uid, type DPage } from '../draw/model';
import type { Clip } from '../draw/features';
import { measure, extentNote, type Shape } from './parse';
import { t, tn } from '../i18n/i18n';

const COLOURS = ['#1F5FD6', '#E5484D', '#1E8E5A', '#B7791F', '#6B47D6', '#0F7B74'];

export const MAP_MAX = 400, MAP_POINTS = 1500;

/** Longitudes made continuous along a route: 179°E then 179°W is a 2° step east, not 358° back west. */
function unwrap(pts: [number, number, number?][]): [number, number, number?][] {
  const out: [number, number, number?][] = [];
  let shift = 0;
  pts.forEach((q, i) => {
    if (i) { const d = q[0] + shift - out[i - 1][0]; if (d > 180) shift -= 360; else if (d < -180) shift += 360; }
    out.push([q[0] + shift, q[1], q[2]]);
  });
  return out;
}

/** Thinned to about `max` points, keeping each stretch's highest, lowest, left-most and right-most point, so a
 *  spike or a turn-around survives (taking every n-th point could skip it). */
export function thin<T extends [number, number, ...unknown[]]>(pts: T[], max = MAP_POINTS): T[] {
  if (pts.length <= max) return pts;
  const step = Math.ceil(pts.length / (max / 4)), out: T[] = [];
  for (let i = 0; i < pts.length; i += step) {
    const end = Math.min(pts.length, i + step);
    let a = i, b = i, c = i, d = i;
    for (let j = i; j < end; j++) { const q = pts[j]; if (q[1] < pts[a][1]) a = j; if (q[1] > pts[b][1]) b = j; if (q[0] < pts[c][0]) c = j; if (q[0] > pts[d][0]) d = j; }
    for (const j of [...new Set([i, a, b, c, d])].sort((x, y) => x - y)) out.push(pts[j]);
  }
  if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
  return out;
}

export function mapClip(title: string, shapes: Shape[]): { clip: Clip; note: string } {
  const drawn = shapes.slice(0, MAP_MAX);
  // routes are unwrapped; then, if the whole set sits across the date line, longitudes are counted 0–360 instead
  let geo = drawn.map(sh => ({ ...sh, pts: sh.kind === 'point' ? sh.pts : unwrap(sh.pts), holes: sh.holes?.map(unwrap) }));
  const span = (xs: number[]) => { let a = Infinity, b = -Infinity; for (const x of xs) { if (x < a) a = x; if (x > b) b = x; } return [a, b]; };
  const lons = geo.flatMap(sh => sh.pts.map(q => q[0]));
  const [a1, a2] = span(lons), [b1, b2] = span(lons.map(x => ((x % 360) + 360) % 360));
  if (b2 - b1 < a2 - a1) {
    const east = (q: [number, number, number?]): [number, number, number?] => [((q[0] % 360) + 360) % 360, q[1], q[2]];
    geo = geo.map(sh => ({ ...sh, pts: sh.kind === 'point' ? sh.pts.map(east) : unwrap([east(sh.pts[0]), ...sh.pts.slice(1)]), holes: sh.holes?.map(h => unwrap([east(h[0]), ...h.slice(1)])) }));
  }
  // bounds by a loop: a 200,000-point track is too many to spread into Math.min
  let lo1 = Infinity, lo2 = -Infinity, la1 = Infinity, la2 = -Infinity;
  for (const sh of geo) for (const q of sh.pts) { if (q[0] < lo1) lo1 = q[0]; if (q[0] > lo2) lo2 = q[0]; if (q[1] < la1) la1 = q[1]; if (q[1] > la2) la2 = q[1]; }
  const k = Math.cos(((la1 + la2) / 2) * Math.PI / 180);           /* a degree of longitude is shorter away from the equator */
  const w = Math.max((lo2 - lo1) * k, 1e-9), h = Math.max(la2 - la1, 1e-9), W = 600, H = 360, s = Math.min(W / w, H / h);
  const xy = (p: [number, number, number?]): [number, number] => [((p[0] - lo1) * k - w / 2) * s, (h / 2 - (p[1] - la1)) * s];
  const p: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] };
  const lines: string[] = [];
  let ci = 0;
  for (const sh of geo) {
    if (sh.kind === 'point') {
      const [x, y] = xy(sh.pts[0]);
      p.boxes.push({ id: uid('DB:'), text: '', shape: 'circle', x, y, w: 7, h: 7, color: '#16181D', fill: '#16181D' });
      if (sh.name) p.texts.push({ id: uid('DT:'), text: sh.name.slice(0, 40), x: x + 6, y: y - 4, size: 8, color: '#16181D' });
      continue;
    }
    const col = COLOURS[ci++ % COLOURS.length];
    // long tracks are thinned to about 1500 points: the shape stays (peaks included), the drawing stays quick
    for (const ring of [sh.pts, ...(sh.holes ?? [])]) {
      const pts = thin(ring.map(q => [...xy(q), 1.6] as [number, number, number]));
      if (sh.kind === 'area' && pts.length) pts.push(pts[0]);
      p.ink.push({ id: uid('K:'), col, kind: 'pen', pts });
    }
    if (sh.kind === 'line') {
      const m = measure(sh.pts);
      const name = sh.name || t('Route {n}', { n: lines.length + 1 }), km = m.km < 10 ? m.km.toFixed(2) : m.km.toFixed(1);
      lines.push(m.up || m.down ? t('{name}: {km} km, climb {up} m, descent {down} m', { name, km, up: Math.round(m.up), down: Math.round(m.down) }) : t('{name}: {km} km', { name, km }));
    }
  }
  const size = extentNote(lo1, lo2, la1, la2);
  p.texts.push({ id: uid('DT:'), text: title, x: -W / 2, y: -H / 2 - 34, size: 13, color: '#16181D', b: true });
  p.texts.push({ id: uid('DT:'), text: size ? t('North is up · {size}', { size }) : t('North is up'), x: -W / 2, y: -H / 2 - 18, size: 8, color: '#5B6270' });
  // up to eight summaries under the map; more are said in a last line
  const shown = lines.length > 8 ? [...lines.slice(0, 7), t('…and {n} more', { n: lines.length - 7 })] : lines;
  shown.forEach((l, i) => p.texts.push({ id: uid('DT:'), text: l, x: -W / 2, y: H / 2 + 22 + i * 13, size: 9, color: '#16181D' }));
  const count = (kind: Shape['kind']) => drawn.filter(x => x.kind === kind).length;
  const pts = count('point'), ln = count('line'), ar = count('area'), left = shapes.length - drawn.length;
  const what = [ln && tn(ln, '{n} route', '{n} routes'), ar && tn(ar, '{n} area', '{n} areas'), pts && tn(pts, '{n} place', '{n} places')].filter(Boolean).join(', ');
  const said = [t('Drawn: {what}.', { what }), left ? t('Not drawn: {n} more (only the first {first} are drawn).', { n: left, first: MAP_MAX }) : '', t('There is no background map, so it works offline.')];
  return { clip: { kind: 'pdfbrick-drawing', page: p }, note: said.filter(Boolean).join(' ') };
}
