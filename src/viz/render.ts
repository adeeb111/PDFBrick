/* Visualization Studio's drawings, as SVG from a table and the columns each field reads: flows (sankey), links
   (network), parts (treemap), time (timeline, gantt, calendar), grids (heatmap), places (world and Canada maps) and
   spread (box plots, error bars). Sheets' own kinds (bar, line, pie…) are drawn by office/chart.ts. One look for all:
   white ground, brick first, short labels, no animation. */
import { t, tn, locale } from '../i18n/i18n';
import { todayHere } from '../core/today';
import { chartSvg, niceStep, ticks, PALETTE, type ChartType, type ChartOpts } from '../office/chart';
import { currencies, leftOut, signFor, totalRows } from '../office/dashboard-data';
import { amount } from '../database/model';
import { isViz, rowsOf, ROLES, fieldData, dayOf, num, MAP_KINDS, type Kind, type Fields, type MapKind } from './data';

export interface VizOpts { log?: boolean; labels?: boolean; /** today, as YYYY-MM-DD (the gantt's line; tests set it) */ today?: string; chart?: ChartOpts }
export interface Drawn { svg: string; /** what was left out, said in words (places not found, rows without a date…) */ notes: string[] }

const INK = '#16181D', SOFT = '#5B6270', LINE = '#E3E5E9', NONE = '#ECEEF1';
const FONT = 'font-family="Inter, Segoe UI, Noto Sans, sans-serif"';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const r1 = (n: number) => Math.round(n * 10) / 10;
/** A number short enough for a label: 1,240 · 12.5k · 3.4M. */
export function short(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return `${+(n / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (a >= 1e4) return `${+(n / 1e3).toFixed(1)}k`;
  /* (small ones keep two digits that count: 0.004, not 0) */
  if (a < 0.1) return n.toLocaleString(locale(), { maximumSignificantDigits: 2 });
  return n.toLocaleString(locale(), { maximumFractionDigits: a < 10 ? 2 : a < 100 ? 1 : 0 });
}
/** A label cut to fit about w pixels at 11 px. */
const fit = (s: string, w: number) => { const n = Math.max(0, Math.floor(w / 6.2)); return s.length <= n ? s : n <= 1 ? '' : `${s.slice(0, n - 1)}…`; };
/** A shade of brick from pale (0) to full (1), for amounts. */
export function shade(x: number): string {
  const a = [247, 230, 226], b = [166, 50, 31], k = Math.max(0, Math.min(1, x));
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`;
}
const frame = (W: number, H: number, title: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${FONT}><rect width="${W}" height="${H}" fill="#fff"/>${title ? `<text x="${W / 2}" y="22" text-anchor="middle" font-size="14" font-weight="600" fill="${INK}">${esc(title)}</text>` : ''}${body}</svg>`;
const say = (W: number, H: number, s: string) => `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="${SOFT}">${esc(s)}</text>`;
const text = (x: number, y: number, s: string, o: { size?: number; anchor?: 'start' | 'middle' | 'end'; fill?: string; bold?: boolean } = {}) => `<text x="${r1(x)}" y="${r1(y)}" font-size="${o.size ?? 11}"${o.anchor && o.anchor !== 'start' ? ` text-anchor="${o.anchor}"` : ''} fill="${o.fill ?? INK}"${o.bold ? ' font-weight="600"' : ''}>${esc(s)}</text>`;
/** A sequence of pale-to-full shades as a key: lowest and highest amount at its ends. */
let keys = 0;
const scaleKey = (x: number, y: number, lo: number, hi: number, id = `vk${(keys = (keys + 1) % 1e6).toString(36)}`) => `<defs><linearGradient id="${id}"><stop offset="0" stop-color="${shade(0)}"/><stop offset="1" stop-color="${shade(1)}"/></linearGradient></defs><rect x="${x}" y="${y}" width="120" height="8" rx="4" fill="url(#${id})"/>${text(x, y + 20, short(lo), { size: 10, fill: SOFT })}${text(x + 120, y + 20, short(hi), { size: 10, fill: SOFT, anchor: 'end' })}`;

/** Draws a kind of chart from a table (names in the first row) and the columns its fields read. */
export async function vizSvg(kind: Kind, grid: string[][], f: Fields, title: string, W: number, H: number, o: VizOpts = {}): Promise<Drawn> {
  /* amounts in several currencies cannot share a chart: 100 $ and 100 € would be added up, or drawn as the same size */
  /* the parts of a whole: a table's own totals are no parts of it */
  const sums = kind === 'pie' || kind === 'treemap' ? totalRows(grid.slice(1), (r, c) => num(r[c] ?? '')) : undefined, first = sums ? leftOut(sums) : [];
  if (sums?.out.size) grid = [grid[0], ...grid.slice(1).filter((_, i) => !sums.out.has(i))];
  const mixed = severalCurrencies(kind, grid, f);
  if (mixed) return { svg: frame(W, H, title, lines(W, H, t('The amounts are in {n} currencies ({names}), so they are not added together.', { n: mixed.length, names: mixed.join(', ') }))), notes: [] };
  if (!isViz(kind)) return { svg: chartSvg(kind as ChartType, fieldData(kind as ChartType, grid, f), title, W, H, o.chart), notes: first };
  const top = title ? 36 : 12, notes: string[] = first;
  const body = await DRAW[kind]({ grid, f, W, H, top, o, notes });
  return { svg: frame(W, H, title, body), notes };
}
/** The currencies of a column of amounts that is in more than one (or of the columns a stacked chart puts on each other). */
function severalCurrencies(kind: Kind, grid: string[][], f: Fields): string[] | null {
  const cols = ROLES[kind].filter(r => r.want === 'number').flatMap(r => f[r.id] ?? []).filter(c => c >= 0), units = cols.map(c => grid.slice(1).map(r => amount(r[c] ?? '')?.unit ?? ''));
  for (const u of kind === 'stacked' ? [units.flat()] : units) { const { all } = currencies(u); if (all.length > 1) return all.map(x => signFor(x, all).trim()); }
  return null;
}
/** A sentence in place of a chart, on two lines when it is wider than the picture. */
function lines(W: number, H: number, s: string): string {
  if (s.length * 6.5 <= W - 24) return say(W, H, s);
  const half = Math.ceil(s.length / 2), sp = s.indexOf(' ', half), at = sp < 0 ? half : sp;
  return say(W, H - 18, s.slice(0, at).trim()) + say(W, H + 18, s.slice(at).trim());
}
interface Ctx { grid: string[][]; f: Fields; W: number; H: number; top: number; o: VizOpts; notes: string[] }
const DRAW: Record<string, (c: Ctx) => string | Promise<string>> = { sankey, network, treemap, timeline, gantt, calendar, heatmap, ...Object.fromEntries(MAP_KINDS.map(k => [k, (c: Ctx) => map(c, k)])), box, errorbar };

/** Rows of (a, b, amount) with both ends named and a positive amount; amount 1 when there is no amount field. */
function pairs(c: Ctx, from: string, to: string, val: string) {
  const a = rowsOf(c.grid, c.f, from), b = rowsOf(c.grid, c.f, to), v = rowsOf(c.grid, c.f, val);
  const sum = new Map<string, { a: string; b: string; v: number }>();
  let left = 0;
  a.forEach((x, i) => {
    const y = b[i], n = v.length ? num(v[i] ?? '') : 1;
    if (!x || !y || x === y || n === null || !(n > 0)) { if (x || y) left++; return; }
    const k = `${x}\u0000${y}`, s = sum.get(k); if (s) s.v += n; else sum.set(k, { a: x, b: y, v: n });
  });
  if (left) c.notes.push(tn(left, '{n} row left out (no name at one end, or no amount above zero).', '{n} rows left out (no name at one end, or no amount above zero).'));
  return [...sum.values()];
}

/* ---------------------------------------------------------------- sankey */
function sankey(c: Ctx): string {
  const { W, H, top } = c, links = pairs(c, 'from', 'to', 'value');
  if (!links.length) return say(W, H, t('No flows to draw: pick a From, a To and an Amount.'));
  const names = [...new Set(links.flatMap(l => [l.a, l.b]))], out = new Map<string, typeof links>(), into = new Map<string, typeof links>();
  for (const n of names) { out.set(n, []); into.set(n, []); }
  /* a flow back to where it came from (a loop) cannot be drawn left to right: it is left out and said so */
  const state = new Map<string, 0 | 1 | 2>(), keep = new Set<(typeof links)[number]>();
  /* (with a list of its own in place of calls within calls, so a chain of thousands of steps is drawn too) */
  const from = new Map<string, typeof links>(names.map(n => [n, []])), done: string[] = [];
  for (const l of links) from.get(l.a)!.push(l);
  for (const first of names) {
    if (state.get(first)) continue;
    const open: [string, number][] = [[first, 0]]; state.set(first, 1);
    while (open.length) {
      const at = open[open.length - 1], l = from.get(at[0])![at[1]++];
      if (!l) { state.set(at[0], 2); done.push(at[0]); open.pop(); continue; }
      const s = state.get(l.b) ?? 0; if (s === 1) continue;
      keep.add(l); if (s === 0) { state.set(l.b, 1); open.push([l.b, 0]); }
    }
  }
  const loops = links.length - keep.size; if (loops) c.notes.push(tn(loops, '{n} flow back to an earlier step left out.', '{n} flows back to an earlier step left out.'));
  const L = [...keep];
  for (const l of L) { out.get(l.a)!.push(l); into.get(l.b)!.push(l); }
  /* each step one place after the last of those that flow into it (the steps in order: those before it come first) */
  const layer = new Map<string, number>(names.map(n => [n, 0]));
  for (const n of done.reverse()) for (const l of out.get(n)!) layer.set(l.b, Math.max(layer.get(l.b)!, layer.get(n)! + 1));
  const last = Math.max(...layer.values());
  const value = (n: string) => Math.max(out.get(n)!.reduce((s, l) => s + l.v, 0), into.get(n)!.reduce((s, l) => s + l.v, 0));
  const cols = Array.from({ length: last + 1 }, (_, i) => names.filter(n => layer.get(n) === i));
  const nodeW = 12, plotH = Math.max(40, H - top - 12), gap = Math.min(10, (plotH * 0.5) / Math.max(1, ...cols.map(col => col.length - 1))), k = Math.min(...cols.map(col => (plotH - gap * (col.length - 1)) / col.reduce((s, n) => s + value(n), 0)));
  const x = (i: number) => 8 + (last ? (i * (W - 16 - nodeW)) / last : (W - nodeW) / 2);
  const pos = new Map<string, { y: number; h: number }>();
  const stack = (col: string[]) => { const total = col.reduce((s, n) => s + value(n) * k, 0) + gap * (col.length - 1); let y = top + (plotH - total) / 2; for (const n of col) { pos.set(n, { y, h: Math.max(1, value(n) * k) }); y += value(n) * k + gap; } };
  cols.forEach(stack);
  /* a few sweeps putting each step near the middle of what flows into it: fewer crossings */
  const mid = (n: string) => pos.get(n)!.y + pos.get(n)!.h / 2;
  const near = (n: string, ls: typeof links, end: 'a' | 'b') => { const tot = ls.reduce((q, l) => q + l.v, 0); return tot ? ls.reduce((q, l) => q + mid(l[end]) * l.v, 0) / tot : mid(n); };
  for (let s = 0; s < 4; s++) {
    for (let i = 1; i < cols.length; i++) { cols[i].sort((a, b) => near(a, into.get(a)!, 'a') - near(b, into.get(b)!, 'a')); stack(cols[i]); }
    for (let i = cols.length - 2; i >= 0; i--) { cols[i].sort((a, b) => near(a, out.get(a)!, 'b') - near(b, out.get(b)!, 'b')); stack(cols[i]); }
  }
  const color = new Map(names.map((n, i) => [n, PALETTE[i % PALETTE.length]]));
  const sy = new Map(names.map(n => [n, pos.get(n)!.y])), ty = new Map(sy);
  let bands = '';
  for (const n of names) for (const l of [...out.get(n)!].sort((a, b) => mid(a.b) - mid(b.b))) {
    const h = l.v * k, x0 = x(layer.get(l.a)!) + nodeW, x1 = x(layer.get(l.b)!), xm = (x0 + x1) / 2;
    const y0 = sy.get(l.a)!, y1 = ty.get(l.b)!; sy.set(l.a, y0 + h); ty.set(l.b, y1 + h);
    bands += `<path d="M${r1(x0)},${r1(y0)}C${r1(xm)},${r1(y0)} ${r1(xm)},${r1(y1)} ${r1(x1)},${r1(y1)}L${r1(x1)},${r1(y1 + h)}C${r1(xm)},${r1(y1 + h)} ${r1(xm)},${r1(y0 + h)} ${r1(x0)},${r1(y0 + h)}Z" fill="${color.get(l.a)}" fill-opacity=".28"><title>${esc(`${l.a} → ${l.b}: ${short(l.v)}`)}</title></path>`;
  }
  /* the steps after the bands, so their labels stay readable */
  let nodes = '';
  for (const n of names) {
    const p = pos.get(n)!, i = layer.get(n)!, nx = x(i), right = i < last;
    nodes += `<rect x="${r1(nx)}" y="${r1(p.y)}" width="${nodeW}" height="${r1(p.h)}" rx="2" fill="${color.get(n)}"/>`;
    if (p.h >= 9 || cols[i].length <= 14) nodes += text(right ? nx + nodeW + 6 : nx - 6, p.y + p.h / 2 + 4, `${fit(n, W / (last + 2))} ${short(value(n))}`, { anchor: right ? 'start' : 'end' });
  }
  return bands + nodes;
}

/* ---------------------------------------------------------------- network */
function network(c: Ctx): string {
  const { W, H, top } = c, links = pairs(c, 'from', 'to', 'value');
  if (!links.length) return say(W, H, t('No links to draw: pick two columns of names.'));
  const deg = new Map<string, number>();
  for (const l of links) { deg.set(l.a, (deg.get(l.a) ?? 0) + 1); deg.set(l.b, (deg.get(l.b) ?? 0) + 1); }
  let names = [...deg.keys()].sort((a, b) => deg.get(b)! - deg.get(a)!);
  if (names.length > 300) { c.notes.push(t('The 300 most linked of {n} shown.', { n: names.length })); names = names.slice(0, 300); }
  const idx = new Map(names.map((n, i) => [n, i])), E = links.filter(l => idx.has(l.a) && idx.has(l.b)).map(l => ({ a: idx.get(l.a)!, b: idx.get(l.b)!, v: l.v }));
  const n = names.length, w = W - 100, h = H - top - 40;
  /* Fruchterman–Reingold from a circle (the same picture every time) */
  const P = names.map((_, i) => ({ x: Math.cos((2 * Math.PI * i) / n) * w * 0.35, y: Math.sin((2 * Math.PI * i) / n) * h * 0.35 }));
  const kk = Math.sqrt((w * h) / n) * 0.75;
  for (let it = 0, temp = w / 10; it < 220; it++, temp *= 0.975) {
    const d = P.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      let dx = P[i].x - P[j].x, dy = P[i].y - P[j].y; const dist = Math.hypot(dx, dy) || 0.01; const f = (kk * kk) / dist;
      dx /= dist; dy /= dist; d[i].x += dx * f; d[i].y += dy * f; d[j].x -= dx * f; d[j].y -= dy * f;
    }
    for (const e of E) { let dx = P[e.a].x - P[e.b].x, dy = P[e.a].y - P[e.b].y; const dist = Math.hypot(dx, dy) || 0.01; const f = (dist * dist) / kk; dx /= dist; dy /= dist; d[e.a].x -= dx * f; d[e.a].y -= dy * f; d[e.b].x += dx * f; d[e.b].y += dy * f; }
    for (let i = 0; i < n; i++) { const m = Math.hypot(d[i].x, d[i].y) || 1, s = Math.min(m, temp); P[i].x += (d[i].x / m) * s - P[i].x * 0.06; P[i].y += (d[i].y / m) * s - P[i].y * 0.06; }
  }
  const xs = P.map(p => p.x), ys = P.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sx = (v: number) => 50 + (x1 > x0 ? ((v - x0) / (x1 - x0)) * w : w / 2), sy = (v: number) => top + 14 + (y1 > y0 ? ((v - y0) / (y1 - y0)) * (h - 10) : h / 2);
  /* groups that are linked among themselves share a colour */
  const comp = names.map((_, i) => i), root = (i: number): number => (comp[i] === i ? i : (comp[i] = root(comp[i])));
  for (const e of E) comp[root(e.a)] = root(e.b);
  const roots = [...new Set(names.map((_, i) => root(i)))], col = (i: number) => PALETTE[roots.indexOf(root(i)) % PALETTE.length];
  const maxDeg = Math.max(...names.map(m => deg.get(m)!)), maxV = Math.max(...E.map(e => e.v));
  const rad = (i: number) => 4 + 8 * Math.sqrt(deg.get(names[i])! / maxDeg);
  const labelled = new Set(names.slice(0, n <= 40 ? n : 30));
  return E.map(e => `<line x1="${r1(sx(P[e.a].x))}" y1="${r1(sy(P[e.a].y))}" x2="${r1(sx(P[e.b].x))}" y2="${r1(sy(P[e.b].y))}" stroke="#AEB4BE" stroke-width="${r1(1 + 3 * (e.v / maxV))}" stroke-opacity=".7"/>`).join('')
    + names.map((m, i) => `<circle cx="${r1(sx(P[i].x))}" cy="${r1(sy(P[i].y))}" r="${r1(rad(i))}" fill="${col(i)}" stroke="#fff" stroke-width="1.5"><title>${esc(`${m}: ${tn(deg.get(m)!, '{n} link', '{n} links')}`)}</title></circle>`).join('')
    + names.map((m, i) => (labelled.has(m) ? text(sx(P[i].x), sy(P[i].y) - rad(i) - 4, fit(m, 140), { anchor: 'middle', size: 10.5 }) : '')).join('');
}

/* ---------------------------------------------------------------- treemap */
type Box = { x: number; y: number; w: number; h: number };
/** Squarified treemap (Bruls, Huizing, van Wijk): boxes as close to squares as the values allow. */
export function squarify(vals: number[], b: Box): Box[] {
  const total = vals.reduce((s, v) => s + v, 0), out: Box[] = new Array(vals.length);
  if (!(total > 0) || !(b.w > 0 && b.h > 0)) return vals.map(() => ({ ...b, w: 0, h: 0 }));
  const order = vals.map((_, i) => i).sort((a, c) => vals[c] - vals[a]);
  let { x, y, w, h } = b, rest = total, i = 0;
  while (i < order.length) {
    /* (nothing left to fill: rounding used up the last of it) */
    if (!(w > 1e-9 && h > 1e-9 && rest > 0)) { for (; i < order.length; i++) out[order[i]] = { x, y, w: 0, h: 0 }; break; }
    const side = Math.min(w, h), scale = (w * h) / rest;
    let row: number[] = [order[i]], best = Infinity;
    const worst = (r: number[]) => { const s = r.reduce((q, j) => q + vals[j] * scale, 0), mx = Math.max(...r.map(j => vals[j] * scale)), mn = Math.min(...r.map(j => vals[j] * scale)); return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn)); };
    best = worst(row);
    while (i + row.length < order.length) { const next = [...row, order[i + row.length]], wv = worst(next); if (wv > best) break; row = next; best = wv; }
    const sum = row.reduce((q, j) => q + vals[j], 0), thick = (sum * scale) / side;
    let off = 0;
    for (const j of row) { const len = (vals[j] * scale) / thick; out[j] = w >= h ? { x, y: y + off, w: thick, h: len } : { x: x + off, y, w: len, h: thick }; off += len; }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    rest -= sum; i += row.length;
  }
  return out;
}
function treemap(c: Ctx): string {
  const { W, H, top } = c, labels = rowsOf(c.grid, c.f, 'label'), vals = rowsOf(c.grid, c.f, 'value'), groups = rowsOf(c.grid, c.f, 'group');
  const items: { n: string; v: number; g: string }[] = []; let left = 0;
  labels.forEach((n, i) => { const v = num(vals[i] ?? ''); if (n && v !== null && v > 0) items.push({ n, v, g: groups[i] ?? '' }); else if ((vals[i] ?? '').trim()) left++; });
  if (left) c.notes.push(tn(left, '{n} row left out (no name, or no amount above zero).', '{n} rows left out (no name, or no amount above zero).'));
  if (!items.length) return say(W, H, t('No amounts above zero to draw.'));
  const gs = [...new Set(items.map(x => x.g))], area: Box = { x: 8, y: top, w: W - 16, h: H - top - 8 };
  const gBoxes = squarify(gs.map(g => items.filter(x => x.g === g).reduce((s, x) => s + x.v, 0)), area);
  const max = Math.max(...items.map(x => x.v));
  let out = '';
  gs.forEach((g, gi) => {
    const gb = gBoxes[gi], head = g && gb.h > 40 && gb.w > 60 ? 18 : 0, mine = items.filter(x => x.g === g);
    const bs = squarify(mine.map(x => x.v), { x: gb.x + 1, y: gb.y + head + 1, w: Math.max(0, gb.w - 2), h: Math.max(0, gb.h - head - 2) });
    if (head) out += text(gb.x + 4, gb.y + 13, fit(g, gb.w - 8), { bold: true, size: 11 });
    mine.forEach((x, i) => {
      const b = bs[i]; if (b.w < 1 || b.h < 1) return;
      out += `<rect x="${r1(b.x + 1)}" y="${r1(b.y + 1)}" width="${r1(Math.max(0, b.w - 2))}" height="${r1(Math.max(0, b.h - 2))}" rx="3" fill="${PALETTE[gi % PALETTE.length]}" fill-opacity="${r1(0.35 + 0.6 * (x.v / max))}"><title>${esc(`${x.n}: ${short(x.v)}`)}</title></rect>`;
      if (b.w > 44 && b.h > 30) out += text(b.x + 6, b.y + 16, fit(x.n, b.w - 10), { fill: '#fff', bold: true }) + text(b.x + 6, b.y + 30, short(x.v), { fill: '#fff', size: 10 });
    });
  });
  return out;
}

/* ---------------------------------------------------------------- time */
/** Ticks for a span of days: days, weeks, months or years, whichever gives about n. */
function timeTicks(d0: number, d1: number, n: number): { day: number; label: string }[] {
  const span = Math.max(1, d1 - d0), L = locale(), at = (d: number) => new Date(d * 86400000);
  const fmt = (d: number, o: Intl.DateTimeFormatOptions) => at(d).toLocaleDateString(L, { ...o, timeZone: 'UTC' });
  const out: { day: number; label: string }[] = [];
  if (span / 1 <= n * 1.5) for (let d = d0; d <= d1; d++) out.push({ day: d, label: fmt(d, { day: 'numeric', month: 'short' }) });
  else if (span / 7 <= n * 1.5) { const s = d0 + ((8 - at(d0).getUTCDay()) % 7); for (let d = s; d <= d1; d += 7) out.push({ day: d, label: fmt(d, { day: 'numeric', month: 'short' }) }); }
  else if (span / 30 <= n * 3) {
    const every = Math.max(1, Math.ceil(span / 30 / n)), a = at(d0); let y = a.getUTCFullYear(), m = a.getUTCMonth() + 1;
    for (; ;) { if (m > 11) { y++; m = 0; } const d = Date.UTC(y, m, 1) / 86400000; if (d > d1) break; if (m % every === 0) out.push({ day: d, label: fmt(d, m === 0 ? { month: 'short', year: 'numeric' } : { month: 'short' }) }); m++; }
  } else {
    const y0 = at(d0).getUTCFullYear(), y1 = at(d1).getUTCFullYear(), every = Math.max(1, Math.ceil((y1 - y0 + 1) / n));
    for (let y = y0 + 1; y <= y1; y++) if (y % every === 0) out.push({ day: Date.UTC(y, 0, 1) / 86400000, label: String(y) });
  }
  return out;
}
function timeline(c: Ctx): string {
  const { W, H, top } = c, ds = rowsOf(c.grid, c.f, 'date'), ls = rowsOf(c.grid, c.f, 'label');
  const ev = ds.map((d, i) => ({ d: dayOf(d), l: ls[i] ?? '' })).filter((e): e is { d: number; l: string } => e.d !== null).sort((a, b) => a.d - b.d);
  if (ds.length - ev.length) c.notes.push(tn(ds.length - ev.length, '{n} row without a date left out.', '{n} rows without a date left out.'));
  if (!ev.length) return say(W, H, t('No dates to draw.'));
  const d0 = ev[0].d - 1, d1 = ev[ev.length - 1].d + 1, X = (d: number) => 30 + ((d - d0) / (d1 - d0)) * (W - 60), mid = top + (H - top) / 2;
  let out = `<line x1="20" y1="${r1(mid)}" x2="${W - 20}" y2="${r1(mid)}" stroke="${INK}" stroke-width="1.5"/>`;
  for (const tk of timeTicks(d0, d1, Math.max(3, Math.floor(W / 110)))) out += `<line x1="${r1(X(tk.day))}" y1="${r1(mid - 4)}" x2="${r1(X(tk.day))}" y2="${r1(mid + 4)}" stroke="${INK}"/>${text(X(tk.day), mid + 18, tk.label, { anchor: 'middle', size: 10, fill: SOFT })}`;
  /* labels in lanes above and below, each placed in the first lane where it does not cover the one before */
  const lanes = Math.max(1, Math.floor((H - top - 60) / 2 / 30)), ends: number[][] = [Array(lanes).fill(-Infinity), Array(lanes).fill(-Infinity)];
  let hidden = 0;
  ev.forEach((e, i) => {
    const x = X(e.d), label = fit(e.l, 150), wv = label.length * 6.2 + 10;
    for (const side of [i % 2, 1 - (i % 2)]) {
      const lane = ends[side].findIndex(end => x - 4 > end);
      if (lane < 0) continue;
      ends[side][lane] = x + wv;
      const y = side ? mid + 30 + lane * 30 + 12 : mid - 30 - lane * 30;
      out += `<line x1="${r1(x)}" y1="${r1(mid)}" x2="${r1(x)}" y2="${r1(side ? y - 12 : y + 4)}" stroke="${LINE}"/>${text(x - 4, y, label)}`;
      out += `<circle cx="${r1(x)}" cy="${r1(mid)}" r="4.5" fill="${PALETTE[0]}" stroke="#fff" stroke-width="1.5"><title>${esc(`${new Date(e.d * 86400000).toISOString().slice(0, 10)} ${e.l}`)}</title></circle>`;
      return;
    }
    hidden++;
    out += `<circle cx="${r1(x)}" cy="${r1(mid)}" r="3.5" fill="${PALETTE[0]}" fill-opacity=".5"/>`;
  });
  if (hidden) c.notes.push(tn(hidden, '{n} event too close to others to label (its dot is shown).', '{n} events too close to others to label (their dots are shown).'));
  return out;
}
function gantt(c: Ctx): string {
  const { W, H, top } = c, ls = rowsOf(c.grid, c.f, 'label'), ss = rowsOf(c.grid, c.f, 'start'), es = rowsOf(c.grid, c.f, 'end'), gs = rowsOf(c.grid, c.f, 'group');
  let tasks = ls.map((l, i) => ({ l, s: dayOf(ss[i] ?? ''), e: dayOf(es[i] ?? ''), g: gs[i] ?? '' })).filter(x => x.l && x.s !== null) as { l: string; s: number; e: number | null; g: string }[];
  if (ls.filter(Boolean).length - tasks.length) c.notes.push(tn(ls.filter(Boolean).length - tasks.length, '{n} task without a start date left out.', '{n} tasks without a start date left out.'));
  if (!tasks.length) return say(W, H, t('No tasks with a start date to draw.'));
  if (tasks.length > 60) { c.notes.push(t('The first 60 of {n} tasks shown.', { n: tasks.length })); tasks = tasks.slice(0, 60); }
  const d0 = Math.min(...tasks.map(x => x.s)) - 1, d1 = Math.max(...tasks.map(x => Math.max(x.s, x.e ?? x.s))) + 2;
  const labW = Math.min(170, W * 0.28), x0 = labW + 10, X = (d: number) => x0 + ((d - d0) / (d1 - d0)) * (W - x0 - 12);
  const axisY = top + 14, rowH = Math.min(28, (H - axisY - 10) / tasks.length), groups = [...new Set(tasks.map(x => x.g))];
  let out = '';
  for (const tk of timeTicks(d0, d1, Math.max(3, Math.floor((W - x0) / 90)))) out += `<line x1="${r1(X(tk.day))}" y1="${axisY + 4}" x2="${r1(X(tk.day))}" y2="${r1(axisY + 6 + rowH * tasks.length)}" stroke="${LINE}"/>${text(X(tk.day), axisY, tk.label, { anchor: 'middle', size: 10, fill: SOFT })}`;
  tasks.forEach((x, i) => {
    const y = axisY + 8 + i * rowH, bh = Math.max(4, rowH * 0.6), col = PALETTE[groups.indexOf(x.g) % PALETTE.length];
    out += text(labW, y + rowH / 2 + 4, fit(x.l, labW - 4), { anchor: 'end', size: Math.min(11, rowH * 0.6) });
    if (x.e === null || x.e <= x.s) { const cx = X(x.s + 0.5), cy = y + rowH / 2, s = bh / 2 + 1; out += `<path d="M${r1(cx)},${r1(cy - s)}L${r1(cx + s)},${r1(cy)}L${r1(cx)},${r1(cy + s)}L${r1(cx - s)},${r1(cy)}Z" fill="${col}"><title>${esc(x.l)}</title></path>`; }
    else out += `<rect x="${r1(X(x.s))}" y="${r1(y + (rowH - bh) / 2)}" width="${r1(Math.max(2, X(x.e + 1) - X(x.s)))}" height="${r1(bh)}" rx="3" fill="${col}"><title>${esc(`${x.l}: ${x.e - x.s + 1} d`)}</title></rect>`;
  });
  const today = dayOf(c.o.today ?? todayHere());
  if (today !== null && today >= d0 && today <= d1) out += `<line x1="${r1(X(today))}" y1="${axisY + 4}" x2="${r1(X(today))}" y2="${r1(axisY + 8 + rowH * tasks.length)}" stroke="${PALETTE[0]}" stroke-dasharray="4 3"/>${text(X(today) + 3, axisY + 16, t('Today'), { size: 10, fill: PALETTE[0] })}`;
  return out;
}
function calendar(c: Ctx): string {
  const { W, H, top } = c, ds = rowsOf(c.grid, c.f, 'date'), vs = rowsOf(c.grid, c.f, 'value'), per = new Map<number, number>();
  ds.forEach((d, i) => { const day = dayOf(d); if (day === null) return; const v = vs.length ? num(vs[i] ?? '') ?? 0 : 1; per.set(day, (per.get(day) ?? 0) + v); });
  if (!per.size) return say(W, H, t('No dates to draw.'));
  const days = [...per.keys()], yr = (d: number) => new Date(d * 86400000).getUTCFullYear();
  let years = [...new Set(days.map(yr))].sort();
  if (years.length > 3) { c.notes.push(t('The last 3 of {n} years shown.', { n: years.length })); years = years.slice(-3); }
  const max = Math.max(...[...per.values()].filter(v => v > 0), 1), blockH = (H - top - 34) / years.length;
  const cell = Math.max(4, Math.min((W - 50) / 54, (blockH - 22) / 7)), L = locale();
  let out = '';
  years.forEach((y, yi) => {
    const oy = top + 4 + yi * blockH, jan1 = Date.UTC(y, 0, 1) / 86400000, lead = (new Date(jan1 * 86400000).getUTCDay() + 6) % 7, n = (Date.UTC(y + 1, 0, 1) / 86400000) - jan1;
    out += text(6, oy + 12, String(y), { bold: true, size: 11 });
    for (let m = 0; m < 12; m++) { const d = Date.UTC(y, m, 1) / 86400000 - jan1; out += text(40 + Math.floor((d + lead) / 7) * cell, oy + 12, new Date(Date.UTC(y, m, 1)).toLocaleDateString(L, { month: 'short', timeZone: 'UTC' }), { size: 9.5, fill: SOFT }); }
    // a day below zero is grey like an empty one (the scale runs from 0 up), its amount still in its tip
    for (let d = 0; d < n; d++) {
      const pos = d + lead, v = per.get(jan1 + d);
      out += `<rect x="${r1(40 + Math.floor(pos / 7) * cell)}" y="${r1(oy + 18 + (pos % 7) * cell)}" width="${r1(cell - 1.5)}" height="${r1(cell - 1.5)}" rx="1.5" fill="${v && v > 0 ? shade(0.15 + 0.85 * (v / max)) : NONE}">${v ? `<title>${esc(`${new Date((jan1 + d) * 86400000).toISOString().slice(0, 10)}: ${short(v)}`)}</title>` : ''}</rect>`;
    }
  });
  return out + scaleKey(W - 140, H - 28, 0, max);
}

/* ---------------------------------------------------------------- grids and places */
function heatmap(c: Ctx): string {
  const { W, H, top } = c, rs = rowsOf(c.grid, c.f, 'row'), cs = rowsOf(c.grid, c.f, 'col'), vs = rowsOf(c.grid, c.f, 'value');
  const sum = new Map<string, number>(), R: string[] = [], C: string[] = [];
  rs.forEach((r, i) => { const col = cs[i] ?? '', v = num(vs[i] ?? ''); if (!r || !col || v === null) return; if (!R.includes(r)) R.push(r); if (!C.includes(col)) C.push(col); sum.set(`${r}\u0000${col}`, (sum.get(`${r}\u0000${col}`) ?? 0) + v); });
  if (!sum.size) return say(W, H, t('No amounts to draw.'));
  if (R.length > 60 || C.length > 60) c.notes.push(t('At most 60 rows and 60 columns shown.'));
  const rows = R.slice(0, 60), cols = C.slice(0, 60), vals = [...sum.values()], lo = Math.min(...vals), hi = Math.max(...vals);
  const labW = Math.min(140, W * 0.25), headH = cols.some(x => x.length > 6) && cols.length > 6 ? 56 : 22;
  const cw = Math.max(3, (W - labW - 16) / cols.length), ch = Math.max(3, Math.min(40, (H - top - headH - 40) / rows.length));
  let out = '';
  cols.forEach((col, j) => { const x = labW + 8 + j * cw + cw / 2; out += headH > 22 ? `<text transform="translate(${r1(x + 3)},${r1(top + headH - 4)}) rotate(-45)" font-size="10" fill="${SOFT}">${esc(fit(col, 70))}</text>` : text(x, top + 14, fit(col, cw), { anchor: 'middle', size: 10, fill: SOFT }); });
  rows.forEach((r, i) => {
    const y = top + headH + i * ch;
    out += text(labW, y + ch / 2 + 4, fit(r, labW - 4), { anchor: 'end', size: Math.min(11, ch * 0.7) });
    cols.forEach((col, j) => {
      const v = sum.get(`${r}\u0000${col}`), x = labW + 8 + j * cw, k = v === undefined ? 0 : hi > lo ? (v - lo) / (hi - lo) : 1;
      out += `<rect x="${r1(x + 1)}" y="${r1(y + 1)}" width="${r1(cw - 2)}" height="${r1(ch - 2)}" rx="2" fill="${v === undefined ? NONE : shade(0.1 + 0.9 * k)}">${v === undefined ? '' : `<title>${esc(`${r} · ${col}: ${short(v)}`)}</title>`}</rect>`;
      if (v !== undefined && cw > 34 && ch > 16) out += text(x + cw / 2, y + ch / 2 + 4, short(v), { anchor: 'middle', size: 10, fill: k > 0.55 ? '#fff' : INK });
    });
  });
  return out + scaleKey(labW + 8, Math.min(H - 28, top + headH + rows.length * ch + 10), lo, hi);
}
async function map(c: Ctx, kind: MapKind): Promise<string> {
  const { W, H, top } = c, G = await import('./geo'), A = await G.atlas(G.MAPS[kind].file);
  const ps = rowsOf(c.grid, c.f, 'place'), vs = rowsOf(c.grid, c.f, 'value'), val = new Map<string, number>(), missed = new Set<string>();
  ps.forEach((p, i) => {
    if (!p) return;
    /* Natural Earth still draws Mymensingh (a division since 2015) inside Dhaka: its numbers go there, and that is said */
    const my = kind === 'bdmap' && /^(mymensingh|ময়মনসিংহ)/i.test(p.trim());
    const s = my ? A.find('DA') : A.find(p), v = num(vs[i] ?? ''); if (!s) { missed.add(p); return; }
    if (my && !c.notes.length) c.notes.push(t('Mymensingh is counted in Dhaka: the map shows the divisions before 2015.'));
    if (v !== null) val.set(s.k, (val.get(s.k) ?? 0) + v);
  });
  if (missed.size) c.notes.push(t('Not found on the map: {names}', { names: [...missed].slice(0, 8).join(', ') + (missed.size > 8 ? ` (+${missed.size - 8})` : '') }));
  const pw = W - 20, ph = H - top - 40, { d, mid } = G.paths(A, kind, pw, ph), xs = [...val.values()], lo = Math.min(0, ...xs), hi = Math.max(0, ...xs) || (lo ? 0 : 1);
  /* (no number for any place: a map in grey, and no scale that would say otherwise) */
  if (!xs.length) c.notes.push(t('No numbers to draw.'));
  const lang = Math.max(0, ['en', 'fr', 'es', 'ar', 'bn', 'zh'].indexOf(locale().slice(0, 2))), clip = `vc${(keys = (keys + 1) % 1e6).toString(36)}`;
  const k = (v: number) => (v - lo) / (hi - lo || 1);
  let out = `<defs><clipPath id="${clip}"><rect width="${pw}" height="${ph}"/></clipPath></defs><g transform="translate(10,${top})" clip-path="url(#${clip})">`;
  for (const [s, path] of d) {
    const v = val.get(s.k);
    out += `<path d="${path}" fill="${v === undefined ? NONE : shade(0.12 + 0.88 * k(v))}" stroke="#fff" stroke-width="${kind === 'worldmap' ? 0.5 : 0.8}"><title>${esc(`${s.n[lang] || s.n[0]}${v === undefined ? '' : `: ${short(v)}`}`)}</title></path>`;
  }
  /* provinces and states say their value where there is room; countries do on the maps of a part of the world */
  if (kind !== 'worldmap') for (const [s] of d) {
    const v = val.get(s.k), m = mid.get(s); if (v === undefined || !m || m[0] < 0 || m[1] < 0 || m[0] > pw || m[1] > ph) continue;
    const label = kind === 'canadamap' || kind === 'usmap' || kind === 'indiamap' ? `${s.k} ${short(v)}` : kind === 'chinamap' ? `${(s.n[lang] || s.n[0]).replace(/(维吾尔自治区|壮族自治区|回族自治区|自治区|省|市)$/, '')} ${short(v)}` : kind === 'bdmap' ? `${(s.n[lang] || s.n[0]).replace(/ (বিভাগ|জেলা)$/, '')} ${short(v)}` : short(v);
    /* dark words with a white edge read on every shade */
    out += text(m[0], m[1] + 4, label, { anchor: 'middle', size: 10, bold: true }).replace('<text ', '<text stroke="#fff" stroke-width="3" stroke-linejoin="round" paint-order="stroke" ');
  }
  return `${out}</g>${xs.length ? scaleKey(14, H - 28, lo, hi) : ''}`;
}

/* ---------------------------------------------------------------- spread */
/** A number axis on the left: ticks and the place of a value (log: powers of ten; only numbers above zero). */
function yAxis(lo: number, hi: number, top: number, bottom: number, left: number, right: number, log: boolean) {
  let tk: number[], Y: (v: number) => number;
  if (log) {
    const a = Math.floor(Math.log10(Math.max(lo, 1e-12))), b = Math.ceil(Math.log10(Math.max(hi, lo * 10, 1e-11)));
    tk = Array.from({ length: b - a + 1 }, (_, i) => 10 ** (a + i));
    Y = v => bottom - ((Math.log10(Math.max(v, 1e-12)) - a) / (b - a || 1)) * (bottom - top);
  } else {
    const st = niceStep(hi - Math.min(lo, 0) || 1), l0 = Math.floor(Math.min(lo, 0) / st) * st, h0 = Math.ceil(hi / st) * st || st;
    tk = ticks(l0, h0, st);
    Y = v => bottom - ((v - l0) / (h0 - l0 || 1)) * (bottom - top);
  }
  const svg = tk.map(v => `<line x1="${left}" y1="${r1(Y(v))}" x2="${right}" y2="${r1(Y(v))}" stroke="${LINE}"/>${text(left - 6, Y(v) + 4, short(v), { anchor: 'end', size: 10, fill: SOFT })}`).join('');
  return { Y, svg };
}
/** The quartiles of some numbers (linear, as Excel's QUARTILE.INC). */
export function quartiles(xs: number[]): { q1: number; med: number; q3: number; lo: number; hi: number; out: number[] } {
  const s = [...xs].sort((a, b) => a - b), q = (p: number) => { const i = (s.length - 1) * p, a = Math.floor(i); return s[a] + (s[Math.min(a + 1, s.length - 1)] - s[a]) * (i - a); };
  const q1 = q(0.25), q3 = q(0.75), iqr = q3 - q1, inside = s.filter(v => v >= q1 - 1.5 * iqr && v <= q3 + 1.5 * iqr);
  return { q1, med: q(0.5), q3, lo: inside[0], hi: inside[inside.length - 1], out: s.filter(v => v < q1 - 1.5 * iqr || v > q3 + 1.5 * iqr) };
}
function box(c: Ctx): string {
  const { W, H, top, o } = c, gs = rowsOf(c.grid, c.f, 'group'), vs = rowsOf(c.grid, c.f, 'value'), by = new Map<string, number[]>();
  vs.forEach((x, i) => { const v = num(x); if (v === null || (o.log && v <= 0)) return; const g = gs[i] || ''; (by.get(g) ?? by.set(g, []).get(g)!).push(v); });
  const groups = [...by.entries()].slice(0, 40);
  if (by.size > 40) c.notes.push(t('The first {m} of {n} groups shown.', { m: 40, n: by.size }));
  if (!groups.length) return say(W, H, t('No numbers to draw.'));
  const qs = groups.map(([, v]) => quartiles(v)), ends = groups.map(([, v]) => v.reduce((a, x) => [Math.min(a[0], x), Math.max(a[1], x)], [Infinity, -Infinity]));
  const left = 52, bottom = H - 30, { Y, svg } = yAxis(Math.min(...ends.map(e => e[0])), Math.max(...ends.map(e => e[1])), top + 6, bottom, left, W - 10, !!o.log);
  const bw = Math.max(2, (W - left - 20) / groups.length);
  let out = svg;
  groups.forEach(([g], i) => {
    const q = qs[i], cx = left + 10 + i * bw + bw / 2, w = Math.min(60, bw * 0.5), col = PALETTE[0];
    out += `<line x1="${r1(cx)}" y1="${r1(Y(q.hi))}" x2="${r1(cx)}" y2="${r1(Y(q.lo))}" stroke="${INK}"/><line x1="${r1(cx - w / 4)}" y1="${r1(Y(q.hi))}" x2="${r1(cx + w / 4)}" y2="${r1(Y(q.hi))}" stroke="${INK}"/><line x1="${r1(cx - w / 4)}" y1="${r1(Y(q.lo))}" x2="${r1(cx + w / 4)}" y2="${r1(Y(q.lo))}" stroke="${INK}"/>`;
    out += `<rect x="${r1(cx - w / 2)}" y="${r1(Y(q.q3))}" width="${r1(w)}" height="${r1(Math.max(1, Y(q.q1) - Y(q.q3)))}" rx="2" fill="${col}" fill-opacity=".25" stroke="${col}"><title>${esc(`${g}: ${short(q.q1)} – ${short(q.med)} – ${short(q.q3)}`)}</title></rect><line x1="${r1(cx - w / 2)}" y1="${r1(Y(q.med))}" x2="${r1(cx + w / 2)}" y2="${r1(Y(q.med))}" stroke="${col}" stroke-width="2"/>`;
    /* (every value far out, once for each place it is drawn at) */
    out += [...new Set(q.out.map(v => r1(Y(v))))].map(y => `<circle cx="${r1(cx)}" cy="${y}" r="2.5" fill="none" stroke="${SOFT}"/>`).join('');
    if (g) out += text(cx, bottom + 16, fit(g, bw), { anchor: 'middle', size: 10.5 });
  });
  return out;
}
function errorbar(c: Ctx): string {
  const { W, H, top, o } = c, ls = rowsOf(c.grid, c.f, 'label'), vs = rowsOf(c.grid, c.f, 'value'), es = rowsOf(c.grid, c.f, 'error');
  let pts = ls.map((l, i) => ({ l, v: num(vs[i] ?? ''), e: Math.abs(num(es[i] ?? '') ?? 0) })).filter((p): p is { l: string; v: number; e: number } => p.v !== null && (!o.log || p.v > 0));
  if (pts.length > 60) { c.notes.push(t('The first {m} of {n} values shown.', { m: 60, n: pts.length })); pts = pts.slice(0, 60); }
  if (!pts.length) return say(W, H, t('No numbers to draw.'));
  const lo = Math.min(...pts.map(p => (o.log ? Math.max(p.v - p.e, p.v / 10) : p.v - p.e))), hi = Math.max(...pts.map(p => p.v + p.e));
  const left = 52, bottom = H - 30, { Y, svg } = yAxis(lo, hi, top + 6, bottom, left, W - 10, !!o.log), bw = Math.max(2, (W - left - 20) / pts.length);
  let out = svg;
  pts.forEach((p, i) => {
    const cx = left + 10 + i * bw + bw / 2, a = Y(o.log ? Math.max(p.v - p.e, p.v / 10) : p.v - p.e), b = Y(p.v + p.e);
    out += `<line x1="${r1(cx)}" y1="${r1(a)}" x2="${r1(cx)}" y2="${r1(b)}" stroke="${INK}"/><line x1="${r1(cx - 5)}" y1="${r1(a)}" x2="${r1(cx + 5)}" y2="${r1(a)}" stroke="${INK}"/><line x1="${r1(cx - 5)}" y1="${r1(b)}" x2="${r1(cx + 5)}" y2="${r1(b)}" stroke="${INK}"/><circle cx="${r1(cx)}" cy="${r1(Y(p.v))}" r="4" fill="${PALETTE[0]}"><title>${esc(`${p.l}: ${short(p.v)} ± ${short(p.e)}`)}</title></circle>`;
    if (c.o.labels) out += text(cx + 7, Y(p.v) + 4, short(p.v), { size: 10, fill: SOFT });
    out += text(cx, bottom + 16, fit(p.l, bw), { anchor: 'middle', size: 10.5 });
  });
  return out;
}
