import { merge } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc } from './_shared';

export async function run(ctx: ToolContext) {
  const docId = requireDoc(ctx);
  const files = await ctx.pickPdfs(true);
  if (!files.length) return;
  await ctx.controller.apply(docId, merge(files));
  ctx.toast(`Added ${files.length} file${files.length === 1 ? '' : 's'} at the end.`);
}
