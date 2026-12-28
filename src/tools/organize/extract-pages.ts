import { extract } from '../../core/ops';
import { leftOfPages } from '../../core/carry-left';
import type { ToolContext } from '../types';
import { requireDoc, targetPages, baseName, collapse } from './_shared';
import { tn } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const docId = requireDoc(ctx);
  const sel = targetPages(ctx), total = ctx.controller.current(docId).pageCount;
  const v = await ctx.form('Extract pages', [
    { k: 'pages', id: 'pages', label: 'Pages', value: sel.length > 1 || total > 1 ? collapse(sel) : '', total },
  ], 'Extract', 'The pages are copied into a new file; this one is not changed.');
  if (!v) return;
  const { parsePages } = await import('../../app/form');
  const pages = parsePages(String(v.pages), total, true);
  const bytes = await extract(ctx.controller.current(docId).bytes, pages);
  const name = `${baseName(ctx.controller.get(docId).name)}-pages.pdf`;
  await ctx.openAsNew(name, bytes);
  ctx.toast(tn(pages.length, 'Opened {n} page as a new file.', 'Opened {n} pages as a new file.') + await leftOfPages(ctx.controller.current(docId).bytes, ctx.controller.get(docId).name));
}
