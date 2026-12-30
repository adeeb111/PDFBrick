// Sheets: cleaning data and working back from a result (1.1 Part 11). Removing duplicate rows, trimming spaces,
// changing case, splitting and joining columns, putting several files' rows on one sheet, Goal Seek, and the cells
// a formula reads (or that read a cell) for the formula arrows. The work on the cells is here, apart from the grid,
// so it can be tested on its own; office/sheet.ts draws the menus and asks.
import { key, unkey, isCode, isLive, type Sheet } from './sheet-io';
import { mapRefs, colIndex, type Val } from './formula';
import type { Box } from './sheet-data';
import { structured } from './sheet-table';

const isFormula = (raw: string | undefined) => !!raw && raw.startsWith('=');


/** The text a value is compared by: the same shown value is the same, letter case and spaces at the ends aside, as
 *  Excel's Remove Duplicates does (1 and "1" are the same; dates are their day numbers). */
const sameKey = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'string' ? v.trim().toLowerCase() : String(v));

/** Removes rows whose values in `cols` (all the box's columns when none) match an earlier row's; the rows below move
 *  up and the box's last rows are emptied. The header row, when there is one, stays, and so do empty rows. Formulas
 *  keep pointing at the same cells, as when Excel deletes rows: a reference to a row that moved follows it, and one to
 *  a row taken out becomes #REF! (`others`: the workbook's other sheets, whose references to this one follow too).
 *  Returns how many went, or 'merged' when merged cells are in the way. */
