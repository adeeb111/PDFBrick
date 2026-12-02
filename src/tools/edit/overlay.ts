import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t } from '../../i18n/i18n';

/** Another PDF (letterhead, form background, a stamp) on top of or behind every page. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const [over] = await ctx.pickPdfs(false);
  if (!over) return;
  const v = await ctx.form(t('Overlay {name}', { name: over.name }), [
    { k: 'select', id: 'where', label: 'Put it', value: 'behind', options: [['behind', 'Behind the pages (letterhead, background)'], ['front', 'On top of the pages (stamp)']] },
    { k: 'select', id: 'which', label: 'Pages of the overlay', value: 'first', options: [['first', 'Its first page on every page'], ['match', 'Page by page (its page 1 on page 1, and so on)']] },
    { k: 'range', id: 'opacity', label: 'Opacity', value: 100, min: 10, max: 100, step: 5, unit: '%' },
  ], 'Overlay');
  if (!v) return;
  const { overlay } = await import('../../core/pages-more');
  let bare = 0;
  await ctx.controller.apply(id, { kind: 'overlay', label: t('Overlaid {name}', { name: over.name }), run: b => overlay(b, over.bytes, { behind: v.where === 'behind', matchPages: v.which === 'match', opacity: Number(v.opacity) / 100, skipped: n => { bare = n; } }) });
  ctx.toast(bare ? (bare === 1 ? t('Overlay added. {name} has fewer pages, so the last page was left as they were. Undo takes it off.', { name: over.name }) : t('Overlay added. {name} has fewer pages, so the last {n} pages were left as they were. Undo takes it off.', { name: over.name, n: bare })) : t('Overlay added. Undo takes it off.'));
}
