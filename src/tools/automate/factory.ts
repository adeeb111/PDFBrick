// Document Factory: one document with {{placeholders}} plus a spreadsheet makes one PDF per row
// (letters, invoices, certificates, labels). The placeholders are the spreadsheet's column names.
import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { drawings } from '../../draw/store';
import { saveDrawingsOp } from '../../draw/pdf';
import { layoutPages } from '../../text/layout';
import { flowFrame, documentOp, PAPER } from '../../office/flow';
import { replaceInPage } from '../../text/replace';
import type { DPage } from '../../draw/model';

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
  const { Calc, show } = await import('../../office/formula');
  let book;
  if (/\.(xlsx|xlsm)$/i.test(file.name)) book = io.readXlsx(file.bytes);
  else {
    const text = new TextDecoder().decode(file.bytes), s = io.newSheet('Sheet1');
    io.parseDelimited(text, /\.tsv$/i.test(file.name) || text.split('\t').length > text.split(',').length ? '\t' : ',').forEach((r, ri) => r.forEach((v, ci) => v !== '' && s.cells.set(io.key(ri, ci), v)));
    book = [s];
  }
  const sheet = book[0];
  if (!sheet) return { head: [], rows: [] };
  const calc = new Calc({ raw: (sn, r, c) => book.find(b => b.name === sn)?.cells.get(io.key(r, c)) ?? '', sheets: () => book.map(b => b.name) });
  const { rows, cols } = io.used(sheet);
  const cell = (r: number, c: number) => (sheet.cells.has(io.key(r, c)) ? show(calc.value(sheet.name, r, c), sheet.styles.get(io.key(r, c))?.fmt) : '');
  const head = Array.from({ length: cols }, (_, c) => cell(0, c).trim());
  const out: string[][] = [];
  for (let r = 1; r < rows; r++) { const row = head.map((_, c) => cell(r, c)); if (row.some(v => v.trim())) out.push(row); }
  return { head, rows: out };
}

/** The template's pages with one row's values put in. */
export function fill(pages: Map<number, DPage>, head: string[], row: string[]): Map<number, DPage> {
  const out = new Map<number, DPage>();
  for (const [i, p] of pages) {
    const q = structuredClone(p);
    head.forEach((h, c) => { if (h) replaceInPage(q, new RegExp(`\\{\\{\\s*${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\}\\}`, 'gi'), row[c] ?? ''); });
    out.set(i, q);
  }
  return out;
}

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);

export async function run(ctx: ToolContext) {
  const id = ctx.docId!;
  const pages = drawings.allPages(id), slots = placeholders(pages);
  if (!slots.length) {
    ctx.toast('Type placeholders like {{Name}} or {{Amount}} into the document or a text box first. Each one must match a column name in your spreadsheet.', 'bad');
    return;
  }
  const [file] = await ctx.pickFiles('.xlsx,.xlsm,.csv,.tsv', false);
  if (!file) return;
  const { head, rows } = await readRows(file);
  if (!rows.length) { ctx.toast(`${file.name} has no rows under its column names.`, 'bad'); return; }
  const lower = head.map(h => h.toLowerCase()), missing = slots.filter(s => !lower.includes(s.toLowerCase()));
  const v = await ctx.form(`Document Factory (${Math.min(rows.length, MAX_ROWS)} rows)`, [
    { k: 'note', text: `Fills ${slots.map(s => `{{${s}}}`).join(', ')} from ${file.name}.${missing.length ? ` No column for ${missing.join(', ')}: left as they are.` : ''}${rows.length > MAX_ROWS ? ` Only the first ${MAX_ROWS} rows are used.` : ''}` },
    { k: 'select', id: 'out', label: 'Make', value: 'each', options: [['each', 'One PDF per row (in a zip)'], ['one', 'One PDF with every row']] },
    { k: 'select', id: 'name', label: 'Name each file by', value: head.find(Boolean) ?? '', options: [['', 'Row number'], ...head.filter(Boolean).map(h => [h, h] as [string, string])] },
  ], 'Make files');
  if (!v) return;
  const base = ctx.controller.current(id).bytes, flow = flowFrame(pages.get(0));
  const paper = flow ? (() => { const [w, h] = PAPER[flow.flow!.paper ?? 'a4']; return { w, h }; })() : null;
  const files: { name: string; bytes: Uint8Array }[] = [];
  const nameCol = head.indexOf(String(v.name)), used = new Map<string, number>();
  ctx.toast(`Making ${Math.min(rows.length, MAX_ROWS)} files…`);
  for (const [i, row] of rows.slice(0, MAX_ROWS).entries()) {
    const filled = fill(pages, head, row);
    const op = paper ? await documentOp(filled, 'flatten', paper) : saveDrawingsOp(filled, 'flatten', await layoutPages(filled));
    const bytes = await op.run(base);
    let name = safeName(nameCol >= 0 ? row[nameCol] : '') || `Row ${i + 1}`;
    const n = (used.get(name) ?? 0) + 1; used.set(name, n); if (n > 1) name = `${name} (${n})`;
    files.push({ name: `${name}.pdf`, bytes });
    if (i % 10 === 9) await new Promise(r => setTimeout(r, 0)); // keep the window responsive
  }
  if (v.out === 'one') {
    const doc = await PDFDocument.create();
    for (const f of files) { const src = await PDFDocument.load(f.bytes); (await doc.copyPages(src, src.getPageIndices())).forEach(p => doc.addPage(p)); }
    await ctx.openAsNew(`${ctx.controller.get(id).name.replace(/\.pdf$/i, '')} (all rows).pdf`, await doc.save());
    ctx.toast(`Made one PDF with ${files.length} filled copies. It opened as a new tab.`);
  } else {
    await ctx.saveFiles(files, `${ctx.controller.get(id).name.replace(/\.pdf$/i, '')} (filled).zip`);
    ctx.toast(`Made ${files.length} PDFs.`);
  }
}
