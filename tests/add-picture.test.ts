import { describe, it, expect } from 'vitest';
import { PDFDocument, degrees } from 'pdf-lib';
import { addPicture } from '../src/core/pages-more';
import { scanPage } from '../src/core/content';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));

async function box(rot: number, spot: 'top-left' | 'bottom-right') {
  const d = await PDFDocument.create(); d.addPage([200, 100]).setRotation(degrees(rot));
  const out = await addPicture(await d.save(), PNG, 'png', { pages: [0], spot, widthShare: 0.25, opacity: 1, margin: 10 });
  const back = await PDFDocument.load(out);
  return scanPage(back, back.getPage(0)).images[0];
}

describe('add picture', () => {
  it('lands in the shown corner on an unturned page', async () => {
    const b = await box(0, 'top-left');
    expect(b.x).toBeCloseTo(10); expect(b.y).toBeCloseTo(10); expect(b.w).toBeCloseTo(50);
  });
  it('lands in the shown corner on a turned page', async () => {
    // shown 100 wide, 200 tall
    const b = await box(90, 'bottom-right');
    expect(b.w).toBeCloseTo(25); expect(b.x + b.w).toBeCloseTo(90); expect(b.y + b.h).toBeCloseTo(190);
  });
});
