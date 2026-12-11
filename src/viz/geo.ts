/* Map shapes for Visualization Studio, from Natural Earth (public domain; scripts/geo.py makes the files): the world's
   countries (a light file for the world map, a more detailed one for parts of it: Europe, the Middle East, Africa, Asia,
   South America), Canada's provinces and territories, and the United States' states. Each file loads only when a map
   needs it. A place in a cell is found by its name in English, French, Spanish, Arabic, Bengali or Chinese, or by its
   code (CA, CAN, ON, QC, NY, TX…). */
import type { MapKind } from './data';

export interface Shape { k: string; a3: string; n: string[]; p: number[][] }
export interface Atlas { shapes: Shape[]; scale: number; find: (s: string) => Shape | null }
type File = 'world' | 'detail' | 'canada' | 'us' | 'india' | 'bangladesh' | 'china';

/** Each map: its file, and for a part of the world the box it shows (west, south, east, north, in degrees). */
export const MAPS: Record<MapKind, { file: File; box?: [number, number, number, number] }> = {
  worldmap: { file: 'world' }, canadamap: { file: 'canada' }, usmap: { file: 'us' }, indiamap: { file: 'india' }, bdmap: { file: 'bangladesh' }, chinamap: { file: 'china' },
  euromap: { file: 'detail', box: [-25, 34, 45, 71] }, mideast: { file: 'detail', box: [24, 11, 64, 43] },
  africamap: { file: 'detail', box: [-19, -36, 53, 38] }, asiamap: { file: 'detail', box: [25, -11, 150, 56] }, latammap: { file: 'detail', box: [-118, -56, -33, 33] }, samap: { file: 'detail', box: [-83, -56, -33, 13] },
};

const ALIAS: Record<string, string> = {
  usa: 'US', 'u.s.': 'US', 'u.s.a.': 'US', america: 'US', 'united states': 'US', 'états-unis': 'US', 'estados unidos': 'US',
  uk: 'GB', 'u.k.': 'GB', britain: 'GB', 'great britain': 'GB', england: 'GB', scotland: 'GB', wales: 'GB', 'royaume-uni': 'GB', 'reino unido': 'GB',
  russia: 'RU', 'south korea': 'KR', korea: 'KR', 'north korea': 'KP', 'czech republic': 'CZ', czechia: 'CZ', 'ivory coast': 'CI', "côte d'ivoire": 'CI',
  holland: 'NL', burma: 'MM', 'democratic republic of the congo': 'CD', 'dr congo': 'CD', drc: 'CD', 'republic of the congo': 'CG', uae: 'AE', 'viet nam': 'VN',
  turkey: 'TR', türkiye: 'TR', palestine: 'PS', 'saudi': 'SA', ksa: 'SA', persia: 'IR', syria: 'SY', 'bosnia': 'BA', macedonia: 'MK', moldova: 'MD', laos: 'LA', 'east timor': 'TL',
  /* a province's, state's or division's name: "CA:PE" is PE only in Canada's file, never Peru on the world map */
  quebec: 'CA:QC', 'québec': 'CA:QC', pei: 'CA:PE', 'p.e.i.': 'CA:PE', newfoundland: 'CA:NL', labrador: 'CA:NL', nwt: 'CA:NT', 'n.w.t.': 'CA:NT',
  chattogram: 'BD:CG', barishal: 'BD:BA', jessore: 'BD:KH', 'new delhi': 'IN:DL', orissa: 'IN:OR', pondicherry: 'IN:PY', bombay: 'IN:MH', 'ঢাকা': 'BD:DA', 'চট্টগ্রাম': 'BD:CG', 'সিলেট': 'BD:SY', 'রংপুর': 'BD:RP', 'রাজশাহী': 'BD:RJ', 'খুলনা': 'BD:KH', 'বরিশাল': 'BD:BA',
  'inner mongolia': 'CN:NM', tibet: 'CN:XZ', xizang: 'CN:XZ', peking: 'CN:BJ', canton: 'CN:GD', 'hong kong': 'HK', macau: 'MO',
  'washington dc': 'US:DC', 'washington d.c.': 'US:DC', 'd.c.': 'US:DC',
};
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/^the /, '').replace(/ (division|district|state|province|territory|বিভাগ|জেলা)$/, '').replace(/(维吾尔自治区|壮族自治区|回族自治区|自治区|省|市)$/, '');

