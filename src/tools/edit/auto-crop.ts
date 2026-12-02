import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

/** Trims the white margins of every page to what is printed on it, plus a little room. Nothing is deleted: undo, or
 *  Crop PDF, gives the margins back. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('Trim white margins', [{ k: 'number', id: 'margin', label: 'Room left round the content', value: 12, min: 0, max: 72, unit: 'pt' }], 'Trim');
  if (!v) return;
  const { inkBox, cropTo } = await import('../../core/pages-tools');
  const scale = 0.6;
  const boxes = await ctx.renderer.withDoc(rev.bytes, async (e, doc) => { const out = []; for (let i = 0; i < doc.pages.length; i++) out.push(inkBox(await ctx.renderer.pixels(e, doc, i, scale), scale)); return out; });
  let n = 0;
  await ctx.controller.apply(id, { kind: 'auto-crop', label: t('Trimmed white margins'), run: async b => { const r = await cropTo(b, boxes, Number(v.margin)); n = r.cropped; return r.bytes; } });
  ctx.toast(n ? tn(n, 'Trimmed the margins of {n} page.', 'Trimmed the margins of {n} pages.') : t('The pages have no white margins to trim.'));
}
