// Print several files: the PDFs chosen go to Print Studio as one job, in the order picked, so one set of settings,
// one Print Doctor check and one estimate cover them all. A file that does not open is named and left out.
import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';

export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('.pdf', true);
  if (!files.length) return;
  const out = await PDFDocument.create(), skipped: string[] = [];
  for (const f of files) {
    try { const src = await PDFDocument.load(f.bytes, { ignoreEncryption: true }); (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p)); }
    catch { skipped.push(f.name); }
  }
  if (!out.getPageCount()) { ctx.toast('None of the files could be read as a PDF.', 'bad'); return; }
  if (skipped.length) ctx.toast(`Left out (could not be read): ${skipped.join(', ')}`, 'bad');
  const name = files.length - skipped.length === 1 ? files.find(f => !skipped.includes(f.name))!.name : `${files.length - skipped.length} files`;
  const { printBytes } = await import('../../app/print');
  await printBytes(name, await out.save());
}
