import { merge } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc } from './_shared';
import { tn } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const docId = requireDoc(ctx);
  const files = await ctx.pickPdfs(true);
  if (!files.length) return;
  const op = merge(files); await ctx.controller.apply(docId, op);
  ctx.toast([tn(files.length, 'Added {n} file at the end.', 'Added {n} files at the end.'), ...op.left].join(' '));
}
