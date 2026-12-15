// @vitest-environment happy-dom
// Part 18: the Sheets templates that use 1.1's formulas (spilled blocks, XLOOKUP, FILTER, SCAN) work out as expected.
import { describe, it, expect, vi } from 'vitest';
import { Calc, Err, type Val } from '../src/office/formula';
import { formulaCells, key, type Sheet } from '../src/office/sheet-io';

let made: Sheet | null = null;
vi.mock('../src/office/sheet', () => ({ openSheet: (_: unknown, o: { book: Sheet[] }) => { made = o.book[0]; } }));

const calcOf = (s: Sheet) => new Calc({ raw: (_n, r, c) => s.cells.get(key(r, c)) ?? '', sheets: () => [s.name], formulas: () => formulaCells(s) });
const at = (s: Sheet, a: string) => { const c = a.charCodeAt(0) - 65, r = Number(a.slice(1)) - 1; const v = calcOf(s).value(s.name, r, c); return v instanceof Err ? v.code : v as Val; };

describe('Sheets templates with spilled blocks', () => {
  it('Sales summary: regions, their totals and the top five', async () => {
    const T = await import('../src/office/templates'); await T.sales(); const s = made!, c = calcOf(s);
    const col = (a: string, n: number) => Array.from({ length: n }, (_, i) => { const v = c.value(s.name, Number(a.slice(1)) - 1 + i, a.charCodeAt(0) - 65); return v instanceof Err ? v.code : v; });
    expect(col('F4', 4)).toEqual(['East', 'North', 'South', 'West']);
    expect(col('G4', 4)).toEqual([1880, 1960, 2360, 2350]);
    expect(col('I4', 5)).toEqual(['Laptops', 'Laptops', 'Laptops', 'Laptops', 'Phones']);
    expect(col('J4', 2)).toEqual([1500, 1200]);
  });
  it('Grade book: averages, letters and who needs help', async () => {
    const T = await import('../src/office/templates'); await T.grades(); const s = made!;
    expect(at(s, 'E4')).toBe(86.3); expect(at(s, 'F4')).toBe('B');
    expect(at(s, 'F6')).toBe('A'); expect(at(s, 'F5')).toBe('F');
    const c = calcOf(s);
    expect([0, 1, 2].map(i => { const v = c.value(s.name, 13 + i, 0); return v instanceof Err ? v.code : v; })).toEqual(['Ben', 'Eli', 'Gus']);
  });
});
