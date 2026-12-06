// Which pictures Compress can make smaller, for Compress itself and for Inspect ▸ Size, which says about how much.
import { PDFName, PDFNumber, PDFArray, PDFRef, type PDFContext, type PDFDict, type PDFRawStream } from 'pdf-lib';

export interface Shrinkable { w: number; h: number; /** colours per pixel */ cs: 1 | 3; jpeg: boolean }

/** The picture as Compress reads it; null when it is left as it is: tiny, a mask, CMYK, or packed in a way that is not
 *  read there (JPEG 2000, fax, JBIG2). */
export function shrinkable(d: PDFDict, ctx: PDFContext): Shrinkable | null {
  const w = (d.get(PDFName.of('Width')) as PDFNumber)?.asNumber?.(), h = (d.get(PDFName.of('Height')) as PDFNumber)?.asNumber?.();
  // a size beyond any real picture (100 megapixels) is a damaged or hostile file: that picture is left as it is
  if (!w || !h || w * h < 40000 || w * h > 100_000_000 || d.get(PDFName.of('ImageMask')) || d.get(PDFName.of('Decode')) || d.get(PDFName.of('Mask'))) return null;
  const filter = d.get(PDFName.of('Filter'));
  const f = filter instanceof PDFArray ? (filter.size() === 1 ? filter.get(0).toString() : 'multi') : filter?.toString();
  const cs = colorComponents(d, ctx);
  if (cs !== 3 && cs !== 1) return null; /* CMYK pictures are left alone (colours would shift) */
  if (f === '/DCTDecode') return { w, h, cs, jpeg: true };
  const bpc = (d.get(PDFName.of('BitsPerComponent')) as PDFNumber | undefined)?.asNumber?.();
  return (f === '/FlateDecode' || f === undefined) && bpc === 8 ? { w, h, cs, jpeg: false } : null;
}

/** The longest side Compress keeps at its Recommended level, which Inspect ▸ Size uses. */
export const MEDIUM_MAX = 2200;
/** About what Compress saves on a picture of `bytes`: a JPEG at its Recommended level takes about a byte for 7 pixels.
 *  0 when that would not be a tenth smaller, as then Compress keeps the picture. */
export function saving(p: Shrinkable, bytes: number): number {
  const k = Math.min(1, MEDIUM_MAX / Math.max(p.w, p.h)), after = (p.w * k * p.h * k) / 7;
  return after > bytes * 0.9 ? 0 : Math.round(bytes - after);
}

function colorComponents(d: PDFDict, ctx: PDFContext): number {
  let cs = d.get(PDFName.of('ColorSpace'));
  if (cs instanceof PDFRef) cs = ctx.lookup(cs);
  const n = cs?.toString();
  if (n === '/DeviceRGB' || n === '/CalRGB') return 3;
  if (n === '/DeviceGray' || n === '/CalGray') return 1;
  if (cs instanceof PDFArray && cs.get(0)?.toString() === '/ICCBased') {
    const prof = ctx.lookup(cs.get(1)) as PDFRawStream | undefined;
    return (prof?.dict.get(PDFName.of('N')) as PDFNumber | undefined)?.asNumber() ?? 0;
  }
  return 0;
}
