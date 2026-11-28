import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFRef, decodePDFRawStream } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const doc = await PDFDocument.load(ctx.controller.current(id).bytes, { updateMetadata: false });
  const files: { name: string; bytes: Uint8Array }[] = [];
  let skipped = 0, n = 0;
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || obj.dict.get(PDFName.of('Subtype'))?.toString() !== '/Image') continue;
    const d = obj.dict, W = (d.get(PDFName.of('Width')) as PDFNumber).asNumber(), H = (d.get(PDFName.of('Height')) as PDFNumber).asNumber();
    if (W * H < 64 * 64) continue; // tiny bits of decoration
    const f = d.get(PDFName.of('Filter'))?.toString();
    const name = `${baseName(ctx.docName())}-image${String(++n).padStart(3, '0')}`;
    if (f === '/DCTDecode') { files.push({ name: `${name}.jpg`, bytes: obj.contents }); continue; }
    if (f === '/JPXDecode') { files.push({ name: `${name}.jp2`, bytes: obj.contents }); continue; }
    try {
      let cs = d.get(PDFName.of('ColorSpace')); if (cs instanceof PDFRef) cs = doc.context.lookup(cs);
      const comps = cs?.toString() === '/DeviceGray' ? 1 : cs?.toString() === '/DeviceRGB' ? 3 : 0;
      const bpc = (d.get(PDFName.of('BitsPerComponent')) as PDFNumber | undefined)?.asNumber();
      if (!comps || bpc !== 8) { skipped++; continue; }
      const raw = decodePDFRawStream(obj).decode(), rgba = new Uint8ClampedArray(W * H * 4);
      for (let i = 0; i < W * H; i++) { const s = i * comps; rgba.set(comps === 3 ? [raw[s], raw[s + 1], raw[s + 2], 255] : [raw[s], raw[s], raw[s], 255], i * 4); }
      const c = new OffscreenCanvas(W, H); c.getContext('2d')!.putImageData(new ImageData(rgba, W, H), 0, 0);
      files.push({ name: `${name}.png`, bytes: new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()) });
    } catch { skipped++; }
  }
  if (!files.length) { ctx.toast(skipped ? `Found ${skipped} picture${skipped === 1 ? '' : 's'} in formats PDFBrick can't export yet. PDF to images saves whole pages instead.` : 'No pictures in this file.'); return; }
  await ctx.saveFiles(files, `${baseName(ctx.docName())}-images.zip`);
  ctx.toast(`Saved ${files.length} picture${files.length === 1 ? '' : 's'}${skipped ? `; ${skipped} in unusual formats were skipped` : ''}.`);
}