export function removeDuplicates(s: Sheet, b: Box, header: boolean, value: (r: number, c: number) => unknown, cols?: number[], others: Sheet[] = []): number | 'merged' {
  const from = b.r1 + (header ? 1 : 0);
  if ((s.merges ?? []).some(m => { const x = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(m); if (!x) return false; const r1 = Number(x[2]) - 1, r2 = Number(x[4]) - 1, c1 = colIndex(x[1]), c2 = colIndex(x[3]); return r2 >= from && r1 <= b.r2 && c2 >= b.c1 && c1 <= b.c2; })) return 'merged';
  const use = cols?.length ? cols.filter(c => c >= b.c1 && c <= b.c2) : Array.from({ length: b.c2 - b.c1 + 1 }, (_, k) => b.c1 + k);
  const seen = new Set<string>(), keep: number[] = [];
  for (let r = from; r <= b.r2; r++) {
    const vals = use.map(c => sameKey(value(r, c)));
    /* an empty row is never a duplicate: it stays where it is */
    if (vals.every(v => v === '')) { keep.push(r); continue; }
    const k = vals.join('\u0000');
    if (seen.has(k)) continue;
    seen.add(k); keep.push(r);
  }
  const gone = b.r2 - from + 1 - keep.length;
  if (!gone) return 0;
  /* the box's rows taken out and put back in their new places, as they are (references are dealt with below) */
  const rows = keep.map(r => { const out: { raw?: string; st?: ReturnType<Sheet['styles']['get']> }[] = []; for (let c = b.c1; c <= b.c2; c++) out.push({ raw: s.cells.get(key(r, c)), st: s.styles.get(key(r, c)) }); return out; });
  for (let r = from; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) { s.cells.delete(key(r, c)); s.styles.delete(key(r, c)); }
  rows.forEach((row, i) => row.forEach((x, k) => { const kk = key(from + i, b.c1 + k); if (x.raw !== undefined) s.cells.set(kk, x.raw); if (x.st !== undefined) s.styles.set(kk, x.st); }));
  /* each reference into the box's moved rows follows its row */
  const newOf = new Map(keep.map((r, i) => [r, from + i]));
  /* (the file's notes and links belong to the cells: saving back moves them with their rows, and takes those of removed rows out) */
  const went = Array.from({ length: b.r2 - from + 1 }, (_, i): [number, number] => [from + i, newOf.get(from + i) ?? -1]).filter(([a, z]) => a !== z);
  s.moves = [...(s.moves ?? []), { sort: went, c1: b.c1, c2: b.c2 }];
  const inBox = (c: number) => c >= b.c1 && c <= b.c2;
  const moved = (r: number) => r >= from && r <= b.r2;
  const after = (r: number) => { for (const k of keep) if (k >= r) return newOf.get(k)!; return null; };
  const before = (r: number) => { let out: number | null = null; for (const k of keep) { if (k > r) break; out = newOf.get(k)!; } return out; };
  const fix = (f: string, here: boolean) => mapRefs(f, x => {
    if (x.kind !== 'cell' || x.sheet2 !== undefined) return undefined;
    if (x.sheet !== undefined ? x.sheet.toLowerCase() !== s.name.toLowerCase() : !here) return undefined;
    const a = x.a, z = x.b ?? x.a;
    if (!inBox(a.c) || !inBox(z.c)) return undefined;
    if (!x.b) { if (!moved(a.r)) return undefined; const n = newOf.get(a.r); return n === undefined ? '#REF!' : { ...x, a: { ...a, r: n } }; }
    const lo = Math.min(a.r, z.r), hi = Math.max(a.r, z.r);
    if (hi < from || lo > b.r2) return undefined;
    /* an end in a row taken out goes to the nearest row kept inside the range (past the box: the box's new end) */
    const n1 = moved(lo) ? after(lo) ?? (hi > b.r2 ? from + keep.length : null) : lo, n2 = moved(hi) ? before(hi) ?? (lo < from ? from - 1 : null) : hi;
    if (n1 === null || n2 === null || n1 > n2) return '#REF!';
    return { ...x, a: { ...a, r: a.r <= z.r ? n1 : n2 }, b: { ...z, r: a.r <= z.r ? n2 : n1 } };
  });
  for (const [k, raw] of s.cells) if (isLive(s, k, raw)) { const f = fix(raw, true); if (f !== raw) s.cells.set(k, f); }
  /* and so do the names, the rules (colours by value, what may be typed), the small charts and the filter */
  const bare = (f: string, here: boolean) => fix(`=${f.replace(/^=/, '')}`, here).slice(1);
  const rules = <T extends { ref: string; f?: string[] }>(list: T[]): T[] => list.flatMap(q => { const ref = q.ref.split(/\s+/).map(x => bare(x, true)).filter(x => !x.includes('#REF!')).join(' '); return ref ? [{ ...q, ref, ...(q.f ? { f: q.f.map(x => bare(x, true)) } : {}) }] : []; });
  if (s.cf) s.cf = rules(s.cf);
  if (s.valid) s.valid = rules(s.valid);
  if (s.filter) { const ref = bare(s.filter.ref, true); if (!ref.includes('#REF!')) s.filter = { ...s.filter, ref }; }
  for (const o of [s, ...others.filter(x => x !== s)]) {
    const here = o === s;
    if (o.names) for (const [n, v] of Object.entries(o.names)) o.names[n] = bare(v, here);
    if (o.sparks) for (const sp of o.sparks) { const src = bare(sp.src, here); if (!src.includes('#REF!')) sp.src = src; }
    if (!here) for (const q of [...o.cf ?? [], ...o.valid ?? []]) if (q.f) q.f = q.f.map(x => bare(x, false));
  }
  for (const o of others) if (o !== s) for (const [k, raw] of o.cells) if (isLive(o, k, raw)) { const f = fix(raw, false); if (f !== raw) o.cells.set(k, f); }
  return gone;
}

/** References to cells of one row (columns c1 to c2) of a sheet, from any sheet's formulas, made to point at another
 *  row: a row moved as a whole (a table's total row after Remove duplicates). */
export function followRow(book: Sheet[], s: Sheet, from: number, to: number, c1: number, c2: number) {
  for (const o of book) for (const [k, raw] of o.cells) {
    if (!isLive(o, k, raw)) continue;
    const f = mapRefs(raw, x => {
      if (x.kind !== 'cell' || x.sheet2 !== undefined) return undefined;
      if (x.sheet !== undefined ? x.sheet.toLowerCase() !== s.name.toLowerCase() : o !== s) return undefined;
      const at = (e: typeof x.a) => (e.r === from && e.c >= c1 && e.c <= c2 ? { ...e, r: to } : e);
      const a = at(x.a), b = x.b && at(x.b);
      return a === x.a && b === x.b ? undefined : { ...x, a, ...(b ? { b } : {}) };
    });
    if (f !== raw) o.cells.set(k, f);
  }
}

