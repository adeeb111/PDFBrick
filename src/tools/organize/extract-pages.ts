import { extract } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc, targetPages, baseName, collapse } from './_shared';

export async function run(ctx: ToolContext) {
  const docId = requireDoc(ctx);
  const sel = targetPages(ctx), total = ctx.controller.current(docId).pageCount;
  const v = await ctx.form('Extract pages', [
    { k: 'pages', id: 'pages', label: 'Pages', value: sel.length > 1 || total > 1 ? collapse(sel) : '', total },
  ], 'Extract', 'The pages are copied into a new file; this one is not changed.');
  if (!v) return;
  const { parsePages } = await import('../../app/form');
  const pages = parsePages(String(v.pages), total);
  const bytes = await extract(ctx.controller.current(docId).bytes, pages);
  const name = `${baseName(ctx.controller.get(docId).name)}-pages.pdf`;
  await ctx.openAsNew(name, bytes);
  ctx.toast(`Opened ${pages.length} page${pages.length === 1 ? '' : 's'} as a new file.`);
}
