/* A scan with a page number typed under it is a page that may show the words unseen, however the page is cropped: the
   picture is measured against the page as it shows, not against its hidden media box. */
import { it, expect } from 'vitest';
import { PDFDocument, PDFName, StandardFonts, degrees } from 'pdf-lib';
import { maybeUnread } from '../src/secure/unread-pages';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
type Box = [number, number, number, number];
async function page(media: Box, crop: Box | null, image: Box, o: { turn?: number; unit?: number } = {}) {
  const d = await PDFDocument.create(), p = d.addPage([media[2], media[3]]), im = await d.embedPng(PNG);
  p.setMediaBox(...media); if (crop) p.setCropBox(...crop);
  p.drawImage(im, { x: image[0], y: image[1], width: image[2], height: image[3] });
  p.drawText('Page 1', { x: (crop ?? media)[0] + 10, y: (crop ?? media)[1] + 10, size: 8, font: await d.embedFont(StandardFonts.Helvetica) });
  if (o.turn) p.setRotation(degrees(o.turn));
  if (o.unit) p.node.set(PDFName.of('UserUnit'), d.context.obj(o.unit));
  return maybeUnread(['Page 1'], await d.save());
}
const BIG: Box = [0, 0, 1200, 1600], CROP: Box = [400, 500, 300, 400];

it('a scan that fills the part shown of a much larger page', async () => { expect(await page(BIG, CROP, CROP)).toEqual([1]); });
it('the same turned, and with a user unit', async () => {
  expect(await page(BIG, CROP, CROP, { turn: 90 })).toEqual([1]);
  expect(await page(BIG, CROP, CROP, { unit: 2 })).toEqual([1]);
  expect(await page(BIG, CROP, CROP, { turn: 270, unit: 0.5 })).toEqual([1]);
});
it('a scan larger than the part shown', async () => { expect(await page(BIG, CROP, BIG)).toEqual([1]); });
it('a page not cropped', async () => { expect(await page([0, 0, 612, 792], null, [0, 0, 612, 792])).toEqual([1]); });
it('a small picture on the part shown is not a scan, nor is a large one of which only an edge shows', async () => {
  expect(await page(BIG, CROP, [420, 700, 60, 60])).toEqual([]);
  expect(await page(BIG, CROP, [0, 500, 430, 400])).toEqual([]);
  expect(await page(BIG, CROP, [420, 700, 60, 60], { unit: 3 })).toEqual([]);
});
