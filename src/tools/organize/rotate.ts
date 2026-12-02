import { rotate } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc, targetPages, pageList } from './_shared';
import { tn } from '../../i18n/i18n';

const LAST = 'pdfbrick.rotate';

/** Turns pages a quarter turn either way, or a half turn. The pages are asked for, starting from the selected pages
 *  (or the page in view), so any pages can be turned even where none can be selected (the website's tool page). */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), total = ctx.controller.current(id).pageCount;
  let last = '90'; try { last = localStorage.getItem(LAST) ?? '90'; } catch { /* default */ }
  const v = await ctx.form('Rotate pages', [
    { k: 'pages', id: 'pages', label: 'Pages', value: pageList(targetPages(ctx), total), total },
    { k: 'select', id: 'deg', label: 'Turn', value: last, options: [['90', 'Clockwise, a quarter turn'], ['270', 'Anticlockwise, a quarter turn'], ['180', 'Upside down, a half turn']] },
  ], 'Rotate');
  if (!v) return;
  try { localStorage.setItem(LAST, String(v.deg)); } catch { /* not kept */ }
  const { parsePages } = await import('../../app/form');
  const pages = parsePages(String(v.pages ?? ''), total);
  await ctx.controller.apply(id, rotate(pages, Number(v.deg) as 90 | 180 | 270));
  /* said, as Remove pages does (PDFCORE-4) */
  ctx.toast(tn(pages.length, 'Rotated {n} page.', 'Rotated {n} pages.'));
}
