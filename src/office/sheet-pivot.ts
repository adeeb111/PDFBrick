// Excel's pivot tables in Sheets (1.1 Part 4g): their cells show as Excel saved them; Refresh works them out again
// from their source cells (row fields, column fields and values summed, counted, averaged…). Saved back into the
// original, the pivot table and its cache stay Excel's own, marked to be refreshed when Excel opens the file.
import { x as xmlText } from '../rebuild/ooxml';
import type { El } from '../formats/xmlite';
import { kids, all } from '../formats/xmlite';
import { colIndex, colName, compareWords, Err, literal, type Val } from './formula';

export type PivotFn = 'sum' | 'count' | 'average' | 'max' | 'min' | 'countNums' | 'product';
export interface Pivot {
  name: string;
  /** where its cells are (Excel's location) */
  ref: string;
  /** the cells it is made from: a range on a sheet, or a table's or defined name */
  source?: { sheet?: string; ref?: string; name?: string };
  rows: string[]; cols: string[];
  values: { field: string; fn: PivotFn; name: string }[];
  /** rows kept: only those whose field holds one of these values (Excel's report filter) */
  filters?: { field: string; vals: string[] }[];
  /** dates in a field summed by month, quarter or year */
  group?: { field: string; by: 'month' | 'quarter' | 'year' }[];
  /** its part (and its cache's) in the Excel file it was read from */
  part?: string; cache?: string;
  /** the part it had in that file before it was laid out again here (dropped when saved back into it) */
  was?: string;
  /** what it has that cannot be worked out here (a page filter, hidden items, a calculated field, shares of a total,
   *  grouped items, two fields across): its cells stay as Excel left them */
  odd?: boolean;
  /** worked out again here: Excel refreshes it when it opens the file */
  refreshed?: boolean;
}
const FNS = new Set<PivotFn>(['sum', 'count', 'average', 'max', 'min', 'countNums', 'product']);

/** A pivot table's definition and its cache's (the fields' names, the source). */
export function readPivot(def: El, cache: El | undefined, part: string, cachePart: string): Pivot | null {
  const pt = all(def, 'pivotTableDefinition')[0] ?? def;
  const loc = kids(pt, 'location')[0]?.attrs.ref ?? '';
  if (!/^[A-Z]{1,3}\d+(:[A-Z]{1,3}\d+)?$/.test(loc)) return null;
  const cd = cache ? all(cache, 'pivotCacheDefinition')[0] ?? cache : undefined;
  const names = cd ? all(cd, 'cacheField').map(f => f.attrs.name ?? '') : [];
  const field = (x: string | undefined) => { const n = Number(x); return Number.isInteger(n) && n >= 0 ? names[n] : undefined; };
  const rows = kids(kids(pt, 'rowFields')[0], 'field').map(f => field(f.attrs.x)).filter((v): v is string => !!v);
  const cols = kids(kids(pt, 'colFields')[0], 'field').map(f => field(f.attrs.x)).filter((v): v is string => !!v);
  const values = kids(kids(pt, 'dataFields')[0], 'dataField').map(d => { const f = field(d.attrs.fld); if (!f) return null; const fn = (d.attrs.subtotal ?? 'sum') as PivotFn; return { field: f, fn: FNS.has(fn) ? fn : 'sum', name: (d.attrs.name ?? `Sum of ${f}`).slice(0, 255) }; }).filter((v): v is Pivot['values'][number] => !!v);
  const ws = cd ? all(cd, 'worksheetSource')[0] : undefined;
  const source = ws ? { ...(ws.attrs.sheet ? { sheet: ws.attrs.sheet } : {}), ...(ws.attrs.ref ? { ref: ws.attrs.ref.replace(/\$/g, '') } : {}), ...(ws.attrs.name ? { name: ws.attrs.name } : {}) } : undefined;
  const odd = cols.length > 1 || kids(kids(pt, 'pageFields')[0], 'pageField').length > 0 || kids(kids(pt, 'dataFields')[0], 'dataField').some(d => (d.attrs.showDataAs && d.attrs.showDataAs !== 'normal') || (d.attrs.subtotal && !FNS.has(d.attrs.subtotal as PivotFn)))
    || all(pt, 'item').some(i => /^(1|true)$/.test(i.attrs.h ?? '')) || kids(kids(pt, 'filters')[0], 'filter').length > 0 || (!!cd && all(cd, 'cacheField').some(f => f.attrs.formula !== undefined || kids(f, 'fieldGroup').length > 0));
  return { name: (pt.attrs.name ?? 'PivotTable').slice(0, 255), ref: loc, ...(source ? { source } : {}), rows, cols, values, part, cache: cachePart, ...(odd ? { odd } : {}) };
}

