import { isCode, newSheet, key } from './sheet-io';
import { literal, literalAs } from './formula';
import { t, currentLang } from '../i18n/i18n';
// JSON into rows and columns for Sheets: a list of records becomes one row each, with nested
// fields as dotted column names (interfaces.0.name). Anything else becomes key / value rows.

type J = null | boolean | number | string | J[] | { [k: string]: J };
const isObj = (v: J): v is { [k: string]: J } => !!v && typeof v === 'object' && !Array.isArray(v);
const plain = (v: J) => v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
/* JSON has no dates of its own: text that is wholly an ISO 8601 date, with or without a time, is one */
const ISO = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/, isDate = (v: string) => typeof literalAs(v, 'date') === 'number';
/* other text a sheet would read as something else ("12E4", "00123", "1/2/2024"), and a date and time in UTC (…Z), is marked until the rows are made, so it
   is known from the number 120000 there (text that starts with the mark itself is marked too) */
const MARK = '\u0001';
const cell = (v: J) => (typeof v === 'string' && (v.startsWith(MARK) || /^\d{4}-.*Z$/.test(v) || (!ISO.test(v) && /^\s*[-+(.$€£¥\d]|^\s*(true|false)\s*$|^\s*#/i.test(v) && typeof literal(v) !== 'string')) ? MARK + v : plain(v));
/** A key that holds a dot itself is bracketed, so {"a.b":1} and {"a":{"b":2}} make two columns, not one. */
const part = (k: string) => (k.includes('.') ? `[${k}]` : k);

/** Flattens one record: { a: { b: 1 }, c: [2, 3] } → { "a.b": "1", "c": "2, 3" }. */
function flat(v: J, prefix: string, out: Map<string, string>, depth = 0) {
  // an empty object is still a field (settings: {}), shown as {}; objects nested up to 8 deep get a column per field
  if (isObj(v) && depth < 8 && Object.keys(v).length) { for (const [k, x] of Object.entries(v)) flat(x, prefix ? `${prefix}.${part(k)}` : part(k), out, depth + 1); return; }
  if (Array.isArray(v) && v.every(x => !x || typeof x !== 'object')) { out.set(prefix || 'value', v.length === 1 ? cell(v[0]) : v.map(plain).join(', ')); return; }
  // a short list inside a record is spread over columns (items.0.name, items.1.name); a longer one stays whole in one
  // cell as JSON, rather than making hundreds of columns
  if (Array.isArray(v) && depth < 8 && v.length <= 20) { v.forEach((x, i) => flat(x, `${prefix}.${i}`, out, depth + 1)); return; }
  out.set(prefix || 'value', cell(v));
}

/** JSON.parse that keeps whole numbers past 2^53 exactly as written (an ID 9007199254740993 stays that, as text). */
function parseExact(text: string): J {
  return JSON.parse(text, (_k, v, ctx?: { source?: string }) => (typeof v === 'number' && !Number.isSafeInteger(v) && ctx?.source && /^-?\d+$/.test(ctx.source) ? ctx.source : v));
}

/** Rows as a sheet (`text`: the cells that were text in the file, see jsonText): a whole number too long to keep exactly, a value written with leading zeros and text that
 *  starts with = are kept as text (never read as a number or run as a formula). */
export function jsonSheet(rows: string[][], name: string, text: [number, number][] = []) {
  const s = newSheet(name.slice(0, 31) || 'Sheet1');
  rows.forEach((r, ri) => r.forEach((v, ci) => {
    if (v === '') return;
    s.cells.set(key(ri, ci), v);
    if (/^=/.test(v) || isCode(v)) s.styles.set(key(ri, ci), { fmt: 'text' });
    if (ri === 0) s.styles.set(key(0, ci), { ...s.styles.get(key(0, ci)), b: true });
  }));
  for (const [r, c] of text) s.styles.set(key(r, c), { ...s.styles.get(key(r, c)), fmt: /Z$/.test(rows[r][c]) && isDate(rows[r][c]) ? 'date' : 'text' });
  s.freeze = true;
  return s;
}

/** The most columns records make before they are shown as record / field / value rows instead (a sheet of 3,000
 *  records with a field each of their own would be 9 million mostly empty cells), and the most rows kept. */
export const JSON_MAX_COLS = 1000, JSON_MAX_ROWS = 1_000_000;
/** What the last jsonRows left out or changed, for the person. */
export const jsonNotes: string[] = [];
/** The cells of the last jsonRows that were text in the file and look like a number, a date or true (row, column). */
export const jsonText: [number, number][] = [];

/** The table for a JSON text: header row first. Throws a plain message when it is not JSON. */
export function jsonRows(text: string): string[][] {
  jsonNotes.length = 0; jsonText.length = 0;
  let rows: string[][];
  // valid JSON nested thousands of levels deep runs the reader out of stack: that is said as it is, not as damage
  try { rows = tableOf(text); } catch (e) { if (e instanceof RangeError && /call stack/i.test(e.message)) throw new Error(t('it is nested too deeply to open here')); throw e; }
  if ((rows[0]?.length ?? 0) > 16_384) { jsonNotes.push(t('The data has {cols} columns; a sheet holds {max}, so the columns after that were left out.', { cols: rows[0].length.toLocaleString(currentLang()), max: (16_384).toLocaleString(currentLang()) })); for (const r of rows) r.length = Math.min(r.length, 16_384); }
  if (rows.length > JSON_MAX_ROWS + 1) { jsonNotes.push(t('The file has {rows} rows; the first {max} were opened.', { rows: (rows.length - 1).toLocaleString(currentLang()), max: JSON_MAX_ROWS.toLocaleString(currentLang()) })); rows.length = JSON_MAX_ROWS + 1; }
  rows.forEach((r, ri) => r.forEach((v, ci) => { if (v.startsWith(MARK)) { r[ci] = v.slice(1); jsonText.push([ri, ci]); } }));
  return rows;
}

function tableOf(text: string): string[][] {
  let v: J;
  try { v = parseExact(text.replace(/^﻿/, '')); } catch (e) { if (e instanceof RangeError) throw e; throw new Error(t('This is not valid JSON: {why}', { why: (e as Error).message })); }
  // { "items": [ … ] } with one list inside: use the list; the other fields ({ "version": 2 }) become columns on every row
  let meta: Map<string, string> | null = null;
  if (isObj(v)) {
    const entries = Object.entries(v), lists = entries.filter(([, x]) => Array.isArray(x) && x.some(isObj));
    // (however many other fields there are, as long as there are not so many that they are the data themselves)
    if (lists.length === 1 && entries.length <= 30) {
      const rest = entries.filter(([k]) => k !== lists[0][0]);
      if (rest.length) { meta = new Map(); flat(Object.fromEntries(rest), '', meta); }
      v = lists[0][1];
    }
  }
  if (Array.isArray(v) && v.some(isObj)) {
    const recs = v.map(x => { const m = new Map<string, string>(); flat(isObj(x) ? x : { value: x }, '', m); return m; });
    const seen = new Set<string>();
    for (const r of recs) for (const k of r.keys()) seen.add(k);
    if (seen.size > JSON_MAX_COLS) {
      jsonNotes.push(t('The records have {count} different fields, too many for columns, so each field is a row of its own (record, field, value).', { count: seen.size.toLocaleString(currentLang()) }));
      const out = [['record', 'field', 'value']];
      recs.forEach((r, i) => { for (const [k, x] of r) out.push([String(i + 1), k, x]); if (meta) for (const [k, x] of meta) out.push([String(i + 1), k, x]); });
      return out;
    }
    const cols = [...seen];
    if (meta) for (const [k, x] of meta) { const c = seen.has(k) ? `${k} (outside the list)` : k; cols.push(c); recs.forEach(r => r.set(c, x)); }
    return [cols, ...recs.map(r => cols.map(c => r.get(c) ?? ''))];
  }
  // a list of lists ([[1, 2], [3, 4]]) is a grid; a first row of words is its header
  if (Array.isArray(v) && v.length && v.every(x => Array.isArray(x) && x.every(y => !isObj(y) && !Array.isArray(y)))) {
    const rows = (v as J[][]).map(r => r.map(cell)), width = rows.reduce((w, r) => Math.max(w, r.length), 0);
    const head = (v[0] as J[]).every(x => typeof x === 'string' && x.trim() !== '' && isNaN(Number(x)));
    const pad = (r: string[]) => [...r, ...Array(width - r.length).fill('')];
    return head ? rows.map(pad) : [Array.from({ length: width }, (_, i) => t('Column {n}', { n: i + 1 })), ...rows.map(pad)];
  }
  if (Array.isArray(v)) return [['value'], ...v.map(x => [cell(x)])];
  if (isObj(v)) {
    // an object of records ({ "PE1": {…}, "PE2": {…} }) gets a column for its keys, named so it never takes the place
    // of a field the records have themselves ({ "router1": { "name": "Core" } } keeps both router1 and Core)
    const vals = Object.values(v);
    if (vals.length && vals.every(isObj)) {
      const fields = new Set(vals.flatMap(x => Object.keys(x as object)));
      const id = ['name', 'key', 'id', 'entry'].find(n => !fields.has(n)) ?? '(key)';
      return tableOf(JSON.stringify(Object.entries(v).map(([k, x]) => ({ [id]: k, ...(x as object) }))));
    }
    const m = new Map<string, string>(); flat(v, '', m);
    return [['key', 'value'], ...[...m].map(([k, x]) => [k, x])];
  }
  return [['value'], [cell(v)]];
}
