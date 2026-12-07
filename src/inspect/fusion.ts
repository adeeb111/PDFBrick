// Document Fusion: the values Collect finds in PDFs, documents and workbooks (an invoice's total, a report's date)
// put into one workbook, "Fused values", kept in the project. From there they go where any workbook value goes: onto
// pages of Write documents, slides and drawings as live values, into web pages of Web Studio, and into Sheets itself.
// Fusing again (Rebuild) reads the sources again and writes the workbook again; a value keeps its cell (its file and
// its column), so every place that shows it sees the change, and nothing is changed there until the person approves
// it (Inspect ▸ Sources, or the bar in Web Studio).
import { key, newSheet, type Sheet } from '../office/sheet-io';
import type { Column, Row } from './collect';

/* each project's own: a document carried to another project must not find a value in that project's fused workbook (the
   plain name is the one the first projects have) */
export const FUSION_BOOK = 'fusion';
export const isFusion = (id: string) => id === FUSION_BOOK || /^fusion-[0-9a-z]{8,}$/.test(id);
export const newFusionId = () => `${FUSION_BOOK}-${[...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('')}`;
/** The sheet's lasting ids: a live value finds its sheet by them, whatever language the sheet's name is in. */
export const FUSED_SHEET = 'fused-values', WHERE_SHEET = 'fused-where';

/** Each row's lasting name: its file, with a number when a name has several rows (a file with a list, two files with one
 *  name). Among several, a row is known by what it says, not by its place: the old row it shares the most values with. One
 *  that shares none is a new row, unless it is the only one left on both sides; so a line put in above the others, or
 *  files opened in another order, never gives a place another line's value. */
