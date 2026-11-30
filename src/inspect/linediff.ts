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

/** Rows comparing `a` (the base) with `b`. Lines are matched by their key under the options. */
export function lineRows(a: string[], b: string[], o: Options = {}): Row[] {
  const key = (t: string) => { let k = o.ignoreSpace ? t.replace(/\s+/g, ' ').trim() : t; if (o.ignoreCase) k = k.toLowerCase(); return k; };
  const ka = a.map(key), kb = b.map(key);
  // the same lines at the start and the end are matched first; only what lies between is compared line by line, so
  // two long files that differ a little (or not at all) are not reported as changed throughout
  let pre = 0, suf = 0;
  while (pre < ka.length && pre < kb.length && ka[pre] === kb[pre]) pre++;
  while (suf < ka.length - pre && suf < kb.length - pre && ka[ka.length - 1 - suf] === kb[kb.length - 1 - suf]) suf++;
  const ma = ka.slice(pre, ka.length - suf), mb = kb.slice(pre, kb.length - suf);
  const same = (s: string) => ({ k: 'same' as const, s });
  const middle = anchored(ma, mb);
  const parts = [...ka.slice(0, pre).map(same), ...middle, ...ka.slice(ka.length - suf).map(same)];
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

/**
 * A long middle is split at lines that occur exactly once on each side and in the same order (patience diff); only
 * the stretches between them go to the line-by-line comparison. A big file with changes spread through it is then
 * matched line for line, instead of being reported as all removed and all added.
 */
const SMALL = 1500;
function anchored(a: string[], b: string[], depth = 0): Part[] {
  if (a.length + b.length <= SMALL) return myers(a, b);
  const count = (l: string[]) => { const m = new Map<string, number>(); l.forEach((s, i) => m.set(s, m.has(s) ? -1 : i)); return m; };
  const ca = count(a), cb = count(b);
  const pairs: [number, number][] = [];
  for (const [s, i] of ca) { const j = cb.get(s); if (i >= 0 && j !== undefined && j >= 0) pairs.push([i, j]); }
  pairs.sort((x, y) => x[0] - y[0]);
  // the longest run of those pairs that is in order on both sides (patience sorting)
  const tails: number[] = [], prev = new Array<number>(pairs.length).fill(-1);
  pairs.forEach(([, j], p) => {
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[tails[mid]][1] < j) lo = mid + 1; else hi = mid; }
    if (lo) prev[p] = tails[lo - 1];
    tails[lo] = p;
  });
  const chain: [number, number][] = [];
  for (let p = tails.length ? tails[tails.length - 1] : -1; p >= 0; p = prev[p]) chain.push(pairs[p]);
  chain.reverse();
  // no common unique line at all: too different to pair up line by line, so shown as removed and added
  if (!chain.length || depth > 8) return [...a.map(s => ({ k: 'del' as const, s })), ...b.map(s => ({ k: 'add' as const, s }))];
  const out: Part[] = [];
  let i = 0, j = 0;
  for (const [x, y] of chain) {
    out.push(...anchored(a.slice(i, x), b.slice(j, y), depth + 1));
    out.push({ k: 'same', s: a[x] });
    i = x + 1; j = y + 1;
  }
  out.push(...anchored(a.slice(i), b.slice(j), depth + 1));
  return out;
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
