// Print several files: the PDFs chosen go to Print Studio as one job, in the order picked, so one set of settings,
// one Print Doctor check and one estimate cover them all. A file that does not open is named and left out.
import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { t, tn } from '../../i18n/i18n';
import { refusedOf } from '../../core/pdf-rights';

export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('.pdf', true);
  if (!files.length) return;
  const out = await PDFDocument.create(), skipped: string[] = [], barred: string[] = [];
  for (const f of files) {
    try {
      let src = await PDFDocument.load(f.bytes, { ignoreEncryption: true });
      /* locked against changes, though it opens for anyone: its pages copied as they are would print blank. One that
         needs a password to open is left out by name */
      const no = await refusedOf(f.bytes, 'print');
      if (no) { ctx.toast(`${f.name}: ${no}`, 'bad'); barred.push(f.name); continue; }
      if (src.isEncrypted) src = await PDFDocument.load(await ctx.renderer.withDoc(f.bytes, async (e, doc) => { await e.removeEncryption(doc).toPromise(); return new Uint8Array(await e.saveAsCopy(doc).toPromise()); }));
      (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
    }
    catch { skipped.push(f.name); }
  }
  if (!out.getPageCount() && barred.length && !skipped.length) return;
  if (!out.getPageCount()) { ctx.toast(t('None of the files could be read as a PDF.'), 'bad'); return; }
  if (skipped.length) ctx.toast(t('Left out (could not be read): {files}', { files: skipped.join(', ') }), 'bad');
  const name = files.length - skipped.length - barred.length === 1 ? files.find(f => !skipped.includes(f.name) && !barred.includes(f.name))!.name : tn(files.length - skipped.length - barred.length, '{n} file', '{n} files');
  // Print Studio takes one job at a time: say so rather than doing nothing
  if (document.querySelector('.printdlg')) { ctx.toast(t('Print Studio is already open. Close it, then print these files.'), 'bad'); return; }
  const { printBytes } = await import('../../app/print');
  await printBytes(name, await out.save());
}
