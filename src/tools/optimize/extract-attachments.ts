import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const files = await ctx.renderer.withDoc(ctx.controller.current(id).bytes, async (e, doc) => {
    const list = await e.getAttachments(doc).toPromise();
    const out: { name: string; bytes: Uint8Array }[] = [];
    for (const a of list) out.push({ name: a.name || `attachment-${a.index + 1}`, bytes: new Uint8Array(await e.readAttachmentContent(doc, a).toPromise()) });
    return out;
  });
  if (!files.length) { ctx.toast('This file has no attachments.'); return; }
  await ctx.saveFiles(files, `${baseName(ctx.docName())}-attachments.zip`);
  ctx.toast(`Saved ${files.length} attachment${files.length === 1 ? '' : 's'}. Open attachments from unknown senders with care.`);
}
