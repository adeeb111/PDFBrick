import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Every file kept in the PDF, wherever it is named. */
export async function filesElsewhere(bytes: Uint8Array): Promise<{ name: string; bytes: Uint8Array }[]> {
  const { PDFDocument, PDFDict, PDFHexString, PDFName, PDFRawStream, PDFString } = await import('pdf-lib');
  const [{ everyDict }, { collectGarbage }, { decodeWhole }] = await Promise.all([import('../../secure/clean'), import('../../core/gc'), import('../../inspect/stream')]);
  const out: { name: string; bytes: Uint8Array }[] = [], N = PDFName.of;
  let doc; try { doc = await PDFDocument.load(bytes, { updateMetadata: false }); collectGarbage(doc); } catch { return out; }
  for (const d of everyDict(doc.context)) {
    const ef = d.lookup(N('EF')); if (!(ef instanceof PDFDict)) continue;
    const s = ef.lookup(N('UF')) ?? ef.lookup(N('F')), said = [d.lookup(N('UF')), d.lookup(N('F'))].find(x => x instanceof PDFString || x instanceof PDFHexString) as { decodeText(): string } | undefined;
    if (!(s instanceof PDFRawStream)) continue;
    try { out.push({ name: said?.decodeText().split(/[\\/]/).pop() || `attachment-${out.length + 1}`, bytes: decodeWhole(s, 1 << 30) }); } catch { /* (kept in a way nothing here unpacks) */ }
  }
  return out;
}

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const files = await ctx.renderer.withDoc(ctx.controller.current(id).bytes, async (e, doc) => {
    const list = await e.getAttachments(doc).toPromise();
    const out: { name: string; bytes: Uint8Array }[] = [];
    for (const a of list) out.push({ name: a.name || `attachment-${a.index + 1}`, bytes: new Uint8Array(await e.readAttachmentContent(doc, a).toPromise()) });
    return out;
  });
  /* (a file in a paper-clip comment, or one that belongs to a page or a part of it, is not in the list the engine reads) */
  for (const f of await filesElsewhere(ctx.controller.current(id).bytes)) if (!files.some(g => g.name === f.name && same(g.bytes, f.bytes))) files.push(f);
  if (!files.length) { ctx.toast(t('This file has no attachments.')); return; }
  await ctx.saveFiles(files, `${baseName(ctx.docName())}-attachments.zip`);
  ctx.toast(tn(files.length, 'Saved {n} attachment. Open attachments from unknown senders with care.', 'Saved {n} attachments. Open attachments from unknown senders with care.'));
}
