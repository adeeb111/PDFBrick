/* Database Studio's model: a database of tables, each with typed fields and records, and views of them (a grid, a
   board grouped by a choice, a calendar by a date, a gallery of cards, a form to fill in). Fields can link records in
   another table (an invoice to its customer). Everything here is plain data and pure functions (the screen is in
   workspaces/database.ts, the SQLite file in database/sqlite.ts), so it can be checked without a window. */

export type FieldType = 'text' | 'long' | 'number' | 'money' | 'date' | 'check' | 'select' | 'tags' | 'link' | 'email' | 'url';
export const FIELD_TYPES: FieldType[] = ['text', 'long', 'number', 'money', 'date', 'check', 'select', 'tags', 'link', 'email', 'url'];
export type Value = string | number | boolean | string[] | null;
export interface Field { id: string; name: string; type: FieldType; /** a choice's or tags' options */ options?: string[]; /** a link's table */ link?: string }
export interface Row { id: string; v: Record<string, Value> }
export type Op = 'is' | 'isnot' | 'contains' | 'notcontains' | 'gt' | 'lt' | 'empty' | 'notempty';
export interface Filter { field: string; op: Op; value?: string }
export type ViewKind = 'grid' | 'kanban' | 'calendar' | 'gallery' | 'form';
export interface View { id: string; name: string; kind: ViewKind; filters?: Filter[]; match?: 'all' | 'any'; sort?: { field: string; desc?: boolean }[]; /** a board's columns */ group?: string; /** a calendar's date */ date?: string; hidden?: string[] }
export interface Table { id: string; name: string; fields: Field[]; rows: Row[]; views: View[] }
export interface Base { id: string; name: string; tables: Table[]; created: number; updated: number; /** kept as a project workbook too, so documents can show its values (Live) */ live?: boolean }

