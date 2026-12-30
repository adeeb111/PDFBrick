// Document Factory: one document with {{placeholders}} plus a spreadsheet makes one PDF per row
// (letters, invoices, certificates, labels). The placeholders are the spreadsheet's column names.
import { PDFDocument } from 'pdf-lib';
import { dropPageScripts } from '../../core/page-scripts';
import type { ToolContext } from '../types';
import { insist } from '../../core/controller';
import { drawings } from '../../draw/store';
import { saveDrawingsOp } from '../../draw/pdf';
import { layoutPages } from '../../text/layout';
import { flowFrame, documentOp, flowSize } from '../../office/flow';
import { replaceInPage } from '../../text/replace';
import { emptyPage, type DPage } from '../../draw/model';
import { t, tn } from '../../i18n/i18n';

const SLOT = /\{\{\s*([^{}]+?)\s*\}\}/g;
const MAX_ROWS = 2000;

/** The placeholder names used in a document's text. */
export function placeholders(pages: Map<number, DPage>): string[] {
  const found = new Set<string>();
  const scan = (s: string) => { for (const m of s.matchAll(SLOT)) found.add(m[1]); };
  for (const p of pages.values()) {
    p.frames.forEach(f => scan(f.html.replace(/<[^>]+>/g, '')));
    [...p.texts, ...p.boxes, ...p.notes].forEach(t => scan((t as { text: string }).text));
    p.tables.forEach(t => t.rows.flat().forEach(scan));
  }
  return [...found];
}

/** The rows of a spreadsheet as text: the first row names the columns. */
export async function readRows(file: { name: string; bytes: Uint8Array }): Promise<{ head: string[]; rows: string[][] }> {
  const io = await import('../../office/sheet-io');
  const { bookCalc, filled, shownText } = await import('../../office/book-calc');
  let book: import('../../office/sheet-io').Sheet[];
  if (/\.(xlsx|xlsm)$/i.test(file.name)) book = io.readXlsx(file.bytes);
  else {
    const text = (await import('../../formats/registry')).decodeText(file.bytes), s = io.newSheet('Sheet1');
    // every cell is text: a CSV holds values, and its rows go into documents as typed (1.250 must not become 1.25)
    io.parseDelimited(text, io.guessSeparator(text, file.name)).forEach((r, ri) => r.forEach((v, ci) => { if (v === '') return; s.cells.set(io.key(ri, ci), v); s.styles.set(io.key(ri, ci), { fmt: 'text' }); }));
    book = [s];
  }
  const sheet = book[0];
  if (!sheet) return { head: [], rows: [] };
  const calc = bookCalc(() => book);
  const { rows, cols } = filled(calc, sheet);
  const cell = (r: number, c: number) => shownText(calc, sheet, r, c);
  const head = Array.from({ length: cols }, (_, c) => cell(0, c).trim());
  const out: string[][] = [];
  for (let r = 1; r < rows; r++) { const row = head.map((_, c) => cell(r, c)); if (row.some(v => v.trim())) out.push(row); }
  return { head, rows: out };
}

/** The template's pages with one row's values put in. */
export function fill(pages: Map<number, DPage>, head: string[], row: string[]): Map<number, DPage> {
  const out = new Map<number, DPage>(), low = (s: string) => s.trim().toLowerCase();
  /* every placeholder in one look over the page, whatever the number of columns (the first of two columns of one name) */
  const at = new Map<string, number>(); head.forEach((h, c) => { if (h.trim() && !at.has(low(h))) at.set(low(h), c); });
  const names = [...at.keys()].sort((a, b) => b.length - a.length).map(h => h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), find = new RegExp(`\\{\\{\\s*(?:${names.join('|')})\\s*\\}\\}`, 'gi');
  for (const [i, p] of pages) {
    const q = structuredClone(p);
    if (names.length) replaceInPage(q, find, m => { const c = at.get(low(m.slice(2, -2))); return c === undefined ? m : row[c] ?? ''; });
    out.set(i, q);
  }
  return out;
}

