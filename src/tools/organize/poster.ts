import type { ToolContext } from '../types';
import { requireDoc, baseName, untaggedNote } from './_shared';
import { t } from '../../i18n/i18n';

/** One page printed large across several sheets, overlapping a little so they can be taped together. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), n = ctx.controller.current(id).pageCount;
  const v = await ctx.form('Poster', [
    { k: 'number', id: 'page', label: 'Page', value: ctx.currentPage + 1, min: 1, max: n, maxOfFile: true },
    { k: 'number', id: 'across', label: 'Sheets across', value: 2, min: 2, max: 10 },
    { k: 'select', id: 'paper', label: 'Paper you print on', value: 'a4', options: [['a4', 'A4'], ['letter', 'Letter'], ['a3', 'A3']] },
  ], 'Make poster');
  if (!v) return;
  const { poster } = await import('../../core/pages-more');
  await ctx.openAsNew(`${baseName(ctx.docName())}-poster.pdf`, await poster(ctx.controller.current(id).bytes, Number(v.page) - 1, String(v.paper), Number(v.across)));
  ctx.toast(t('Made the poster sheets. Trim one edge of each and tape them together.') + await untaggedNote(ctx.controller.current(id).bytes));
}
