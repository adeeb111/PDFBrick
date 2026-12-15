// 1.1 Part 11: cleaning data, Goal Seek and the cells formulas read (Sheets).
import { describe, it, expect } from 'vitest';
import { newSheet, key, type Sheet } from '../src/office/sheet-io';
import { Calc } from '../src/office/formula';
import { removeDuplicates, followRow, changeText, splitText, splitPlan, splitColumn, joinColumns, combineTables, goalSeek, readsOf, readersOf } from '../src/office/sheet-clean';

function sheetOf(rows: string[][], name = 'S'): Sheet {
  const s = newSheet(name);
  rows.forEach((row, r) => row.forEach((v, c) => { if (v !== '') s.cells.set(key(r, c), v); }));
  return s;
}
const grid = (s: Sheet, rows: number, cols: number) => Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => s.cells.get(key(r, c)) ?? ''));
const calcOf = (s: Sheet) => new Calc({ raw: (_n, r, c) => s.cells.get(key(r, c)) ?? '', sheets: () => [s.name], text: () => false });

describe('remove duplicates', () => {
  it('keeps the first of each, letter case and outer spaces aside, and moves the rest up', () => {
    const s = sheetOf([['Name', 'City'], ['Ann', 'Paris'], ['ann ', 'paris'], ['Bob', 'Rome'], ['Ann', 'Oslo'], ['Bob', 'Rome']]);
    const c = calcOf(s);
    expect(removeDuplicates(s, { r1: 0, c1: 0, r2: 5, c2: 1 }, true, (r, cc) => c.value('S', r, cc))).toBe(2);
    expect(grid(s, 6, 2)).toEqual([['Name', 'City'], ['Ann', 'Paris'], ['Bob', 'Rome'], ['Ann', 'Oslo'], ['', ''], ['', '']]);
  });
  it('by chosen columns only; numbers and their text are the same', () => {
    const s = sheetOf([['1', 'a'], ['1', 'b'], ['2', 'c']]);
    const c = calcOf(s);
    expect(removeDuplicates(s, { r1: 0, c1: 0, r2: 2, c2: 1 }, false, (r, cc) => c.value('S', r, cc), [0])).toBe(1);
    expect(grid(s, 3, 2)).toEqual([['1', 'a'], ['2', 'c'], ['', '']]);
  });
  it('keeps formulas pointing at the same cells, as Excel does when rows are deleted', () => {
    /* rows 2-4: item, qty, qty × rate in E1; a total under them; a formula on another sheet */
    const s = sheetOf([['Item', 'Qty', 'Cost', '', '0.1'], ['a', '10', '=B2*E1'], ['a', '10', '=B3*E1'], ['b', '20', '=B4*E1'], ['', '=SUM(B2:B4)']]);
    const o = sheetOf([['=S!B4', '=S!B3']], 'O');
    const c = calcOf(s);
    expect(removeDuplicates(s, { r1: 0, c1: 0, r2: 3, c2: 2 }, true, (r, cc) => c.value('S', r, cc), [0, 1], [s, o])).toBe(1);
    expect(grid(s, 5, 3)).toEqual([['Item', 'Qty', 'Cost'], ['a', '10', '=B2*E1'], ['b', '20', '=B3*E1'], ['', '', ''], ['', '=SUM(B2:B3)', '']]);
    expect(grid(o, 1, 2)).toEqual([['=S!B3', '=#REF!']]);
  });
  it('a range running past the box keeps its rows below', () => {
    const s = sheetOf([['a'], ['b'], ['c'], ['a'], ['b'], ['6'], ['7'], ['=SUM(A4:A7)'], ['=SUM(A5:A7)']]);
    removeDuplicates(s, { r1: 0, c1: 0, r2: 4, c2: 0 }, false, (r, c) => s.cells.get(key(r, c)) ?? '');
    expect(s.cells.get(key(7, 0))).toBe('=SUM(A4:A7)');
    expect(s.cells.get(key(8, 0))).toBe('=SUM(A4:A7)');
  });
  it('leaves empty rows, and stops only at merged cells in its own columns', () => {
    const s = sheetOf([['a'], [''], [''], ['a']]);
    expect(removeDuplicates(s, { r1: 0, c1: 0, r2: 3, c2: 0 }, false, (r, cc) => s.cells.get(key(r, cc)) ?? '')).toBe(1);
    expect(grid(s, 4, 1)).toEqual([['a'], [''], [''], ['']]);
    const m = sheetOf([['a'], ['a']]); m.merges = ['A1:B2'];
    expect(removeDuplicates(m, { r1: 0, c1: 0, r2: 1, c2: 0 }, false, () => 'a')).toBe('merged');
    const far = sheetOf([['a'], ['a']]); far.merges = ['D1:E2'];
    expect(removeDuplicates(far, { r1: 0, c1: 0, r2: 1, c2: 0 }, false, () => 'a')).toBe(1);
  });
});

describe('text changes', () => {
  it('trim, case and proper case leave formulas alone', () => {
    const lines = sheetOf([['  a  b \n  c ']]);
    changeText(lines, { r1: 0, c1: 0, r2: 0, c2: 0 }, 'trim');
    expect(lines.cells.get(key(0, 0))).toBe('a b\nc');
    const s = sheetOf([['  two   words ', '=A1', "o'neil mc-DONALD"]]);
    expect(changeText(s, { r1: 0, c1: 0, r2: 0, c2: 2 }, 'trim')).toBe(1);
    expect(s.cells.get(key(0, 0))).toBe('two words');
    expect(changeText(s, { r1: 0, c1: 0, r2: 0, c2: 2 }, 'proper')).toBe(2);
    expect(s.cells.get(key(0, 0))).toBe('Two Words');
    expect(s.cells.get(key(0, 2))).toBe("O'neil Mc-Donald");
    expect(s.cells.get(key(0, 1))).toBe('=A1');
    changeText(s, { r1: 0, c1: 0, r2: 0, c2: 0 }, 'upper');
    expect(s.cells.get(key(0, 0))).toBe('TWO WORDS');
  });
});