/** Rows (counted from 0 under the header) with an empty cell for a placeholder in use. */
export function checkRows(head: string[], rows: string[][], slots: string[]) {
  const cols = slots.map(sl => ({ sl, k: head.findIndex(h => h.toLowerCase() === sl.toLowerCase()) })).filter(c => c.k >= 0);
  const blank: { row: number; cols: string[] }[] = [];
  rows.forEach((r, i) => { const empty = cols.filter(c => !(r[c.k] ?? '').trim()).map(c => c.sl); if (empty.length) blank.push({ row: i, cols: empty }); });
  return { blank };
}

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);

/** A plain PDF as a template: each line of its own text holding a {{placeholder}} becomes an editable copy over the
 *  original (white cover, closest font), so the same filling works as for typed text boxes. */
async function fromPdfText(ctx: ToolContext, id: string): Promise<Map<number, DPage>> {
  const { pageLines, lineCopy } = await import('../../text/pdf-lines');
  const rev = ctx.controller.current(id), key = `${id}#factory`, out = new Map<number, DPage>();
  await ctx.renderer.sync(key, rev.id, rev.bytes);
  try {
    for (let i = 0; i < rev.pageCount; i++) {
      const lines = (await pageLines(key, i)).filter(l => { SLOT.lastIndex = 0; return SLOT.test(l.text); });
      if (!lines.length) continue;
      const p = emptyPage();
      for (const l of lines) { const c = lineCopy(l); p.covers.push(c.cover); p.frames.push(c.frame); }
      out.set(i, p);
    }
  } finally { await ctx.renderer.close(key); }
  return out;
}

