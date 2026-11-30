import { describe, it, expect } from 'vitest';
import { layoutSheets, chosenPages, type PrintOpts } from '../src/app/print-layout';

const base: PrintOpts = { which: 'all', range: '', subset: 'all', reverse: false, handling: 'scale', sizing: 'fit', scale: 100, paper: 'letter', orient: 'auto', perSheet: 1, gray: false, marks: true, white: false };
const letter = Array.from({ length: 6 }, () => ({ w: 612, h: 792 }));

describe('print layout', () => {
  it('odd, even and reverse use the page numbers people see', () => {
    expect(chosenPages({ ...base, subset: 'odd' }, 6, 0)).toEqual([0, 2, 4]);
    expect(chosenPages({ ...base, subset: 'even', reverse: true }, 6, 0)).toEqual([5, 3, 1]);
    expect(chosenPages({ ...base, which: 'custom', range: '2-3' }, 6, 0)).toEqual([1, 2]);
  });
  it('a booklet pads to four and pairs pages for folding', () => {
    const s = layoutSheets(letter, [0, 1, 2, 3, 4, 5], { ...base, handling: 'booklet' });
    // sheet 1 front: blank | 1, back: 2 | blank; sheet 2 front: 6 | 3, back: 4 | 5 (pages counted from 1)
    expect(s.map(x => x.cells.map(c => c.i))).toEqual([[0], [1], [5, 2], [3, 4]]);
    expect(s.every(x => x.w > x.h)).toBe(true);
  });
  it('fit keeps the page inside the margins; actual size is 1:1', () => {
    const [f] = layoutSheets(letter, [0], base), [a] = layoutSheets(letter, [0], { ...base, sizing: 'actual' });
    expect(f.cells[0].x).toBeGreaterThanOrEqual(18);
    expect(a.cells[0].w).toBe(612);
  });
  it('tile splits a large page over overlapping sheets', () => {
    expect(layoutSheets([{ w: 1224, h: 1584 }], [0], { ...base, handling: 'tile' }).length).toBe(9);
  });
});
