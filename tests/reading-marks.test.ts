// Highlights made while reading: one box to a line, no second coat, and one step back at a time.
import { describe, it, expect } from 'vitest';
import { linesOf, without } from '../src/reader/mark-boxes';
import { toPrims } from '../src/draw/display';
import { emptyPage } from '../src/draw/model';
import { PDFDocument } from 'pdf-lib';
import { saveDrawingsOp } from '../src/draw/pdf';

const b = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
describe('highlighting while reading', () => {
  it('joins the words of a line, keeps columns apart, and parts lines that touch', () => {
    expect(linesOf([b(10, 100, 40, 12), b(54, 101, 30, 12), b(300, 100, 50, 12)])).toEqual([b(10, 100, 74, 13), b(300, 100, 50, 12)]);
    const [one, two] = linesOf([b(10, 100, 200, 14), b(10, 112, 200, 14)]);
    expect(one.y + one.h).toBe(two.y);
    expect(two.y + two.h).toBe(126);
  });
  it('marks only what is not marked yet', () => {
    expect(without(b(10, 100, 100, 12), [b(40, 100, 20, 12)])).toEqual([b(10, 100, 30, 12), b(60, 100, 50, 12)]);
    expect(without(b(10, 100, 100, 12), [b(0, 99, 200, 14)])).toEqual([]);
    expect(without(b(10, 100, 100, 12), [b(10, 110, 100, 12)])).toEqual([b(10, 100, 100, 10)]);
  });
  it('draws with square ends, so it covers the words and nothing beside them', () => {
    const p = emptyPage();
    p.ink.push({ id: 'K:1', col: '#F7D046', kind: 'hl', straight: true, flat: true, pts: [[10, 50, 12], [60, 50, 12]] });
    expect(toPrims(p)[0]).toMatchObject({ t: 'poly', butt: true, sw: 12 });
  });
  it('a page whose last mark was undone counts as changed, so it is shown again without it', async () => {
    const d = await PDFDocument.create(); for (let i = 0; i < 3; i++) d.addPage([300, 300]);
    const p = emptyPage(), stop = new AbortController().signal; p.ink.push({ id: 'K:1', col: '#F7D046', kind: 'hl', straight: true, flat: true, pts: [[10, 50, 12], [60, 50, 12]] });
    const put = saveDrawingsOp(new Map([[1, p]]), 'editable'), marked = await put.run(await d.save(), stop);
    expect(put.touched).toEqual([1]);
    const back = saveDrawingsOp(new Map(), 'editable'); await back.run(marked as Uint8Array, stop);
    expect(back.touched).toEqual([1]);
  });
});
