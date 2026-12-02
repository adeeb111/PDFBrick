import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { pageSizes } = await import('../../core/pages-more');
  const rows = await pageSizes(ctx.controller.current(id).bytes);
  /* the paper names are names (A4, Letter); Custom and the orientations are words */
  const paper = (p: string) => (p === 'Custom' ? t('Custom') : p), turn = (o: string) => (o === 'Landscape' ? t('Landscape') : t('Portrait'));
  const kinds = new Set(rows.map(r => `${paper(r.paper)} ${turn(r.orientation)}`));
  await ctx.report(t('Page sizes in {name}', { name: ctx.docName() }), [t('Page'), t('Paper'), t('Size'), t('Inches'), t('Orientation')], rows.map(r => [String(r.page), paper(r.paper), r.mm, r.inch, turn(r.orientation)]),
    kinds.size === 1 ? t('All pages are the same: {kind}.', { kind: [...kinds][0] }) : t('{n} different sizes. Fit pages to paper makes them one size.', { n: kinds.size }));
}
