import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const files = await ctx.renderer.withDoc(ctx.controller.current(id).bytes, async (e, doc) => {
    const list = await e.getAttachments(doc).toPromise();
    const out: { name: string; bytes: Uint8Array }[] = [];
    for (const a of list) out.push({ name: a.name || `attachment-${a.index + 1}`, bytes: new Uint8Array(await e.readAttachmentContent(doc, a).toPromise()) });
    return out;
  });
  if (!files.length) { ctx.toast(t('This file has no attachments.')); return; }
  await ctx.saveFiles(files, `${baseName(ctx.docName())}-attachments.zip`);
  ctx.toast(tn(files.length, 'Saved {n} attachment. Open attachments from unknown senders with care.', 'Saved {n} attachments. Open attachments from unknown senders with care.'));
}
