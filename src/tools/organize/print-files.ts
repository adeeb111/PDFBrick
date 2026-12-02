// Print several files: the PDFs chosen go to Print Studio as one job, in the order picked, so one set of settings,
// one Print Doctor check and one estimate cover them all. A file that does not open is named and left out.
import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { t, tn } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('.pdf', true);
  if (!files.length) return;
  const out = await PDFDocument.create(), skipped: string[] = [];
  for (const f of files) {
    try { const src = await PDFDocument.load(f.bytes, { ignoreEncryption: true }); (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p)); }
    catch { skipped.push(f.name); }
  }
  if (!out.getPageCount()) { ctx.toast(t('None of the files could be read as a PDF.'), 'bad'); return; }
  if (skipped.length) ctx.toast(t('Left out (could not be read): {files}', { files: skipped.join(', ') }), 'bad');
  const name = files.length - skipped.length === 1 ? files.find(f => !skipped.includes(f.name))!.name : tn(files.length - skipped.length, '{n} file', '{n} files');
  // Print Studio takes one job at a time: say so rather than doing nothing
  if (document.querySelector('.printdlg')) { ctx.toast(t('Print Studio is already open. Close it, then print these files.'), 'bad'); return; }
  const { printBytes } = await import('../../app/print');
  await printBytes(name, await out.save());
}
