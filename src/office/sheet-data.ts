// Sheets' Data menu: sorting rows and Excel's AutoFilter (1.1 Part 4c). The work on the cells is here, apart from the
// grid, so it can be tested on its own; office/sheet.ts draws the buttons and asks.
import { key, shiftFormula, type Sheet } from './sheet-io';
import { colName, colIndex } from './formula';

export type Box = { r1: number; c1: number; r2: number; c2: number };
const filled = (s: Sheet, r: number, c: number) => (s.cells.get(key(r, c)) ?? '') !== '';

/** The block of filled cells around a cell (Excel's current region): grown while a cell next to it is filled. */
export function currentRegion(s: Sheet, r: number, c: number, maxRows = 1_048_576, maxCols = 16_384): Box {
  const b = { r1: r, c1: c, r2: r, c2: c };
  for (let grew = true, guard = 0; grew && guard < 100_000; guard++) {
    grew = false;
    const rowHas = (rr: number) => { if (rr < 0 || rr >= maxRows) return false; for (let cc = Math.max(0, b.c1 - 1); cc <= Math.min(maxCols - 1, b.c2 + 1); cc++) if (filled(s, rr, cc)) return true; return false; };
    const colHas = (cc: number) => { if (cc < 0 || cc >= maxCols) return false; for (let rr = Math.max(0, b.r1 - 1); rr <= Math.min(maxRows - 1, b.r2 + 1); rr++) if (filled(s, rr, cc)) return true; return false; };
    if (rowHas(b.r1 - 1)) { b.r1--; grew = true; }
    if (rowHas(b.r2 + 1)) { b.r2++; grew = true; }
    if (colHas(b.c1 - 1)) { b.c1--; grew = true; }
    if (colHas(b.c2 + 1)) { b.c2++; grew = true; }
  }
  return b;
}

/** Whether a block's first row names its columns: words (or bold) over columns holding numbers or dates. */
export function hasHeader(s: Sheet, b: Box, value: (r: number, c: number) => unknown): boolean {
  if (b.r2 <= b.r1) return false;
  let words = 0, numsBelow = 0, bold = 0;
  for (let c = b.c1; c <= b.c2; c++) {
    const v = value(b.r1, c);
    if (typeof v === 'string' && v.trim()) words++;
    if (s.styles.get(key(b.r1, c))?.b) bold++;
    if (typeof value(b.r1 + 1, c) === 'number' && typeof v === 'string') numsBelow++;
  }
  return words === b.c2 - b.c1 + 1 && (numsBelow > 0 || (bold > 0 && ![...Array(b.c2 - b.c1 + 1)].some((_, k) => s.styles.get(key(b.r1 + 1, b.c1 + k))?.b)));
}

/** Excel's order: numbers (and dates), then words (letter case aside, in the language's order), then TRUE/FALSE,
 *  errors, and empty cells last whichever way. */
const rank = (v: unknown) => (typeof v === 'number' ? 0 : typeof v === 'string' && v !== '' ? 1 : typeof v === 'boolean' ? 2 : v === null || v === undefined || v === '' ? 4 : 3);
export function compareCells(a: unknown, b: unknown, desc: boolean, lang?: string): number {
  const ra = rank(a), rb = rank(b);
  if (ra === 4 || rb === 4) return ra === rb ? 0 : ra === 4 ? 1 : -1;
  let d = ra !== rb ? ra - rb : ra === 0 ? (a as number) - (b as number) : ra === 1 ? (a as string).localeCompare(b as string, lang, { sensitivity: 'base', numeric: true }) : ra === 2 ? Number(a) - Number(b) : 0;
  if (desc) d = -d;
  return d;
}

/** Sorts a block's rows (the header row stays on top) by one of its columns. Hidden rows stay where they are, as in
 *  Excel. A formula moved with its row works on that row's cells as before. Returns an error message, or ''. */
