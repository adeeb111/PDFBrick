/* Round-3 backlog, pictures: Extract pictures and Compress with predictors, masks, palettes, CMYK and inverted
   pictures, a JPEG behind a filter chain, and what Compress keeps of a picture (alternate text, colour profile). The
   canvas is a stand-in here that hands back the pixels it was given. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, PDFHexString, PDFDict } from 'pdf-lib';
import { exportPicture, run as extractPictures } from '../src/tools/optimize/extract-images';
import type { ToolContext } from '../src/tools/types';
import { compress } from '../src/tools/optimize/compress';
import { jpegAsIs } from '../src/rebuild/extract';

let drawn: Uint8ClampedArray | null = null;
let jpegPixels: Uint8ClampedArray | null = null;
class FakeImageData { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} }
class FakeCanvas {
  px: Uint8ClampedArray;
  constructor(public width: number, public height: number) { this.px = new Uint8ClampedArray(width * height * 4); }
  getContext() {
    const c = this;
    return { putImageData(i: FakeImageData) { c.px = i.data; }, drawImage(b: { px: Uint8ClampedArray }) { c.px = b.px; }, getImageData() { return { data: c.px }; } };
  }
  async convertToBlob(o?: { type?: string }) { drawn = this.px; return new Blob([o?.type === 'image/jpeg' ? new Uint8Array(10) : (this.px as Uint8ClampedArray<ArrayBuffer>)]); }
}
beforeEach(() => {
  drawn = null; jpegPixels = null;
  vi.stubGlobal('ImageData', FakeImageData);
  vi.stubGlobal('OffscreenCanvas', FakeCanvas);
  vi.stubGlobal('createImageBitmap', async (src: unknown) => ({ px: src instanceof FakeImageData ? src.data : jpegPixels, close() {} }));
});
afterEach(() => vi.unstubAllGlobals());

const pixels = async (f: { bytes: Uint8Array } | null) => [...new Uint8Array(await new Blob([f!.bytes as Uint8Array<ArrayBuffer>]).arrayBuffer())];
/* rows written with PNG row filters: 0 (none) and 2 (up), one byte for the filter before each row */
const pngRows = (rows: number[][], filters: number[]) => {
  const out: number[] = [];
  rows.forEach((r, i) => { out.push(filters[i]); r.forEach((v, k) => out.push(filters[i] === 2 && i ? (v - rows[i - 1][k]) & 255 : v)); });
  return new Uint8Array(out);
};

