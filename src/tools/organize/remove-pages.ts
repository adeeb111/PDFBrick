import { ask } from '../../app/form';
import { deletePages } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc, targetPages } from './_shared';

export async function run(ctx: ToolContext) {
  const pages = targetPages(ctx);
  const what = pages.length === 1 ? `page ${pages[0] + 1}` : `${pages.length} pages (${pages.slice(0, 12).map(i => i + 1).join(', ')}${pages.length > 12 ? ', …' : ''})`;
  if (!await ask(`Remove ${what}? Ctrl+Z brings ${pages.length === 1 ? 'it' : 'them'} back until you close the file.`)) return;
  await ctx.controller.apply(requireDoc(ctx), deletePages(pages));
  ctx.toast(`Removed ${pages.length === 1 ? 'page ' + (pages[0] + 1) : pages.length + ' pages'}. Ctrl+Z brings it back.`);
}