function rowKeys(rows: Row[], labels: { key: string; label: string }[], before: { name: string; values: Map<string, string> }[]): string[] {
  const out: string[] = Array(rows.length).fill(''), taken = new Set(before.map(b => b.name));
  const by = new Map<string, number[]>();
  rows.forEach((r, i) => by.set(r.name, [...(by.get(r.name) ?? []), i]));
  const olds = new Map<string, typeof before>();
  for (const b of before) { const m = /^([\s\S]*) #\d+$/.exec(b.name), n = by.has(b.name) || !m ? b.name : m[1]; olds.set(n, [...(olds.get(n) ?? []), b]); }
  for (const [name, mine] of by) {
    const old = olds.get(name) ?? [];
    if (mine.length === 1 && old.length === 1) { out[mine[0]] = old[0].name; continue; }
    /* (a value every row of the name has, such as the invoice's number beside each of its lines, tells none apart) */
    const telling = labels.filter(l => mine.length < 2 || new Set(mine.map(i => rows[i].values.get(l.key) ?? '')).size > 1);
    const index = new Map<string, number[]>();
    old.forEach((o, j) => { for (const l of telling) { const v = o.values.get(l.label); if (v) { const k = `${l.label}\u0000${v}`; const x = index.get(k); if (x) x.push(j); else index.set(k, [j]); } } });
    const pairs: [number, number, number, number][] = [];
    mine.forEach((i, at) => {
      const same = new Map<number, number>();
      for (const l of telling) { const v = rows[i].values.get(l.key); if (!v) continue; const hit = index.get(`${l.label}\u0000${v}`) ?? []; for (const j of hit.length > 200 ? hit.filter(j => Math.abs(j - at) <= 100) : hit) same.set(j, (same.get(j) ?? 0) + 1); }
      for (const [j, n] of same) pairs.push([n, Math.abs(j - at), i, j]);
    });
    pairs.sort((x, y) => y[0] - x[0] || x[1] - y[1]);
    const used = new Set<number>();
    for (const [, , i, j] of pairs) if (!out[i] && !used.has(j)) { out[i] = old[j].name; used.add(j); }
    const left = mine.filter(i => !out[i]), free = old.filter((_, j) => !used.has(j));
    if (left.length === 1 && free.length === 1 && mine.length === old.length) { out[left[0]] = free[0].name; continue; }
    let n = 1;
    for (const i of left) { let k = name; while (taken.has(k)) k = `${name} #${++n}`; taken.add(k); out[i] = k; }
  }
  return out;
}

/** The fused workbook: a sheet of values (a row a file, a column a value, the file's name first) and a sheet of
 *  where each value was found. Rows and columns already in `prev` keep their places (new ones go at the end), so a
 *  value placed somewhere still points at the same thing after a rebuild; a value no longer found is left empty. The
 *  rows of a file that could not be read this time (`failed`) keep what they had. */
export function fuseBook(rows: Row[], given: Pick<Column, 'key' | 'label'>[], names: { sheet: string; where: string; file: string }, prev?: Sheet[], failed: string[] = []): Sheet[] {
  const old = prev?.find(s => s.id === FUSED_SHEET), oldWhere = prev?.find(s => s.id === WHERE_SHEET);
  /* (two columns with one name are told apart) */
  const usedLabels = new Set<string>();
  const cols = given.map(c => { let l = c.label, n = 1; while (usedLabels.has(l)) l = `${c.label} (${++n})`; usedLabels.add(l); return { key: c.key, label: l }; });
  const at = (s: Sheet | undefined, r: number, c: number) => s?.cells.get(key(r, c)) ?? '';
  /* the columns: those the workbook had (by label), then new ones */
  const oldCols: string[] = [];
  for (let c = 1; old && at(old, 0, c); c++) oldCols.push(at(old, 0, c));
  const labels = [...oldCols];
  for (const c of cols) if (!labels.includes(c.label)) labels.push(c.label);
  const byLabel = new Map(cols.map(c => [c.label, c.key]));
  /* the rows: those it had (by name), then new ones */
  const oldRows: string[] = [];
  for (let r = 1; old && at(old, r, 0); r++) oldRows.push(at(old, r, 0));
  const before = oldRows.map((name, i) => ({ name, values: new Map(oldCols.map((l, j) => [l, at(old, i + 1, j + 1)])) }));
  const gone = (name: string) => failed.some(f => name === f || (name.startsWith(`${f} #`) && /^\d+$/.test(name.slice(f.length + 2))));
  const keys = rowKeys(rows, cols, before), order = [...oldRows], rowAt = new Map(keys.map((k, i) => [k, rows[i]]));
  const had = new Set(order);
  for (const k of keys) if (!had.has(k)) order.push(k);
  const fused = newSheet(names.sheet), where = newSheet(names.where);
  fused.id = FUSED_SHEET; where.id = WHERE_SHEET; fused.freeze = true; where.freeze = true;
  fused.cells.set(key(0, 0), names.file); where.cells.set(key(0, 0), names.file);
  labels.forEach((l, i) => { fused.cells.set(key(0, i + 1), l); where.cells.set(key(0, i + 1), l); });
  for (const s of [fused, where]) for (let c = 0; c <= labels.length; c++) s.styles.set(key(0, c), { b: true });
  order.forEach((name, i) => {
    const r = i + 1, row = rowAt.get(name);
    fused.cells.set(key(r, 0), name); where.cells.set(key(r, 0), name);
    if (!row) {
      if (gone(name)) labels.forEach((_, j) => { const k = key(r, j + 1), v = old?.cells.get(k), w = oldWhere?.cells.get(k), st = old?.styles.get(k); if (v) fused.cells.set(k, v); if (st) fused.styles.set(k, st); if (w) where.cells.set(k, w); });
      return;
    }
    labels.forEach((l, j) => {
      const k = byLabel.get(l); if (!k) return;
      const v = row.values.get(k);
      /* (a value that looks like a formula is kept as words, never worked out) */
      if (v) { fused.cells.set(key(r, j + 1), v); if (/^[=+\-@]/.test(v) && isNaN(Number(v))) fused.styles.set(key(r, j + 1), { fmt: 'text' }); }
      const w = row.where.get(k); if (w) where.cells.set(key(r, j + 1), w);
    });
  });
  fused.colW.set(0, 220); where.colW.set(0, 220);
  return [fused, where];
}

/** Every value of the fused sheet with its place: for choosing one to put somewhere. */
export function fusedValues(book: Sheet[]): { r: number; c: number; file: string; label: string; value: string }[] {
  const s = book.find(x => x.id === FUSED_SHEET); if (!s) return [];
  const out: { r: number; c: number; file: string; label: string; value: string }[] = [];
  for (let r = 1; s.cells.get(key(r, 0)); r++) for (let c = 1; s.cells.get(key(0, c)); c++) {
    const v = s.cells.get(key(r, c)); if (v) out.push({ r, c, file: s.cells.get(key(r, 0))!, label: s.cells.get(key(0, c))!, value: v });
  }
  return out;
}

// ---------------------------------------------------------------- web pages
/** A live value in a web page: <span data-live="book|sheet id|row|column">value</span>. */
export const liveSpan = (book: string, sheetId: string, r: number, c: number, value: string) => `<span data-live="${book}|${sheetId}|${r}|${c}">${value.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!))}</span>`;
export function parseLive(attr: string): { book: string; sheetId: string; r: number; c: number } | null {
  const m = /^([\w-]{1,60})\|([\w-]{1,60})\|(\d{1,7})\|(\d{1,5})$/.exec(attr); return m ? { book: m[1], sheetId: m[2], r: Number(m[3]), c: Number(m[4]) } : null;
}
