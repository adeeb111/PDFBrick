import { deletePages } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc, targetPages } from './_shared';

export async function run(ctx: ToolContext) {
  const pages = targetPages(ctx);
  await ctx.controller.apply(requireDoc(ctx), deletePages(pages));
  ctx.toast(`Removed ${pages.length === 1 ? 'page ' + (pages[0] + 1) : pages.length + ' pages'}. Ctrl+Z brings it back.`);
}
