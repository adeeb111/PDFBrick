/* Database Studio's model: a database of tables, each with typed fields and records, and views of them (a grid, a
   board grouped by a choice, a calendar by a date, a gallery of cards, a form to fill in). Fields can link records in
   another table (an invoice to its customer). Everything here is plain data and pure functions (the screen is in
   workspaces/database.ts, the SQLite file in database/sqlite.ts), so it can be checked without a window. */

import { dotDecimals, dotGroups } from '../inspect/amount';
export type FieldType = 'text' | 'long' | 'number' | 'money' | 'date' | 'check' | 'select' | 'tags' | 'link' | 'email' | 'url';
export const FIELD_TYPES: FieldType[] = ['text', 'long', 'number', 'money', 'date', 'check', 'select', 'tags', 'link', 'email', 'url'];
export type Value = string | number | boolean | string[] | null;
export interface Field { id: string; name: string; type: FieldType; /** a choice's or tags' options */ options?: string[]; /** a link's table */ link?: string; /** the one currency or unit its numbers are in ('$', 'EUR', '%'…); a value typed in another one is kept as it was written */ unit?: string }
export interface Row { id: string; v: Record<string, Value> }
export type Op = 'is' | 'isnot' | 'contains' | 'notcontains' | 'gt' | 'lt' | 'empty' | 'notempty';
export interface Filter { field: string; op: Op; value?: string }
export type ViewKind = 'grid' | 'kanban' | 'calendar' | 'gallery' | 'form';
export interface View { id: string; name: string; kind: ViewKind; filters?: Filter[]; match?: 'all' | 'any'; sort?: { field: string; desc?: boolean }[]; /** a board's columns */ group?: string; /** a calendar's date */ date?: string; hidden?: string[] }
export interface Table { id: string; name: string; fields: Field[]; rows: Row[]; views: View[] }
export interface Base { id: string; name: string; tables: Table[]; created: number; updated: number; /** kept as a project workbook too, so documents can show its values (Live) */ live?: boolean; /** a Live database's lines in the project's workbook: each record and field keeps its own for good, so documents never show another's value */ lines?: Record<string, { rows: string[]; cols: string[] }> }

