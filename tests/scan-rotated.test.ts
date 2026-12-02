import { describe, it, expect } from 'vitest';
import { PDFDocument, degrees } from 'pdf-lib';
import { scanPage } from '../src/core/content';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));

async function one(rotate: number, box?: [number, number, number, number]) {
  const d = await PDFDocument.create(); const p = d.addPage([200, 100]);
  if (box) p.setMediaBox(...box);
  const img = await d.embedPng(PNG);
  const x0 = box?.[0] ?? 0, y0 = box?.[1] ?? 0;
  p.drawImage(img, { x: x0, y: y0, width: 20, height: 10 }); /* bottom-left corner of the PDF page */
  p.setRotation(degrees(rotate));
  const back = await PDFDocument.load(await d.save());
  return scanPage(back, back.getPage(0)).images[0];
}

describe('scanPage image boxes', () => {
  it('a stray ) or > in content does not stall the scan', async () => {
    const d = await PDFDocument.create(); const p = d.addPage([100, 100]);
    p.node.set((await import('pdf-lib')).PDFName.of('Contents'), d.context.register(d.context.stream(') > q Q')));
    const back = await PDFDocument.load(await d.save());
    expect(scanPage(back, back.getPage(0)).images).toEqual([]);
  });
  it('unrotated: bottom-left in PDF is bottom-left on screen', async () => {
    expect(await one(0)).toMatchObject({ x: 0, y: 90, w: 20, h: 10 });
  });
  it('offset MediaBox does not move the box', async () => {
    expect(await one(0, [50, 30, 200, 100])).toMatchObject({ x: 0, y: 90, w: 20, h: 10 });
  });
  it('rotated 90: PDF bottom-left shows at the top-left, axes swapped', async () => {
    expect(await one(90)).toMatchObject({ x: 0, y: 0, w: 10, h: 20 });
  });
  it('rotated 180: PDF bottom-left shows at the top-right', async () => {
    expect(await one(180)).toMatchObject({ x: 180, y: 0, w: 20, h: 10 });
  });
  it('rotated 270: PDF bottom-left shows at the bottom-right', async () => {
    expect(await one(270)).toMatchObject({ x: 90, y: 180, w: 10, h: 20 });
  });
  it('rotated 90 with an offset MediaBox', async () => {
    expect(await one(90, [50, 30, 200, 100])).toMatchObject({ x: 0, y: 0, w: 10, h: 20 });
  });
});
