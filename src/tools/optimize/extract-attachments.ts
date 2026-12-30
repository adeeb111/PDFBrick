import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Every file kept in the PDF, wherever it is named. `left` gets the names of those that could not be unpacked, and '' when
 *  the file could not be looked through at all. */
export async function filesElsewhere(bytes: Uint8Array, left: string[] = []): Promise<{ name: string; bytes: Uint8Array }[]> {
  const { PDFDocument, PDFDict, PDFHexString, PDFName, PDFRawStream, PDFString } = await import('pdf-lib');
  const [{ everyDict }, { collectGarbage }, { decodeWhole }] = await Promise.all([import('../../secure/clean'), import('../../core/gc'), import('../../inspect/stream')]);
  const out: { name: string; bytes: Uint8Array }[] = [], N = PDFName.of;
  let doc; try { doc = await PDFDocument.load(bytes, { updateMetadata: false }); collectGarbage(doc); } catch { left.push(''); return out; }
  for (const d of everyDict(doc.context)) {
    const ef = d.lookup(N('EF')); if (!(ef instanceof PDFDict)) continue;
    const s = ef.lookup(N('UF')) ?? ef.lookup(N('F')), said = [d.lookup(N('UF')), d.lookup(N('F'))].find(x => x instanceof PDFString || x instanceof PDFHexString) as { decodeText(): string } | undefined;
    if (!(s instanceof PDFRawStream)) continue;
    const name = said?.decodeText().split(/[\\/]/).pop() || `attachment-${out.length + 1}`;
    try { out.push({ name, bytes: decodeWhole(s, 1 << 30) }); } catch { left.push(name); /* (kept in a way nothing here unpacks) */ }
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
  const left: string[] = [];
  for (const f of await filesElsewhere(ctx.controller.current(id).bytes, left)) if (!files.some(g => g.name === f.name && same(g.bytes, f.bytes))) files.push(f);
  /* (one the engine read all the same is not missing) */
  const lost = left.filter(n => n && !files.some(f => f.name === n));
  const missing = [lost.length ? tn(lost.length, '{n} attachment could not be unpacked, so it was not saved: {names}.', '{n} attachments could not be unpacked, so they were not saved: {names}.', { names: lost.slice(0, 5).join(', ') + (lost.length > 5 ? '…' : '') }) : '',
    left.includes('') ? t('Files attached to comments or pages could not be looked for.') : ''].filter(Boolean).join(' ');
  if (!files.length) { ctx.toast(missing || t('This file has no attachments.'), missing ? 'bad' : undefined); return; }
  await ctx.saveFiles(files, `${baseName(ctx.docName())}-attachments.zip`);
  ctx.toast(tn(files.length, 'Saved {n} attachment. Open attachments from unknown senders with care.', 'Saved {n} attachments. Open attachments from unknown senders with care.') + (missing ? ` ${missing}` : ''), missing ? 'bad' : undefined);
}
