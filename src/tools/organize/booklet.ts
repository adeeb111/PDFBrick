import type { ToolContext } from '../types';
import { requireDoc, baseName, untaggedNote } from './_shared';
import { t } from '../../i18n/i18n';

/** A booklet to print on both sides and fold: two pages a side, in folding order. Opens as a new file. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const v = await ctx.form('Booklet', [
    { k: 'select', id: 'paper', label: 'Paper you print on', value: 'a4', options: [['a4', 'A4'], ['letter', 'Letter'], ['a3', 'A3 (makes A4 pages)'], ['legal', 'Legal']] },
    { k: 'note', text: 'Print on both sides, flipping on the short edge, then fold the stack in the middle. Blank pages are added at the end to make a multiple of four.' },
    { k: 'note', text: 'Bookmarks and links open the sheet each page is on. Form fields are printed in with their answers, and page labels are left out.' },
  ], 'Make booklet');
  if (!v) return;
  const { booklet } = await import('../../core/pages-more');
  await ctx.openAsNew(`${baseName(ctx.docName())}-booklet.pdf`, await booklet(ctx.controller.current(id).bytes, String(v.paper)));
  ctx.toast(t('Made the booklet. It opened as a new tab.') + await untaggedNote(ctx.controller.current(id).bytes));
}