const loaded: Partial<Record<File, Promise<Atlas>>> = {};
const IMPORTS: Record<File, () => Promise<unknown>> = { world: () => import('./geo-world.json'), detail: () => import('./geo-detail.json'), canada: () => import('./geo-canada.json'), us: () => import('./geo-us.json'), india: () => import('./geo-india.json'), bangladesh: () => import('./geo-bangladesh.json'), china: () => import('./geo-china.json') };
/** A file's shapes, with a finder for names and codes. */
export function atlas(file: File): Promise<Atlas> {
  return loaded[file] ??= IMPORTS[file]().then(m => {
    const data = ((m as { default?: unknown }).default ?? m) as { shapes: Shape[] };
    const by = new Map<string, Shape>();
    for (const s of data.shapes) { for (const n of s.n) if (n) by.set(norm(n), s); by.set(s.k.toLowerCase(), s); by.set(s.a3.toLowerCase(), s); }
    const find = (x: string) => {
      const k = norm(x); if (!k) return null;
      const [cc, code] = (ALIAS[k] ?? '').includes(':') ? ALIAS[k].split(':') : ['', ALIAS[k]], s = code ? by.get(code.toLowerCase()) : undefined;
      return by.get(k) ?? (s && (!cc || s.a3.startsWith(`${cc}-`)) ? s : null);
    };
    return { shapes: data.shapes, scale: file === 'world' || file === 'detail' ? 10 : 100, find };
  });
}

/** Which map a column of place names belongs on: Canada's provinces, the United States' states, a part of the world
 *  that holds nearly all of the countries named, or the world; null when too few are places. */
export async function mapFor(names: string[]): Promise<MapKind | null> {
  const [w, c, u, i, b, z] = await Promise.all([atlas('world'), atlas('canada'), atlas('us'), atlas('india'), atlas('bangladesh'), atlas('china')]);
  return mapKindOf(names, w, c, u, i, b, z);
}
/** mapFor, with the atlases already loaded. */
export function mapKindOf(names: string[], w: Atlas, c: Atlas, u: Atlas, ind?: Atlas, bd?: Atlas, cn?: Atlas): MapKind | null {
  const xs = names.filter(Boolean); if (!xs.length) return null;
  /* India's states and Bangladesh's divisions by their names (their two-letter codes are too like others') */
  const byName = (a?: Atlas) => (a ? xs.filter(x => x.trim().length > 2 && a.find(x)).length / xs.length : 0);
  const si = byName(ind), sb = byName(bd), sz = byName(cn), top = Math.max(si, sb, sz);
  if (top >= 0.6 && top > byName(w) && top >= byName(u) && top >= byName(c)) return sz === top ? 'chinamap' : sb === top ? 'bdmap' : 'indiamap';
  const share = (a: Atlas) => xs.filter(x => a.find(x)).length / xs.length;
  /* names count more than codes: "CA" is California among states and Canada among countries */
  const named = (a: Atlas) => xs.filter(x => x.trim().length > 3 && a.find(x)).length;
  const sc = share(c), su = share(u), sw = share(w);
  if (Math.max(sc, su, sw) < 0.6) return null;
  if (sc >= 0.6 && sc >= su && named(c) >= named(w)) return 'canadamap';
  if (su >= 0.6 && named(u) >= named(w)) return 'usmap';
  if (sw < 0.6) return sc >= su ? 'canadamap' : 'usmap';
  /* countries: the smallest part of the world whose box holds nearly all of them */
  const mid = (s: Shape) => { if (!s.p.length) return [NaN, NaN]; const r = s.p.reduce((a, b) => (b.length > a.length ? b : a)); let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; } return [x / (r.length / 2) / 10, y / (r.length / 2) / 10]; };
  const found = xs.map(x => w.find(x)).filter((s): s is Shape => !!s).map(mid);
  const parts: MapKind[] = ['euromap', 'mideast', 'samap', 'latammap', 'africamap', 'asiamap'];
  for (const k of parts) { const [x0, y0, x1, y1] = MAPS[k].box!; if (found.filter(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1).length >= found.length * 0.85) return k; }
  return 'worldmap';
}

