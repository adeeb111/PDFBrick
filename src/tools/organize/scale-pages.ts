import type { ToolContext } from '../types';
import { requireDoc, untaggedNote } from './_shared';
import { t } from '../../i18n/i18n';

/** Every page fitted to one paper size, for printing a mix of sizes or a US file on A4. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const v = await ctx.form('Fit pages to paper', [
    { k: 'select', id: 'paper', label: 'Paper size', value: 'a4', options: [['a4', 'A4'], ['letter', 'Letter'], ['legal', 'Legal'], ['a3', 'A3'], ['a5', 'A5']] },
    { k: 'number', id: 'margin', label: 'Margin', value: 0, min: 0, max: 72, unit: 'pt' },
    { k: 'note', text: 'Pages keep their proportions and turn to match. Comments are printed into the pages; links, bookmarks and form fields stay.' },
  ], 'Resize');
  if (!v) return;
  const { scaleTo } = await import('../../core/pages-more'), note = await untaggedNote(ctx.controller.current(id).bytes);
  await ctx.controller.apply(id, { kind: 'scale', label: t('Fitted pages to {paper}', { paper: String(v.paper).toUpperCase() }), run: b => scaleTo(b, String(v.paper), Number(v.margin)) });
  ctx.toast(t('Pages resized. Undo puts them back.') + note);
}
