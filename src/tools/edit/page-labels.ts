import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t } from '../../i18n/i18n';

/** What viewers show as page numbers: roman numerals for a front section, then 1, 2, 3 (or a prefix like A-1). */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), n = ctx.controller.current(id).pageCount;
  const styles: [string, string][] = [['r', 'i, ii, iii'], ['R', 'I, II, III'], ['D', '1, 2, 3'], ['a', 'a, b, c'], ['A', 'A, B, C'], ['', t('No number (prefix only)')]];
  const v = await ctx.form('Page labels', [
    { k: 'number', id: 'front', label: 'Pages in the front section (cover, contents)', value: 0, min: 0, max: n - 1, maxOfFile: true },
    { k: 'select', id: 'fs', label: 'Front section numbers', value: 'r', options: styles },
    { k: 'select', id: 'bs', label: 'Main section numbers', value: 'D', options: styles },
    { k: 'text', id: 'prefix', label: 'Prefix for the main section (optional)', value: '', placeholder: 'A-' },
    { k: 'number', id: 'first', label: 'Main section starts at', value: 1, min: 1, max: 100000 },
    { k: 'note', text: 'This changes the numbers viewers show (and Go to page), not the text printed on the pages. Use Page numbers or Header and footer for that.' },
  ], 'Set labels');
  if (!v) return;
  const { pageLabels } = await import('../../core/pages-more');
  const front = Number(v.front), ranges = [
    ...(front ? [{ from: 0, style: v.fs as 'r', prefix: '', first: 1 }] : []),
    { from: front, style: v.bs as 'D', prefix: String(v.prefix), first: Number(v.first) },
  ];
  await ctx.controller.apply(id, { kind: 'page-labels', label: t('Set page labels'), run: b => pageLabels(b, ranges) });
  ctx.toast(t('Page labels set. Undo puts them back.'));
}
