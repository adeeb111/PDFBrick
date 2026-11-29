import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { pageSizes } = await import('../../core/pages-more');
  const rows = await pageSizes(ctx.controller.current(id).bytes);
  const kinds = new Set(rows.map(r => `${r.paper} ${r.orientation}`));
  await ctx.report(`Page sizes in ${ctx.docName()}`, ['Page', 'Paper', 'Size', 'Inches', 'Orientation'], rows.map(r => [String(r.page), r.paper, r.mm, r.inch, r.orientation]),
    kinds.size === 1 ? `All pages are the same: ${[...kinds][0]}.` : `${kinds.size} different sizes. Fit pages to paper makes them one size.`);
}