/* (an error is an item of its own, #N/A, as in Excel: not a blank) */
const text = (v: Val) => (v === null || v === undefined ? '' : v instanceof Err ? v.code : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v));
/** The pivot table's cells, worked out from its source (the first row naming the fields): a column for each row
 *  field, then the values (for each item of the first column field, when there is one), and a grand total. */
export function pivotGrid(p: Pivot, src: Val[][], labels: { total: string; blank: string; rowLabels?: string; /** a value of a field as its cells show it (a date, not its day number) */ shown?: (v: Val, field: string) => string }): Val[][] | string {
  const head = (src[0] ?? []).map(v => text(v).trim().toLowerCase());
  const at = (n: string) => head.indexOf(n.trim().toLowerCase());
  const rf = p.rows.map(at), cf = p.cols.slice(0, 1).map(at), vf = p.values.map(v => ({ ...v, i: at(v.field) }));
  const missing = [...p.rows, ...p.cols.slice(0, 1), ...p.values.map(v => v.field)].find(n => at(n) < 0);
  if (missing !== undefined) return missing;
  if (!vf.length) return '';
  let data = src.slice(1).filter(r => r.some(v => text(v) !== ''));
  // the report filters: rows whose field holds one of the values kept
  for (const f of p.filters ?? []) { const i = at(f.field); if (i < 0) return f.field; const keep = new Set(f.vals.map(v => v.trim().toLowerCase())); /* (2026-02-01 and 12.5% are typed as they show; the cell holds a number) */ const nums = new Set(f.vals.map(v => literal(v)).filter(v => typeof v === 'number')); data = data.filter(r => keep.has(text(r[i]).toLowerCase()) || (typeof r[i] === 'number' && (nums.has(r[i] as number) || (!!labels.shown && keep.has(labels.shown(r[i], f.field).toLowerCase()))))); }
  // dates grouped: each date stands for its month, quarter or year
  for (const g of p.group ?? []) { const i = at(g.field); if (i < 0) return g.field; data = data.map(r => { const c = r.slice(); c[i] = dateGroup(r[i], g.by); return c; }); }
  const label = (v: Val) => (text(v) === '' ? labels.blank : v instanceof Err ? v.code : v);
  // items as Excel groups them: letter case aside, blanks last
  /* (a number and the same digits as text are two items) */
  const one = (v: Val) => (typeof v === 'number' ? v : text(v).toLowerCase());
  const keyOf = (r: Val[], idx: number[]) => JSON.stringify(idx.map(i => one(label(r[i]))));
  const order = (a: Val, b: Val) => (a === labels.blank ? (b === labels.blank ? 0 : 1) : b === labels.blank ? -1 : typeof a === 'number' && typeof b === 'number' ? a - b : typeof a === 'number' ? -1 : typeof b === 'number' ? 1 : compareWords(text(a), text(b)));
  const uniq = (idx: number[]) => { const m = new Map<string, Val[]>(); for (const r of data) { const k = keyOf(r, idx); if (!m.has(k)) m.set(k, idx.map(i => label(r[i]))); } return [...m.values()].sort((a, b) => { for (let i = 0; i < a.length; i++) { const d = order(a[i], b[i]); if (d) return d; } return 0; }); };
  const rowKeys = rf.length ? uniq(rf) : [[]], colKeys = cf.length ? uniq(cf) : [[]];
  const agg = (rows: Val[][], i: number, fn: PivotFn): Val => {
    const vals = rows.map(r => r[i]), nums = vals.filter((v): v is number => typeof v === 'number');
    /* (an error in what is added up is the answer, as in Excel; only the counts go on) */
    if (fn !== 'count' && fn !== 'countNums') { const bad = vals.find(v => v instanceof Err); if (bad) return bad; }
    switch (fn) {
      case 'count': return vals.filter(v => v instanceof Err || text(v) !== '').length;
      case 'countNums': return nums.length;
      case 'average': return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : new Err('#DIV/0!');
      case 'max': return nums.length ? nums.reduce((a, b) => (b > a ? b : a)) : 0;
      case 'min': return nums.length ? nums.reduce((a, b) => (b < a ? b : a)) : 0;
      case 'product': return nums.length ? nums.reduce((a, b) => a * b, 1) : 0;
      default: return nums.reduce((a, b) => a + b, 0);
    }
  };
  const kOf = (k: Val[]) => JSON.stringify(k.map(one));
  /* the rows of each item, sorted out once: a large source is gone through a few times, not once for every cell */
  const split = (rows: Val[][], idx: number[]) => { const m = new Map<string, Val[][]>(); for (const r of rows) { const k = keyOf(r, idx); (m.get(k) ?? m.set(k, []).get(k)!).push(r); } return m; };
  const across = (rows: Val[][]) => { const m = cf.length ? split(rows, cf) : null; return colKeys.flatMap(ck => { const own = m ? m.get(kOf(ck)) : rows; /* (nothing in the source for the two together: an empty cell, as in Excel, not 0 or an error) */ return vf.map(v => (own ? agg(own, v.i, v.fn) : null)); }); };
  const byRow = split(data, rf);
  const out: Val[][] = [];
  // the heading rows: with a column field, its items over the values
  const valueHead = (ck: Val[] | null) => vf.map(v => (ck && cf.length ? (vf.length > 1 ? `${typeof ck[0] === 'number' && labels.shown ? labels.shown(ck[0], p.cols[0]) : text(ck[0])} - ${v.name}` : ck[0]) : v.name));
  out.push([...(rf.length ? [labels.rowLabels ?? p.rows[0], ...p.rows.slice(1, rf.length)] : []), ...colKeys.flatMap(ck => valueHead(cf.length ? ck : null)), ...(cf.length ? vf.map(v => (vf.length > 1 ? `${labels.total} ${v.name}` : labels.total)) : [])]);
  for (const rk of rowKeys) {
    const rows = rf.length ? byRow.get(kOf(rk)) ?? [] : data;
    out.push([...rk, ...across(rows), ...(cf.length ? vf.map(v => agg(rows, v.i, v.fn)) : [])]);
  }
  if (rf.length) out.push([labels.total, ...Array(Math.max(0, rf.length - 1)).fill(null), ...across(data), ...(cf.length ? vf.map(v => agg(data, v.i, v.fn)) : [])]);
  return out;
}