let n = 0;
export const uid = (p: string) => `${p}${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function newTable(name: string): Table {
  const f: Field = { id: uid('f'), name: 'Name', type: 'text' };
  return { id: uid('t'), name, fields: [f, { id: uid('f'), name: 'Notes', type: 'long' }], rows: [], views: [{ id: uid('v'), name: 'Grid', kind: 'grid' }] };
}
export function newBase(name: string): Base { const now = Date.now(); return { id: uid('b'), name: name.slice(0, 120) || 'Database', tables: [newTable('Table 1')], created: now, updated: now }; }
export const primary = (t: Table) => t.fields[0];

/** A database to change, the one before it left as it was (the values themselves are shared: they are only ever replaced). */
export const copyBase = (b: Base): Base => ({ ...b, tables: b.tables.map(t => ({ ...t, fields: t.fields.map(f => ({ ...f })), rows: t.rows.map(r => ({ id: r.id, v: { ...r.v } })), views: structuredClone(t.views) })) });

/* ---------------------------------------------------------------- values */
/* bytes from a SQLite file, kept in a cell as they are */
const BLOB = 'data:application/x-sqlite-blob;base64,';
export const isBlob = (v: unknown): boolean => typeof v === 'string' && v.startsWith(BLOB);
export function blobText(b: Uint8Array): string { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return BLOB + btoa(s); }
/** The bytes of such a cell; null for words that only start the same way. */
export const blobBytes = (v: string): Uint8Array | null => { try { return Uint8Array.from(atob(v.slice(BLOB.length)), c => c.charCodeAt(0)); } catch { return null; } };
const blobSize = (v: string) => Math.floor((v.length - BLOB.length) * 3 / 4) - (v.endsWith('==') ? 2 : v.endsWith('=') ? 1 : 0);

/** The order of a date written 03/04/2026: the day first, or the month. */
export type Order = 'dmy' | 'mdy';
let local: Order | undefined;
/** This PC's own order. */
export function localOrder(): Order {
  if (!local) local = orderOf(new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(2026, 10, 30)).map(x => x.type));
  return local;
}
/** The order a PC that writes a date's parts in this order (year, month, day...) gives the day and month of 03/04/2026:
 *  the month first wherever it comes before the day (11/30/2026, and 2026/11/30 in Chinese, Japanese, Korean...). */
export const orderOf = (parts: string[]): Order => (parts.indexOf('month') < parts.indexOf('day') ? 'mdy' : 'dmy');
/** A value as typed into a cell, made the field's kind (a number from "1,240.00", a date from "Nov 30, 2026"). What does
 *  not fit (an amount in another currency, a date that does not exist) stays as it was written. */
export function fromText(f: Field, s: string, order?: Order | null): Value {
  const x = s.trim();
  if (!x) return f.type === 'tags' || f.type === 'link' ? [] : null;
  switch (f.type) {
    case 'number': case 'money': { const a = amount(x); return !a || (a.unit && a.unit !== f.unit) ? x : a.v; }
    case 'check': return /^(1|true|yes|y|x|✓|oui|sí|si|on)$/i.test(x);
    case 'date': return isoDate(x, order) ?? x;
    case 'tags': return x.split(/\s*[,;]\s*/).filter(Boolean);
    case 'link': return x.split(/\s*[,;]\s*/).filter(Boolean);
    default: return x;
  }
}
/** A value typed into a field, and the unit the field takes from it (the first amount with a currency names it). */
export function typed(t: Table, f: Field, s: string): { v: Value; unit?: string } {
  const a = (f.type === 'number' || f.type === 'money') && !f.unit ? amount(s.trim()) : null;
  if (a?.unit && (a.unit !== '%' || t.rows.every(r => typeof r.v[f.id] !== 'number'))) return { v: a.v, unit: a.unit };
  return { v: fromText(f, s) };
}
const code = (c: string) => `(?<![A-Za-z])${c}(?![A-Za-z])`;
/* the currencies an amount may be written in, a sign or a three-letter code (add any that is missing; the bare $ last) */
const UNITS = ([['US\\$', 'USD'], ['CA?\\$', 'CAD'], ['(?<![A-Za-z])AU?\\$', 'AUD'], ['NZ\\$', 'NZD'], ['HK\\$', 'HKD'], ['(?<![A-Za-z])SG?\\$', 'SGD'], ['MX\\$', 'MXN'], ['(?<![A-Za-z])R\\$', 'BRL'], ['€', 'EUR'], ['£', 'GBP'], ['¥', '¥'], ['₹', 'INR'], ['৳', 'BDT'], ['₩', 'KRW'], ['₽', 'RUB'],
  ['CHF', 'CHF'], ['JPY', 'JPY'], ['CNY', 'CNY'], ['KRW', 'KRW'], ['RUB', 'RUB'], ['SEK', 'SEK'], ['NOK', 'NOK'], ['DKK', 'DKK'], ['PLN', 'PLN'], ['ZAR', 'ZAR'], ['\\$', '$'], ['%', '%']] as [string, string][]).map(([sign, u]): [RegExp, string] => [new RegExp(/^[A-Z]{3}$/.test(u) ? `${sign}|${code(u)}` : sign), u]);
/** A written number with its currency or percent sign: 1,240.00, 1.240,00, $96.10, 5 %, (12) for −12. */
export function amount(s: string): { v: number; unit: string } | null {
  let t = s.trim(), unit = '';
  if (!/\d/.test(t)) return null;
  for (const [re, u] of UNITS) if (re.test(t)) { t = t.replace(re, ' ').trim(); unit = u; break; }
  const neg = /^\(.*\)$/.test(t); if (neg) t = t.slice(1, -1).trim();
  t = t.replace(/^-\s+/, '-');
  /* an accounting negative with its minus after it (1,234.56-), and apostrophes that group thousands (1'234.56) */
  if (/^\d.*\d\s*-$/.test(t)) t = `-${t.slice(0, -1).trim()}`;
  t = t.replace(/(\d)['\u2019](?=\d{3})/g, '$1');
  if (dotGroups(t, unit)) t = t.replace('.', '');
  else if (/^-?\d{1,3}(\s\d{3})+([.,]\d+)?$/.test(t)) t = t.replace(/\s/g, '').replace(',', '.');
  /* (0,125 is a decimal: no thousands group starts with 0) */
  else if (/^-?(?!0+,)\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) || /^-?(?!0+,)\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/.test(t) || /^-?(\d+(\.\d+)?|\.\d+)$/.test(t)) t = t.replace(/,/g, '');
  else if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) || /^-?\d+,\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (!/^-?\d+(\.\d+)?e[+-]?\d{1,3}$/i.test(t)) return null;
  const v = Number(t); return Number.isFinite(v) ? { v: neg ? -Math.abs(v) : v, unit } : null;
}
export const num = (s: string): number | null => amount(s)?.v ?? null;
/** The units a column's numbers are written in. */
export const unitsOf = (xs: string[]) => [...new Set(xs.map(x => amount(x)?.unit).filter((u): u is string => !!u))];
/* a number that would not come back as it was written: a code with zeros in front, more digits than a number holds */
const isCode = (s: string) => /^-?0\d/.test(s) || s.replace(/\D/g, '').length > 15 || /^\d+(\.\d+)?e/i.test(s);
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/* (a month's whole name or its short one: "Market 5 2026" is no date) */
const MONTH = '((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?))', MDY = new RegExp(`^${MONTH}\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})$`, 'i'), DMY = new RegExp(`^(\\d{1,2})\\s+${MONTH}\\.?,?\\s+(\\d{4})$`, 'i');
const SLASHED = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/;
/** A date as YYYY-MM-DD: 2026-11-30, 30/11/2026, 11/30/2026, Nov 30 2026, 30 Nov 2026. One that reads both ways
 *  (03/04/2026) goes by `order` (this PC's when not given); null: it is left alone. A date that does not exist is none. */
export function isoDate(s: string, order: Order | null = localOrder()): string | null {
  const ok = (y: number, m: number, d: number) => (y > 1000 && y < 3000 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate() ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null);
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ]00:00(?::00(?:\.0+)?)?Z?)?$/.exec(s); if (m) return ok(+m[1], +m[2], +m[3]);
  m = SLASHED.exec(s); if (m) { const a = +m[1], b = +m[2]; return a > 12 || a === b ? ok(+m[3], b, a) : b > 12 ? ok(+m[3], a, b) : order === 'dmy' ? ok(+m[3], b, a) : order === 'mdy' ? ok(+m[3], a, b) : null; }
  m = MDY.exec(s); if (m && MONTHS[m[1].slice(0, 3).toLowerCase()]) return ok(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
  m = DMY.exec(s); if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) return ok(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
  return null;
}
/** How a column writes its dates: the order its own dates show (a 30 in front is a day), 'mixed' when they show both,
 *  'doubt' when every one reads both ways; null when none is written so. */
export function dateOrder(xs: string[]): Order | 'mixed' | 'doubt' | null {
  let d = false, mo = false, both = false;
  for (const x of xs) { const m = SLASHED.exec(x.trim()); if (!m) continue; const a = +m[1], b = +m[2]; if (a > 31 || b > 31 || (a > 12 && b > 12)) continue; if (a > 12) d = true; else if (b > 12) mo = true; else if (a !== b) both = true; }
  return d && mo ? 'mixed' : d ? 'dmy' : mo ? 'mdy' : both ? 'doubt' : null;
}
/** A column's own order, or the one given (this PC's) where it does not show; none for a column that has both. */
const orderFor = (xs: string[], given: Order = localOrder()): Order | null => { const o = dateOrder(xs); return o === 'dmy' || o === 'mdy' ? o : o === 'mixed' ? null : given; };

/* a heading that says dates: Date, Invoice date, Datum; not Date hours, nor Wert and Data, which head amounts too */
const DATE_WORD = /^(?:[\p{L}.]+\s+)?(?:date|datum|fecha|dato|dátum|tarih|valuta|buchungstag|buchungsdatum|rechnungsdatum|التاريخ|তারিখ|日期)(?:\s+(?:paid|due|sent|used|issued|of\s+\p{L}+|d['’e]\s*\p{L}+))?\s*[:.]?$/iu;
const DAY = /^(\d{1,2})\.(\d{1,2})\.?$/;
/** Whether a column of 02.10, 12.11 holds days and months and not amounts: every one can be a date, and the heading says
 *  so, or all have two digits each and a day has a zero in front (no one writes a price as 02.10); 12.05 with its zero in
 *  the month needs amounts with a decimal comma beside it. One answer for the whole column. */
export function dayColumn(heads: string[], cells: string[], commaBeside = false): boolean {
  const xs = cells.map(x => x.trim()).filter(Boolean);
  return xs.length > 0 && xs.every(x => { const m = DAY.exec(x); return !!m && +m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12; }) && ((xs.every(x => /^\d{2}\.\d{2}\.?$/.test(x)) && xs.some(x => (commaBeside ? /^0|\.0/ : /^0/).test(x))) || heads.some(h => DATE_WORD.test(h.trim())));
}

const index = new WeakMap<Row[], Map<string, Row>>();
/** A record by its id. */
export function rowOf(t: Table | undefined, id: string): Row | undefined {
  if (!t) return undefined;
  let m = index.get(t.rows); if (!m || m.size !== t.rows.length) { m = new Map(t.rows.map(r => [r.id, r])); index.set(t.rows, m); }
  return m.get(id);
}
const OPS: Op[] = ['empty', 'notempty', 'contains', 'notcontains', 'is', 'isnot', 'gt', 'lt'];
/** What a record is called: its first field. */
export const rowName = (t: Table, r: Row, base?: Base, deep = 0): string => toText(primary(t), r.v[primary(t).id] ?? null, deep < 3 ? base : undefined, deep + 1);
/** A value's parts as text: each tag, each linked record's name; one for the others. */
export function parts(f: Field, v: Value, base?: Base, deep = 0): string[] {
  if (Array.isArray(v)) { const t = f.type === 'link' ? base?.tables.find(x => x.id === f.link) : undefined; return t ? v.map(id => { const r = rowOf(t, id); return r ? rowName(t, r, base, deep) || '—' : id; }) : v; }
  const s = toText(f, v, base, deep); return s ? [s] : [];
}
/** A value as text, as a cell shows it (links by the names of the records they point at). */
export function toText(f: Field, v: Value, base?: Base, deep = 0): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean' || (f.type === 'check' && typeof v === 'number')) return v ? '✓' : '';
  if (Array.isArray(v)) return parts(f, v, base, deep).join(', ');
  if (isBlob(v)) return `(${blobSize(v as string)} bytes)`;
  if (typeof v === 'number' && (f.type === 'money' || f.unit)) {
    const n = f.type === 'money' ? v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v);
    return !f.unit ? n : f.unit === '%' ? `${n}%` : f.unit.length === 1 ? (v < 0 ? `-${f.unit}${n.slice(1)}` : `${f.unit}${n}`) : `${n} ${f.unit}`;
  }
  return String(v);
}
/** A value as text that reads back the same (a number in full, with its unit; 1.659 EUR as 1.6590, or it would be read as
 *  a thousand and more). */
export const rawText = (f: Field, v: Value, base?: Base) => (typeof v === 'number' && f.type !== 'check' ? `${v}${dotGroups(String(v), f.unit ?? '') ? '0' : ''}${f.unit ? (f.unit === '%' ? '%' : ` ${f.unit}`) : ''}` : toText(f, v, base));
/** The kind of field a column of written values looks like (for a table read from CSV, Excel or SQLite). */
export function guessType(values: string[], name = ''): FieldType {
  const xs = values.map(v => v.trim()).filter(Boolean);
  if (!xs.length) return 'text';
  const all = (re: RegExp | ((s: string) => boolean)) => xs.every(x => (typeof re === 'function' ? re(x) : re.test(x)));
  if (all(/^(true|false|yes|no|y|n|0|1|x|✓)$/i) && xs.some(x => /[a-z✓]/i.test(x))) return 'check';
  if (all(x => num(x) !== null)) {
    /* codes (007), several currencies in one column, or some of it percent: no one number field holds them as they are */
    const units = unitsOf(xs), pc = units.includes('%');
    if (units.length > 1 || (pc && !all(/%/)) || xs.some(isCode)) return 'text';
    if ((units.length && !pc) || (/amount|price|cost|total|paid|due|fee|balance|montant|prix|importe|precio/i.test(name) && xs.some(x => /[.,]\d\d$/.test(x)))) return 'money';
    return 'number';
  }
  if (dateOrder(xs) !== 'mixed' && all(x => isoDate(x) !== null)) return 'date';
  if (all(/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i)) return 'email';
  if (all(/^https?:\/\//i)) return 'url';
  const distinct = new Set(xs.map(x => x.toLowerCase()));
  if (/^(tags?|labels?|keywords?|étiquettes?|etiquetas?)$/i.test(name.trim())) return 'tags';
  /* a short list of repeated words (Status, Stage, Priority…) is a choice */
  if (/status|state|stage|priority|category|type|kind|statut|état|estado|prioridad|categor/i.test(name) && distinct.size <= Math.min(12, Math.max(2, xs.length - 1)) && all(x => x.length <= 30)) return 'select';
  if (xs.length >= 6 && distinct.size <= Math.max(2, Math.min(12, xs.length / 3)) && all(x => x.length <= 30)) return 'select';
  if (xs.some(x => x.length > 120)) return 'long';
  return 'text';
}

/* ---------------------------------------------------------------- views and queries */
const lower = (v: Value, f: Field, base?: Base) => toText(f, v, base).toLowerCase();
const blank = (v: Value | undefined) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
const empty = (v: Value) => blank(v) || v === false;
const isNum = (f: Field) => f.type === 'number' || f.type === 'money';
/** Whether a record passes one filter. One on a field that is gone lets no record through (its chip says why). */
export function passes(r: Row, t: Table, fl: Filter, base?: Base): boolean {
  const f = t.fields.find(x => x.id === fl.field); if (!f) return false;
  const v = r.v[f.id], want = (fl.value ?? '').trim(), low = want.toLowerCase();
  const has = () => lower(v, f, base).includes(low) || (typeof v === 'number' && String(v).includes(low));
  switch (fl.op) {
    case 'empty': return empty(v);
    case 'notempty': return !empty(v);
    case 'contains': return has();
    case 'notcontains': return !has();
    case 'is': return f.type === 'check' ? !!v === /^(1|true|yes|✓)$/i.test(want) : typeof v === 'number' && num(want) !== null ? v === num(want) : f.type === 'date' ? (v ?? '') === (isoDate(want) ?? want)
      : Array.isArray(v) ? parts(f, v, base).some(x => x.toLowerCase() === low) : lower(v, f, base) === low;
    case 'isnot': return !passes(r, t, { ...fl, op: 'is' }, base);
    case 'gt': case 'lt': {
      const a = typeof v === 'number' ? v : f.type === 'date' ? (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : null) : isNum(f) ? null : num(String(v ?? ''));
      const b = f.type === 'date' ? isoDate(want) : num(want);
      if (a === null || b === null) return false;
      return fl.op === 'gt' ? a > b : a < b;
    }
  }
  return false;
}
/** A table's records as a view shows them: filtered (all or any of its filters), then sorted. */
export function visible(t: Table, v: Pick<View, 'filters' | 'match' | 'sort'>, base?: Base, search = ''): Row[] {
  const fs = v.filters ?? [];
  let rows = fs.length ? t.rows.filter(r => (v.match === 'any' ? fs.some(fl => passes(r, t, fl, base)) : fs.every(fl => passes(r, t, fl, base)))) : t.rows.slice();
  if (search.trim()) { const q = search.trim().toLowerCase(); rows = rows.filter(r => t.fields.some(f => lower(r.v[f.id], f, base).includes(q))); }
  const words = new Intl.Collator(undefined, { numeric: true });
  for (const s of [...(v.sort ?? [])].reverse()) {
    const f = t.fields.find(x => x.id === s.field); if (!f) continue;
    /* empty ones, numbers by size, then words */
    const ks = new Map(rows.map(r => { const x = r.v[f.id]; return [r, typeof x === 'number' ? x : toText(f, x, base)] as const; })), rank = (k: string | number) => (k === '' ? 0 : typeof k === 'number' ? 1 : 2);
    /* (newest first keeps that order of kinds and turns round only the order within each: numbers stay before words) */
    rows.sort((a, b) => { const x = ks.get(a)!, y = ks.get(b)!, k = rank(x) - rank(y); if (k) return k; const c = typeof x === 'number' ? x - (y as number) : words.compare(x, y as string); return s.desc ? -c : c; });
  }
  return rows;
}

export type Agg = 'count' | 'sum' | 'avg' | 'min' | 'max';
export interface Query { table: string; filters: Filter[]; match: 'all' | 'any'; group?: string; aggs: { field?: string; fn: Agg }[]; sort?: { field: string; desc?: boolean }[] }
export interface Result { columns: string[]; rows: (string | number)[][]; /** filled values that are not numbers (or are in another currency), left out of its totals */ skipped?: number; /** its last row is the totals, not a record */ total?: boolean }
/** How many records a result holds (its totals row is not one). */
export const recordCount = (r: Result) => r.rows.length - (r.total ? 1 : 0);
/** What a result's columns are called. */
export interface Words { count: string; of: (fn: Agg, field: string) => string; empty: string }
const WORDS: Words = { count: 'Count', of: (fn, field) => `${fn[0].toUpperCase()}${fn.slice(1)} of ${field}`, empty: '(empty)' };
/** A query's answer: the records that pass, or (grouped) one line a group with its counts and sums. A date grouped
 *  goes by month; a link by the record it points at; tags by each tag. Groups are in order of name, or (`largest`) of
 *  the last total. */
export function runQuery(base: Base, q: Query & { largest?: boolean }, words = WORDS): Result {
  const t = base.tables.find(x => x.id === q.table); if (!t) return { columns: [], rows: [] };
  const rows = visible(t, { filters: q.filters, match: q.match, sort: q.sort }, base);
  const aggName = (a: Query['aggs'][number]) => (a.fn === 'count' ? words.count : words.of(a.fn, t.fields.find(x => x.id === a.field)?.name ?? '?'));
  const skipped = q.aggs.reduce((n, a) => n + (a.fn === 'count' || !a.field ? 0 : notNumbers(rows.map(r => r.v[a.field!]))), 0), more = skipped ? { skipped } : {};
  const g = t.fields.find(x => x.id === q.group);
  if (!g) {
    const cols = t.fields;
    const out: Result = { columns: cols.map(f => f.name), rows: rows.map(r => cols.map(f => (typeof r.v[f.id] === 'number' ? r.v[f.id] as number : toText(f, r.v[f.id], base)))), ...more };
    /* the count goes in the first column with no total of its own, so a sum in the first column never hides it */
    const own = (f: Field) => q.aggs.find(x => x.field === f.id && x.fn !== 'count'), countAt = cols.findIndex(f => !own(f));
    if (q.aggs.length) { out.rows.push(cols.map((f, i) => { const a = own(f); return a ? aggregate(rows.map(r => r.v[f.id]), a.fn) ?? '' : i === countAt ? `${rows.length}` : ''; })); out.total = true; }
    return out;
  }
  const groups = new Map<string, { name: string; rows: Row[] }>();
  for (const r of rows) for (const [k, name] of groupKeys(g, r.v[g.id], base)) { const x = groups.get(k); if (x) x.rows.push(r); else groups.set(k, { name, rows: [r] }); }
  const aggs = q.aggs.length ? q.aggs : [{ fn: 'count' as Agg }], order = new Intl.Collator(undefined, { numeric: true });
  const lines = [...groups.values()].sort((a, b) => order.compare(a.name, b.name)).map((x): (string | number)[] => [x.name || words.empty, ...aggs.map(a => (a.fn === 'count' ? x.rows.length : aggregate(x.rows.map(r => r.v[a.field!]), a.fn) ?? ''))]);
  const size = (l: (string | number)[]) => { const v = l[l.length - 1]; return typeof v === 'number' ? v : -Infinity; };
  if (q.largest) lines.sort((a, b) => (size(a) === size(b) ? 0 : size(b) - size(a)));
  return { columns: [g.name, ...aggs.map(aggName)], rows: lines, ...more };
}
/** The groups a value belongs to: each with what tells it apart (two customers may have one name) and what it is called. */
function groupKeys(f: Field, v: Value, base: Base): [string, string][] {
  if (f.type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}/.test(v)) return [[v.slice(0, 7), v.slice(0, 7)]];
  if (Array.isArray(v) && v.length) { const names = parts(f, v, base); return [...new Set(v)].map(k => [k, names[v.indexOf(k)]]); }
  const s = toText(f, v, base); return [[s, s]];
}
/** How many filled values a total leaves out, because they are not numbers. */
export const notNumbers = (vs: (Value | undefined)[]) => vs.reduce((n: number, v) => n + (blank(v) || typeof v === 'number' ? 0 : 1), 0);
/** A total of the numbers there are; null when there are none (a sum or an average of nothing is not 0). */
export function aggregate(vs: (Value | undefined)[], fn: Agg): number | null {
  if (fn === 'count') return vs.length;
  let n = 0, sum = 0, min = Infinity, max = -Infinity, lost = 0;
  for (const v of vs) if (typeof v === 'number') {
    n++; if (v < min) min = v; if (v > max) max = v;
    /* (what adding drops in the last digits is carried along) */
    const s = sum + v; lost += Math.abs(sum) >= Math.abs(v) ? sum - s + v : v - s + sum; sum = s;
  }
  if (!n) return null;
  sum += lost;
  return fn === 'min' ? min : fn === 'max' ? max : Number((fn === 'sum' ? sum : sum / n).toPrecision(15));
}

/* ---------------------------------------------------------------- duplicates and cleaning */
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[,;:'’‘"“”()_/!?-]+|\.(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim() || s.trim();
/** Records that are the same in the fields given (case, accents, spaces, and commas, dots, hyphens and the like aside; +,
 *  # and & count: C, C++ and C# are three): groups of two or more. */
export function duplicates(t: Table, fields: string[]): Row[][] {
  const fs = t.fields.filter(f => fields.includes(f.id)); if (!fs.length) return [];
  const by = new Map<string, Row[]>();
  for (const r of t.rows) {
    const ks = fs.map(f => { const v = r.v[f.id]; return blank(v) ? '' : typeof v === 'string' && !isBlob(v) ? norm(v) : JSON.stringify(v); });
    if (ks.every(k => !k)) continue;
    const k = JSON.stringify(ks), g = by.get(k); if (g) g.push(r); else by.set(k, [r]);
  }
  return [...by.values()].filter(g => g.length > 1);
}
/** What merging records into the first would lose: the fields where they say different things. */
export function conflicts(t: Table, rows: Row[], base?: Base): { field: Field; kept: string; lost: string[] }[] {
  const flat = (v: Value) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().toLowerCase() : v);
  return t.fields.flatMap(f => {
    if (f.type === 'tags' || f.type === 'link') return [];
    const vs = rows.map(r => r.v[f.id]).filter(v => !blank(v)), lost = vs.slice(1).filter(v => flat(v) !== flat(vs[0])), say = (v: Value) => (typeof v === 'boolean' ? (v ? '✓' : '☐') : toText(f, v, base));
    return lost.length ? [{ field: f, kept: say(vs[0]), lost: [...new Set(lost.map(say))] }] : [];
  });
}
/** Merges records into the first: its empty cells filled from the others, links to the others pointed at it, the others
 *  removed. Returns the database changed (a new object; the old one is the undo). */
export function merge(base: Base, tableId: string, ids: string[]): Base {
  const b = copyBase(base), t = b.tables.find(x => x.id === tableId)!;
  const [keep, ...rest] = ids.map(id => t.rows.find(r => r.id === id)!).filter(Boolean);
  if (!keep || !rest.length) return base;
  for (const r of rest) for (const f of t.fields) {
    const a = keep.v[f.id], c = r.v[f.id];
    if (blank(a) && !blank(c)) keep.v[f.id] = c;
    else if (Array.isArray(a) && Array.isArray(c)) keep.v[f.id] = [...new Set([...a, ...c])];
  }
  const gone = new Set(rest.map(r => r.id));
  t.rows = t.rows.filter(r => !gone.has(r.id));
  for (const ot of b.tables) for (const f of ot.fields) if (f.type === 'link' && f.link === tableId) for (const r of ot.rows) { const v = r.v[f.id]; if (Array.isArray(v) && v.some(x => gone.has(x))) r.v[f.id] = [...new Set(v.map(x => (gone.has(x) ? keep.id : x)))]; }
  b.updated = Date.now();
  return b;
}
export type Clean = 'trim' | 'title' | 'upper' | 'lower' | 'dates' | 'numbers';
/** Tidies one field's values; returns the database changed and how many cells changed. Dates that read both ways go by
 *  `given`; amounts in several currencies are left as they are (`units` names them). */
export function clean(base: Base, tableId: string, fieldId: string, how: Clean, given?: Order): { base: Base; changed: number; units?: string[] } {
  const b = copyBase(base), t = b.tables.find(x => x.id === tableId)!, f = t.fields.find(x => x.id === fieldId)!;
  const xs = t.rows.map(r => r.v[f.id]).filter((v): v is string => typeof v === 'string' && !isBlob(v)), order = orderFor(xs, given), units = how === 'numbers' ? [...new Set([...unitsOf(xs), ...(f.unit ? [f.unit] : [])])] : [];
  /* (percents beside plain numbers are two units) */
  const unit = units.length === 1 && (units[0] !== '%' || f.unit === '%' || (xs.every(x => amount(x)?.unit !== '') && t.rows.every(r => typeof r.v[f.id] !== 'number'))) ? units[0] : undefined;
  const one = how === 'numbers' ? new Map(dotDecimals(xs).map((x, i) => [xs[i], x])) : undefined;
  let changed = 0;
  for (const r of t.rows) {
    const v = r.v[f.id]; if (typeof v !== 'string' || isBlob(v)) continue;
    let w: Value = v;
    if (how === 'trim') w = v.replace(/\s+/g, ' ').trim();
    if (how === 'upper') w = v.toUpperCase();
    if (how === 'lower') w = v.toLowerCase();
    if (how === 'title') w = v.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, c: string) => a + c.toUpperCase());
    if (how === 'dates') w = isoDate(v.trim(), order) ?? v;
    if (how === 'numbers' && (!units.length || unit)) w = num(one?.get(v) ?? v) ?? v;
    if (w !== v) { r.v[f.id] = w; changed++; }
  }
  if (changed && unit) f.unit = unit;
  if (how === 'dates' && changed && t.rows.every(r => blank(r.v[f.id]) || (typeof r.v[f.id] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.v[f.id] as string)))) f.type = 'date';
  if (how === 'numbers' && changed && t.rows.every(r => blank(r.v[f.id]) || typeof r.v[f.id] === 'number')) f.type = f.type === 'money' || (unit && unit !== '%') ? 'money' : 'number';
  b.updated = Date.now();
  return { base: b, changed, ...(units.length && !unit ? { units } : {}) };
}
/** A field's values written again in its new kind. A link finds its records by name; what finds none is kept as it was
 *  written. */
export function retype(b: Base, t: Table, f: Field, nf: Field) {
  const said = t.rows.map(r => (isBlob(r.v[f.id]) ? '' : rawText(f, r.v[f.id] ?? null, b))), order = orderFor(said), units = unitsOf(said);
  if (isNum(nf) && !nf.unit && units.length === 1) nf.unit = units[0];
  const to = nf.type === 'link' ? b.tables.find(x => x.id === nf.link) : undefined, names = new Map<string, string>();
  for (const r of [...(to?.rows ?? [])].reverse()) names.set(rowName(to!, r, b).trim().toLowerCase(), r.id);
  const find = (x: string) => names.get(x.trim().toLowerCase());
  if (isNum(nf)) { const all = said.map(x => x.trim()), one = dotDecimals(all); one.forEach((x, i) => { if (x !== all[i] && typeof fromText(nf, x) === 'number') said[i] = x; }); }
  t.rows.forEach((r, i) => {
    if (isBlob(r.v[f.id])) return;
    r.v[nf.id] = nf.type !== 'link' ? fromText(nf, said[i], order) : said[i] && find(said[i]) ? [find(said[i])!] : (fromText(nf, said[i]) as string[]).map(x => find(x) ?? x);
  });
}

/** Takes a table out. Fields of other tables that link to it keep the names they showed, as text. */
export function dropTable(b: Base, id: string) {
  if (b.tables.length < 2) return;
  for (const t of b.tables) if (t.id !== id) t.fields.forEach((f, i) => {
    if (f.type !== 'link' || f.link !== id) return;
    const nf: Field = { id: f.id, name: f.name, type: 'text' }; retype(b, t, f, nf); t.fields[i] = nf;
  });
  b.tables = b.tables.filter(t => t.id !== id);
}

/* ---------------------------------------------------------------- tables from other places */
/** The columns whose dates all read both ways (03/04/2026): which way has to be asked. */
export function doubtfulDates(grid: string[][]): { name: string; example: string }[] {
  const [head = [], ...body] = grid;
  return head.flatMap((name, c) => { const col = body.map(r => r[c] ?? ''); return dateOrder(col) === 'doubt' && guessType(col, name) === 'date' ? [{ name, example: col.map(x => x.trim()).find(x => dateOrder([x]) === 'doubt')! }] : []; });
}
/** A table from rows of text (CSV, Excel, Collect, Your files): the first row its names, each column's kind guessed. */
export function tableFrom(name: string, grid: string[][], given?: Order): Table {
  const [head = [], ...body] = grid;
  const width = body.reduce((w, r) => Math.max(w, r.length), Math.max(head.length, 1)), orders: (Order | null)[] = [];
  const fields: Field[] = Array.from({ length: width }, (_, c) => {
    const col = body.map(r => r[c] ?? ''), type = guessType(col, head[c] ?? ''), units = type === 'money' || type === 'number' ? unitsOf(col) : [];
    const f: Field = { id: uid('f'), name: (head[c] ?? '').trim() || `Field ${c + 1}`, type, ...(units.length ? { unit: units[0] } : {}) };
    orders.push(orderFor(type === 'date' ? col : [], given));
    if (type === 'select') f.options = [...new Set(col.map(x => x.trim()).filter(Boolean))];
    if (type === 'tags') f.options = [...new Set(col.flatMap(x => x.split(/[,;]/)).map(x => x.trim()).filter(Boolean))];
    return f;
  });
  const kept = body.filter(r => r.some(x => x.trim())), cols = fields.map((f, c) => { const col = kept.map(r => r[c] ?? ''); return isNum(f) ? dotDecimals(col) : col; });
  const rows = kept.map((_, i) => ({ id: uid('r'), v: Object.fromEntries(fields.map((f, c) => [f.id, fromText(f, cols[c][i], orders[c])])) }));
  return { id: uid('t'), name: name.slice(0, 80) || 'Table', fields, rows, views: [{ id: uid('v'), name: 'Grid', kind: 'grid' }] };
}
/** A table as rows of text (names first), as Sheets and the project's workbooks take it. */
export function gridOf(t: Table, base?: Base): string[][] {
  return [t.fields.map(f => f.name), ...t.rows.map(r => t.fields.map(f => (typeof r.v[f.id] === 'number' ? String(r.v[f.id]) : toText(f, r.v[f.id], base))))];
}

const ISO: Record<string, string | undefined> = { '¥': 'JPY', $: undefined };
/** A table as cells for Sheets and Excel: each value with its format, so an amount keeps its currency and 5% stays 5%. A
 *  unit that is neither goes in the field's heading. */
export function cellsOf(t: Table, base?: Base): { text: string; look?: { fmt: 'currency' | 'percent'; cur?: string } }[][] {
  const looks = t.fields.map(f => (!f.unit || f.type === 'check' ? undefined : f.unit === '%' ? { fmt: 'percent' as const } : Object.hasOwn(ISO, f.unit) || /^[A-Z]{3}$/.test(f.unit) ? { fmt: 'currency' as const, ...(Object.hasOwn(ISO, f.unit) ? (ISO[f.unit] ? { cur: ISO[f.unit] } : {}) : { cur: f.unit }) } : undefined));
  const head = t.fields.map((f, i) => ({ text: sheetText(f.unit && !looks[i] ? `${f.name} (${f.unit})` : f.name) }));
  return [head, ...gridOf(t, base).slice(1).map((row, r) => row.map((text, c) => {
    const v = t.rows[r].v[t.fields[c].id], look = looks[c];
    if (typeof v !== 'number' || !look) return { text: sheetText(text) };
    return { text: String(look.fmt === 'percent' ? Number((v / 100).toPrecision(15)) : v), look };
  }))];
}

/** The lines a Live database has in the project's workbook: the ones it had, then the new records and fields. A deleted
 *  one's line stays empty, so every other value stays where documents look for it. */
export function linesOf(b: Base, had = b.lines): NonNullable<Base['lines']> {
  const add = (old: string[], now: string[]) => { const s = new Set(old); return [...old, ...now.filter(x => !s.has(x))]; };
  return { ...had, ...Object.fromEntries(b.tables.map(t => [t.id, { rows: add(had?.[t.id]?.rows ?? [], t.rows.map(r => r.id)), cols: add(had?.[t.id]?.cols ?? [], t.fields.map(f => f.id)) }])) };
}
/** A table as the project's workbook has it: each record and field on its own line (names first). */
export function liveGrid(t: Table, b: Base): string[][] {
  const l = linesOf(b)[t.id], fs = l.cols.map(id => t.fields.find(f => f.id === id));
  const out = [fs.map(f => f?.name ?? ''), ...l.rows.map(id => { const r = rowOf(t, id); return fs.map(f => (!f || !r ? '' : typeof r.v[f.id] === 'number' ? String(r.v[f.id]) : toText(f, r.v[f.id] ?? null, b))); })];
  while (out.length > 1 && out[out.length - 1].every(x => !x)) out.pop();
  return out;
}

/** A value as a cell of Sheets takes it: words that Sheets would read as a formula, or as a number that loses their
 *  zeros or last digits, are marked as words. */
export const sheetText = (v: string | number) => (typeof v === 'string' && (/^\s*[='+@]/.test(v) || (num(v) !== null && isCode(v.trim()))) ? `'${v}` : String(v));

