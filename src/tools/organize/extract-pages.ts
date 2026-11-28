import { extract } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc, targetPages, baseName } from './_shared';

export async function run(ctx: ToolContext) {
  const docId = requireDoc(ctx);
  const pages = targetPages(ctx);
  const bytes = await extract(ctx.controller.current(docId).bytes, pages);
  const name = `${baseName(ctx.controller.get(docId).name)}-pages.pdf`;
  await ctx.openAsNew(name, bytes);
  ctx.toast(`Opened ${pages.length} page${pages.length === 1 ? '' : 's'} as a new file.`);
}
