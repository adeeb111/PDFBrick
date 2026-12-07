// Document Fusion: the values Collect finds in PDFs, documents and workbooks (an invoice's total, a report's date)
// put into one workbook, "Fused values", kept in the project. From there they go where any workbook value goes: onto
// pages of Write documents, slides and drawings as live values, into web pages of Web Studio, and into Sheets itself.
// Fusing again (Rebuild) reads the sources again and writes the workbook again; a value keeps its cell (its file and
// its column), so every place that shows it sees the change, and nothing is changed there until the person approves
// it (Inspect ▸ Sources, or the bar in Web Studio).
import { key, newSheet, type Sheet } from '../office/sheet-io';
import type { Column, Row } from './collect';

export const FUSION_BOOK = 'fusion';
/** The sheet's lasting ids: a live value finds its sheet by them, whatever language the sheet's name is in. */
export const FUSED_SHEET = 'fused-values', WHERE_SHEET = 'fused-where';

/** A row's lasting name: its file, and which line of the file's list it is (a file with a list gives several rows). */
const rowKeys = (rows: Row[]) => { const seen = new Map<string, number>(); return rows.map(r => { const n = (seen.get(r.name) ?? 0) + 1; seen.set(r.name, n); return n > 1 ? `${r.name} #${n}` : r.name; }); };

/** The fused workbook: a sheet of values (a row a file, a column a value, the file's name first) and a sheet of
 *  where each value was found. Rows and columns already in `prev` keep their places (new ones go at the end), so a
 *  value placed somewhere still points at the same thing after a rebuild; a value no longer found is left empty. */
export function fuseBook(rows: Row[], cols: Pick<Column, 'key' | 'label'>[], names: { sheet: string; where: string; file: string }, prev?: Sheet[]): Sheet[] {
  const old = prev?.find(s => s.id === FUSED_SHEET);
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
  const keys = rowKeys(rows), order = [...oldRows];
  for (const k of keys) if (!order.includes(k)) order.push(k);
  const fused = newSheet(names.sheet), where = newSheet(names.where);
  fused.id = FUSED_SHEET; where.id = WHERE_SHEET; fused.freeze = true; where.freeze = true;
  fused.cells.set(key(0, 0), names.file); where.cells.set(key(0, 0), names.file);
  labels.forEach((l, i) => { fused.cells.set(key(0, i + 1), l); where.cells.set(key(0, i + 1), l); });
  for (const s of [fused, where]) for (let c = 0; c <= labels.length; c++) s.styles.set(key(0, c), { b: true });
  order.forEach((name, i) => {
    const r = i + 1, row = rows[keys.indexOf(name)];
    fused.cells.set(key(r, 0), name); where.cells.set(key(r, 0), name);
    if (!row) return;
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
