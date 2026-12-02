import { deletePages } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc, targetPages, pageList } from './_shared';

/** Removes pages. The pages are asked for, starting from the selected pages (or the page in view), so any pages can be
 *  removed even where none can be selected (the website's tool page). */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), total = ctx.controller.current(id).pageCount, sel = targetPages(ctx);
  const v = await ctx.form('Remove pages', [
    // every page selected is not offered as "all pages": a PDF keeps at least one
    { k: 'pages', id: 'pages', label: 'Pages to remove', value: sel.length >= total ? `${sel[0] + 1}` : pageList(sel, total), total },
  ], 'Remove', 'Ctrl+Z brings them back until you close the file.');
  if (!v) return;
  const { parsePages } = await import('../../app/form');
  const pages = parsePages(String(v.pages ?? ''), total);
  await ctx.controller.apply(id, deletePages(pages));
  ctx.toast(`Removed ${pages.length === 1 ? 'page ' + (pages[0] + 1) : pages.length + ' pages'}. Ctrl+Z brings ${pages.length === 1 ? 'it' : 'them'} back.`);
}
