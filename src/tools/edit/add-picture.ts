import { pngOrJpeg } from '../../core/photo';
import { PHOTO_ACCEPT } from '../../formats/registry';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../core/page-range';
import { t, tn } from '../../i18n/i18n';

/** A logo, stamp or scanned signature on the chosen pages. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const [img] = await ctx.pickFiles(PHOTO_ACCEPT, false);
  if (!img) return;
  try { img.bytes = await pngOrJpeg(img.bytes); } catch (e) { ctx.toast(`${img.name}: ${(e as Error).message}`, 'bad'); return; }
  const kind = img.bytes[0] === 0x89 ? 'png' : img.bytes[0] === 0xff ? 'jpg' : null;
  if (!kind) { ctx.toast(t('{name} is not a PNG or JPEG picture.', { name: img.name }), 'bad'); return; }
  const v = await ctx.form(t('Add {name}', { name: img.name }), [
    { k: 'select', id: 'spot', label: 'Where', value: 'top-right', options: [['top-left', 'Top left'], ['top-right', 'Top right'], ['center', 'Centre'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']] },
    { k: 'range', id: 'width', label: 'Width', value: 20, min: 5, max: 100, step: 1, unit: t('% of the page') },
    { k: 'range', id: 'opacity', label: 'Opacity', value: 100, min: 10, max: 100, step: 5, unit: '%' },
    { k: 'number', id: 'margin', label: 'Distance from the edge', value: 28, min: 0, max: 144, unit: 'pt' },
    { k: 'pages', id: 'pages', label: 'Pages', value: '', total: rev.pageCount },
  ], 'Add picture');
  if (!v) return;
  const { addPicture } = await import('../../core/pages-more');
  const pages = parsePages(String(v.pages), rev.pageCount);
  await ctx.controller.apply(id, { kind: 'add-picture', label: t('Added {name}', { name: img.name }), run: b => addPicture(b, img.bytes, kind, { pages, spot: v.spot as 'center', widthShare: Number(v.width) / 100, opacity: Number(v.opacity) / 100, margin: Number(v.margin) }) });
  ctx.toast(tn(pages.length, 'Added {name} to {n} page. Undo takes it off.', 'Added {name} to {n} pages. Undo takes it off.', { name: img.name }));
}