/** A date (a day number, as Excel keeps dates) as the month, quarter or year it is in: 2024-03, 2024 Q1, 2024.
 *  Anything else stays as it is. */
export function dateGroup(v: Val, by: 'month' | 'quarter' | 'year'): Val {
  if (typeof v !== 'number' || v < 1 || v >= 2_958_466) return v;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round((v < 60 ? v + 1 : v) * 86400) * 1000), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
  return by === 'year' ? String(y) : by === 'quarter' ? `${y} Q${Math.ceil(m / 3)}` : `${y}-${String(m).padStart(2, '0')}`;
}

/** The pivot table's place for a grid of cells: from its top-left cell, as many rows and columns as the grid. */
export function placeFor(ref: string, rows: number, cols: number): string {
  const m = /^([A-Z]{1,3})(\d+)/.exec(ref)!, c0 = colIndex(m[1]), r0 = Number(m[2]);
  return `${m[1]}${r0}:${colName(c0 + Math.max(1, cols) - 1)}${r0 + Math.max(1, rows) - 1}`;
}

/** A range on Excel's sheet (A1 to XFD1048576). */
const inSheet = (ref: string) => { const m = /^([A-Z]{1,3})(\d{1,7})(?::([A-Z]{1,3})(\d{1,7}))?$/.exec(ref); return !!m && colIndex(m[1]) < 16_384 && Number(m[2]) >= 1 && Number(m[2]) <= 1_048_576 && (!m[3] || (colIndex(m[3]) < 16_384 && Number(m[4]) >= 1 && Number(m[4]) <= 1_048_576)); };
/** A pivot table from a project file, every field checked. */
export function cleanPivot(raw: unknown): Pivot | null {
  const p = raw as Record<string, unknown>;
  if (!p || typeof p !== 'object' || typeof p.name !== 'string' || typeof p.ref !== 'string' || !inSheet(p.ref)) return null;
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 50).map(x => x.slice(0, 255)) : []);
  const values = Array.isArray(p.values) ? (p.values as Record<string, unknown>[]).filter(v => v && typeof v.field === 'string' && typeof v.name === 'string' && FNS.has(v.fn as PivotFn)).slice(0, 50).map(v => ({ field: (v.field as string).slice(0, 255), fn: v.fn as PivotFn, name: (v.name as string).slice(0, 255) })) : [];
  const out: Pivot = { name: p.name.slice(0, 255), ref: p.ref, rows: strs(p.rows), cols: strs(p.cols), values };
  const s = p.source as Record<string, unknown> | undefined;
  if (s && typeof s === 'object') { out.source = {}; for (const k of ['sheet', 'ref', 'name'] as const) if (typeof s[k] === 'string' && (k !== 'ref' || inSheet(s[k] as string))) out.source[k] = (s[k] as string).slice(0, 255); }
  for (const k of ['part', 'cache', 'was'] as const) if (typeof p[k] === 'string' && /^xl\/[\w./-]{1,200}\.xml$/.test(p[k] as string)) out[k] = p[k] as string;
  if (p.refreshed === true) out.refreshed = true; if (p.odd === true) out.odd = true;
  if (Array.isArray(p.filters)) { const f = (p.filters as Record<string, unknown>[]).filter(x => x && typeof x.field === 'string' && Array.isArray(x.vals)).slice(0, 20).map(x => ({ field: (x.field as string).slice(0, 255), vals: strs(x.vals).concat(((x.vals as unknown[]).filter(v => typeof v === 'string') as string[]).slice(50, 10_000).map(v => v.slice(0, 255))) })); if (f.length) out.filters = f; }
  if (Array.isArray(p.group)) { const g = (p.group as Record<string, unknown>[]).filter(x => x && typeof x.field === 'string' && (x.by === 'month' || x.by === 'quarter' || x.by === 'year')).slice(0, 20).map(x => ({ field: (x.field as string).slice(0, 255), by: x.by as 'month' })); if (g.length) out.group = g; }
  return out;
}

