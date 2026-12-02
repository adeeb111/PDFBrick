import type { ToolContext } from '../types';
import { requireDoc } from './_shared';
import { t } from '../../i18n/i18n';

/** Each page cut into parts, such as a scanned two-page spread into two pages. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const v = await ctx.form('Divide pages', [
    { k: 'select', id: 'how', label: 'Cut each page into', value: '2x1', options: [['2x1', 'Left and right halves (book spreads)'], ['1x2', 'Top and bottom halves'], ['2x2', 'Four quarters']] },
    { k: 'note', text: 'Each part shows only its own piece, but the whole page stays inside it (as with cropping). To remove what is outside a piece for good, use Redact.' },
  ], 'Divide');
  if (!v) return;
  const [c, r] = String(v.how).split('x').map(Number);
  const { divide } = await import('../../core/pages-more');
  await ctx.controller.apply(id, { kind: 'divide', label: t('Divided pages'), run: b => divide(b, c, r) });
  ctx.toast(t('Pages divided. Undo puts them back together.'));
}
