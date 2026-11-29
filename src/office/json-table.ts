// JSON into rows and columns for Sheets: a list of records becomes one row each, with nested
// fields as dotted column names (interfaces.0.name). Anything else becomes key / value rows.

type J = null | boolean | number | string | J[] | { [k: string]: J };
const isObj = (v: J): v is { [k: string]: J } => !!v && typeof v === 'object' && !Array.isArray(v);
const cell = (v: J) => v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
/** A key that holds a dot itself is bracketed, so {"a.b":1} and {"a":{"b":2}} make two columns, not one. */
const part = (k: string) => (k.includes('.') ? `[${k}]` : k);

/** Flattens one record: { a: { b: 1 }, c: [2, 3] } → { "a.b": "1", "c": "2, 3" }. */
function flat(v: J, prefix: string, out: Map<string, string>, depth = 0) {
  // an empty object is still a field (settings: {}), shown as {}
  if (isObj(v) && depth < 4 && Object.keys(v).length) { for (const [k, x] of Object.entries(v)) flat(x, prefix ? `${prefix}.${part(k)}` : part(k), out, depth + 1); return; }
  if (Array.isArray(v) && v.every(x => !x || typeof x !== 'object')) { out.set(prefix || 'value', v.map(cell).join(', ')); return; }
  if (Array.isArray(v) && depth < 4 && v.length <= 20) { v.forEach((x, i) => flat(x, `${prefix}.${i}`, out, depth + 1)); return; }
  out.set(prefix || 'value', cell(v));
}

/** JSON.parse that keeps whole numbers past 2^53 exactly as written (an ID 9007199254740993 stays that, as text). */
function parseExact(text: string): J {
  return JSON.parse(text, (_k, v, ctx?: { source?: string }) => (typeof v === 'number' && !Number.isSafeInteger(v) && ctx?.source && /^-?\d+$/.test(ctx.source) ? ctx.source : v));
}

/** The table for a JSON text: header row first. Throws a plain message when it is not JSON. */
export function jsonRows(text: string): string[][] {
  let v: J;
  try { v = parseExact(text.replace(/^﻿/, '')); } catch (e) { throw new Error(`This is not valid JSON: ${(e as Error).message}`); }
  // { "items": [ … ] } with one list inside: use the list; the other fields ({ "version": 2 }) become columns on every row
  let meta: Map<string, string> | null = null;
  if (isObj(v)) {
    const entries = Object.entries(v), lists = entries.filter(([, x]) => Array.isArray(x) && x.some(isObj));
    if (lists.length === 1 && entries.length <= 3) {
      const rest = entries.filter(([k]) => k !== lists[0][0]);
      if (rest.length) { meta = new Map(); flat(Object.fromEntries(rest), '', meta); }
      v = lists[0][1];
    }
  }
  if (Array.isArray(v) && v.some(isObj)) {
    const recs = v.map(x => { const m = new Map<string, string>(); flat(isObj(x) ? x : { value: x }, '', m); return m; });
    const cols: string[] = [];
    for (const r of recs) for (const k of r.keys()) if (!cols.includes(k)) cols.push(k);
    if (meta) for (const [k, x] of meta) { const c = cols.includes(k) ? `${k} (outside the list)` : k; cols.push(c); recs.forEach(r => r.set(c, x)); }
    return [cols, ...recs.map(r => cols.map(c => r.get(c) ?? ''))];
  }
  if (Array.isArray(v)) return [['value'], ...v.map(x => [cell(x)])];
  if (isObj(v)) {
    // an object of records ({ "PE1": {…}, "PE2": {…} }) gets a column for its keys, named so it never takes the place
    // of a field the records have themselves ({ "router1": { "name": "Core" } } keeps both router1 and Core)
    const vals = Object.values(v);
    if (vals.length && vals.every(isObj)) {
      const fields = new Set(vals.flatMap(x => Object.keys(x as object)));
      const id = ['name', 'key', 'id', 'entry'].find(n => !fields.has(n)) ?? '(key)';
      return jsonRows(JSON.stringify(Object.entries(v).map(([k, x]) => ({ [id]: k, ...(x as object) }))));
    }
    const m = new Map<string, string>(); flat(v, '', m);
    return [['key', 'value'], ...[...m].map(([k, x]) => [k, x])];
  }
  return [['value'], [cell(v)]];
}
