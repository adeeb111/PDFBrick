import { rotate } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc, targetPages } from './_shared';

const LAST = 'pdfbrick.rotate';

/** Turns the selected pages (or the page in view) a quarter turn either way, or a half turn. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), pages = targetPages(ctx);
  let last = '90'; try { last = localStorage.getItem(LAST) ?? '90'; } catch { /* default */ }
  const v = await ctx.form(`Rotate ${pages.length === 1 ? `page ${pages[0] + 1}` : `${pages.length} pages`}`, [
    { k: 'select', id: 'deg', label: 'Turn', value: last, options: [['90', 'Clockwise, a quarter turn'], ['270', 'Anticlockwise, a quarter turn'], ['180', 'Upside down, a half turn']] },
  ], 'Rotate');
  if (!v) return;
  try { localStorage.setItem(LAST, String(v.deg)); } catch { /* not kept */ }
  await ctx.controller.apply(id, rotate(pages, Number(v.deg) as 90 | 180 | 270));
}
