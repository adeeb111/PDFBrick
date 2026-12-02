import { ask } from '../app/form';
// The Rebuild tools: PDF → Word, PowerPoint, Excel, run offline.
import type { ToolContext } from '../tools/types';
import { requireDoc, baseName } from '../tools/organize/_shared';
import { extract } from './extract';
import { stripText } from '../core/content';
import { buildDocx } from './docx';
import { buildPptx } from './pptx';
import { buildXlsx } from './xlsx';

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
  const v = await ctx.form(isPpt ? 'PDF to PowerPoint' : 'PDF to Word', [
    { k: 'select', id: 'mode', label: 'Result', value: isPpt ? 'layout' : 'flow', options: isPpt
      ? [['layout', 'Looks like the PDF, text editable (recommended for slides)'], ['flow', 'Editable text, tables and pictures on plain slides'], ['exact', 'Exact copy: each page as a picture']]
      : [['flow', 'Editable document: text reflows like a normal Word file'], ['layout', 'Looks like the PDF: everything stays in place, still editable'], ['exact', 'Exact copy: each page as a picture']] },
    { k: 'check', id: 'orig', label: 'Keep the original PDF inside the file (so nothing is lost)', value: false },
    { k: 'note', text: 'Runs on this computer. Scanned pages have no text to edit: run Make searchable (OCR) first.' },
  ], 'Convert');
  if (!v) return;
  const mode = String(v.mode) as 'flow' | 'layout' | 'exact';
  ctx.toast('Reading the PDF…');
  const d = await extract(ctx.renderer, bytes, { pictures: mode === 'flow' || (isPpt && mode !== 'exact'), pageImages: mode === 'exact' }, (i, n) => { if (n > 5 && i % 5 === 0) ctx.toast(`Reading page ${i + 1} of ${n}…`); });
  if (mode === 'flow' && !d.pages.some(p => p.blocks.some(b => b.kind !== 'pic'))) {
    // a file of pictures only is rarely what was wanted: ask before making it
    if (!await ask('No text was found in this PDF (it may be a scan), so the file would hold pictures only. Run Make searchable (OCR) first for editable text.\n\nMake the pictures-only file anyway?')) return;
  }
  const backgrounds = mode === 'layout' ? await pageImages(ctx, await stripText(bytes), isPpt ? 150 : 150) : undefined;
  const orig = v.orig ? bytes : undefined, title = baseName(ctx.docName());
  const out = isPpt ? buildPptx(d, mode, title, orig, backgrounds) : buildDocx(d, mode, title, orig, backgrounds);
  ctx.download(`${title}.${isPpt ? 'pptx' : 'docx'}`, out, isPpt ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  ctx.toast(`${isPpt ? 'PowerPoint' : 'Word'} file saved to your downloads.`);
}

export async function tablesToExcel(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const v = await ctx.form('Tables to Excel', [
    { k: 'select', id: 'layout', label: 'Sheets', value: 'table', options: [['table', 'One sheet per table'], ['one', 'All tables on one sheet'], ['text', 'All text, one line per row (when no tables are found)']] },
    { k: 'select', id: 'as', label: 'Save as', value: 'xlsx', options: [['xlsx', 'Excel workbook (.xlsx)'], ['csv', 'CSV (one file per sheet, zipped when more than one)']] },
  ], 'Save');
  if (!v) return;
  const d = await extract(ctx.renderer, ctx.controller.current(id).bytes, { pictures: false, pageImages: false });
  // a scan has no text at all: an empty workbook would help no one
  if (!d.pages.some(p => p.blocks.some(b => (b.kind === 'para' && (b as { spans: { text: string }[] }).spans.some(s => s.text.trim())) || b.kind === 'table'))) {
    ctx.toast('No text was found in this PDF (it may be a scan), so no file was saved. Run Make searchable (OCR) first.', 'bad');
    return;
  }
  const tables = d.pages.flatMap((p, pi) => p.blocks.filter(b => b.kind === 'table').map((t, ti) => ({ name: `Page ${pi + 1}${ti ? ` (${ti + 1})` : ''}`, rows: (t as { rows: string[][] }).rows })));
  let sheets = v.layout === 'one' ? [{ name: 'Tables', rows: tables.flatMap(t => [[t.name], ...t.rows, []]) }] : tables;
  if (v.layout === 'text' || !tables.length) {
    if (!tables.length && v.layout !== 'text') ctx.toast('No tables were found, so every line of text went into the sheet instead.');
    sheets = [{ name: 'Text', rows: d.pages.flatMap((p, pi) => p.blocks.filter(b => b.kind === 'para').map(b => [String(pi + 1), (b as { spans: { text: string }[] }).spans.map(s => s.text).join('')])) }];
    sheets[0].rows.unshift(['Page', 'Text']);
  }
  if (v.as === 'csv') {
    const cell = (c: string) => (/[",\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
    const csv = (rows: string[][]) => new TextEncoder().encode('\ufeff' + rows.map(r => r.map(c => cell(String(c ?? ''))).join(',')).join('\r\n'));
    await ctx.saveFiles(sheets.map(sh => ({ name: `${baseName(ctx.docName())} - ${sh.name}.csv`, bytes: csv(sh.rows), type: 'text/csv' })), `${baseName(ctx.docName())} tables.zip`);
    ctx.toast(`Saved ${sheets.length} CSV file${sheets.length === 1 ? '' : 's'}.`);
    return;
  }
  ctx.download(`${baseName(ctx.docName())}.xlsx`, buildXlsx(sheets, baseName(ctx.docName())), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  ctx.toast(`Excel file saved with ${sheets.length} sheet${sheets.length === 1 ? '' : 's'}.`);
}
