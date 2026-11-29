import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../app/form';

/** A rubber stamp (Approved, Paid, Draft…) with the date and a name, on the pages you pick. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), total = ctx.controller.current(id).pageCount;
  const { stamp, STAMPS } = await import('../../core/pages-tools');
  const today = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  const v = await ctx.form('Add a stamp', [
    { k: 'select', id: 'word', label: 'Stamp', value: 'Approved', options: [...Object.keys(STAMPS).map(w => [w, w] as [string, string]), ['custom', 'My own words…']] },
    { k: 'text', id: 'custom', label: 'My own words (when chosen above)', value: '' },
    { k: 'text', id: 'sub', label: 'Under it', value: today, placeholder: 'Date, name or reference' },
    { k: 'select', id: 'spot', label: 'Where', value: 'tr', options: [['tr', 'Top right'], ['tl', 'Top left'], ['br', 'Bottom right'], ['bl', 'Bottom left'], ['c', 'Centre']] },
    { k: 'pages', id: 'pages', label: 'Pages', value: String(ctx.currentPage + 1), total },
  ], 'Stamp');
  if (!v) return;
  const word = v.word === 'custom' ? String(v.custom).trim() : String(v.word);
  if (!word) { ctx.toast('Write the words for your stamp first.', 'bad'); return; }
  const color = STAMPS[word] ?? '#1F5FD6', pages = parsePages(String(v.pages), total);
  await ctx.controller.apply(id, { kind: 'stamp', label: `Stamped ${word}`, run: b => stamp(b, { word, color, pages, spot: v.spot as 'tr', sub: String(v.sub).trim() || undefined }) });
  ctx.toast(`Stamped ${word} on ${pages.length} page${pages.length === 1 ? '' : 's'}.`);
}
