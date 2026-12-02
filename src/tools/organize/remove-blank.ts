import { ask } from '../../app/form';
import { deletePages } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc } from './_shared';
import { t, tn } from '../../i18n/i18n';

/** Pages with almost no ink and no text. A title page ("Chapter 3") or a signature page has little ink but is not
 *  blank: any text on the page keeps it. `limit` is the share of dark pixels below which a page is blank. */
export async function blankPages(ctx: ToolContext, bytes: Uint8Array, limit: number, thr: number): Promise<number[]> {
  const blank: number[] = [];
  await ctx.renderer.withDoc(bytes, async (e, doc) => {
    for (let i = 0; i < doc.pages.length; i++) {
      const px = await ctx.renderer.pixels(e, doc, i, 0.4);
      let dark = 0; const n = px.width * px.height;
      for (let k = 0; k < n; k++) { const o = k * 4; if ((px.data[o] + px.data[o + 1] + px.data[o + 2]) / 3 < thr) dark++; }
      if (dark / n < limit && !(await e.extractText(doc, [i]).toPromise()).trim()) blank.push(i);
    }
  });
  return blank;
}

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('Remove blank pages', [
    { k: 'range', id: 'ink', label: 'A page counts as blank when ink covers less than', value: 0.3, min: 0.05, max: 3, step: 0.05, unit: '%' },
    { k: 'check', id: 'scans', label: 'Ignore light scanner noise and paper shadows', value: true },
  ], 'Find blank pages');
  if (!v) return;
  const blank = await blankPages(ctx, rev.bytes, Number(v.ink) / 100, v.scans ? 200 : 245);
  if (!blank.length) { ctx.toast(t('No blank pages found.')); return; }
  if (blank.length === rev.pageCount) { ctx.toast(t('Every page looks blank, so nothing was removed. Try a lower setting.'), 'bad'); return; }
  if (!await ask(tn(blank.length, 'Remove {n} blank page: {pages}?', 'Remove {n} blank pages: {pages}?', { pages: blank.map(i => i + 1).join(', ') }))) return;
  await ctx.controller.apply(id, deletePages(blank));
  const { showResult } = await import('../../ui/result'), all = rev.pageCount, left = all - blank.length;
  showResult(tn(blank.length, '{n} blank page removed', '{n} blank pages removed'), [{ label: t('Before'), value: all, text: tn(all, '{n} page', '{n} pages'), tone: 'ghost' }, { label: t('After'), value: left, text: tn(left, '{n} page', '{n} pages') }], t('Undo brings them back.'));
}