/** A database as read back (from storage or a file), checked part by part. Nothing is cut short: what was kept comes back. */
export function cleanBase(o: unknown): Base | null {
  if (!o || typeof o !== 'object') return null;
  const x = o as Record<string, unknown>;
  if (typeof x.id !== 'string' || !/^[\w-]{1,60}$/.test(x.id) || !Array.isArray(x.tables)) return null;
  const id = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,60}$/.test(v) ? v : null);
  const val = (v: unknown): Value => (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : Array.isArray(v) ? v.filter(s => typeof s === 'string') as string[] : null);
  const tables = (x.tables as unknown[]).flatMap((tt): Table[] => {
    const t = tt as Record<string, unknown>; const tid = id(t?.id); if (!tid || !Array.isArray(t.fields)) return [];
    const fields = (t.fields as unknown[]).flatMap((ff): Field[] => { const f = ff as Record<string, unknown>, fid = id(f?.id); if (!fid) return []; const type = FIELD_TYPES.includes(f.type as FieldType) ? f.type as FieldType : 'text'; return [{ id: fid, name: String(f.name ?? '') || 'Field', type, ...(Array.isArray(f.options) ? { options: (f.options as unknown[]).filter(s => typeof s === 'string') as string[] } : {}), ...(id(f.link) ? { link: id(f.link)! } : {}), ...(typeof f.unit === 'string' && f.unit ? { unit: f.unit.slice(0, 12) } : {}) }]; });
    if (!fields.length) return [];
    const rows = (Array.isArray(t.rows) ? t.rows as unknown[] : []).flatMap((rr): Row[] => { const r = rr as Record<string, unknown>, rid = id(r?.id); if (!rid || !r.v || typeof r.v !== 'object') return []; const rv = r.v as Record<string, unknown>; return [{ id: rid, v: Object.fromEntries(fields.filter(f => f.id in rv).map(f => [f.id, val(rv[f.id])])) }]; });
    const views = (Array.isArray(t.views) ? t.views as unknown[] : []).flatMap((vv): View[] => { const v = vv as Record<string, unknown>, vid = id(v?.id); const kind = (['grid', 'kanban', 'calendar', 'gallery', 'form'] as ViewKind[]).find(k => k === v?.kind); if (!vid || !kind) return []; return [{ id: vid, name: String(v.name ?? '').slice(0, 80) || kind, kind, ...(Array.isArray(v.filters) ? { filters: (v.filters as Filter[]).filter(fl => fl && typeof fl.field === 'string' && OPS.includes(fl.op)).map(fl => ({ field: fl.field, op: fl.op, ...(typeof fl.value === 'string' ? { value: fl.value } : {}) })) } : {}), ...(v.match === 'any' ? { match: 'any' as const } : {}), ...(Array.isArray(v.sort) ? { sort: (v.sort as { field: string; desc?: boolean }[]).filter(s => s && typeof s.field === 'string').map(s => ({ field: s.field, ...(s.desc ? { desc: true } : {}) })) } : {}), ...(id(v.group) ? { group: id(v.group)! } : {}), ...(id(v.date) ? { date: id(v.date)! } : {}), ...(Array.isArray(v.hidden) ? { hidden: (v.hidden as unknown[]).filter(s => typeof s === 'string') as string[] } : {}) }]; });
    return [{ id: tid, name: String(t.name ?? '') || 'Table', fields, rows, views: views.length ? views : [{ id: uid('v'), name: 'Grid', kind: 'grid' }] }];
  });
  if (!tables.length) return null;
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => !!id(s)) : []);
  const lines = x.lines && typeof x.lines === 'object' ? Object.fromEntries(Object.entries(x.lines as Record<string, { rows?: unknown; cols?: unknown }>).filter(([k, l]) => id(k) && l).map(([k, l]) => [k, { rows: strs(l.rows), cols: strs(l.cols) }])) : undefined;
  return { id: x.id, name: String(x.name ?? '').slice(0, 120) || 'Database', tables, created: Number(x.created) || Date.now(), updated: Number(x.updated) || Date.now(), ...(x.live === true ? { live: true } : {}), ...(lines ? { lines } : {}) };
}