export type TextChange = 'trim' | 'upper' | 'lower' | 'proper';
/** Changes the text of the box's cells (not formulas, numbers or dates). Returns how many cells changed. */
export function changeText(s: Sheet, b: Box, how: TextChange, lang?: string): number {
  let n = 0;
  for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) {
    const k = key(r, c), whole = s.cells.get(k);
    if (!whole || isFormula(whole)) continue;
    /* (a ' at the start marks text and is not part of it) */
    const mark = whole.startsWith("'") ? "'" : '', raw = whole.slice(mark.length);
    /* (unlike Excel's TRIM, which folds only the plain space, tabs and non-breaking spaces fold too, as pasted web text has them; the lines of a cell with several stay) */
    const out = how === 'trim' ? raw.split('\n').map(l => l.replace(/[ \t\u00a0]+/g, ' ').trim()).join('\n').trim()
      /* (ß stays ß in capitals, as Excel's UPPER keeps it: SS could not be made small again) */
      : how === 'upper' ? raw.replace(/ß/g, '\uE000').toLocaleUpperCase(lang).replace(/\uE000/g, 'ß')
      : how === 'lower' ? raw.toLocaleLowerCase(lang)
      /* each word's first letter capital, the rest small (Excel's PROPER) */
      : raw.toLocaleLowerCase(lang).replace(/(^|[^\p{L}\p{M}\p{N}'’])(\p{L})/gu, (_m, a: string, l: string) => a + l.toLocaleUpperCase(lang));
    if (out === raw) continue;
    if (out === '') s.cells.delete(k); else s.cells.set(k, mark + out);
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
  let width = 1, covers = 0; const most = Math.min(1000, 16_384 - c);
  for (let r = r1; r <= r2; r++) { const raw = s.cells.get(key(r, c)); if (raw && !isLive(s, key(r, c), raw)) width = Math.min(most, Math.max(width, splitText(raw, sep).length)); }
  /* only the rows that split write to the right, and each only as far as its own pieces go */
  for (let r = r1; r <= r2; r++) { const raw = s.cells.get(key(r, c)); if (!raw || isLive(s, key(r, c), raw)) continue; const n = Math.min(width, splitText(raw, sep).length); if (n < 2) continue; for (let k = 1; k < n; k++) if ((s.cells.get(key(r, c + k)) ?? '') !== '') covers++; }
  return { width, covers };
}

/** Splits column `c` (rows r1..r2) at a separator into it and the columns to its right. Formulas stay as they are.
 *  Returns how many cells were split. */
export function splitColumn(s: Sheet, c: number, r1: number, r2: number, sep: string): number {
  let n = 0;
  const { width } = splitPlan(s, c, r1, r2, sep);
  for (let r = r1; r <= r2; r++) {
    const raw = s.cells.get(key(r, c)); if (!raw || isLive(s, key(r, c), raw)) continue;
    /* (past the last column there is room for, the rest stays together in it: nothing is lost) */
    const all = splitText(raw, sep), parts = all.length > width ? [...all.slice(0, width - 1), all.slice(width - 1).join(sep)] : all;
    if (parts.length < 2) continue;
    /* a piece that starts with = is text from the cell, so it stays text: never a live formula; so does a code (a card
       number, 00123), whose digits a number would lose */
    parts.forEach((p, k) => { if (p === '') s.cells.delete(key(r, c + k)); else { s.cells.set(key(r, c + k), p); if (p.startsWith('=') || isCode(p)) s.styles.set(key(r, c + k), { ...s.styles.get(key(r, c + k)), fmt: 'text' }); } });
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
    const joined = parts.join(sep);
    s.cells.set(key(r, b.c1), joined); n++;
    /* (kept as text, as said: a joined value that starts with = is never run) */
    if (joined.startsWith('=') || isCode(joined)) s.styles.set(key(r, b.c1), { ...s.styles.get(key(r, b.c1)), fmt: 'text' });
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
      else {
        /* the same columns in another order are put in the first file's order */
        const at = head.map(h => rows[0].findIndex(x => x.trim().toLowerCase() === h.trim().toLowerCase()));
        if (rows[0].length === head.length && at.every(i => i >= 0) && new Set(at).size === at.length) body = rows.slice(1).map(r => at.map(i => r[i] ?? ''));
        else odd.push(f.name);
      }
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
  /* a range where the result crosses the target: values tried along each side of the start (closely towards 0, then
     further and further out), and the first two neighbours whose results lie either side of it; then halved */
  const s0 = Number.isFinite(start) ? start : 0, mag = Math.max(1, Math.abs(s0)), xs = new Set<number>([s0]);
  for (let i = 1; i <= 40; i++) { xs.add(s0 - (s0 || 1) * i / 40); xs.add(s0 + (s0 || 1) * i / 40); }
  for (let i = 1; i <= 50; i++) { xs.add(s0 + mag * 2 ** i); xs.add(s0 - mag * 2 ** i); }
  const tried = [...xs].sort((a, b) => Math.abs(a - s0) - Math.abs(b - s0)).map(x => ({ x, y: f(x) })).sort((a, b) => a.x - b.x);
  let lo = NaN, hi = NaN, ylo = NaN, best = Infinity;
  for (let i = 0; i + 1 < tried.length; i++) {
    const a = tried[i], b = tried[i + 1];
    if (!Number.isFinite(a.y) || !Number.isFinite(b.y) || Math.sign(a.y) === Math.sign(b.y)) continue;
    /* (a jump across a pole, as 1/x at 0, is no answer: the nearer to the start the better) */
    const d = Math.min(Math.abs(a.x - s0), Math.abs(b.x - s0));
    if (d < best) { best = d; lo = a.x; hi = b.x; ylo = a.y; }
  }
  if (!Number.isFinite(lo)) return null;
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
export function readsOf(f: string, whole = false): Area[] {
  const out: Area[] = [];
  if (!f.startsWith('=')) return out;
  mapRefs(f, x => {
    const sh = x.sheet ? { sheet: x.sheet } : {};
    if (x.kind === 'cell') {
      const b = x.b ?? x.a;
      out.push({ ...sh, r1: Math.min(x.a.r, b.r), c1: Math.min(x.a.c, b.c), r2: Math.max(x.a.r, b.r), c2: Math.max(x.a.c, b.c) });
    }
    /* whole columns (A:A) and rows (3:5), when asked: they read every cell in them */
    else if (whole && x.kind === 'col') out.push({ ...sh, r1: 0, r2: 1_048_575, c1: Math.min(x.a.c, x.b!.c), c2: Math.max(x.a.c, x.b!.c) });
    else if (whole && x.kind === 'row') out.push({ ...sh, c1: 0, c2: 16_383, r1: Math.min(x.a.r, x.b!.r), r2: Math.max(x.a.r, x.b!.r) });
    return undefined;
  });
  return out;
}
/** A formula with its table columns and defined names written as the cells they stand for, so what it reads is seen. */
export function plainRefs(f: string, book: Sheet[], here: { sheet: string; r: number; c: number }): string {
  if (!f.startsWith('=')) return f;
  const names = book.find(s => s.name === here.sheet)?.names;
  const named = (x: string) => x.replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'|(?<![\p{L}\p{N}_.\\$])[\p{L}_\\][\p{L}\p{N}_.\\]*(?![\p{L}\p{N}_.\\(![])/gu, m => { const to = names && Object.hasOwn(names, m.toUpperCase()) ? names[m.toUpperCase()] : undefined; return to === undefined ? m : `(${to.replace(/^=/, '')})`; });
  /* (a name can stand for another; one that stands for itself ends) */
  if (names) for (let i = 0; i < 5 && f.length < 20_000; i++) { const n = named(f); if (n === f) break; f = n; }
  if (!f.includes('[')) return f;
  try { return structured(f, book.flatMap(s => (s.tables ?? []).map(t => ({ sheet: s.name, t }))), here, (s, r, c) => book.find(b => b.name === s)?.cells.get(key(r, c)) ?? ''); } catch { return f; }
}
/** Whether a reference's sheet is this sheet (written with no sheet, or its name in any letter case). */
export const sameSheet = (a: Area, here: string) => !a.sheet || a.sheet.toLowerCase() === here.toLowerCase();

/** The cells on `here` whose formulas read cell (r, c) of `sheet` (at most `max`). */
export function readersOf(book: Sheet[], here: string, sheet: string, r: number, c: number, max = 200): { sheet: string; r: number; c: number }[] {
  const out: { sheet: string; r: number; c: number }[] = [];
  for (const s of book) {
    if (s.name !== here) continue;
    for (const [k, raw] of s.cells) {
      if (!isFormula(raw)) continue;
      const [rr, cc] = unkey(k);
      if (readsOf(plainRefs(raw, book, { sheet: s.name, r: rr, c: cc }), true).some(a => (a.sheet ?? s.name).toLowerCase() === sheet.toLowerCase() && r >= a.r1 && r <= a.r2 && c >= a.c1 && c <= a.c2)) {
        out.push({ sheet: s.name, r: rr, c: cc });
        if (out.length >= max) return out;
      }
    }
  }
  return out;
}
