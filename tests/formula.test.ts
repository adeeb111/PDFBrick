import { describe, it, expect } from 'vitest';
import { Calc, show, Err } from '../src/office/formula';
import { paginate } from '../src/office/flow';
import type { Prim } from '../src/draw/display';

const book = (cells: Record<string, string>, sheets: Record<string, Record<string, string>> = {}) => {
  const all: Record<string, Record<string, string>> = { Sheet1: cells, ...sheets };
  const ref = (r: number, c: number) => `${String.fromCharCode(65 + c)}${r + 1}`;
  return new Calc({ raw: (s, r, c) => all[s]?.[ref(r, c)] ?? '', sheets: () => Object.keys(all) });
};

describe('spreadsheet formulas', () => {
  it('treats a blank cell as "" next to text and 0 next to a number', () => {
    const c = book({ A2: 'x', B1: '=IF(A1="","empty","full")', B2: '=IF(A2="","empty","full")', B3: '=A1=0', B4: '=A1<TODAY()' });
    expect(c.value('Sheet1', 0, 1)).toBe('empty');
    expect(c.value('Sheet1', 1, 1)).toBe('full');
    expect(c.value('Sheet1', 2, 1)).toBe(true);
    expect(c.value('Sheet1', 3, 1)).toBe(true);
  });
  it('does arithmetic, precedence, percent and text joins', () => {
    const c = book({ A1: '2', A2: '3', A3: '=A1+A2*4^2', A4: '=-A1&" items"', A5: '=50%*A2', A6: '1,234.5' });
    expect(c.value('Sheet1', 2, 0)).toBe(50);
    expect(c.value('Sheet1', 3, 0)).toBe('-2 items');
    expect(c.value('Sheet1', 4, 0)).toBe(1.5);
    expect(c.value('Sheet1', 5, 0)).toBe(1234.5);
  });
  it('uses ranges and Excel functions, including other sheets', () => {
    const c = book({ A1: '10', A2: '20', A3: '30', B1: '=SUM(A1:A3)', B2: '=AVERAGE(A1:A3)', B3: '=IF(B1>50,"big","small")', B4: '=ROUND(10/3,2)', B5: '=VLOOKUP(20,A1:A3,1,FALSE)', B6: '=Data!A1*2', B7: "='Data'!A1+1" }, { Data: { A1: '7' } });
    expect(c.value('Sheet1', 0, 1)).toBe(60);
    expect(c.value('Sheet1', 1, 1)).toBe(20);
    expect(c.value('Sheet1', 2, 1)).toBe('big');
    expect(c.value('Sheet1', 3, 1)).toBe(3.33);
    expect(c.value('Sheet1', 4, 1)).toBe(20);
    expect(c.value('Sheet1', 5, 1)).toBe(14);
    expect(c.value('Sheet1', 6, 1)).toBe(8);
  });
  it('reports errors the way Excel does', () => {
    const c = book({ A1: '=1/0', A2: '=NOPE(1)', A3: '=A4', A4: '=A3', A5: '=IFERROR(1/0,"none")', A6: '=Missing!A1' });
    expect(String(c.value('Sheet1', 0, 0))).toBe('#DIV/0!');
    expect(String(c.value('Sheet1', 1, 0))).toBe('#NAME?');
    expect(c.value('Sheet1', 2, 0)).toBeInstanceOf(Err);
    expect(c.value('Sheet1', 4, 0)).toBe('none');
    expect(String(c.value('Sheet1', 5, 0))).toBe('#REF!');
  });
  it('formats numbers', () => {
    expect(show(0.256, 'percent')).toBe('25.6%');
    expect(show(45000, 'date')).toBe('2023-03-15');
    expect(show(1 / 3)).toBe('0.3333333333');
  });
});

describe('document pages', () => {
  const run = (y: number): Prim => ({ t: 'run', id: 'f', x: 72, y, s: 'w', size: 10, color: '#000', font: 'k' });
  it('breaks between lines, never through one, and honours forced breaks', () => {
    const lines = Array.from({ length: 60 }, (_, i) => run(80 + i * 14));
    const pages = paginate(lines, 72, 400);
    expect(pages.length).toBe(3);
    for (const p of pages) for (const q of p) expect((q as { y: number }).y).toBeLessThanOrEqual(72 + 400 + 10);
    expect(pages.flat().length).toBe(60);
    const forced = paginate([run(90), { t: 'rect', id: '__break', x: 0, y: 100, w: 0, h: 0, r: 0, stroke: '#fff', fill: null, sw: 0 }, run(115)], 72, 400);
    expect(forced.length).toBe(2);
  });
});
