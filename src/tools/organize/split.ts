import { splitEvery } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from './_shared';

export async function run(ctx: ToolContext) {
  const docId = requireDoc(ctx);
  const doc = ctx.controller.get(docId);
  const rev = ctx.controller.current(docId);
  if (rev.pageCount < 2) { ctx.toast('This file has only one page.', 'bad'); return; }
  const every = await ctx.askNumber('Pages per file', 1, 1, rev.pageCount - 1);
  if (every == null) return;
  const parts = await splitEvery(rev.bytes, every);
  parts.forEach((b, i) => ctx.download(`${baseName(doc.name)}-part${i + 1}.pdf`, b));
  ctx.toast(`Saved ${parts.length} files to your downloads.`);
}