/* (characters XML does not allow are left out too, as in the cells) */
const xe = (s: string) => xmlText(s);
/** Whether Excel's file can hold this layout as a pivot table here (else only its cells are saved). */
export const fitsExcel = (p: Pick<Pivot, 'rows' | 'cols' | 'values' | 'filters' | 'group'>) => p.rows.length === 1 && p.cols.length <= 1 && !(p.cols.length && p.values.length > 1) && !p.filters?.length && !p.group?.length;
/** A pivot table made here, written as Excel's own: its definition and its cache's (fields, the items of the fields
 *  it is laid out by, and where its source is). Excel works it out again when it opens the file (refreshOnLoad), so
 *  the cache keeps no records. `src`: the source cells, the first row naming the fields. */
export function pivotXml(p: Pivot, src: Val[][], cacheId: number): { table: string; cache: string } | null {
  const heads = (src[0] ?? []).map(v => text(v).trim()), at = (n: string) => heads.findIndex(h => h.toLowerCase() === n.trim().toLowerCase());
  const rf = p.rows.slice(0, 1).map(at), cf = p.cols.slice(0, 1).map(at), vf = p.values.map(v => ({ ...v, i: at(v.field) }));
  if (!p.source?.ref || !rf.length || rf.some(i => i < 0) || cf.some(i => i < 0) || !vf.length || vf.some(v => v.i < 0) || heads.some(h => !h)) return null;
  // what Excel's file is written with here: one field down the side, at most one across with one value, or several
  // values with none across; no report filters or grouped dates (a pivot laid out otherwise keeps its cells only)
  if (!fitsExcel(p)) return null;
  const data = src.slice(1).filter(r => r.some(v => text(v) !== ''));
  /* a field's items as the table lists them: letter case aside, numbers first, then words, blanks last */
  const items = (i: number) => {
    const m = new Map<string, Val>(); for (const r of data) { const v = r[i], k = `${typeof v === 'number' ? 'n' : 's'}${text(v).toLowerCase()}`; if (!m.has(k)) m.set(k, v); }
    return [...m.values()].sort((a, b) => (text(a) === '' ? 1 : text(b) === '' ? -1 : typeof a === 'number' && typeof b === 'number' ? a - b : typeof a === 'number' ? -1 : typeof b === 'number' ? 1 : compareWords(text(a), text(b))));
  };
  const axis = new Map<number, Val[]>(); for (const i of [...rf, ...cf]) axis.set(i, items(i));
  const item = (v: Val) => (text(v) === '' ? '<m/>' : typeof v === 'number' ? `<n v="${v}"/>` : `<s v="${xe(text(v))}"/>`);
  const shared = (i: number) => {
    const list = axis.get(i);
    if (list) return `<sharedItems count="${list.length}">${list.map(item).join('')}</sharedItems>`;
    const vals = data.map(r => r[i]), nums = vals.filter((v): v is number => typeof v === 'number'), words = vals.some(v => typeof v === 'string' && v !== '');
    return nums.length && !words ? `<sharedItems containsSemiMixedTypes="0" containsString="0" containsNumber="1" minValue="${nums.reduce((a, b) => (b < a ? b : a))}" maxValue="${nums.reduce((a, b) => (b > a ? b : a))}"/>` : '<sharedItems/>';
  };
  const m = /^([A-Z]{1,3})(\d+)(?::([A-Z]{1,3})(\d+))?$/.exec(p.source.ref)!, sheet = p.source.sheet ?? '';
  const cache = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<pivotCacheDefinition xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" refreshOnLoad="1" saveData="0" createdVersion="3" refreshedVersion="3" minRefreshableVersion="3" recordCount="0"><cacheSource type="worksheet"><worksheetSource ref="${m[1]}${m[2]}:${m[3] ?? m[1]}${m[4] ?? m[2]}"${sheet ? ` sheet="${xe(sheet)}"` : ''}/></cacheSource><cacheFields count="${heads.length}">${heads.map((h, i) => `<cacheField name="${xe(h)}" numFmtId="0">${shared(i)}</cacheField>`).join('')}</cacheFields></pivotCacheDefinition>`;
  const field = (i: number) => {
    const list = axis.get(i), ax = rf.includes(i) ? 'axisRow' : cf.includes(i) ? 'axisCol' : '', data1 = vf.some(v => v.i === i);
    return `<pivotField${ax ? ` axis="${ax}"` : ''}${data1 ? ' dataField="1"' : ''} showAll="0">${ax && list ? `<items count="${list.length + 1}">${list.map((_, k) => `<item x="${k}"/>`).join('')}<item t="default"/></items>` : ''}</pivotField>`;
  };
  const lines = (n: number) => `${Array.from({ length: n }, (_, k) => `<i>${k ? `<x v="${k}"/>` : '<x/>'}</i>`).join('')}<i t="grand"><x/></i>`;
  const rows = axis.get(rf[0])!.length, cols = cf.length ? axis.get(cf[0])!.length : 0;
  const dataField = (v: typeof vf[number]) => `<dataField name="${xe(v.name)}" fld="${v.i}"${v.fn === 'sum' ? '' : ` subtotal="${v.fn}"`} baseField="0" baseItem="0"/>`;
  /* several values sit side by side: Excel's values field (-2) across the top */
  const cols2 = cols ? `<colFields count="1"><field x="${cf[0]}"/></colFields><colItems count="${cols + 1}">${lines(cols)}</colItems>` : vf.length > 1 ? `<colFields count="1"><field x="-2"/></colFields><colItems count="${vf.length}">${vf.map((_, k) => (k ? `<i i="${k}"><x v="${k}"/></i>` : '<i><x/></i>')).join('')}</colItems>` : '<colItems count="1"><i/></colItems>';
  const table = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<pivotTableDefinition xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" name="${xe(p.name)}" cacheId="${cacheId}" applyNumberFormats="0" applyBorderFormats="0" applyFontFormats="0" applyPatternFormats="0" applyAlignmentFormats="0" applyWidthHeightFormats="1" dataCaption="Values" updatedVersion="3" minRefreshableVersion="3" useAutoFormatting="1" itemPrintTitles="1" createdVersion="3" indent="0" outline="1" outlineData="1"><location ref="${p.ref}" firstHeaderRow="1" firstDataRow="${cols ? 2 : 1}" firstDataCol="1"/><pivotFields count="${heads.length}">${heads.map((_, i) => field(i)).join('')}</pivotFields><rowFields count="1"><field x="${rf[0]}"/></rowFields><rowItems count="${rows + 1}">${lines(rows)}</rowItems>${cols2}<dataFields count="${vf.length}">${vf.map(dataField).join('')}</dataFields><pivotTableStyleInfo name="PivotStyleLight16" showRowHeaders="1" showColHeaders="1" showRowStripes="0" showColStripes="0" showLastColumn="1"/></pivotTableDefinition>`;
  return { table, cache };
}
