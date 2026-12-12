/* The page engine gives a page's pixels as a Uint8ClampedArray of their own, exactly width x height x 4 long: the
   picture tools (Save as pictures, the picture copy) hand them to ImageData as they are, without copying them. */
import { it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';

it('page pixels can be taken by ImageData as they are', async () => {
  const d = await PDFDocument.create(); d.addPage([100, 50]);
  const r = nodeRenderer() as unknown as { withDoc<T>(b: Uint8Array, f: (e: never, doc: never) => Promise<T>): Promise<T>; pixels(e: never, doc: never, i: number, s: number): Promise<{ data: Uint8ClampedArray; width: number; height: number }> };
  const px = await r.withDoc(await d.save(), (e, doc) => r.pixels(e, doc, 0, 1));
  expect(px.data).toBeInstanceOf(Uint8ClampedArray);
  expect(px.data.length).toBe(px.width * px.height * 4);
  expect(px.data.byteOffset).toBe(0);
});
