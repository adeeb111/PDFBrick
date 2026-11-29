// Line-by-line comparison for "Compare files": rows for a side-by-side view, with changed
// lines paired up so the words that differ inside them can be marked.
import { myers, type Part } from './diff';

export interface Side { n: number; text: string }
export type Row =
  | { k: 'same'; a: Side; b: Side }
  | { k: 'chg'; a: Side; b: Side; words: Part[] }
  | { k: 'del'; a: Side }
  | { k: 'add'; b: Side };

export interface Options { ignoreSpace?: boolean; ignoreCase?: boolean }
export const MAX_LINES = 60_000;

/** Rows comparing `a` (the base) with `b`. Lines are matched by their key under the options. */
export function lineRows(a: string[], b: string[], o: Options = {}): Row[] {
  const key = (t: string) => { let k = o.ignoreSpace ? t.replace(/\s+/g, ' ').trim() : t; if (o.ignoreCase) k = k.toLowerCase(); return k; };
  const ka = a.map(key), kb = b.map(key);
  const parts = a.length + b.length > 2 * MAX_LINES ? [...ka.map(s => ({ k: 'del' as const, s })), ...kb.map(s => ({ k: 'add' as const, s }))] : myers(ka, kb);
  const rows: Row[] = [];
  let i = 0, j = 0, dels: Side[] = [], adds: Side[] = [];
  const settle = () => {
    // a removed line followed by an added one is shown as one changed line
    const pairs = Math.min(dels.length, adds.length);
    for (let x = 0; x < pairs; x++) rows.push({ k: 'chg', a: dels[x], b: adds[x], words: inLine(dels[x].text, adds[x].text) });
    for (const d of dels.slice(pairs)) rows.push({ k: 'del', a: d });
    for (const d of adds.slice(pairs)) rows.push({ k: 'add', b: d });
    dels = []; adds = [];
  };
  for (const p of parts) {
    if (p.k === 'same') { settle(); rows.push({ k: 'same', a: { n: i + 1, text: a[i] }, b: { n: j + 1, text: b[j] } }); i++; j++; }
    else if (p.k === 'del') { dels.push({ n: i + 1, text: a[i] }); i++; }
    else { adds.push({ n: j + 1, text: b[j] }); j++; }
  }
  settle();
  return rows;
}

/** How many lines were added, removed and changed. */
export function tally(rows: Row[]) {
  let added = 0, removed = 0, changed = 0;
  for (const r of rows) { if (r.k === 'add') added++; else if (r.k === 'del') removed++; else if (r.k === 'chg') changed++; }
  return { added, removed, changed, same: rows.length - added - removed - changed };
}

/** The words that differ between two versions of a line; spaces are kept exactly. */
function inLine(a: string, b: string): Part[] {
  const tok = (t: string) => t.match(/\s+|[^\s]+/g) ?? [];
  const out: Part[] = [];
  for (const p of myers(tok(a), tok(b))) { const l = out[out.length - 1]; if (l && l.k === p.k) l.s += p.s; else out.push({ ...p }); }
  return out;
}
