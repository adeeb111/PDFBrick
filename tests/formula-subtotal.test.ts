import { describe, it, expect } from 'vitest';
import { Calc } from '../src/office/formula';
import { bookCalc } from '../src/office/book-calc';
import { newSheet, key } from '../src/office/sheet-io';

const book = (cells: Record<string, string>) => {
  const ref = (r: number, c: number) => `${String.fromCharCode(65 + c)}${r + 1}`;
  return new Calc({ raw: (_s, r, c) => cells[ref(r, c)] ?? '', sheets: () => ['Sheet1'] });
};
const z = (f: string, cells: Record<string, string>) => { const v = book({ ...cells, Z1: f }).value('Sheet1', 0, 25); return typeof v === 'object' && v ? String(v) : v; };

describe('SUBTOTAL and AGGREGATE as Excel works them out', () => {
  it('adds every range given, not only the first', () => {
    expect(z('=SUBTOTAL(9,A1:A2,A3)', { A1: '1', A2: 'x', A3: '3' })).toBe(4);
    expect(z('=SUBTOTAL(109,A1,A3)', { A1: '1', A3: '3' })).toBe(4);
  });
  it('leaves out cells that are totals themselves, so nothing is counted twice', () => {
    expect(z('=SUBTOTAL(9,A1:A3)', { A1: '1', A2: '=SUBTOTAL(9,A1)', A3: '3' })).toBe(4);
    expect(z('=AGGREGATE(9,0,A1:A3)', { A1: '1', A2: '=AGGREGATE(9,0,A1)', A3: '3' })).toBe(4);
    expect(z('=AGGREGATE(9,4,A1:A3)', { A1: '1', A2: '=AGGREGATE(9,0,A1)', A3: '3' })).toBe(5);
  });
  it("AGGREGATE's options 2, 3, 6 and 7 leave errors out; the others give the error", () => {
    expect(z('=AGGREGATE(9,6,A1:A3)', { A1: '1', A2: '=1/0', A3: '3' })).toBe(4);
    expect(z('=AGGREGATE(4,6,A1:A3)', { A1: '1', A2: '=NA()', A3: '3' })).toBe(3);
    expect(z('=AGGREGATE(14,6,A1:A3,2)', { A1: '1', A2: '=1/0', A3: '3' })).toBe(1);
    expect(z('=AGGREGATE(9,4,A1:A3)', { A1: '1', A2: '=1/0', A3: '3' })).toBe('#DIV/0!');
    expect(z('=AGGREGATE(9,8,A1:A3)', { A1: '1' })).toBe('#VALUE!');
  });
  it('gives #VALUE! for a function number it does not have', () => {
    expect(z('=SUBTOTAL(12,A1:A3)', { A1: '1' })).toBe('#VALUE!');
    expect(z('=SUBTOTAL(1,A1:A3)', { A1: '1', A2: '', A3: '3' })).toBe(2);
    expect(z('=SUBTOTAL(3,A1:A3)', { A1: '1', A2: '', A3: 'x' })).toBe(2);
  });
  it('leaves out rows filtered out of a sheet, and with 101-111 rows hidden by hand too', () => {
    const s = newSheet('Sheet1');
    ['Amount', '10', '20', '30', '40'].forEach((v, r) => s.cells.set(key(r, 0), v));
    s.filter = { ref: 'A1:A5', cols: [{ c: 0, vals: ['10', '40'] }] };
    s.hiddenRows = [2, 3, 6];
    s.cells.set(key(6, 0), '1000');
    s.cells.set(key(7, 0), '=SUBTOTAL(9,A2:A5)');
    s.cells.set(key(8, 0), '=SUBTOTAL(109,A2:A7)');
    s.cells.set(key(9, 0), '=SUBTOTAL(9,A2:A7)');
    s.cells.set(key(10, 0), '=SUM(A2:A5)');
    const calc = bookCalc(() => [s]);
    expect(calc.value('Sheet1', 7, 0)).toBe(50);
    expect(calc.value('Sheet1', 8, 0)).toBe(50);
    expect(calc.value('Sheet1', 9, 0)).toBe(1050);
    expect(calc.value('Sheet1', 10, 0)).toBe(100);
  });
});
