import { ask } from '../../app/form';
import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { whyNotOpened } from '../organize/_shared';
import { insist } from '../../core/controller';
import { refusedOf } from '../../core/pdf-rights';
import { t, tn } from '../../i18n/i18n';

/** PDFium reads damaged files leniently and writes a clean copy with a rebuilt cross-reference table. */
export async function run(ctx: ToolContext) {
  const files = ctx.docId ? [{ name: ctx.docName(), bytes: ctx.controller.current(ctx.docId).bytes }] : await ctx.pickFiles('application/pdf,.pdf', true);
  let own = !!ctx.docId;
  if (!ctx.docId && !files.length) return;
  if (ctx.docId && !await ask('Repair the open file? Choose Cancel to pick a damaged file that will not open instead.')) {
    own = false;
    files.splice(0, files.length, ...(await ctx.pickFiles('application/pdf,.pdf', true)));
    if (!files.length) return;
  }
  /* (a repaired copy has none of the limits its author set, so it is made only where copying and changing are allowed) */
  if (own) insist(ctx.docId!, 'copy', 'edit');
  for (const f of files) {
    try {
      const no = own ? '' : await refusedOf(f.bytes, 'copy', 'edit'); if (no) { ctx.toast(`${f.name}: ${no}`, 'bad'); continue; }
      const fixed = await ctx.renderer.withDoc(f.bytes, async (e, doc) => new Uint8Array(await e.saveAsCopy(doc).toPromise())).catch(async e => {
        /* (the page renderer reads nothing of it: the editor may still find its pages, as when the file is opened) */
        const best = whyNotOpened(e).damaged ? await (await import('../../core/damage')).bestReading(f.bytes, async () => null) : null;
        if (!best) throw e; return best.bytes;
      });
      const name = f.name.replace(/(\.pdf)?$/i, '-repaired.pdf');
      let check: PDFDocument;
      try { check = await PDFDocument.load(fixed, { updateMetadata: false }); }
      catch {
        // the page renderer fixed it, but the editor still cannot read it: the fixed copy is still worth having
        ctx.download(name, fixed);
        ctx.toast(t('{name}: it opens in PDF readers, but PDFBrick cannot edit it.', { name: f.name }));
        continue;
      }
      await ctx.openAsNew(name, await check.save());
      ctx.toast(tn(check.getPageCount(), '{name}: repaired copy opened as a new tab ({n} page).', '{name}: repaired copy opened as a new tab ({n} pages).', { name: f.name }));
    } catch (e) { ctx.toast(t('{name} could not be repaired: {why}.', { name: f.name, why: whyNotOpened(e).why }), 'bad'); }
  }
}
