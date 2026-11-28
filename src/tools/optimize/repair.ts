import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';

/** PDFium reads damaged files leniently and writes a clean copy with a rebuilt cross-reference table. */
export async function run(ctx: ToolContext) {
  const files = ctx.docId ? [{ name: ctx.docName(), bytes: ctx.controller.current(ctx.docId).bytes }] : await ctx.pickFiles('application/pdf,.pdf', true);
  if (!ctx.docId && !files.length) return;
  if (ctx.docId && !confirm('Repair the open file? Choose Cancel to pick a damaged file that will not open instead.')) {
    files.splice(0, files.length, ...(await ctx.pickFiles('application/pdf,.pdf', true)));
    if (!files.length) return;
  }
  for (const f of files) {
    try {
      const fixed = await ctx.renderer.withDoc(f.bytes, async (e, doc) => new Uint8Array(await e.saveAsCopy(doc).toPromise()));
      const check = await PDFDocument.load(fixed, { updateMetadata: false });
      await ctx.openAsNew(f.name.replace(/(\.pdf)?$/i, '-repaired.pdf'), await check.save());
      ctx.toast(`${f.name}: repaired copy opened as a new tab (${check.getPageCount()} pages).`);
    } catch (e) { ctx.toast(`${f.name} could not be repaired: ${(e as Error).message}`, 'bad'); }
  }
}
