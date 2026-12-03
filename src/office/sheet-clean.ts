// Sheets: cleaning data and working back from a result (1.1 Part 11). Removing duplicate rows, trimming spaces,
// changing case, splitting and joining columns, putting several files' rows on one sheet, Goal Seek, and the cells
// a formula reads (or that read a cell) for the formula arrows. The work on the cells is here, apart from the grid,
// so it can be tested on its own; office/sheet.ts draws the menus and asks.
import { key, unkey, shiftFormula, type Sheet } from './sheet-io';
import { mapRefs, type Val } from './formula';
import type { Box } from './sheet-data';

const isFormula = (raw: string | undefined) => !!raw && raw.startsWith('=');

/** Moves a row's cells and formatting within the columns of a box (a formula moved keeps working on its own row). */
function moveRow(s: Sheet, b: Box, from: number, to: number) {
  for (let c = b.c1; c <= b.c2; c++) {
    const kf = key(from, c), kt = key(to, c), raw = s.cells.get(kf), st = s.styles.get(kf);
    if (raw === undefined) s.cells.delete(kt); else s.cells.set(kt, isFormula(raw) && to !== from ? shiftFormula(raw, to - from, 0) : raw);
    if (st === undefined) s.styles.delete(kt); else s.styles.set(kt, st);
  }
}
function clearRow(s: Sheet, b: Box, r: number) { for (let c = b.c1; c <= b.c2; c++) { s.cells.delete(key(r, c)); s.styles.delete(key(r, c)); } }

/** The text a value is compared by: the same shown value is the same, letter case and spaces at the ends aside, as
 *  Excel's Remove Duplicates does (1 and "1" are the same; dates are their day numbers). */
const sameKey = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'string' ? v.trim().toLowerCase() : String(v));

/** Removes rows whose values in `cols` (all the box's columns when none) match an earlier row's; the rows below move
 *  up and the box's last rows are emptied. The header row, when there is one, stays. Returns how many went, or
 *  'merged' when merged cells are in the way. */
export function removeDuplicates(s: Sheet, b: Box, header: boolean, value: (r: number, c: number) => unknown, cols?: number[]): number | 'merged' {
  const from = b.r1 + (header ? 1 : 0);
  if ((s.merges ?? []).some(m => { const x = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(m); if (!x) return false; const r1 = Number(x[2]) - 1, r2 = Number(x[4]) - 1; return r2 >= from && r1 <= b.r2; })) return 'merged';
  const use = cols?.length ? cols.filter(c => c >= b.c1 && c <= b.c2) : Array.from({ length: b.c2 - b.c1 + 1 }, (_, k) => b.c1 + k);
  const seen = new Set<string>(), keep: number[] = [];
  for (let r = from; r <= b.r2; r++) {
    const k = use.map(c => sameKey(value(r, c))).join('\u0000');
    if (seen.has(k)) continue;
    seen.add(k); keep.push(r);
  }
  const gone = b.r2 - from + 1 - keep.length;
  if (!gone) return 0;
  keep.forEach((r, i) => { if (r !== from + i) moveRow(s, b, r, from + i); });
  for (let r = from + keep.length; r <= b.r2; r++) clearRow(s, b, r);
  return gone;
}