/** Equal Earth (Šavrič, Patterson, Jenny 2018): the world with every country at its true size. */
export function equalEarth(lon: number, lat: number): [number, number] {
  const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
  const l = (lon * Math.PI) / 180, p = Math.asin(M * Math.sin((lat * Math.PI) / 180)), p2 = p * p, p6 = p2 * p2 * p2;
  return [(l * Math.cos(p)) / (M * (A1 + 3 * A2 * p2 + p6 * (7 * A3 + 9 * A4 * p2))), -(p * (A1 + A2 * p2 + p6 * (A3 + A4 * p2)))];
}
/** Albers equal-area conic: standard parallels p1, p2, centred on lon0, lat0. */
export function albers(p1: number, p2: number, lon0: number, lat0: number) {
  const r = (d: number) => (d * Math.PI) / 180, s1 = Math.sin(r(p1)), n = (s1 + Math.sin(r(p2))) / 2, C = Math.cos(r(p1)) ** 2 + 2 * n * s1;
  const rho = (q: number) => Math.sqrt(C - 2 * n * Math.sin(r(q))) / n, rho0 = rho(lat0);
  return (lon: number, lat: number): [number, number] => { const t = n * r(lon - lon0); return [rho(lat) * Math.sin(t), -(rho0 - rho(lat) * Math.cos(t))]; };
}
/** Lambert conformal conic with standard parallels 49° and 77° (as Statistics Canada draws the country). */
export function lambertCanada(lon: number, lat: number): [number, number] {
  const r = (d: number) => (d * Math.PI) / 180, p1 = r(49), p2 = r(77), p0 = r(63.39), l0 = r(-91.87);
  const n = Math.log(Math.cos(p1) / Math.cos(p2)) / Math.log(Math.tan(Math.PI / 4 + p2 / 2) / Math.tan(Math.PI / 4 + p1 / 2));
  const F = (Math.cos(p1) * Math.tan(Math.PI / 4 + p1 / 2) ** n) / n, rho = (q: number) => F / Math.tan(Math.PI / 4 + q / 2) ** n;
  const t = n * (r(lon) - l0);
  return [rho(r(lat)) * Math.sin(t), -(rho(p0) - rho(r(lat)) * Math.cos(t))];
}
const lower48 = albers(29.5, 45.5, -96, 37.5), alaska = albers(55, 65, -154, 50), hawaii = albers(8, 18, -157, 13);

type Ring = [number, number][];
const cross = (r: Ring, i: number) => { const a = r[i], b = r[(i + 1) % r.length]; return a[0] * b[1] - b[0] * a[1]; };
const areaOf = (r: Ring) => Math.abs(r.reduce((s, _, i) => s + cross(r, i), 0) / 2);
/** Where a shape's label goes: the middle of its area, or, when that is outside it (a crescent, a shape around another),
 *  the middle of the widest part of it. */
export function inside(r: Ring): [number, number] {
  const ys = r.map(p => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), A = r.reduce((s, _, i) => s + cross(r, i), 0);
  const c: [number, number] = A ? [r.reduce((s, p, i) => s + (p[0] + r[(i + 1) % r.length][0]) * cross(r, i), 0) / (3 * A), r.reduce((s, p, i) => s + (p[1] + r[(i + 1) % r.length][1]) * cross(r, i), 0) / (3 * A)] : r[0];
  /* the stretches of a level line that are in the shape */
  const spans = (y: number) => { const xs: number[] = []; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; if ((p[1] > y) !== (q[1] > y)) xs.push(p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])); }); xs.sort((a, b) => a - b); return xs.flatMap((x, i) => (i % 2 || xs[i + 1] === undefined ? [] : [[x, xs[i + 1]]])); };
  if (spans(c[1]).some(([a, b]) => c[0] >= a && c[0] <= b)) return c;
  let best = c, wide = -1;
  for (let i = 1; i < 12; i++) { const y = y0 + ((y1 - y0) * i) / 12; for (const [a, b] of spans(y)) if (b - a > wide) { wide = b - a; best = [(a + b) / 2, y]; } }
  return best;
}

/** Every shape as an SVG path fitted into w × h, in its map's projection: a part of the world is fitted to its box
 *  (shapes beyond it are cut off by the caller's clip); Alaska and Hawaii sit at the bottom left of the United States.
 *  at(lon, lat) gives a place's position, for labels. */
