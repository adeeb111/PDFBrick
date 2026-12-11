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