export type TextChange = 'trim' | 'upper' | 'lower' | 'proper';
/** Changes the text of the box's cells (not formulas, numbers or dates). Returns how many cells changed. */
export function changeText(s: Sheet, b: Box, how: TextChange, lang?: string): number {
  let n = 0;
  for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) {
    const k = key(r, c), raw = s.cells.get(k);
    if (!raw || isFormula(raw) || raw.startsWith("'") && how !== 'trim') continue;
    const out = how === 'trim' ? raw.replace(/[\s ]+/g, ' ').trim()
      : how === 'upper' ? raw.toLocaleUpperCase(lang)
      : how === 'lower' ? raw.toLocaleLowerCase(lang)
      /* each word's first letter capital, the rest small (Excel's PROPER) */
      : raw.toLocaleLowerCase(lang).replace(/(^|[^\p{L}\p{N}'’])(\p{L})/gu, (_m, a: string, l: string) => a + l.toLocaleUpperCase(lang));
    if (out === raw) continue;
    if (out === '') s.cells.delete(k); else s.cells.set(k, out);
    n++;
  }
  return n;
}

/** The pieces of a cell's text split at a separator (a quoted piece keeps its separators, as in a CSV line). */
export function splitText(text: string, sep: string): string[] {
  if (!sep) return [text];
  if (sep === ' ') return text.trim().split(/\s+/).filter(Boolean);
  const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' && (cur === '' || q)) { if (q && text[i + 1] === '"') { cur += '"'; i++; continue; } q = !q; continue; }
    if (!q && text.startsWith(sep, i)) { out.push(cur.trim()); cur = ''; i += sep.length - 1; continue; }
    cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** How many columns splitting column `c` of rows r1..r2 needs, and whether cells to its right would be written over. */
export function splitPlan(s: Sheet, c: number, r1: number, r2: number, sep: string): { width: number; covers: number } {
  let width = 1, covers = 0;
  for (let r = r1; r <= r2; r++) { const raw = s.cells.get(key(r, c)); if (raw && !isFormula(raw)) width = Math.max(width, splitText(raw, sep).length); }
  for (let r = r1; r <= r2; r++) for (let k = 1; k < width; k++) if ((s.cells.get(key(r, c + k)) ?? '') !== '') covers++;
  return { width: Math.min(width, 1000), covers };
}

/** Splits column `c` (rows r1..r2) at a separator into it and the columns to its right. Formulas stay as they are.
 *  Returns how many cells were split. */
export function splitColumn(s: Sheet, c: number, r1: number, r2: number, sep: string): number {
  let n = 0;
  const { width } = splitPlan(s, c, r1, r2, sep);
  for (let r = r1; r <= r2; r++) {
    const raw = s.cells.get(key(r, c)); if (!raw || isFormula(raw)) continue;
    const parts = splitText(raw, sep).slice(0, width);
    if (parts.length < 2) continue;
    parts.forEach((p, k) => { if (p === '') s.cells.delete(key(r, c + k)); else s.cells.set(key(r, c + k), p); });
    n++;
  }
  return n;
}

/** Joins each row's values in columns c1..c2 into column c1 with a separator (empty values left out), emptying the
 *  others. Values are joined as shown (`text`), so a formula's result is kept as text. Returns rows joined. */
export function joinColumns(s: Sheet, b: Box, sep: string, text: (r: number, c: number) => string): number {
  let n = 0;
  for (let r = b.r1; r <= b.r2; r++) {
    const parts: string[] = [];
    for (let c = b.c1; c <= b.c2; c++) { const v = text(r, c); if (v !== '') parts.push(v); }
    for (let c = b.c1 + 1; c <= b.c2; c++) s.cells.delete(key(r, c));
    if (!parts.length) { s.cells.delete(key(r, b.c1)); continue; }
    s.cells.set(key(r, b.c1), parts.join(sep)); n++;
  }
  return n;
}

/** Several files' rows as one table: the first file's header row on top (once), then every file's rows, with the file
 *  each row came from in a last column. A file whose header differs keeps its header row as data, said in `odd`. */
export function combineTables(files: { name: string; rows: string[][] }[], header: boolean, from = 'File'): { rows: string[][]; odd: string[] } {
  const out: string[][] = [], odd: string[] = [];
  const norm = (row: string[]) => row.map(x => x.trim().toLowerCase()).join('\u0000');
  let head: string[] | null = null;
  for (const f of files) {
    const rows = f.rows.filter(r => r.some(x => x !== ''));
    if (!rows.length) continue;
    let body = rows;
    if (header) {
      if (!head) { head = rows[0]; out.push([...head, from]); body = rows.slice(1); }
      else if (norm(rows[0]) === norm(head)) body = rows.slice(1);
      else odd.push(f.name);
    }
    for (const r of body) out.push([...r, f.name]);
  }
  /* every row as wide as the widest, so the file names line up in one column */
  const w = Math.max(0, ...out.map(r => r.length));
  return { rows: out.map(r => (r.length < w ? [...r.slice(0, -1), ...Array(w - r.length).fill(''), r[r.length - 1]] : r)), odd };
}

/** Goal Seek: the value for the changing cell that makes the formula's result `target`. `result(x)` works the formula
 *  out with x in the changing cell. Secant steps from the cell's value, falling back to halving a range found by
 *  widening; null when no value within reach gives it. */
export function goalSeek(result: (x: number) => Val, target: number, start: number, opts: { maxSteps?: number; tol?: number } = {}): number | null {
  const maxSteps = opts.maxSteps ?? 200, tol = opts.tol ?? 1e-7;
  const f = (x: number) => { const v = result(x); return typeof v === 'number' && Number.isFinite(v) ? v - target : NaN; };
  const close = (y: number) => Math.abs(y) <= tol * Math.max(1, Math.abs(target));
  let x0 = Number.isFinite(start) ? start : 0, y0 = f(x0);
  if (close(y0)) return x0;
  let x1 = x0 === 0 ? 1 : x0 * 1.01, y1 = f(x1);
  for (let i = 0; i < maxSteps && Number.isFinite(y0) && Number.isFinite(y1); i++) {
    if (close(y1)) return x1;
    if (y1 === y0) break;
    const x2 = x1 - y1 * (x1 - x0) / (y1 - y0);
    if (!Number.isFinite(x2) || Math.abs(x2) > 1e15) break;
    x0 = x1; y0 = y1; x1 = x2; y1 = f(x1);
  }
  /* a range where the result crosses the target, widened from the start, then halved */
  let lo = Number.isFinite(start) ? start : 0, hi = lo, ylo = f(lo), yhi = ylo, step = Math.max(1, Math.abs(lo));
  for (let i = 0; i < 60 && !(Number.isFinite(ylo) && Number.isFinite(yhi) && Math.sign(ylo) !== Math.sign(yhi)); i++) {
    lo -= step; hi += step; step *= 2; ylo = f(lo); yhi = f(hi);
    if (Math.abs(lo) > 1e15) return null;
  }
  if (!(Number.isFinite(ylo) && Number.isFinite(yhi)) || Math.sign(ylo) === Math.sign(yhi)) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2, ym = f(mid);
    if (!Number.isFinite(ym)) return null;
    if (close(ym)) return mid;
    if (Math.sign(ym) === Math.sign(ylo)) { lo = mid; ylo = ym; } else { hi = mid; }
  }
  return null;
}

export type Area = { sheet?: string; r1: number; c1: number; r2: number; c2: number };
/** The cells and ranges a formula reads (whole columns and rows are left out: they are not drawn). */
export function readsOf(f: string): Area[] {
  const out: Area[] = [];
  if (!f.startsWith('=')) return out;
  mapRefs(f, x => {
    if (x.kind === 'cell') {
      const b = x.b ?? x.a;
      out.push({ ...(x.sheet ? { sheet: x.sheet } : {}), r1: Math.min(x.a.r, b.r), c1: Math.min(x.a.c, b.c), r2: Math.max(x.a.r, b.r), c2: Math.max(x.a.c, b.c) });
    }
    return undefined;
  });
  return out;
}

/** The cells on `here` whose formulas read cell (r, c) of `sheet` (at most `max`). */
export function readersOf(book: Sheet[], here: string, sheet: string, r: number, c: number, max = 200): { sheet: string; r: number; c: number }[] {
  const out: { sheet: string; r: number; c: number }[] = [];
  for (const s of book) {
    if (s.name !== here) continue;
    for (const [k, raw] of s.cells) {
      if (!isFormula(raw)) continue;
      if (readsOf(raw).some(a => (a.sheet ?? s.name) === sheet && r >= a.r1 && r <= a.r2 && c >= a.c1 && c <= a.c2)) {
        const [rr, cc] = unkey(k);
        out.push({ sheet: s.name, r: rr, c: cc });
        if (out.length >= max) return out;
      }
    }
  }
  return out;
}
