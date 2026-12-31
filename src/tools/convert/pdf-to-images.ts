import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { parsePages } from '../../core/page-range';
import { t, tn } from '../../i18n/i18n';
import { kit } from '../../core/kit';

/** The most pixels one picture may have (what a canvas can hold): an A0 page at 300 dpi has 140 million. */
const MOST_PIXELS = 268_000_000;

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
  const wide = await ctx.renderer.withDoc(rev.bytes, async (_e, doc) => doc.pages.map(p => p.size.width));
  let done = 0;
  const make = async (i: number) => {
    const large = () => new Error(t('Page {n} is too large to make a picture of at this resolution. Choose a lower one', { n: i + 1 }));
    const width = Math.max(1, Math.round(wide[i] * scale)), r = await kit.renderPage(rev.bytes, i + 1, width, { timeoutMs: 180_000, maxPixels: MOST_PIXELS });
    if (!r.ok) throw r.error.code === 'failed' || r.error.code === 'bad-input' ? large() : new Error(r.error.message);
    // a page made smaller to fit is not the resolution chosen: say so rather than save it
    if (r.width < width - 1) throw large();
    let bytes = r.png;
    if (fmt !== 'png') {
      const im = await createImageBitmap(new Blob([r.png as BlobPart], { type: 'image/png' })), c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      c.getContext('2d')!.drawImage(im, 0, 0); im.close();
      const blob = await new Promise<Blob | null>(done => c.toBlob(done, `image/${fmt}`, 0.9)); c.width = 0;
      if (blob && blob.type !== `image/${fmt}`) throw new Error(t('This browser cannot make WebP pictures. Choose PNG or JPEG'));
      if (!blob) throw large();
      bytes = new Uint8Array(await blob.arrayBuffer());
    }
    ctx.step?.(++done / pages.length, t('Page {page} of {pages}', { page: done, pages: pages.length }));
    return { name: `${baseName(ctx.docName())}-p${String(i + 1).padStart(3, '0')}.${fmt === 'jpeg' ? 'jpg' : fmt}`, bytes };
  };
  /* (the kit draws two pages at a time) */
  for (let k = 0; k < pages.length; k += 2) files.push(...await Promise.all(pages.slice(k, k + 2).map(make)));
  await ctx.saveFiles(files, `${baseName(ctx.docName())}-images.zip`);
  ctx.toast(tn(files.length, 'Saved {n} image.', 'Saved {n} images.'));
}
