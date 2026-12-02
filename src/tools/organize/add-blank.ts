import type { ToolContext } from '../types';
import { requireDoc } from './_shared';
import { t } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const v = await ctx.form('Add blank pages', [
    { k: 'select', id: 'where', label: 'Where', value: 'end', options: [['end', 'One at the end'], ['start', 'One at the start'], ['each', 'One after every page (to print single-sided pages two-sided)']] },
  ], 'Add');
  if (!v) return;
  const { addBlank } = await import('../../core/pages-more');
  await ctx.controller.apply(id, { kind: 'add-blank', label: t('Added blank pages'), run: b => addBlank(b, v.where as 'end') });
  ctx.toast(t('Added. Undo takes them out.'));
}