let n = 0;
export const uid = (p: string) => `${p}${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function newTable(name: string): Table {
  const f: Field = { id: uid('f'), name: 'Name', type: 'text' };
  return { id: uid('t'), name, fields: [f, { id: uid('f'), name: 'Notes', type: 'long' }], rows: [], views: [{ id: uid('v'), name: 'Grid', kind: 'grid' }] };
}
export function newBase(name: string): Base { const now = Date.now(); return { id: uid('b'), name: name.slice(0, 120) || 'Database', tables: [newTable('Table 1')], created: now, updated: now }; }
export const primary = (t: Table) => t.fields[0];

/* ---------------------------------------------------------------- values */
/** A value as typed into a cell, made the field's kind (a number from "1,240.00", a date from "Nov 30, 2026"). */
export function fromText(f: Field, s: string): Value {
  const x = s.trim();
  if (!x) return f.type === 'check' ? false : f.type === 'tags' || f.type === 'link' ? [] : null;
  switch (f.type) {
    case 'number': case 'money': { const v = num(x); return v === null ? x : v; }
    case 'check': return /^(1|true|yes|y|x|✓|oui|sí|si|on)$/i.test(x);
    case 'date': return isoDate(x) ?? x;
    case 'tags': return x.split(/\s*[,;]\s*/).filter(Boolean);
    case 'link': return x.split(/\s*[,;]\s*/).filter(Boolean);
    default: return x;
  }
}
/** A written number: 1,240.00, 1.240,00, $96.10, (12) for −12. */
export function num(s: string): number | null {
  let t = s.replace(/[\s $€£¥₹৳%]|CAD|USD|EUR|GBP/g, '');
  const neg = /^\(.*\)$/.test(t); if (neg) t = t.slice(1, -1);
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) || /^-?\d+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) || /^-?\d+,\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else return null;
  const v = Number(t); return Number.isFinite(v) ? (neg ? -v : v) : null;
}
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** A date as YYYY-MM-DD: 2026-11-30, 30/11/2026, 11/30/2026, Nov 30 2026, 30 Nov 2026. */
export function isoDate(s: string): string | null {
  const ok = (y: number, m: number, d: number) => (y > 1000 && y < 3000 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null);
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s); if (m) return ok(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s); if (m) { const a = +m[1], b = +m[2]; return a > 12 ? ok(+m[3], b, a) : b > 12 ? ok(+m[3], a, b) : ok(+m[3], b, a); }
  m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s); if (m && MONTHS[m[1].toLowerCase()]) return ok(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  m = /^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})$/.exec(s); if (m && MONTHS[m[2].toLowerCase()]) return ok(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  return null;
}
/** A value as text, as a cell shows it (links by the names of the records they point at). */
export function toText(f: Field, v: Value, base?: Base): string {
  if (v === null || v === undefined) return '';
  if (f.type === 'check') return v ? '✓' : '';
  if (f.type === 'link' && Array.isArray(v)) { const t = base?.tables.find(x => x.id === f.link); return v.map(id => { const r = t?.rows.find(x => x.id === id); return r ? String(r.v[primary(t!).id] ?? '') || '—' : id; }).join(', '); }
  if (Array.isArray(v)) return v.join(', ');
  if (f.type === 'money' && typeof v === 'number') return v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return String(v);
}
/** The kind of field a column of written values looks like (for a table read from CSV, Excel or SQLite). */
export function guessType(values: string[], name = ''): FieldType {
  const xs = values.map(v => v.trim()).filter(Boolean).slice(0, 200);
  if (!xs.length) return 'text';
  const all = (re: RegExp | ((s: string) => boolean)) => xs.every(x => (typeof re === 'function' ? re(x) : re.test(x)));
  if (all(/^(true|false|yes|no|y|n|0|1|x|✓)$/i) && xs.some(x => /[a-z✓]/i.test(x))) return 'check';
  if (all(x => num(x) !== null) && (xs.some(x => /[$€£¥₹৳]/.test(x)) || /amount|price|cost|total|paid|due|fee|balance|montant|prix|importe|precio/i.test(name) && xs.some(x => /\.\d\d$/.test(x)))) return 'money';
  if (all(x => num(x) !== null)) return 'number';
  if (all(x => isoDate(x) !== null)) return 'date';
  if (all(/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i)) return 'email';
  if (all(/^https?:\/\//i)) return 'url';
  const distinct = new Set(xs.map(x => x.toLowerCase()));
  if (/^(tags?|labels?|keywords?|étiquettes?|etiquetas?)$/i.test(name.trim())) return 'tags';
  /* a short list of repeated words (Status, Stage, Priority…) is a choice */
  if (/status|state|stage|priority|category|type|kind|statut|état|estado|prioridad|categor/i.test(name) && distinct.size <= Math.min(12, Math.max(2, xs.length - 1)) && xs.every(x => x.length <= 30)) return 'select';
  if (xs.length >= 6 && distinct.size <= Math.max(2, Math.min(12, xs.length / 3)) && xs.every(x => x.length <= 30)) return 'select';
  if (xs.some(x => x.length > 120)) return 'long';
  return 'text';
}

/* ---------------------------------------------------------------- views and queries */
const lower = (v: Value, f: Field, base?: Base) => toText(f, v, base).toLowerCase();
const empty = (v: Value) => v === null || v === undefined || v === '' || v === false || (Array.isArray(v) && !v.length);
/** Whether a record passes one filter. */
export function passes(r: Row, t: Table, fl: Filter, base?: Base): boolean {
  const f = t.fields.find(x => x.id === fl.field); if (!f) return true;
  const v = r.v[f.id], want = (fl.value ?? '').trim();
  switch (fl.op) {
    case 'empty': return empty(v);
    case 'notempty': return !empty(v);
    case 'contains': return lower(v, f, base).includes(want.toLowerCase());
    case 'notcontains': return !lower(v, f, base).includes(want.toLowerCase());
    case 'is': return f.type === 'check' ? !!v === /^(1|true|yes|✓)$/i.test(want) : Array.isArray(v) ? toText(f, v, base).toLowerCase().split(', ').includes(want.toLowerCase()) : lower(v, f, base) === want.toLowerCase();
    case 'isnot': return !passes(r, t, { ...fl, op: 'is' }, base);
    case 'gt': case 'lt': {
      const a = typeof v === 'number' ? v : f.type === 'date' ? String(v ?? '') : num(String(v ?? ''));
      const b = f.type === 'date' ? isoDate(want) ?? want : num(want);
      if (a === null || b === null || a === '' ) return false;
      return fl.op === 'gt' ? a > b : a < b;
    }
  }
}
/** A table's records as a view shows them: filtered (all or any of its filters), then sorted. */
export function visible(t: Table, v: Pick<View, 'filters' | 'match' | 'sort'>, base?: Base, search = ''): Row[] {
  const fs = v.filters ?? [];
  let rows = fs.length ? t.rows.filter(r => (v.match === 'any' ? fs.some(fl => passes(r, t, fl, base)) : fs.every(fl => passes(r, t, fl, base)))) : t.rows.slice();
  if (search.trim()) { const q = search.trim().toLowerCase(); rows = rows.filter(r => t.fields.some(f => lower(r.v[f.id], f, base).includes(q))); }
  for (const s of [...(v.sort ?? [])].reverse()) {
    const f = t.fields.find(x => x.id === s.field); if (!f) continue;
    rows.sort((a, b) => { const x = a.v[f.id], y = b.v[f.id]; const c = typeof x === 'number' && typeof y === 'number' ? x - y : toText(f, x, base).localeCompare(toText(f, y, base), undefined, { numeric: true }); return s.desc ? -c : c; });
  }
  return rows;
}

export type Agg = 'count' | 'sum' | 'avg' | 'min' | 'max';
export interface Query { table: string; filters: Filter[]; match: 'all' | 'any'; group?: string; aggs: { field?: string; fn: Agg }[]; sort?: { field: string; desc?: boolean }[] }
export interface Result { columns: string[]; rows: (string | number)[][] }
/** A query's answer: the records that pass, or (grouped) one line a group with its counts and sums. A date grouped
 *  goes by month; a link by the record it points at; tags by each tag. */
export function runQuery(base: Base, q: Query): Result {
  const t = base.tables.find(x => x.id === q.table); if (!t) return { columns: [], rows: [] };
  const rows = visible(t, { filters: q.filters, match: q.match, sort: q.sort }, base);
  const aggName = (a: Query['aggs'][number]) => { const f = t.fields.find(x => x.id === a.field); return a.fn === 'count' ? 'Count' : `${a.fn[0].toUpperCase()}${a.fn.slice(1)} of ${f?.name ?? '?'}`; };
  if (!q.group) {
    const cols = t.fields;
    const out: Result = { columns: cols.map(f => f.name), rows: rows.map(r => cols.map(f => (typeof r.v[f.id] === 'number' ? r.v[f.id] as number : toText(f, r.v[f.id], base)))) };
    if (q.aggs.length) out.rows.push(cols.map((f, i) => { const a = q.aggs.find(x => x.field === f.id && x.fn !== 'count'); return a ? aggregate(rows.map(r => r.v[f.id]), a.fn) : i === 0 ? `${rows.length}` : ''; }));
    return out;
  }
  const g = t.fields.find(x => x.id === q.group)!;
  const groups = new Map<string, Row[]>();
  for (const r of rows) for (const k of groupKeys(g, r.v[g.id], base)) groups.set(k, [...(groups.get(k) ?? []), r]);
  const aggs = q.aggs.length ? q.aggs : [{ fn: 'count' as Agg }];
  return { columns: [g.name, ...aggs.map(aggName)], rows: [...groups].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([k, rs]) => [k || '(empty)', ...aggs.map(a => (a.fn === 'count' ? rs.length : aggregate(rs.map(r => r.v[a.field!]), a.fn)))]) };
}
function groupKeys(f: Field, v: Value, base: Base): string[] {
  if (f.type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}/.test(v)) return [v.slice(0, 7)];
  if (f.type === 'tags' && Array.isArray(v)) return v.length ? v : [''];
  if (f.type === 'link' && Array.isArray(v)) return v.length ? toText(f, v, base).split(', ') : [''];
  return [toText(f, v, base)];
}
export function aggregate(vs: Value[], fn: Agg): number {
  const xs = vs.map(v => (typeof v === 'number' ? v : num(String(v ?? '')))).filter((x): x is number => x !== null);
  if (fn === 'count') return vs.length;
  if (!xs.length) return 0;
  const r = fn === 'sum' ? xs.reduce((a, b) => a + b, 0) : fn === 'avg' ? xs.reduce((a, b) => a + b, 0) / xs.length : fn === 'min' ? Math.min(...xs) : Math.max(...xs);
  return Math.round(r * 100) / 100;
}

/* ---------------------------------------------------------------- duplicates and cleaning */
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}@.]+/gu, ' ').trim();
/** Records that are the same in the fields given (case, accents, spaces and punctuation aside): groups of two or more. */
export function duplicates(t: Table, fields: string[], base?: Base): Row[][] {
  const fs = t.fields.filter(f => fields.includes(f.id)); if (!fs.length) return [];
  const by = new Map<string, Row[]>();
  for (const r of t.rows) { const k = fs.map(f => norm(toText(f, r.v[f.id], base))).join('\u0001'); if (!k.replace(/\u0001/g, '')) continue; by.set(k, [...(by.get(k) ?? []), r]); }
  return [...by.values()].filter(g => g.length > 1);
}
/** Merges records into the first: its empty cells filled from the others, links to the others pointed at it, the others
 *  removed. Returns the database changed (a new object; the old one is the undo). */
export function merge(base: Base, tableId: string, ids: string[]): Base {
  const b: Base = structuredClone(base), t = b.tables.find(x => x.id === tableId)!;
  const [keep, ...rest] = ids.map(id => t.rows.find(r => r.id === id)!).filter(Boolean);
  if (!keep || !rest.length) return base;
  for (const r of rest) for (const f of t.fields) {
    const a = keep.v[f.id], c = r.v[f.id];
    if (empty(a) && !empty(c)) keep.v[f.id] = c;
    else if (Array.isArray(a) && Array.isArray(c)) keep.v[f.id] = [...new Set([...a, ...c])];
  }
  const gone = new Set(rest.map(r => r.id));
  t.rows = t.rows.filter(r => !gone.has(r.id));
  for (const ot of b.tables) for (const f of ot.fields) if (f.type === 'link' && f.link === tableId) for (const r of ot.rows) { const v = r.v[f.id]; if (Array.isArray(v) && v.some(x => gone.has(x))) r.v[f.id] = [...new Set(v.map(x => (gone.has(x) ? keep.id : x)))]; }
  b.updated = Date.now();
  return b;
}
export type Clean = 'trim' | 'title' | 'upper' | 'lower' | 'dates' | 'numbers';
/** Tidies one field's values; returns the database changed and how many cells changed. */
export function clean(base: Base, tableId: string, fieldId: string, how: Clean): { base: Base; changed: number } {
  const b: Base = structuredClone(base), t = b.tables.find(x => x.id === tableId)!, f = t.fields.find(x => x.id === fieldId)!;
  let changed = 0;
  for (const r of t.rows) {
    const v = r.v[f.id]; if (typeof v !== 'string') continue;
    let w: Value = v;
    if (how === 'trim') w = v.replace(/\s+/g, ' ').trim();
    if (how === 'upper') w = v.toUpperCase();
    if (how === 'lower') w = v.toLowerCase();
    if (how === 'title') w = v.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, c: string) => a + c.toUpperCase());
    if (how === 'dates') w = isoDate(v.trim()) ?? v;
    if (how === 'numbers') w = num(v) ?? v;
    if (w !== v) { r.v[f.id] = w; changed++; }
  }
  if (how === 'dates' && t.rows.every(r => r.v[f.id] === null || r.v[f.id] === undefined || (typeof r.v[f.id] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.v[f.id] as string)))) f.type = 'date';
  if (how === 'numbers' && t.rows.every(r => r.v[f.id] === null || r.v[f.id] === undefined || typeof r.v[f.id] === 'number')) f.type = f.type === 'money' ? 'money' : 'number';
  b.updated = Date.now();
  return { base: b, changed };
}

/* ---------------------------------------------------------------- tables from other places */
/** A table from rows of text (CSV, Excel, Collect, Your files): the first row its names, each column's kind guessed. */
export function tableFrom(name: string, grid: string[][]): Table {
  const [head = [], ...body] = grid;
  const width = Math.max(head.length, ...body.map(r => r.length), 1);
  const fields: Field[] = Array.from({ length: width }, (_, c) => {
    const col = body.map(r => r[c] ?? ''), type = guessType(col, head[c] ?? '');
    const f: Field = { id: uid('f'), name: (head[c] ?? '').trim() || `Field ${c + 1}`, type };
    if (type === 'select') f.options = [...new Set(col.map(x => x.trim()).filter(Boolean))];
    if (type === 'tags') f.options = [...new Set(col.flatMap(x => x.split(/[,;]/)).map(x => x.trim()).filter(Boolean))];
    return f;
  });
  const rows = body.filter(r => r.some(x => x.trim())).map(r => ({ id: uid('r'), v: Object.fromEntries(fields.map((f, c) => [f.id, fromText(f, r[c] ?? '')])) }));
  return { id: uid('t'), name: name.slice(0, 80) || 'Table', fields, rows, views: [{ id: uid('v'), name: 'Grid', kind: 'grid' }] };
}
/** A table as rows of text (names first), as Sheets and the project's workbooks take it. */
export function gridOf(t: Table, base?: Base): string[][] {
  return [t.fields.map(f => f.name), ...t.rows.map(r => t.fields.map(f => (typeof r.v[f.id] === 'number' ? String(r.v[f.id]) : toText(f, r.v[f.id], base))))];
}

/** A database as read back (from storage or a file), checked part by part. */
export function cleanBase(o: unknown): Base | null {
  if (!o || typeof o !== 'object') return null;
  const x = o as Record<string, unknown>;
  if (typeof x.id !== 'string' || !/^[\w-]{1,60}$/.test(x.id) || !Array.isArray(x.tables)) return null;
  const id = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,60}$/.test(v) ? v : null);
  const val = (v: unknown): Value => (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? (typeof v === 'string' ? v.slice(0, 100_000) : v) : Array.isArray(v) ? v.filter(s => typeof s === 'string').slice(0, 1000) as string[] : null);
  const tables = (x.tables as unknown[]).slice(0, 200).flatMap((tt): Table[] => {
    const t = tt as Record<string, unknown>; const tid = id(t?.id); if (!tid || !Array.isArray(t.fields)) return [];
    const fields = (t.fields as unknown[]).slice(0, 500).flatMap((ff): Field[] => { const f = ff as Record<string, unknown>, fid = id(f?.id); if (!fid) return []; const type = FIELD_TYPES.includes(f.type as FieldType) ? f.type as FieldType : 'text'; return [{ id: fid, name: String(f.name ?? '').slice(0, 120) || 'Field', type, ...(Array.isArray(f.options) ? { options: (f.options as unknown[]).filter(s => typeof s === 'string').slice(0, 200) as string[] } : {}), ...(id(f.link) ? { link: id(f.link)! } : {}) }]; });
    if (!fields.length) return [];
    const rows = (Array.isArray(t.rows) ? t.rows as unknown[] : []).slice(0, 200_000).flatMap((rr): Row[] => { const r = rr as Record<string, unknown>, rid = id(r?.id); if (!rid || !r.v || typeof r.v !== 'object') return []; const rv = r.v as Record<string, unknown>; return [{ id: rid, v: Object.fromEntries(fields.filter(f => f.id in rv).map(f => [f.id, val(rv[f.id])])) }]; });
    const views = (Array.isArray(t.views) ? t.views as unknown[] : []).slice(0, 50).flatMap((vv): View[] => { const v = vv as Record<string, unknown>, vid = id(v?.id); const kind = (['grid', 'kanban', 'calendar', 'gallery', 'form'] as ViewKind[]).find(k => k === v?.kind); if (!vid || !kind) return []; return [{ id: vid, name: String(v.name ?? '').slice(0, 80) || kind, kind, ...(Array.isArray(v.filters) ? { filters: (v.filters as Filter[]).filter(fl => fl && typeof fl.field === 'string' && typeof fl.op === 'string').slice(0, 30).map(fl => ({ field: fl.field, op: fl.op, ...(typeof fl.value === 'string' ? { value: fl.value.slice(0, 500) } : {}) })) } : {}), ...(v.match === 'any' ? { match: 'any' as const } : {}), ...(Array.isArray(v.sort) ? { sort: (v.sort as { field: string; desc?: boolean }[]).filter(s => s && typeof s.field === 'string').slice(0, 5).map(s => ({ field: s.field, ...(s.desc ? { desc: true } : {}) })) } : {}), ...(id(v.group) ? { group: id(v.group)! } : {}), ...(id(v.date) ? { date: id(v.date)! } : {}), ...(Array.isArray(v.hidden) ? { hidden: (v.hidden as unknown[]).filter(s => typeof s === 'string').slice(0, 500) as string[] } : {}) }]; });
    return [{ id: tid, name: String(t.name ?? '').slice(0, 80) || 'Table', fields, rows, views: views.length ? views : [{ id: uid('v'), name: 'Grid', kind: 'grid' }] }];
  });
  if (!tables.length) return null;
  return { id: x.id, name: String(x.name ?? '').slice(0, 120) || 'Database', tables, created: Number(x.created) || Date.now(), updated: Number(x.updated) || Date.now(), ...(x.live === true ? { live: true } : {}) };
}
