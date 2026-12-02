import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFRef, PDFArray, decodePDFRawStream } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

/** 100 megapixels: far beyond any real picture in a PDF. */
const MAX_PIXELS = 100_000_000;

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const doc = await PDFDocument.load(ctx.controller.current(id).bytes, { updateMetadata: false });
  const files: { name: string; bytes: Uint8Array }[] = [];
  let skipped = 0, n = 0, tiny = 0;
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || obj.dict.get(PDFName.of('Subtype'))?.toString() !== '/Image') continue;
    const d = obj.dict, W = (d.get(PDFName.of('Width')) as PDFNumber | undefined)?.asNumber?.() ?? 0, H = (d.get(PDFName.of('Height')) as PDFNumber | undefined)?.asNumber?.() ?? 0;
    // a picture without a size is damaged: skipped and counted, never the end of the whole export
    if (!(W > 0 && H > 0 && Number.isInteger(W) && Number.isInteger(H))) { skipped++; continue; }
    if (W * H < 64 * 64) { tiny++; continue; } /* tiny bits of decoration: counted and said */
    const f = d.get(PDFName.of('Filter'))?.toString();
    const name = `${baseName(ctx.docName())}-image${String(++n).padStart(3, '0')}`;
    if (f === '/DCTDecode') { files.push({ name: `${name}.jpg`, bytes: obj.contents }); continue; }
    if (f === '/JPXDecode') { files.push({ name: `${name}.jp2`, bytes: obj.contents }); continue; }
    try {
      let cs = d.get(PDFName.of('ColorSpace')); if (cs instanceof PDFRef) cs = doc.context.lookup(cs);
      // ICCBased with one or three components (what cameras and scanners write) holds gray or RGB values too
      let comps = cs?.toString() === '/DeviceGray' ? 1 : cs?.toString() === '/DeviceRGB' ? 3 : 0;
      if (cs instanceof PDFArray && cs.get(0)?.toString() === '/ICCBased') {
        const prof = doc.context.lookup(cs.get(1)), nn = prof instanceof PDFRawStream ? prof.dict.lookup(PDFName.of('N')) : undefined;
        const k = nn instanceof PDFNumber ? nn.asNumber() : 0;
        if (k === 1 || k === 3) comps = k;
      }
      const bpc = (d.get(PDFName.of('BitsPerComponent')) as PDFNumber | undefined)?.asNumber();
      if (!comps || bpc !== 8) { skipped++; continue; }
      // a size the file claims is only believed when the picture data really holds that many pixels (and is not
      // absurd), so a crafted file cannot make the app try to allocate gigabytes
      if (W * H > MAX_PIXELS) { skipped++; continue; }
      const raw = decodePDFRawStream(obj).decode();
      if (raw.length < W * H * comps) { skipped++; continue; }
      // a soft mask (transparency) of the same size becomes the alpha, so cut-out logos stay cut out
      let alpha: Uint8Array | null = null;
      const sm = d.get(PDFName.of('SMask')), smo = sm instanceof PDFRef ? doc.context.lookup(sm) : null;
      if (smo instanceof PDFRawStream && (smo.dict.get(PDFName.of('Width')) as PDFNumber | undefined)?.asNumber?.() === W && (smo.dict.get(PDFName.of('Height')) as PDFNumber | undefined)?.asNumber?.() === H) {
        try { const a = decodePDFRawStream(smo).decode(); if (a.length >= W * H) alpha = a; } catch { /* drawn opaque */ }
      }
      const rgba = new Uint8ClampedArray(W * H * 4);
      for (let i = 0; i < W * H; i++) { const s = i * comps, o = i * 4; rgba[o] = raw[s]; rgba[o + 1] = raw[comps === 3 ? s + 1 : s]; rgba[o + 2] = raw[comps === 3 ? s + 2 : s]; rgba[o + 3] = alpha ? alpha[i] : 255; }
      const c = new OffscreenCanvas(W, H); c.getContext('2d')!.putImageData(new ImageData(rgba, W, H), 0, 0);
      files.push({ name: `${name}.png`, bytes: new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()) });
    } catch { skipped++; }
  }
  const small = tiny ? ` ${tn(tiny, '{n} very small picture (under 64 × 64 pixels, such as icons) was left out.', '{n} very small pictures (under 64 × 64 pixels, such as icons) were left out.')}` : '';
  if (!files.length) { ctx.toast(skipped ? `${tn(skipped, "Found {n} picture in formats PDFBrick can't export yet. PDF to images saves whole pages instead.", "Found {n} pictures in formats PDFBrick can't export yet. PDF to images saves whole pages instead.")}${small}` : tiny ? t('Only very small pictures here: {n} under 64 × 64 pixels (such as icons), which are not saved.', { n: tiny }) : t('No pictures in this file.')); return; }
  await ctx.saveFiles(files, `${baseName(ctx.docName())}-images.zip`);
  ctx.toast(`${skipped ? tn(files.length, 'Saved {n} picture; {skipped} in unusual formats were skipped.', 'Saved {n} pictures; {skipped} in unusual formats were skipped.', { skipped }) : tn(files.length, 'Saved {n} picture.', 'Saved {n} pictures.')}${small}`);
}