describe('Extract pictures', () => {
  it('undoes a PNG predictor on the picture and on its soft mask (T37-4, T38-2)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    const mask = ctx.flateStream(pngRows([[0, 128], [255, 64]], [0, 2]), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 2, ColorSpace: 'DeviceGray', BitsPerComponent: 8, DecodeParms: { Predictor: 12, Colors: 1, Columns: 2 } });
    const img = ctx.flateStream(pngRows([[255, 0, 0, 0, 255, 0], [0, 0, 255, 255, 255, 255]], [0, 2]), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 2, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, SMask: ctx.register(mask), DecodeParms: { Predictor: 12, Colors: 3, Columns: 2 } });
    const f = await exportPicture(img, ctx, 'p');
    expect(f!.name).toBe('p.png');
    expect(await pixels(f)).toEqual([255, 0, 0, 0, 0, 255, 0, 128, 0, 0, 255, 255, 255, 255, 255, 64]);
  });
  it('saves a JPEG behind a filter chain as the JPEG (T37-5)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, jpg = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3];
    const hex = jpg.map(b => b.toString(16).padStart(2, '0')).join('') + '>';
    const img = ctx.stream(hex, { Type: 'XObject', Subtype: 'Image', Width: 100, Height: 100, ColorSpace: 'DeviceRGB', Filter: ['ASCIIHexDecode', 'DCTDecode'] });
    const f = await exportPicture(img, ctx, 'p');
    expect(f!.name).toBe('p.jpg');
    expect([...f!.bytes]).toEqual(jpg);
  });
  it('draws a JPEG with a soft mask with its transparency (T38-3)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    const mask = ctx.stream(new Uint8Array([0, 255]), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 1, ColorSpace: 'DeviceGray', BitsPerComponent: 8 });
    const img = ctx.stream(new Uint8Array([0xff, 0xd8, 0xff]), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 1, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode', SMask: ctx.register(mask) });
    jpegPixels = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
    const f = await exportPicture(img, ctx, 'p');
    expect(f!.name).toBe('p.png');
    expect(await pixels(f)).toEqual([10, 20, 30, 0, 40, 50, 60, 255]);
    /* a JPEG with no mask is saved as it is */
    img.dict.delete(PDFName.of('SMask'));
    expect((await exportPicture(img, ctx, 'p'))!.name).toBe('p.jpg');
  });
  it('reads palette, CMYK and calibrated pictures (T38-4)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    const pal = ctx.stream(new Uint8Array([1, 0]), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 1, BitsPerComponent: 8, ColorSpace: ['Indexed', 'DeviceRGB', 1, PDFHexString.of('ff000000ff00')] });
    expect(await pixels(await exportPicture(pal, ctx, 'p'))).toEqual([0, 255, 0, 255, 255, 0, 0, 255]);
    const bits = ctx.stream(new Uint8Array([0b01000000]), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 1, BitsPerComponent: 1, ColorSpace: ['Indexed', 'DeviceRGB', 1, PDFHexString.of('ff000000ff00')] });
    expect(await pixels(await exportPicture(bits, ctx, 'p'))).toEqual([255, 0, 0, 255, 0, 255, 0, 255]);
    const cmyk = ctx.stream(new Uint8Array([0, 0, 0, 0, 255, 0, 0, 0]), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 1, BitsPerComponent: 8, ColorSpace: 'DeviceCMYK' });
    expect(await pixels(await exportPicture(cmyk, ctx, 'p'))).toEqual([255, 255, 255, 255, 0, 255, 255, 255]);
    const cal = ctx.stream(new Uint8Array([1, 2, 3]), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 8, ColorSpace: ['CalRGB', { WhitePoint: [0.95, 1, 1.09] }] });
    expect(await pixels(await exportPicture(cal, ctx, 'p'))).toEqual([1, 2, 3, 255]);
  });
  it('applies /Decode and a colour-key /Mask (T38-5)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    const inv = ctx.stream(new Uint8Array([0, 255]), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 1, BitsPerComponent: 8, ColorSpace: 'DeviceGray', Decode: [1, 0] });
    expect(await pixels(await exportPicture(inv, ctx, 'p'))).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
    const keyed = ctx.stream(new Uint8Array([10, 200]), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 1, BitsPerComponent: 8, ColorSpace: 'DeviceGray', Mask: [0, 20] });
    expect(await pixels(await exportPicture(keyed, ctx, 'p'))).toEqual([10, 10, 10, 0, 200, 200, 200, 255]);
  });
});

describe('Rebuild takes a JPEG as it is only when it shows as the page does (T39-3)', () => {
  it('not with a colour-key mask or stored inverted', async () => {
    const ctx = (await PDFDocument.create()).context;
    const jpg = (more: Record<string, unknown>) => ctx.stream(new Uint8Array([0xff, 0xd8]), { Type: 'XObject', Subtype: 'Image', Filter: 'DCTDecode', ...more });
    expect(jpegAsIs(jpg({}))).toBe(true);
    expect(jpegAsIs(jpg({ Mask: [0, 10, 0, 10, 0, 10] }))).toBe(false);
    expect(jpegAsIs(jpg({ Decode: [1, 0, 1, 0, 1, 0] }))).toBe(false);
  });
});

