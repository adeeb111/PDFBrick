import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { divide } from '../src/core/pages-more';

describe('divide', () => {
  it('shares one copy of the page content between the pieces', async () => {
    const d = await PDFDocument.create(); const p = d.addPage([400, 300]);
    for (let i = 0; i < 200; i++) p.drawText(`line ${i} with some words to make the stream long`, { x: 10, y: (i * 7) % 290, size: 6 });
    const src = await d.save();
    const two = await divide(src, 2, 1), four = await divide(src, 2, 2);
    const back = await PDFDocument.load(four);
    expect(back.getPageCount()).toBe(4);
    expect(back.getPage(3).getCropBox()).toMatchObject({ x: 200, y: 0, width: 200, height: 150 });
    expect(four.length).toBeLessThan(two.length * 1.3);
  });
});
