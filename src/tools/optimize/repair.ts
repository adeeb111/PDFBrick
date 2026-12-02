import { ask } from '../../app/form';
import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { whyNotOpened } from '../organize/_shared';

/** PDFium reads damaged files leniently and writes a clean copy with a rebuilt cross-reference table. */
export async function run(ctx: ToolContext) {
  const files = ctx.docId ? [{ name: ctx.docName(), bytes: ctx.controller.current(ctx.docId).bytes }] : await ctx.pickFiles('application/pdf,.pdf', true);
  if (!ctx.docId && !files.length) return;
  if (ctx.docId && !await ask('Repair the open file? Choose Cancel to pick a damaged file that will not open instead.')) {
    files.splice(0, files.length, ...(await ctx.pickFiles('application/pdf,.pdf', true)));
    if (!files.length) return;
  }
  for (const f of files) {
    try {
      const fixed = await ctx.renderer.withDoc(f.bytes, async (e, doc) => new Uint8Array(await e.saveAsCopy(doc).toPromise()));
      const name = f.name.replace(/(\.pdf)?$/i, '-repaired.pdf');
      let check: PDFDocument;
      try { check = await PDFDocument.load(fixed, { updateMetadata: false }); }
      catch {
        // the page renderer fixed it, but the editor still cannot read it: the fixed copy is still worth having
        ctx.download(name, fixed);
        ctx.toast(`${f.name}: a repaired copy was saved to your downloads. It opens in PDF readers, but PDFBrick cannot edit it.`);
        continue;
      }
      await ctx.openAsNew(name, await check.save());
      ctx.toast(`${f.name}: repaired copy opened as a new tab (${check.getPageCount()} pages).`);
    } catch (e) { ctx.toast(`${f.name} could not be repaired: ${whyNotOpened(e).text}.`, 'bad'); }
  }
}
