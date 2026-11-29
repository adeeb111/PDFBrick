// JSON into rows and columns for Sheets: a list of records becomes one row each, with nested
// fields as dotted column names (interfaces.0.name). Anything else becomes key / value rows.

type J = null | boolean | number | string | J[] | { [k: string]: J };
const isObj = (v: J): v is { [k: string]: J } => !!v && typeof v === 'object' && !Array.isArray(v);
const cell = (v: J) => v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);

/** Flattens one record: { a: { b: 1 }, c: [2, 3] } → { "a.b": "1", "c": "2, 3" }. */
function flat(v: J, prefix: string, out: Map<string, string>, depth = 0) {
  if (isObj(v) && depth < 4) { for (const [k, x] of Object.entries(v)) flat(x, prefix ? `${prefix}.${k}` : k, out, depth + 1); return; }
  if (Array.isArray(v) && v.every(x => !x || typeof x !== 'object')) { out.set(prefix || 'value', v.map(cell).join(', ')); return; }
  if (Array.isArray(v) && depth < 4 && v.length <= 20) { v.forEach((x, i) => flat(x, `${prefix}.${i}`, out, depth + 1)); return; }
  out.set(prefix || 'value', cell(v));
}

/** The table for a JSON text: header row first. Throws a plain message when it is not JSON. */
export function jsonRows(text: string): string[][] {
  let v: J;
  try { v = JSON.parse(text.replace(/^﻿/, '')); } catch (e) { throw new Error(`This is not valid JSON: ${(e as Error).message}`); }
  // { "items": [ … ] } with one list inside: use the list
  if (isObj(v)) { const lists = Object.values(v).filter(x => Array.isArray(x) && x.some(isObj)); if (lists.length === 1 && Object.keys(v).length <= 3) v = lists[0]; }
  if (Array.isArray(v) && v.some(isObj)) {
    const recs = v.map(x => { const m = new Map<string, string>(); flat(isObj(x) ? x : { value: x }, '', m); return m; });
    const cols: string[] = [];
    for (const r of recs) for (const k of r.keys()) if (!cols.includes(k)) cols.push(k);
    return [cols, ...recs.map(r => cols.map(c => r.get(c) ?? ''))];
  }
  if (Array.isArray(v)) return [['value'], ...v.map(x => [cell(x)])];
  if (isObj(v)) {
    // an object of records ({ "PE1": {…}, "PE2": {…} }) gets a name column
    const vals = Object.values(v);
    if (vals.length && vals.every(isObj)) return jsonRows(JSON.stringify(Object.entries(v).map(([k, x]) => ({ name: k, ...(x as object) }))));
    const m = new Map<string, string>(); flat(v, '', m);
    return [['key', 'value'], ...[...m].map(([k, x]) => [k, x])];
  }
  return [['value'], [cell(v)]];
}
