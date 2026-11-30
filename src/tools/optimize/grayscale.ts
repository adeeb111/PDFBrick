import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { PDFDocument } from 'pdf-lib';

/** A black-and-white copy for printing. Pages become grey pictures, so it opens as a new file and the original keeps
 *  its text. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('Grayscale or picture copy', [
    { k: 'select', id: 'col', label: 'Colours', value: 'gray', options: [['gray', 'Grayscale (black and white printing)'], ['color', 'Keep colours (flatten everything into pictures)']] },
    { k: 'select', id: 'dpi', label: 'Quality', value: '150', options: [['100', 'Small file (100 dpi)'], ['150', 'Normal (150 dpi)'], ['300', 'Print quality (300 dpi)']] },
    { k: 'note', text: 'Each page becomes a picture: text in the copy cannot be selected or searched (run Make searchable on it if needed). The file open now is not changed.' },
  ], 'Make copy');
  if (!v) return;
  const out = await PDFDocument.create(), scale = Number(v.dpi) / 72;
  await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    for (let i = 0; i < rev.pageCount; i++) {
      const px = await ctx.renderer.pixels(e, doc, i, scale), d = px.data;
      if (v.col === 'gray') for (let k = 0; k < d.length; k += 4) { const y = Math.round(0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2]); d[k] = d[k + 1] = d[k + 2] = y; }
      const c = document.createElement('canvas'); c.width = px.width; c.height = px.height;
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.putImageData(new ImageData(new Uint8ClampedArray(d), px.width, px.height), 0, 0);
      const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.85));
      if (!blob) throw new Error(`Page ${i + 1} is too large to turn into a picture at this resolution. Choose a lower one`);
      const jpg = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const w = px.width / scale, h = px.height / scale;
      out.addPage([w, h]).drawImage(jpg, { x: 0, y: 0, width: w, height: h });
    }
  });
  await ctx.openAsNew(`${baseName(ctx.docName())}-${v.col === 'gray' ? 'grayscale' : 'pictures'}.pdf`, await out.save());
  ctx.toast(`Made a ${v.col === 'gray' ? 'grayscale' : 'picture'} copy. It opened as a new tab.`);
}
