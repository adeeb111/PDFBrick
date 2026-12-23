import { ask } from '../app/form';
// The Rebuild tools: PDF → Word, PowerPoint, Excel, run offline.
import type { ToolContext } from '../tools/types';
import { t, tn } from '../i18n/i18n';
import { requireDoc, baseName } from '../tools/organize/_shared';
import { extract, unseenSaid } from './extract';
import { stripText } from '../core/content';
import { buildDocx } from './docx';
import { buildPptx } from './pptx';
import { buildXlsx, csvCell, unclearAmount } from './xlsx';

async function pageImages(ctx: ToolContext, bytes: Uint8Array, dpi: number): Promise<Uint8Array[]> {
  return ctx.renderer.withDoc(bytes, async (e, doc) => {
    const out: Uint8Array[] = [];
    for (let i = 0; i < doc.pages.length; i++) {
      const px = await ctx.renderer.pixels(e, doc, i, dpi / 72);
      const c = new OffscreenCanvas(px.width, px.height); c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
      out.push(new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.86 })).arrayBuffer()));
    }
    return out;
  });
}

export async function rebuild(ctx: ToolContext, target: 'word' | 'ppt') {
  const id = requireDoc(ctx), bytes = ctx.controller.current(id).bytes;
  const isPpt = target === 'ppt';
  const v = await ctx.form(isPpt ? t('PDF to PowerPoint') : t('PDF to Word'), [
    { k: 'select', id: 'mode', label: t('Result'), value: isPpt ? 'layout' : 'flow', options: isPpt
      ? [['layout', t('Looks like the PDF, text editable (recommended for slides)')], ['flow', t('Editable text, tables and pictures on plain slides')], ['exact', t('Exact copy: each page as a picture')]]
      : [['flow', t('Editable document: text reflows like a normal Word file')], ['layout', t('Looks like the PDF: everything stays in place, still editable')], ['exact', t('Exact copy: each page as a picture')]] },
    { k: 'check', id: 'orig', label: t('Keep the original PDF inside the file (so nothing is lost)'), value: false },
    { k: 'note', text: t('Runs on this computer. Scanned pages have no text to edit: run Make searchable (OCR) first.') },
  ], t('Convert'));
  if (!v) return;
  const mode = String(v.mode) as 'flow' | 'layout' | 'exact';
  ctx.toast(t('Reading the PDF…'));
  /* extract counts two steps a page (reading it, then laying it out): the person is told pages, for files over 5 */
  const d = await extract(ctx.renderer, bytes, { pictures: mode === 'flow' || (isPpt && mode !== 'exact'), pageImages: mode === 'exact', asShown: mode === 'layout', seen: true }, (i, n) => { if (n > 10 && i % 5 === 0) ctx.toast(t('Reading page {n} of {total}…', { n: Math.min(n / 2, Math.floor(i / 2) + 1), total: n / 2 })); });
  if (mode === 'flow' && !d.pages.some(p => p.blocks.some(b => b.kind !== 'pic'))) {
    // a file of pictures only is rarely what was wanted: ask before making it
    if (!await ask(t('No text was found in this PDF (it may be a scan), so the file would hold pictures only. Run Make searchable (OCR) first for editable text.\n\nMake the pictures-only file anyway?'))) return;
  }
  const backgrounds = mode === 'layout' ? await pageImages(ctx, await stripText(bytes), isPpt ? 150 : 150) : undefined;
  const orig = v.orig ? bytes : undefined, title = baseName(ctx.docName());
  const out = isPpt ? buildPptx(d, mode, title, orig, backgrounds) : buildDocx(d, mode, title, orig, backgrounds);
  // through the tool's own hand-over: a command-line or Terminal run collects it there (never a Save dialog)
  ctx.download(`${title}.${isPpt ? 'pptx' : 'docx'}`, out, isPpt ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  /* where it went is said for every saved file (actions.ts context); words left out are said with it (a picture of the
     page never had them) */
  const left = mode === 'exact' ? '' : unseenSaid(d); ctx.toast(left, left ? 'warn' : undefined);
}

export async function tablesToExcel(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const v = await ctx.form(t('Tables to Excel'), [
    { k: 'select', id: 'layout', label: t('Sheets'), value: 'table', options: [['table', t('One sheet per table')], ['one', t('All tables on one sheet')], ['text', t('All text, one line per row (when no tables are found)')]] },
    { k: 'select', id: 'as', label: t('Save as'), value: 'xlsx', options: [['xlsx', t('Excel workbook (.xlsx)')], ['csv', t('CSV (one file per sheet, zipped when more than one)')]] },
  ], t('Save'));
  if (!v) return;
  const d = await extract(ctx.renderer, ctx.controller.current(id).bytes, { pictures: false, pageImages: false });
  // a scan has no text at all: an empty workbook would help no one
  if (!d.pages.some(p => p.blocks.some(b => (b.kind === 'para' && (b as { spans: { text: string }[] }).spans.some(s => s.text.trim())) || b.kind === 'table'))) {
    ctx.toast(t('No text was found in this PDF (it may be a scan), so no file was saved. Run Make searchable (OCR) first.'), 'bad');
    return;
  }
  const tables = d.pages.flatMap((p, pi) => p.blocks.filter(b => b.kind === 'table').map((tb, ti) => ({ name: ti ? t('Page {n} ({k})', { n: pi + 1, k: ti + 1 }) : t('Page {n}', { n: pi + 1 }), rows: (tb as { rows: string[][] }).rows })));
  let sheets = v.layout === 'one' ? [{ name: t('Tables'), rows: tables.flatMap(tb => [[tb.name], ...tb.rows, []]) }] : tables;
  if (v.layout === 'text' || !tables.length) {
    if (!tables.length && v.layout !== 'text') ctx.toast(t('No tables were found, so every line of text went into the sheet instead.'));
    sheets = [{ name: t('Text'), rows: d.pages.flatMap((p, pi) => p.blocks.filter(b => b.kind === 'para').map(b => [String(pi + 1), (b as { spans: { text: string }[] }).spans.map(s => s.text).join('')])) }];
    sheets[0].rows.unshift([t('Page'), t('Text')]);
  }
  /* (what stands outside the tables is said to be left out: a row the page sets apart can be among it) */
  const rest = tables.length && v.layout !== 'text' && d.pages.some(p => p.blocks.some(b => b.kind === 'para' && (b as { spans: { text: string }[] }).spans.some(s => s.text.trim()))) ? ` ${t('Text outside the tables was left out: check that no row is missing.')}` : '';
  if (v.as === 'csv') {
    const csv = (rows: string[][]) => new TextEncoder().encode('\ufeff' + rows.map(r => r.map(c => csvCell(String(c ?? ''))).join(',')).join('\r\n'));
    await ctx.saveFiles(sheets.map(sh => ({ name: `${baseName(ctx.docName())} - ${sh.name}.csv`, bytes: csv(sh.rows), type: 'text/csv' })), `${baseName(ctx.docName())} tables.zip`);
    ctx.toast(tn(sheets.length, 'Saved {n} CSV file.', 'Saved {n} CSV files.') + rest);
    return;
  }
  ctx.download(`${baseName(ctx.docName())}.xlsx`, buildXlsx(sheets, baseName(ctx.docName())), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  /* (an amount nothing in the document tells how to read is said) */
  const either = unclearAmount(sheets), check = either ? ` ${t('{amount} may be a thousand and more or a decimal, and nothing else in the file tells which. Check these amounts.', { amount: either })}` : '';
  ctx.toast(tn(sheets.length, 'Excel file saved with {n} sheet.', 'Excel file saved with {n} sheets.') + check + rest);
}
