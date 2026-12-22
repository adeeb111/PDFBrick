/* Visualization Studio's reading of data: what each column holds (numbers, dates, words, places), the fields each kind
   of chart asks for, and which kinds fit a table (the ones offered first). Plain functions: no page, no drawing. */
import { num, isoDate } from '../database/model';
import type { ChartData, ChartType } from '../office/chart';

/** The kinds drawn here, beside Sheets' own (bar, line, pie…). */
export type VizKind = 'sankey' | 'network' | 'treemap' | 'timeline' | 'gantt' | 'calendar' | 'heatmap' | MapKind | 'box' | 'errorbar';
/** The maps: the world, a country by its provinces or states, or a part of the world by its countries. */
export type MapKind = 'worldmap' | 'canadamap' | 'usmap' | 'indiamap' | 'bdmap' | 'chinamap' | 'euromap' | 'mideast' | 'africamap' | 'asiamap' | 'latammap' | 'samap';
export const MAP_KINDS: MapKind[] = ['worldmap', 'canadamap', 'usmap', 'indiamap', 'bdmap', 'chinamap', 'euromap', 'mideast', 'africamap', 'asiamap', 'latammap', 'samap'];
export const isMap = (k: string): k is MapKind => (MAP_KINDS as string[]).includes(k);
export type Kind = ChartType | VizKind;
export const VIZ_KINDS: VizKind[] = ['sankey', 'network', 'treemap', 'timeline', 'gantt', 'calendar', 'heatmap', ...MAP_KINDS, 'box', 'errorbar'];
export const isViz = (k: string): k is VizKind => (VIZ_KINDS as string[]).includes(k);

/** A field a kind asks for: what it reads (a number, a date, words), and whether it can be left out. */
export interface Role { id: string; want: 'text' | 'number' | 'date' | 'any'; optional?: boolean; many?: boolean }
export const ROLES: Record<Kind, Role[]> = {
  bar: [{ id: 'label', want: 'any' }, { id: 'values', want: 'number', many: true }],
  hbar: [{ id: 'label', want: 'any' }, { id: 'values', want: 'number', many: true }],
  stacked: [{ id: 'label', want: 'any' }, { id: 'values', want: 'number', many: true }],
  line: [{ id: 'label', want: 'any' }, { id: 'values', want: 'number', many: true }],
  area: [{ id: 'label', want: 'any' }, { id: 'values', want: 'number', many: true }],
  scatter: [{ id: 'x', want: 'number' }, { id: 'values', want: 'number', many: true }],
  pie: [{ id: 'label', want: 'any' }, { id: 'value', want: 'number' }],
  histogram: [{ id: 'value', want: 'number' }],
  sankey: [{ id: 'from', want: 'text' }, { id: 'to', want: 'text' }, { id: 'value', want: 'number' }],
  network: [{ id: 'from', want: 'text' }, { id: 'to', want: 'text' }, { id: 'value', want: 'number', optional: true }],
  treemap: [{ id: 'label', want: 'text' }, { id: 'value', want: 'number' }, { id: 'group', want: 'text', optional: true }],
  timeline: [{ id: 'date', want: 'date' }, { id: 'label', want: 'text' }],
  gantt: [{ id: 'label', want: 'text' }, { id: 'start', want: 'date' }, { id: 'end', want: 'date' }, { id: 'group', want: 'text', optional: true }],
  calendar: [{ id: 'date', want: 'date' }, { id: 'value', want: 'number', optional: true }],
  heatmap: [{ id: 'row', want: 'text' }, { id: 'col', want: 'any' }, { id: 'value', want: 'number' }],
  ...(Object.fromEntries(MAP_KINDS.map(k => [k, [{ id: 'place', want: 'text' }, { id: 'value', want: 'number' }]])) as Record<MapKind, Role[]>),
  box: [{ id: 'group', want: 'text', optional: true }, { id: 'value', want: 'number' }],
  errorbar: [{ id: 'label', want: 'any' }, { id: 'value', want: 'number' }, { id: 'error', want: 'number' }],
};
/** The columns each field reads: one column index, or several for a field that takes many; -1 for one left out. */
export type Fields = Record<string, number | number[]>;

export interface Col { i: number; name: string; kind: 'number' | 'date' | 'text' | 'empty'; distinct: number; filled: number }
/** What each column holds, read from the rows under the names (the first row). A column is numbers or dates when
 *  nearly all of its filled cells are. */
export function columns(grid: string[][]): Col[] {
  const [head = [], ...rows] = grid, width = rows.reduce((w, r) => Math.max(w, r.length), head.length);
  return Array.from({ length: width }, (_, i) => {
    const xs = rows.map(r => (r[i] ?? '').trim()).filter(Boolean);
    const share = (f: (s: string) => boolean) => xs.filter(f).length / (xs.length || 1);
    const kind = !xs.length ? 'empty' : share(x => isoDate(x) !== null || /^\d{4}-\d{2}$/.test(x)) >= 0.9 ? 'date' : share(x => num(x) !== null) >= 0.9 ? 'number' : 'text';
    return { i, name: (head[i] ?? '').trim() || `${i + 1}`, kind, distinct: new Set(xs.map(x => x.toLowerCase())).size, filled: xs.length };
  });
}

