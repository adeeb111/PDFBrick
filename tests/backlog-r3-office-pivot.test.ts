import { it, expect } from 'vitest';
import { pivotXml, pivotGrid, type Pivot } from '../src/office/sheet-pivot';
import { inspectBook } from '../src/office/sheet-inspect';
import { newSheet } from '../src/office/sheet-io';

const pivot = (): Pivot => ({ name: 'P', ref: 'A3:B7', source: { sheet: 'S', ref: 'A1:C5' }, rows: ['Region'], cols: [], values: [{ field: 'Amount', fn: 'sum', name: 'Sum' }] });

/* T89-3: a long numeric column saves */
it('saves a pivot over 200,000 numbers', () => {
  const src: (string | number)[][] = [['Region', 'Amount', 'N']];
  for (let i = 0; i < 200_000; i++) src.push([i % 2 ? 'E' : 'W', 1, i]);
  const made = pivotXml(pivot(), src, 1);
  expect(made?.cache).toContain('maxValue="199999"');
});

/* T89-6: PRODUCT over no numbers is 0, as in Excel */
it('a product over no numbers is 0', () => {
  const g = pivotGrid({ ...pivot(), values: [{ field: 'Amount', fn: 'product', name: 'Product' }] }, [['Region', 'Amount'], ['E', 'x'], ['E', 'y']], { total: 'Total', blank: '(blank)' });
  expect(Array.isArray(g) && g.some(r => r[0] === 'E' && r[1] === 0)).toBe(true);
});

/* T90-2: many hidden rows are reported, not thrown on */
it('Check workbook copes with 200,000 hidden rows', () => {
  const s = newSheet('S'); s.hiddenRows = Array.from({ length: 200_000 }, (_, i) => i + 5);
  const out = inspectBook([s], (() => null) as never);
  expect(out.find(f => f.kind === 'hidden')?.at?.r).toBe(5);
});

/* H3-12: Save As keeps rows of their own height */
import { writeXlsx, readXlsx } from '../src/office/sheet-io';
it('a fresh workbook keeps custom row heights', () => {
  const s = newSheet('S'); s.cells.set('0,0', 'a'); s.rowH = [[0, 30], [4, 12.5]];
  const back = readXlsx(writeXlsx([s], 'x'))[0];
  expect(back.rowH).toEqual([[0, 30], [4, 12.5]]);
});

/* H3-11: a protection taken off is saved back */
import { mergeXlsx } from '../src/office/package';
it('saving back keeps a protection taken off', () => {
  const s = newSheet('S'); s.cells.set('0,0', 'a'); s.protect = { a: { sheet: '1' } } as never;
  const original = writeXlsx([s], 'x');
  const book = readXlsx(original); book[0].protect = { ...book[0].protect!, off: true };
  const out = mergeXlsx(original, writeXlsx(book, 'x'), book);
  expect(readXlsx(out)[0].protect?.off ?? !readXlsx(out)[0].protect).toBeTruthy();
});
