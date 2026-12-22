import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { parsePages } from '../../app/form';
import { t, tn } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('PDF to images', [
    { k: 'select', id: 'fmt', label: 'Format', value: 'png', options: [['png', 'PNG (sharp text)'], ['jpeg', 'JPEG (smaller photos)'], ['webp', 'WebP (small, for the web)']] },
    { k: 'select', id: 'dpi', label: 'Resolution', value: '150', options: [['72', '72 dpi (screen)'], ['150', '150 dpi'], ['300', '300 dpi (print)'], ['600', '600 dpi']] },
    { k: 'pages', id: 'pages', label: 'Pages', value: '', total: rev.pageCount },
  ], 'Save images');
  if (!v) return;
  const pages = parsePages(String(v.pages), rev.pageCount), scale = Number(v.dpi) / 72, fmt = String(v.fmt);
  const files: { name: string; bytes: Uint8Array }[] = [];
  await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    for (const [k, i] of pages.entries()) {
      ctx.step?.(k / pages.length, t('Page {page} of {pages}', { page: k + 1, pages: pages.length }));
      const px = await ctx.renderer.pixels(e, doc, i, scale);
      const c = document.createElement('canvas'); c.width = px.width; c.height = px.height;
      const g = c.getContext('2d')!;
      if (fmt === 'jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
      g.putImageData(new ImageData(px.data, px.width, px.height), 0, 0);
      const blob = await new Promise<Blob | null>(r => c.toBlob(r, `image/${fmt}`, 0.9));
      if (blob && blob.type !== `image/${fmt}`) throw new Error(t('This browser cannot make WebP pictures. Choose PNG or JPEG'));
      // a canvas too large for the browser gives no picture: say so rather than leave the page out of the zip
      if (!blob) throw new Error(t('Page {n} is too large to make a picture of at this resolution. Choose a lower one', { n: i + 1 }));
      files.push({ name: `${baseName(ctx.docName())}-p${String(i + 1).padStart(3, '0')}.${fmt === 'jpeg' ? 'jpg' : fmt}`, bytes: new Uint8Array(await blob.arrayBuffer()) });
    }
  });
  await ctx.saveFiles(files, `${baseName(ctx.docName())}-images.zip`);
  ctx.toast(tn(files.length, 'Saved {n} image.', 'Saved {n} images.'));
}