/** A date written in a cell as days since 1970 (UTC), or null. "2026-11" is the first of the month. */
export function dayOf(s: string): number | null {
  const x = s.trim(), d = isoDate(x) ?? (/^\d{4}-\d{2}$/.test(x) ? `${x}-01` : null); if (!d) return null;
  const [y, m, dd] = d.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, dd) / 86400000);
}
export { num };

/** The fields filled in for a kind from the columns there are: each field takes the first unused column of the kind it
 *  wants (numbers for a value, dates for a date…); a field nothing fits is left out (-1), or takes any column left. */
export function guessFields(kind: Kind, cols: Col[]): Fields {
  const used = new Set<number>(), out: Fields = {};
  const fits = (c: Col, want: Role['want']) => c.kind !== 'empty' && (want === 'any' || c.kind === want || (want === 'text' && c.kind !== 'number'));
  for (const r of ROLES[kind]) {
    if (r.many) { const all = cols.filter(c => !used.has(c.i) && fits(c, r.want)).map(c => c.i); all.forEach(i => used.add(i)); out[r.id] = all.length ? all : []; continue; }
    const c = cols.find(x => !used.has(x.i) && fits(x, r.want)) ?? (r.optional ? undefined : cols.find(x => !used.has(x.i) && x.kind !== 'empty' && r.want !== 'number' && r.want !== 'date'));
    if (c) used.add(c.i);
    out[r.id] = c ? c.i : -1;
  }
  return out;
}
/** Whether every field a kind needs has a column. */
export function complete(kind: Kind, f: Fields): boolean {
  return ROLES[kind].every(r => r.optional || (r.many ? Array.isArray(f[r.id]) && (f[r.id] as number[]).length > 0 : typeof f[r.id] === 'number' && (f[r.id] as number) >= 0));
}

/** The kinds that fit a table, best first, each with its fields filled in. matchPlace says whether a word is a country
 *  (world) or a Canadian province (canada), for the maps. */
export function recommend(grid: string[][], matchPlace?: (names: string[]) => MapKind | null): { kind: Kind; fields: Fields }[] {
  const cols = columns(grid), rows = grid.length - 1;
  const text = cols.filter(c => c.kind === 'text'), nums = cols.filter(c => c.kind === 'number'), dates = cols.filter(c => c.kind === 'date');
  const out: Kind[] = [];
  const values = (c: Col) => grid.slice(1).map(r => (r[c.i] ?? '').trim().toLowerCase()).filter(Boolean);
  /* two columns of words that share many of their words: one thing linked to another (a flow or a network) */
  const linked = text.length >= 2 && (() => { const a = new Set(values(text[0])), b = values(text[1]); return b.some(x => a.has(x)) || new Set(b).size < b.length; })();
  if (matchPlace && text.length && nums.length) { const m = matchPlace(values(text[0])); if (m) out.push(m); }
  if (text.length && dates.length >= 2) out.push('gantt');
  if (text.length >= 2 && nums.length && linked) out.push('sankey');
  if (text.length >= 2 && linked) out.push('network');
  if (dates.length && text.length && !nums.length) out.push('timeline');
  if (dates.length && rows >= 20) out.push('calendar');
  if (dates.length && nums.length) out.push('line');
  if (text.length >= 2 && nums.length && !linked) out.push('heatmap');
  if (text.length && nums.length && text[0].distinct < rows * 0.6 && rows >= 8) out.push('box');
  if (text.length && nums.length >= 2) out.push('errorbar');
  if (text.length && nums.length) out.push('bar', 'treemap');
  if (text.length && nums.length && text[0].distinct <= 8) out.push('pie');
  if (nums.length >= 2) out.push('scatter');
  if (nums.length && !text.length && !dates.length) out.push('histogram');
  if (!out.length && nums.length) out.push('bar');
  return [...new Set(out)].map(kind => ({ kind, fields: guessFields(kind, cols) })).filter(x => complete(x.kind, x.fields));
}

/** The rows of a table as the fields read them: a field's cell text, row by row (the names row left out). */
export function rowsOf(grid: string[][], f: Fields, id: string): string[] {
  const c = f[id]; if (typeof c !== 'number' || c < 0) return [];
  return grid.slice(1).map(r => (r[c] ?? '').trim());
}
/** What Sheets' own charts draw, from the chosen columns and never a guess: the first row is the names, the label column
 *  is labels even when it holds years or numbers. */
export function fieldData(kind: ChartType, grid: string[][], f: Fields): ChartData {
  const at = (i: unknown) => (typeof i === 'number' && i >= 0 ? [i] : []), series = Array.isArray(f.values) ? f.values : at(f.value);
  const label = kind === 'histogram' ? [] : at(f.label).length ? at(f.label) : at(f.x), points = kind === 'scatter';
  const pick = [...(points ? label : []), ...series];
  let end = grid.length; while (end > 1 && [...label, ...pick].every(i => !(grid[end - 1][i] ?? '').trim())) end--;
  const rows = grid.slice(1, end), values = pick.map(i => rows.map(r => num(r[i] ?? '')));
  if (!values.some(v => v.some(x => x !== null))) return { labels: [], series: [] };
  return { labels: rows.map((r, i) => (label.length && !points ? r[label[0]] ?? '' : String(i + 1))), series: pick.map((i, k) => ({ name: (grid[0]?.[i] ?? '').trim() || String(i + 1), values: values[k] })) };
}
