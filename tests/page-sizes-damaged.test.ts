// Page sizes counts /UserUnit (a half-size page with unit 2 is Letter as shown), and a page with a damaged MediaBox
// gets a size of its own (its crop box, or Letter) instead of the whole file failing.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFNumber, PDFString } from 'pdf-lib';
import { pageSizes } from '../src/core/pages-more';
import { shownSizeSafe } from '../src/core/page-size';

describe('pageSizes', () => {
  it('counts /UserUnit', async () => {
    const d = await PDFDocument.create();
    d.addPage([306, 396]).node.set(PDFName.of('UserUnit'), PDFNumber.of(2));
    const [r] = await pageSizes(await d.save());
    expect(r.paper).toBe('Letter');
    expect(r.inch).toBe('8.50 × 11.00 in');
  });
  it('gets past damaged MediaBoxes, one page at a time', async () => {
    const d = await PDFDocument.create();
    const pages = Array.from({ length: 7 }, () => d.addPage([595.28, 841.89]));
    const ctx = d.context;
    pages[1].node.set(PDFName.of('MediaBox'), PDFName.of('Letter'));
    pages[2].node.set(PDFName.of('MediaBox'), ctx.obj([0, 0, 612]));
    pages[3].node.set(PDFName.of('MediaBox'), ctx.obj([0, 0, PDFString.of('612'), 792]));
    pages[4].node.set(PDFName.of('MediaBox'), ctx.obj([0, 0, 0, 0]));
    /* a damaged media box with a good crop box: the crop box is what shows */
    pages[5].node.set(PDFName.of('MediaBox'), PDFName.of('A4'));
    pages[5].node.set(PDFName.of('CropBox'), ctx.obj([0, 0, 420.94, 595.28]));
    pages[6].node.set(PDFName.of('MediaBox'), ctx.obj([612, 792, 0, 0]));
    const rows = await pageSizes(await d.save());
    expect(rows.map(r => r.paper)).toEqual(['A4', 'Letter', 'Letter', 'Letter', 'Letter', 'A5', 'Letter']);
    expect(rows.every(r => !/NaN|Infinity/.test(r.mm + r.inch))).toBe(true);
  });
  it('shownSizeSafe says when it guessed', async () => {
    const d = await PDFDocument.create(), p = d.addPage([100, 200]);
    expect(shownSizeSafe(p)).toEqual({ w: 100, h: 200, guessed: false });
    p.node.set(PDFName.of('MediaBox'), PDFName.of('x'));
    expect(shownSizeSafe(p)).toEqual({ w: 612, h: 792, guessed: true });
  });
});