describe('split and join', () => {
  it('splits at a separator, keeping quoted pieces whole', () => {
    expect(splitText('a, b ,c', ',')).toEqual(['a', 'b', 'c']);
    expect(splitText('"Smith, J", 42', ',')).toEqual(['Smith, J', '42']);
    expect(splitText('  one  two ', ' ')).toEqual(['one', 'two']);
    expect(splitText('a::b', '::')).toEqual(['a', 'b']);
  });
  it('says how wide it gets and what it would write over, then splits', () => {
    const s = sheetOf([['Ann Lee', 'x'], ['Bob', ''], ['Cy D E', '']]);
    expect(splitPlan(s, 0, 0, 2, ' ')).toEqual({ width: 3, covers: 1 });
    expect(splitColumn(s, 0, 0, 2, ' ')).toBe(2);
    expect(grid(s, 3, 3)).toEqual([['Ann', 'Lee', ''], ['Bob', '', ''], ['Cy', 'D', 'E']]);
  });
  it('joins shown values, leaving empty ones out', () => {
    const s = sheetOf([['Ann', '', 'Lee'], ['', '', '']]);
    expect(joinColumns(s, { r1: 0, c1: 0, r2: 1, c2: 2 }, ' ', (r, c) => s.cells.get(key(r, c)) ?? '')).toBe(1);
    expect(grid(s, 2, 3)).toEqual([['Ann Lee', '', ''], ['', '', '']]);
  });
});

describe('combine files', () => {
  it('one header, every file\'s rows, and the file each came from', () => {
    const out = combineTables([
      { name: 'jan.csv', rows: [['Item', 'Qty'], ['Pen', '2']] },
      { name: 'feb.csv', rows: [['item', 'qty'], ['Ink', '5'], ['', '']] },
      { name: 'odd.csv', rows: [['Other', 'Head', 'Extra'], ['a', 'b', 'c']] },
    ], true, 'File');
    expect(out.rows).toEqual([['Item', 'Qty', '', 'File'], ['Pen', '2', '', 'jan.csv'], ['Ink', '5', '', 'feb.csv'], ['Other', 'Head', 'Extra', 'odd.csv'], ['a', 'b', 'c', 'odd.csv']]);
    expect(out.odd).toEqual(['odd.csv']);
    const re = combineTables([{ name: 'a', rows: [['Name', 'Amt'], ['x', '1']] }, { name: 'b', rows: [['Amt', 'name'], ['2', 'y']] }], true);
    expect(re.rows).toEqual([['Name', 'Amt', 'File'], ['x', '1', 'a'], ['y', '2', 'b']]);
  });
});

describe('Goal Seek', () => {
  it('finds the input for a result: straight lines and curves', () => {
    expect(goalSeek(x => 3 * x + 4, 19, 0)).toBeCloseTo(5, 6);
    expect(goalSeek(x => x * x, 2, 1)).toBeCloseTo(Math.SQRT2, 6);
    /* a loan payment: the rate that makes 1000 over 12 months cost 90 a month */
    const pay = (r: number) => (1000 * r) / (1 - (1 + r) ** -12);
    expect(pay(goalSeek(pay, 90, 0.01)!)).toBeCloseTo(90, 5);
  });
  it('finds a loan\'s length for a payment, across the curve\'s steep part', () => {
    const pmt = (n: number) => (200000 * 0.05 / 12) / (1 - (1 + 0.05 / 12) ** -n);
    expect(goalSeek(pmt, 2000, 360)).toBeCloseTo(129.6, 0);
    expect(goalSeek(pmt, 5000, 360)).toBeCloseTo(43.8, 0);
  });
  it('says when nothing gives the result', () => {
    expect(goalSeek(x => x * x, -1, 3)).toBeNull();
    expect(goalSeek(() => '#VALUE!' as never, 1, 0)).toBeNull();
  });
});

describe('formula arrows', () => {
  it('the cells and ranges a formula reads', () => {
    expect(readsOf('=A1+SUM(B2:C3)+Other!D4')).toEqual([{ r1: 0, c1: 0, r2: 0, c2: 0 }, { r1: 1, c1: 1, r2: 2, c2: 2 }, { sheet: 'Other', r1: 3, c1: 3, r2: 3, c2: 3 }]);
    expect(readsOf('plain')).toEqual([]);
  });
  it('the formulas that read a cell (whole columns, and the sheet named in any letter case, too)', () => {
    const s = sheetOf([['1', '=A1*2', '=SUM(A1:A3)', '=B1', '=SUM(A:A)', '=s!A1']]);
    expect(readersOf([s], 'S', 'S', 0, 0)).toEqual([{ sheet: 'S', r: 0, c: 1 }, { sheet: 'S', r: 0, c: 2 }, { sheet: 'S', r: 0, c: 4 }, { sheet: 'S', r: 0, c: 5 }]);
  });
});

describe('a row moved whole', () => {
  it('takes the references to it along', () => {
    const s = sheetOf([['1'], ['2'], ['=SUM(A1:A2)'], ['=A3']]), o = sheetOf([['=S!A3']], 'O');
    followRow([s, o], s, 2, 1, 0, 0);
    expect(s.cells.get(key(3, 0))).toBe('=A2');
    expect(o.cells.get(key(0, 0))).toBe('=S!A2');
  });
});