export function sortRows(s: Sheet, b: Box, col: number, desc: boolean, value: (r: number, c: number) => unknown, header: boolean, lang?: string): '' | 'merged' {
  const hid = new Set(s.hiddenRows ?? []), from = b.r1 + (header ? 1 : 0);
  if ((s.merges ?? []).some(m => { const x = boxOf(m); return x && x.r2 >= from && x.r1 <= b.r2 && x.c2 >= b.c1 && x.c1 <= b.c2; })) return 'merged';
  const rows: number[] = []; for (let r = from; r <= b.r2; r++) if (!hid.has(r)) rows.push(r);
  const keyed = rows.map((r, i) => ({ r, i, v: value(r, col) }));
  keyed.sort((x, y) => compareCells(x.v, y.v, desc, lang) || x.i - y.i);
  // each row's cells and formatting, taken out, then put in their new rows
  const take = (r: number) => { const out: { c: number; raw?: string; st?: ReturnType<Sheet['styles']['get']> }[] = []; for (let c = b.c1; c <= b.c2; c++) out.push({ c, raw: s.cells.get(key(r, c)), st: s.styles.get(key(r, c)) }); return out; };
  const taken = keyed.map(k => ({ from: k.r, cells: take(k.r) }));
  taken.forEach((row, i) => {
    const to = rows[i];
    for (const x of row.cells) {
      const k = key(to, x.c);
      if (x.raw === undefined) s.cells.delete(k); else s.cells.set(k, x.raw.startsWith('=') && to !== row.from ? shiftFormula(x.raw, to - row.from, 0) : x.raw);
      if (x.st === undefined) s.styles.delete(k); else s.styles.set(k, x.st);
    }
  });
  return '';
}

const boxOf = (ref: string): Box | null => {
  const m = /^([A-Z]{1,3})(\d+)(?::([A-Z]{1,3})(\d+))?$/.exec(ref); if (!m) return null;
  const a = { r: Number(m[2]) - 1, c: colIndex(m[1]) }, z = m[3] ? { r: Number(m[4]) - 1, c: colIndex(m[3]) } : a;
  return { r1: Math.min(a.r, z.r), c1: Math.min(a.c, z.c), r2: Math.max(a.r, z.r), c2: Math.max(a.c, z.c) };
};
export const refBox = boxOf;
export const boxRef = (b: Box) => `${colName(b.c1)}${b.r1 + 1}:${colName(b.c2)}${b.r2 + 1}`;

/** The values a filter column shows (as the cells show them), each once, in order, blanks last. */
export function columnValues(f: Box, c: number, text: (r: number, c: number) => string): string[] {
  const seen = new Set<string>();
  for (let r = f.r1 + 1; r <= f.r2; r++) seen.add(text(r, c));
  const list = [...seen].filter(v => v !== '').sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  return seen.has('') ? [...list, ''] : list;
}

/** Shows and hides the filter's rows as its columns say: a row stays shown when every filtered column shows one of
 *  the values chosen for it. Rows below the filter that were filled in since it was put on join it. Returns how many
 *  rows are hidden by it. */
export function applyFilter(s: Sheet, text: (r: number, c: number) => string, maxRows = 1_048_576): number {
  const f = s.filter && boxOf(s.filter.ref); if (!f) return 0;
  // the list grows with rows typed under it
  let r2 = f.r2; while (r2 + 1 < maxRows && [...Array(f.c2 - f.c1 + 1)].some((_, k) => filled(s, r2 + 1, f.c1 + k))) r2++;
  if (r2 !== f.r2) { f.r2 = r2; s.filter!.ref = boxRef(f); }
  const cols = (s.filter!.cols ?? []).filter(c => c.vals.length);
  const keep = new Set((s.hiddenRows ?? []).filter(r => r <= f.r1 || r > f.r2));
  let n = 0;
  for (let r = f.r1 + 1; r <= f.r2; r++) {
    const ok = cols.every(c => c.vals.includes(text(r, f.c1 + c.c)));
    if (!ok) { keep.add(r); n++; }
  }
  if (keep.size) s.hiddenRows = [...keep].sort((a, b) => a - b); else delete s.hiddenRows;
  return n;
}
