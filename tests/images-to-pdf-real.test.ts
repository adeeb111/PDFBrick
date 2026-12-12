/* Images to PDF, checked by drawing the PDF it makes with the real page engine: each EXIF orientation shows the photo
   the right way up, a PNG's see-through parts show the white page, and a tiny or very thin picture gets a page PDF
   readers accept. */
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import jpeg from 'jpeg-js';
import UPNG from '@pdf-lib/upng';
import { nodeRenderer } from './helpers/node-pdfium';
import { embedPicture, addPicturePage, dpiOf } from '../src/tools/convert/images-to-pdf';

const R = nodeRenderer() as unknown as { withDoc: Function; pixels: Function };
async function shown(doc: PDFDocument) {
  const px = await R.withDoc(await doc.save(), (e: never, d: never) => R.pixels(e, d, 0, 1));
  return (u: number, v: number) => { const x = Math.floor(u * px.width), y = Math.floor(v * px.height), i = (y * px.width + x) * 4; return [px.data[i], px.data[i + 1], px.data[i + 2]]; };
}
/* a photo in four colours: top-left red, top-right green, bottom-left blue, bottom-right white */
const Q = [[255, 0, 0], [0, 200, 0], [0, 0, 255], [255, 255, 255]];
function photo(w: number, h: number, orientation: number) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...Q[(y < h / 2 ? 0 : 2) + (x < w / 2 ? 0 : 1)], 255], (y * w + x) * 4);
  const j = new Uint8Array(jpeg.encode({ data, width: w, height: h }, 95).data);
  /* (an EXIF block, big-endian, with its Orientation) */
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0], len = body.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, ...body, ...j.subarray(2)]);
}
/* where a point of the photo as shown (u across, v down) is in the photo as stored, for each orientation */
const STORED: Record<number, (u: number, v: number) => [number, number]> = { 1: (u, v) => [u, v], 2: (u, v) => [1 - u, v], 3: (u, v) => [1 - u, 1 - v], 4: (u, v) => [u, 1 - v], 5: (u, v) => [v, u], 6: (u, v) => [v, 1 - u], 7: (u, v) => [1 - v, 1 - u], 8: (u, v) => [1 - v, u] };

describe('Images to PDF, drawn', () => {
  for (let o = 1; o <= 8; o++) it(`a photo with EXIF orientation ${o} shows the right way up`, async () => {
    const doc = await PDFDocument.create();
    addPicturePage(doc, await embedPicture(doc, 'a.jpg', photo(160, 80, o)), 0);
    const { width, height } = doc.getPage(0).getSize();
    expect(o >= 5 ? width < height : width > height).toBe(true);
    const at = await shown(doc);
    for (const [u, v] of [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) {
      const [s, t] = STORED[o](u, v), want = Q[(t < 0.5 ? 0 : 2) + (s < 0.5 ? 0 : 1)];
      expect(at(u, v).every((c, k) => Math.abs(c - want[k]) < 60)).toBe(true);
    }
  });

  it('a PNG\'s see-through half shows the white page', async () => {
    const w = 100, h = 50, data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) data.set(i % w < 50 ? [255, 0, 0, 255] : [0, 0, 255, 0], i * 4);
    const png = new Uint8Array(UPNG.encode([data.buffer], w, h, 0)), doc = await PDFDocument.create();
    addPicturePage(doc, await embedPicture(doc, 'a.png', png), dpiOf(png));
    const at = await shown(doc);
    expect([at(0.25, 0.5), at(0.75, 0.5)]).toEqual([[255, 0, 0], [255, 255, 255]]);
  });

  it('a strip a pixel or two high, or a tiny icon, gets a page at least 3 points a side', async () => {
    const doc = await PDFDocument.create();
    for (const [w, h] of [[3000, 2], [2, 2]]) {
      const png = new Uint8Array(UPNG.encode([new Uint8Array(w * h * 4).fill(200).buffer], w, h, 0));
      addPicturePage(doc, await embedPicture(doc, 'a.png', png), 0);
    }
    expect(doc.getPages().map(p => Math.min(p.getWidth(), p.getHeight()))).toEqual([3, 3]);
  });
});
