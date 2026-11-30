// Paper to Data: a scanned or photographed receipt, statement or printed table becomes a workbook. Reading happens on
// this computer. Values the reader was unsure of are filled amber and listed on a "Check these" sheet with the reason;
// a receipt's items are added up with formulas next to the printed total.
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../app/form';
import { recognise } from '../optimize/ocr';
import { readPaper, paperBook } from '../../paper/table';
import { newPassport, keepPassport } from '../../formats/passport';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('Paper to Data', [
    { k: 'pages', id: 'pages', label: 'Pages', value: String(ctx.currentPage + 1), total: rev.pageCount },
    { k: 'select', id: 'lang', label: 'Language of the text', value: 'eng', options: [['eng', 'English'], ['ben', 'Bengali'], ['eng+ben', 'English and Bengali']] },
    { k: 'note', text: 'Reads receipts, statements and printed tables into a sheet. Anything the reader is unsure of is marked for you to check. Nothing is uploaded.' },
  ], 'Read into a sheet');
  if (!v) return;
  // an empty Pages box means the page in view, as the form suggests, not the whole file
  const pages = String(v.pages).trim() ? parsePages(String(v.pages), rev.pageCount) : [ctx.currentPage];
  const { progress, Cancelled } = await import('../../app/progress');
  const pg = progress('Reading the paper…');
  let found: Awaited<ReturnType<typeof recognise>>;
  // words the reader is under 10% sure of are noise and left out; the unsure ones above that come in amber
  try { found = await recognise(ctx.renderer, rev.bytes, String(v.lang), pages, false, (i, k, n) => pg.set(k / n, `Reading page ${i + 1} (${k + 1} of ${n})…`), 10, pg.signal); }
  catch (e) { pg.done(); if (e instanceof Cancelled) { ctx.toast('Stopped. No sheet was made.'); return; } throw e; }
  pg.done();
  const read = [...found].map(([page, words]) => ({ page, t: readPaper(words) })).filter(x => x.t.rows.length);
  if (!read.length) { ctx.toast('No text was found on those pages. A sharper scan or photo helps.', 'bad'); return; }
  // what the reader was unsure of is checked now, value by value beside the scan (or left amber for later)
  const asked = read.reduce((a, x) => a + x.t.flags.length, 0);
  const corrected = asked ? await (await import('../../paper/review')).reviewFlags(read, ctx.renderer, rev.bytes) : 0;
  const book = paperBook(read);
  // values to check, not reasons: a cell with two reasons is one value
  const flags = read.reduce((a, x) => a + new Set(x.t.flags.map(f => `${f.r},${f.c}`)).size, 0);
  const name = ctx.controller.list().find(d => d.id === id)?.name.replace(/\.[^.]+$/, '') ?? 'Paper';
  const pp = newPassport({ name: `${name} (pages ${read.map(x => x.page + 1).join(', ')})`, bytes: rev.bytes }, 'Scanned paper, read by OCR');
  pp.into = 'A workbook (Paper to Data)';
  pp.facts.push(['Pages read', String(read.length)], ['Rows', String(read.reduce((a, x) => a + x.t.rows.length, 0))], ['To check', String(flags)]);
  for (const x of read) {
    pp.imported.push(`Page ${x.page + 1}: ${x.t.rows.length} rows × ${x.t.rows[0]?.length ?? 0} columns${x.t.kind === 'receipt' ? `, a receipt (${x.t.receipt!.items.length} items adding up to ${x.t.receipt!.sum.toFixed(2)})` : ''}`);
    for (const f of x.t.flags) pp.left.push(`Page ${x.page + 1}, row ${f.r + 1}: ${f.why}`);
  }
  pp.notes.push('OCR is a reading, not the record: compare amber cells with the paper before using the numbers.');
  delete pp.bytes; keepPassport(pp);
  const { openSheet } = await import('../../office/sheet');
  openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: `${name} data`, book });
  const fixedNote = corrected ? ` ${corrected} value${corrected === 1 ? '' : 's'} corrected.` : '';
  ctx.toast(flags ? `Read ${read.length} page${read.length === 1 ? '' : 's'}.${fixedNote} ${flags} value${flags === 1 ? ' is' : 's are'} still amber to check against the paper.` : `Read ${read.length} page${read.length === 1 ? '' : 's'}.${fixedNote || (asked ? ' Every unsure value was checked.' : ' Everything was read with confidence.')}`);
}