export function paths(a: Atlas, map: MapKind, w: number, h: number): { d: Map<Shape, string>; box: { x: number; y: number; w: number; h: number }; mid: Map<Shape, [number, number]> } {
  const box = MAPS[map].box, cosMid = Math.cos(((box ? (box[1] + box[3]) / 2 : map === 'indiamap' ? 22 : map === 'bdmap' ? 23.7 : map === 'chinamap' ? 35 : 0) * Math.PI) / 180);
  const proj = map === 'worldmap' ? equalEarth : map === 'canadamap' ? lambertCanada : map === 'usmap' ? lower48 : (lon: number, lat: number): [number, number] => [lon * cosMid, -lat];
  const shapes = box ? a.shapes.filter(s => s.p.some(r => { for (let i = 0; i < r.length; i += 2) { const x = r[i] / a.scale, y = r[i + 1] / a.scale; if (x >= box[0] - 15 && x <= box[2] + 15 && y >= box[1] - 15 && y <= box[3] + 15) return true; } return false; })) : a.shapes;
  /* a ring across the date line (Russia's far east, Fiji) is drawn on one side of it, never stretched across the map */
  const pts = new Map(shapes.map(s => [s, s.p.map(ring => {
    const out: [number, number][] = [], pj = map === 'usmap' && s.k === 'AK' ? alaska : map === 'usmap' && s.k === 'HI' ? hawaii : proj;
    let east = false, west = false; for (let i = 0; i < ring.length; i += 2) { if (ring[i] / a.scale > 150) east = true; if (ring[i] / a.scale < -150) west = true; }
    const wrap = east && west && map !== 'worldmap';
    for (let i = 0; i < ring.length; i += 2) { const lon = ring[i] / a.scale; out.push(pj(wrap && lon < 0 ? lon + 360 : lon, ring[i + 1] / a.scale)); }
    return out;
  })]));
  const bounds = (list: [number, number][][]) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const r of list) for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { x0, y0, x1, y1 }; };
  let B: { x0: number; y0: number; x1: number; y1: number };
  if (map === 'usmap') {
    const main = bounds(shapes.filter(s => s.k !== 'AK' && s.k !== 'HI').flatMap(s => pts.get(s)!)), Wd = main.x1 - main.x0;
    /* Alaska at a third of its size and Hawaii as it is, under the West, as US maps show them */
    const place = (k: string, width: number, left: number) => { const s = shapes.find(x => x.k === k); if (!s) return; const b = bounds(pts.get(s)!), f = width / (b.x1 - b.x0); pts.set(s, pts.get(s)!.map(r => r.map(([x, y]) => [main.x0 + left + (x - b.x0) * f, main.y1 - (b.y1 - y) * f] as [number, number]))); };
    place('AK', Wd * 0.2, 0); place('HI', Wd * 0.1, Wd * 0.23);
    B = main;
  } else if (box) {
    const corners: [number, number][] = []; for (let i = 0; i <= 8; i++) for (const lat of [box[1], box[3]]) corners.push(proj(box[0] + ((box[2] - box[0]) * i) / 8, lat));
    B = bounds([corners]);
  } else B = bounds([...pts.values()].flat());
  const k = Math.min(w / (B.x1 - B.x0), h / (B.y1 - B.y0)), ox = (w - (B.x1 - B.x0) * k) / 2, oy = (h - (B.y1 - B.y0) * k) / 2;
  const X = (x: number) => (x - B.x0) * k + ox, Y = (y: number) => (y - B.y0) * k + oy;
  const d = new Map<Shape, string>(), mid = new Map<Shape, [number, number]>();
  for (const s of shapes) {
    const rs = pts.get(s)!; if (!rs.length) continue;
    d.set(s, rs.map(r => `M${r.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join('L')}Z`).join(''));
    const m = inside(rs.reduce((p, q) => (areaOf(q) > areaOf(p) ? q : p))); mid.set(s, [X(m[0]), Y(m[1])]);
  }
  return { d, box: { x: ox, y: oy, w: (B.x1 - B.x0) * k, h: (B.y1 - B.y0) * k }, mid };
}