describe('Compress', () => {
  const big = async (more: (ctx: PDFDocument['context']) => Record<string, unknown>, predicted = true) => {
    const doc = await PDFDocument.create(), ctx = doc.context, W = 200, H = 200;
    const row = Array.from({ length: W }, () => [255, 0, 0]).flat(), rows = Array.from({ length: H }, () => row);
    const data = predicted ? pngRows(rows, rows.map((_, i) => (i ? 2 : 0))) : new Uint8Array(rows.flat());
    const img = ctx.register(ctx.flateStream(data, { Type: 'XObject', Subtype: 'Image', Width: W, Height: H, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, ...(predicted ? { DecodeParms: { Predictor: 12, Colors: 3, Columns: W } } : {}), ...more(ctx) }));
    const page = doc.addPage([200, 200]);
    page.node.setXObject(PDFName.of('Im0'), img);
    return { bytes: await doc.save({ useObjectStreams: false }), img };
  };
  const image = async (bytes: Uint8Array) => { const d = await PDFDocument.load(bytes); for (const [, o] of d.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype'))?.toString() === '/Image') return { o, d }; throw new Error('none'); };
  it('undoes a PNG predictor before re-encoding (T38-1)', async () => {
    const { bytes } = await big(() => ({}));
    const r = await compress(bytes, 'medium');
    expect(r.images).toBe(1);
    expect([...drawn!.slice(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...drawn!.slice(-4)]).toEqual([255, 0, 0, 255]);
  });
  it('keeps the picture\'s alternate text and its colour profile (T17-12, T18-7)', async () => {
    const { bytes } = await big(ctx => ({ Alt: PDFHexString.fromText('A red square'), ColorSpace: ['ICCBased', ctx.register(ctx.stream(new Uint8Array(10), { N: 3 }))] }), false);
    const r = await compress(bytes, 'medium');
    expect(r.images).toBe(1);
    const { o, d } = await image(r.out);
    expect(o.dict.get(PDFName.of('Filter'))?.toString()).toBe('/DCTDecode');
    expect(o.dict.get(PDFName.of('Alt'))).toBeTruthy();
    const cs = d.context.lookup(o.dict.get(PDFName.of('ColorSpace')));
    expect(cs?.toString()).toContain('/ICCBased');
    expect(cs instanceof PDFDict || cs instanceof PDFRef).toBe(false);
  });
  it('leaves a soft mask as it is: a mask must stay grey (tester round)', async () => {
    let mask: PDFRef | undefined;
    const { bytes } = await big(ctx => { mask = ctx.register(ctx.flateStream(new Uint8Array(200 * 200).fill(128), { Type: 'XObject', Subtype: 'Image', Width: 200, Height: 200, ColorSpace: 'DeviceGray', BitsPerComponent: 8 })); return { SMask: mask }; }, false);
    const r = await compress(bytes, 'medium');
    /* (the mask used to be re-encoded as an RGB JPEG, which a soft mask may not be) */
    expect(r.images).toBe(1);
    const d = await PDFDocument.load(r.out);
    const o = [...d.context.enumerateIndirectObjects()].map(([, x]) => x).find(x => x instanceof PDFRawStream && x.dict.get(PDFName.of('SMask'))) as PDFRawStream;
    const m = d.context.lookup(o.dict.get(PDFName.of('SMask'))) as PDFRawStream;
    expect(m.dict.get(PDFName.of('ColorSpace'))?.toString()).toBe('/DeviceGray');
    expect(m.dict.get(PDFName.of('Filter'))?.toString()).toBe('/FlateDecode');
  });
});

describe('Extract pictures saves pictures, not their parts (tester round)', () => {
  it('a soft mask, a stencil mask and a page thumbnail are not saved as pictures of their own', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage(), ctx = doc.context;
    const gray = (w: number, h: number, extra: Record<string, unknown> = {}) => ctx.register(ctx.flateStream(new Uint8Array(w * h).fill(200), { Type: 'XObject', Subtype: 'Image', Width: w, Height: h, ColorSpace: 'DeviceGray', BitsPerComponent: 8, ...extra }));
    const stencil = ctx.register(ctx.flateStream(new Uint8Array(100 * 100 / 8), { Type: 'XObject', Subtype: 'Image', Width: 100, Height: 100, ImageMask: true, BitsPerComponent: 1 }));
    page.node.newXObject('A', gray(100, 100, { SMask: gray(100, 100) }));
    page.node.newXObject('B', gray(100, 100, { Mask: stencil }));
    /* (one no page shows any more is not a picture of the document) */
    gray(100, 100);
    page.node.set(PDFName.of('Thumb'), gray(100, 100));
    const saved: { name: string; bytes: Uint8Array }[] = [], said: string[] = [];
    const tool = { docId: 'a', controller: { current: () => ({ bytes: bytes }) }, docName: () => 'logo.pdf', toast: (m: string) => said.push(m), saveFiles: async (f: { name: string; bytes: Uint8Array }[]) => { saved.push(...f); } } as unknown as ToolContext;
    const bytes = await doc.save();
    await extractPictures(tool);
    /* (the mask, the stencil and the thumbnail used to come out as three more files, or as "skipped") */
    expect(saved.length).toBe(2);
    expect(said).toEqual(['Saved 2 pictures.']);
  });
});
