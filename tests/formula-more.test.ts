import { describe, it, expect } from 'vitest';
import { Calc, literal } from '../src/office/formula';

const calc = (cells: Record<string, string>) => new Calc({ raw: (_s, r, c) => cells[`${r},${c}`] ?? '', sheets: () => ['S'] });

describe('formulas, as Excel works them out', () => {
  it('an error inside a range is the answer', () => {
    const c = calc({ '0,0': '=1/0', '1,0': '2', '2,0': '=SUM(A1:A2)', '3,0': '=COUNT(A1:A2)' });
    expect(String((c.value('S', 2, 0) as { code?: string }).code)).toBe('#DIV/0!');
    expect(c.value('S', 3, 0)).toBe(1);
  });
  it('text is greater than any number', () => {
    const c = calc({ '0,0': '="a">1', '1,0': '=1<"a"', '2,0': '="a"=1' });
    expect(c.value('S', 0, 0)).toBe(true); expect(c.value('S', 1, 0)).toBe(true); expect(c.value('S', 2, 0)).toBe(false);
  });
  it('a typed date is a day number', () => {
    expect(literal('2024-01-01')).toBe(45292);
    expect(literal('2024-02-30')).toBe('2024-02-30');
    const c = calc({ '0,0': '2024-01-01', '1,0': '=A1+1' });
    expect(c.value('S', 1, 0)).toBe(45293);
  });
});

describe('formula review fixes', () => {
  it('reads whole columns and rows, and error values kept from Excel', () => {
    const cells: Record<string, string> = { '0,0': '1', '1,0': '2', '2,0': '3', '1,1': '5', '0,2': '=SUM(A:A)', '3,0': '=SUM(2:2)', '4,1': '#DIV/0!', '5,1': '=B5+1' };
    const calc = new Calc({ raw: (_s, r, c) => cells[`${r},${c}`] ?? '', sheets: () => ['S'], extent: () => ({ rows: 6, cols: 3 }) });
    expect(calc.value('S', 0, 2)).toBe(13); // 1+2+3 plus A4's 7
    expect(calc.value('S', 3, 0)).toBe(7);
    expect(String(calc.value('S', 5, 1))).toBe('#DIV/0!');
  });
});
