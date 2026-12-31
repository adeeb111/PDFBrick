// Paper to Data: a scanned or photographed receipt, statement or printed table becomes a workbook. Reading happens on
// this computer. Values the reader was unsure of are filled amber and listed on a "Check these" sheet with the reason;
// a receipt's items are added up with formulas next to the printed total.
import type { ToolContext } from '../types';
import { langFields, langOf } from '../optimize/ocr-langs';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../core/page-range';
import { recognise } from '../optimize/ocr';
import { readPaper, paperBook } from '../../paper/table';
import { newPassport, keepPassport } from '../../formats/passport';
import { t, tn } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('Paper to Data', [
    { k: 'pages', id: 'pages', label: 'Pages', value: String(ctx.currentPage + 1), total: rev.pageCount },
    ...langFields(),
    { k: 'note', text: 'Reads receipts, statements and printed tables into a sheet. Anything the reader is unsure of is marked for you to check. Nothing is uploaded.' },
  ], 'Read into a sheet');
  if (!v) return;
  // an empty Pages box means the page in view, as the form suggests, not the whole file
  const pages = String(v.pages).trim() ? parsePages(String(v.pages), rev.pageCount) : [ctx.currentPage];
  const { progress, Cancelled } = await import('../../app/progress');
  const pg = progress(t('Reading the paper…'));
  let found: Awaited<ReturnType<typeof recognise>>;
  // words the reader is under 10% sure of are noise and left out; the unsure ones above that come in amber
  try { found = await recognise(ctx.renderer, rev.bytes, langOf(v), pages, false, (i, k, n) => pg.set(k / n, t('Reading page {page} ({k} of {n})…', { page: i + 1, k: k + 1, n })), 10, pg.signal, false, true); }
  catch (e) { pg.done(); if (e instanceof Cancelled) { ctx.toast(t('Stopped. No sheet was made.')); return; } throw e; }
  pg.done();
  const read = [...found].map(([page, words]) => ({ page, t: readPaper(words, found.tilt?.get(page)) })).filter(x => x.t.rows.length);
  if (!read.length) { ctx.toast(t('No text was found on those pages. A sharper scan or photo helps.'), 'bad'); return; }
  // what the reader was unsure of is checked now, value by value beside the scan (or left amber for later)
  const asked = read.reduce((a, x) => a + x.t.flags.length, 0);
  /* (nobody is there to look when it runs with no window: they stay amber, and are listed in the workbook) */
  const corrected = asked && !ctx.unattended ? await (await import('../../paper/review')).reviewFlags(read, ctx.renderer, rev.bytes) : 0;
  const book = paperBook(read);
  // values to check, not reasons: a cell with two reasons is one value
  const flags = read.reduce((a, x) => a + new Set(x.t.flags.map(f => `${f.r},${f.c}`)).size, 0);
  const name = ctx.controller.list().find(d => d.id === id)?.name.replace(/\.[^.]+$/, '') ?? 'Paper';
  const pp = newPassport({ name: `${name} (pages ${read.map(x => x.page + 1).join(', ')})`, bytes: rev.bytes }, 'Scanned paper, read by OCR');
  pp.into = 'A workbook (Paper to Data)';
  pp.facts.push([t('Pages read'), String(read.length)], [t('Rows'), String(read.reduce((a, x) => a + x.t.rows.length, 0))], [t('To check'), String(flags)]);
  for (const x of read) {
    const size = { page: x.page + 1, rows: x.t.rows.length, cols: x.t.rows[0]?.length ?? 0 };
    pp.imported.push(x.t.kind === 'receipt' && !x.t.receipt!.mixed && !x.t.receipt!.unsure ? t('Page {page}: {rows} rows × {cols} columns, a receipt ({items} items adding up to {sum})', { ...size, items: x.t.receipt!.items.length, sum: x.t.receipt!.sum.toFixed(2) }) : t('Page {page}: {rows} rows × {cols} columns', size));
    for (const f of x.t.flags) pp.left.push(t('Page {page}, row {row}: {why}', { page: x.page + 1, row: f.r + 1, why: f.why }));
  }
  pp.notes.push(t('OCR is a reading, not the record: compare amber cells with the paper before using the numbers.'));
  delete pp.bytes; keepPassport(pp);
  if (ctx.unattended) {
    const [{ writeXlsx }, { bookCalc }] = await Promise.all([import('../../office/sheet-io'), import('../../office/book-calc')]), calc = bookCalc(() => book);
    ctx.download(`${name} data.xlsx`, writeXlsx(book, `${name} data`, (s, r, c) => calc.value(s.name, r, c)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  } else {
    const { openSheet } = await import('../../office/sheet');
    openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: `${name} data`, book });
  }
  const fixedNote = corrected ? ` ${tn(corrected, '{n} value corrected.', '{n} values corrected.')}` : '', readNote = tn(read.length, 'Read {n} page.', 'Read {n} pages.');
  ctx.toast(flags ? `${readNote}${fixedNote} ${tn(flags, '{n} value is still amber to check against the paper.', '{n} values are still amber to check against the paper.')}` : `${readNote}${fixedNote || ` ${asked ? t('Every unsure value was checked.') : t('Everything was read with confidence.')}`}`);
}