export async function run(ctx: ToolContext) {
  const id = ctx.docId!;
  let pages = drawings.allPages(id), slots = placeholders(pages);
  if (!slots.length) { pages = await fromPdfText(ctx, id); slots = placeholders(pages); }
  if (!slots.length) {
    ctx.toast(t('No placeholders found. Type them like {{Name}} or {{Amount}} into the document, a text box, or the PDF itself; each must match a column name in your spreadsheet.'), 'bad');
    return;
  }
  const [file] = await ctx.pickFiles('.xlsx,.xlsm,.csv,.tsv', false);
  if (!file) return;
  const { head, rows } = await readRows(file);
  if (!rows.length) { ctx.toast(t('{name} has no rows under its column names.', { name: file.name }), 'bad'); return; }
  const lower = head.map(h => h.toLowerCase()), missing = slots.filter(s => !lower.includes(s.toLowerCase()));
  // checked before anything is made: rows with an empty cell a placeholder uses, and names used twice
  const check = checkRows(head, rows.slice(0, MAX_ROWS), slots);
  const v = await ctx.form(t('Document Factory ({n} rows)', { n: Math.min(rows.length, MAX_ROWS) }), [
    { k: 'note', text: `${t('Fills {slots} from {name}.', { slots: slots.map(s => `{{${s}}}`).join(', '), name: file.name })}${missing.length ? ` ${t('No column for {names}: left as they are.', { names: missing.join(', ') })}` : ''}${rows.length > MAX_ROWS ? ` ${t('Only the first {n} rows are used.', { n: MAX_ROWS })}` : ''}` },
    ...(check.blank.length ? [{ k: 'note' as const, text: tn(check.blank.length, '{n} row has an empty cell a placeholder needs: {rows}. Row numbers are as in the spreadsheet.', '{n} rows have an empty cell a placeholder needs: {rows}. Row numbers are as in the spreadsheet.', { rows: `${check.blank.slice(0, 6).map(b => t('row {n} ({cols})', { n: b.row + 2, cols: b.cols.join(', ') })).join('; ')}${check.blank.length > 6 ? t(' and {n} more', { n: check.blank.length - 6 }) : ''}` }) }] : []),
    ...(check.blank.length ? [{ k: 'select' as const, id: 'blanks', label: 'Rows with empty cells', value: 'make', options: [['make', 'Make them anyway'], ['skip', 'Leave them out']] as [string, string][] }] : []),
    { k: 'select', id: 'out', label: 'Make', value: 'each', options: [['each', 'One PDF per row (in a zip)'], ['one', 'One PDF with every row'], ['print', 'One PDF with every row, then print it (labels, cards, certificates)']] },
    { k: 'select', id: 'name', label: 'Name each file by', value: head.find(Boolean) ?? '', options: [['', 'Row number'], ...head.filter(Boolean).map(h => [h, h] as [string, string])] },
  ], 'Make files');
  if (!v) return;
  if (v.out === 'print') insist(id, 'print');
  const skip = new Set(v.blanks === 'skip' ? check.blank.map(b => b.row) : []);
  const base = ctx.controller.current(id).bytes, flow = flowFrame(pages.get(0));
  const paper = flow ? (() => { const [w, h] = flowSize(flow.flow); return { w, h }; })() : null;
  const files: { name: string; bytes: Uint8Array }[] = [];
  const nameCol = v.name ? head.indexOf(String(v.name)) : -1, used = new Map<string, number>();
  ctx.toast(t('Making {n} files…', { n: Math.min(rows.length, MAX_ROWS) }));
  for (const [i, row] of rows.slice(0, MAX_ROWS).entries()) {
    if (skip.has(i)) continue;
    const filled = fill(pages, head, row);
    const op = paper ? await documentOp(filled, 'flatten', paper) : saveDrawingsOp(filled, 'flatten', await layoutPages(filled));
    const bytes = await op.run(base);
    let name = safeName(nameCol >= 0 ? row[nameCol] : '') || t('Row {n}', { n: i + 1 });
    const n = (used.get(name) ?? 0) + 1; used.set(name, n); if (n > 1) name = `${name} (${n})`;
    files.push({ name: `${name}.pdf`, bytes });
    if (i % 10 === 9) await new Promise(r => setTimeout(r, 0)); /* keep the window responsive */
  }
  if (!files.length) { ctx.toast(t('Every row was left out, so nothing was made.'), 'bad'); return; }
  if (v.out === 'one' || v.out === 'print') {
    const doc = await PDFDocument.create();
    for (const f of files) { const src = await PDFDocument.load(f.bytes), copied = await doc.copyPages(src, src.getPageIndices()); dropPageScripts(copied); copied.forEach(p => doc.addPage(p)); }
    if (v.out === 'print') {
      // opened as a tab first, so closing Print Studio without printing does not lose what was made
      const all = await doc.save(), stem = ctx.controller.get(id).name.replace(/\.pdf$/i, '');
      await ctx.openAsNew(`${stem} (all rows).pdf`, all);
      if (document.querySelector('.printdlg')) { ctx.toast(t('Made one PDF with {n} filled copies; it opened as a new tab. Print Studio is already open: close it, then print the new tab.', { n: files.length }), 'bad'); return; }
      const { printBytes } = await import('../../app/print');
      ctx.toast(t('Made {n} filled copies (also open as a new tab). Choose how to print them; for labels, pick Labels and cards, then One page a label.', { n: files.length }));
      await printBytes(`${stem} (${files.length} rows)`, all);
      return;
    }
    await ctx.openAsNew(`${ctx.controller.get(id).name.replace(/\.pdf$/i, '')} (all rows).pdf`, await doc.save());
    ctx.toast(t('Made one PDF with {n} filled copies. It opened as a new tab.', { n: files.length }));
  } else {
    await ctx.saveFiles(files, `${ctx.controller.get(id).name.replace(/\.pdf$/i, '')} (filled).zip`);
    ctx.toast(tn(files.length, 'Made {n} PDF.', 'Made {n} PDFs.'));
  }
}
