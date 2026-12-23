import { describe, it, expect } from 'vitest';
import { readPaper, paperBook, settle } from '../src/paper/table';
import { bookCalc } from '../src/office/book-calc';
import { writeXlsx, readXlsx } from '../src/office/sheet-io';

/* rows of words as the reader gives them, each piece at its column's place */
const words = (rows: string[][], xs: number[]) => rows.flatMap((row, i) => row.flatMap((s, j) => (s ? [{ s, x: xs[j], y: 10 + i * 20, w: s.length * 6, h: 12, c: 99 }] : [])));
const read = (rows: string[][], xs: number[]) => readPaper(words(rows, xs));
const below = (t: ReturnType<typeof readPaper>) => {
  const b = paperBook([{ page: 0, t }]), calc = bookCalc(() => b), s = b[0], out: [string, unknown, string | undefined][] = [];
  for (const [k, v] of s.cells) { const [r, c] = k.split(',').map(Number); if (r > t.rows.length && c) out.push([String(s.cells.get(`${r},0`)), calc.value(s.name, r, c), s.styles.get(k)?.cur]); void v; }
  return { b, out };
};
const C3 = [10, 145, 225], C2 = [10, 225];

describe('amounts in several currencies are never added together (OC-01)', () => {
  const mixed: Record<string, [string[][], number[], string[]]> = {
    'a currency column before the amounts': [[['Hotel', 'USD', '80.00'], ['Meals', 'EUR', '20.00'], ['Total', 'USD', '100.00']], C3, ['USD', 'EUR']],
    'one after them': [[['Hotel', '80.00', 'USD'], ['Meals', '20.00', 'EUR'], ['Total', '100.00', 'USD']], C3, ['USD', 'EUR']],
    'whole amounts': [[['Hotel', 'USD', '80'], ['Meals', 'EUR', '20'], ['Total', 'USD', '100']], C3, ['USD', 'EUR']],
    'the code at the end of the description': [[['Hotel USD', '80.00'], ['Meals EUR', '20.00'], ['Total USD', '100.00']], C2, ['USD', 'EUR']],
    'the code beside the number': [[['Hotel', 'USD 80.00'], ['Meals', 'EUR 20.00'], ['Total', 'USD 100.00']], C2, ['USD', 'EUR']],
    'a dollar sign and a euro sign': [[['Hotel', '$80.00'], ['Meals', '€20.00'], ['Total', '$100.00']], C2, ['$', 'EUR']],
    'signs in a column': [[['Hotel', '$', '80.00'], ['Meals', '€', '20.00'], ['Total', '$', '100.00']], C3, ['$', 'EUR']],
    'a code not known here': [[['Hotel', 'USD', '80.00'], ['Meals', 'SEK', '20.00'], ['Total', 'USD', '100.00']], C3, ['USD', 'SEK']],
    'a unit price too': [[['Hotel', 'USD', '2', '40.00', '80.00'], ['Meals', 'EUR', '1', '20.00', '20.00'], ['Total', 'USD', '', '', '100.00']], [10, 145, 200, 250, 340], ['USD', 'EUR']],
  };
  for (const [name, [rows, xs, codes]] of Object.entries(mixed)) it(name, () => {
    const t = read(rows, xs), { b, out } = below(t);
    expect(t.receipt?.mixed?.map(m => m.cur)).toEqual(codes);
    expect(t.flags.some(f => f.why.includes(codes.join(', ')))).toBe(true);
    /* each on its own, in its own currency; no 100 anywhere, no difference of 0 */
    expect(out).toEqual(codes.map((c, i) => [`${c} amounts add up to`, [80, 20][i], c === '$' ? undefined : c]));
    expect([...b[1].cells.values()].some(v => String(v).startsWith('Nothing to check'))).toBe(false);
  });

  it('one currency still adds up, whatever way it is written', () => {
    for (const [rows, xs] of [
      [[['Hotel', 'USD', '80.00'], ['Meals', 'USD', '20.00'], ['Total', 'USD', '100.00']], C3],
      [[['Hotel', '80.00', 'EUR'], ['Meals', '20.00', 'EUR'], ['Total', '100.00', 'EUR']], C3],
      [[['Hotel', 'EUR', '80.00'], ['Meals', 'EUR', '20.00'], ['Total', '', '100.00']], C3],
      [[['Hotel', '$80.00'], ['Meals', '$20.00'], ['Total USD', '$100.00']], C2],
      [[['Hotel', '$80.00'], ['Meals', '$20.00'], ['Total', '$100.00']], C2],
      [[['Hotel', '80.00'], ['Meals', '20.00'], ['Total EUR', '100.00']], C2],
      [[['Item', 'EUR'], ['Hotel', '80.00'], ['Meals', '20.00'], ['Total', '100.00']], C2],
    ] as [string[][], number[]][]) {
      const t = read(rows, xs);
      expect(t.receipt?.mixed, JSON.stringify(rows)).toBeUndefined(); expect(t.flags).toEqual([]);
      expect(below(t).out.map(o => o[1])).toEqual([100, 0]);
    }
  });

  it('a corrected code counts at once, both ways', () => {
    const t = read([['Hotel', 'USD', '80.00'], ['Meals', 'EUR', '20.00'], ['Total', 'USD', '100.00']], C3);
    settle(t, 1, 1, 'USD'); expect(t.receipt?.mixed).toBeUndefined(); expect(t.flags).toEqual([]); expect(below(t).out.map(o => o[1])).toEqual([100, 0]);
    settle(t, 1, 1, 'GBP'); expect(t.receipt?.mixed?.map(m => m.cur)).toEqual(['USD', 'GBP']);
  });

  it('a quantity beside the code is no money, and the saved file keeps each currency', () => {
    const t = read([['Hotel', 'USD', '2', '80.00'], ['Meals', 'EUR', '1', '20.00'], ['Total', 'USD', '', '100.00']], [10, 145, 200, 300]);
    const back = readXlsx(writeXlsx(paperBook([{ page: 0, t }]), 'x'))[0];
    expect([back.styles.get('0,2')?.fmt, back.styles.get('0,3')?.cur, back.styles.get('1,3')?.cur]).toEqual([undefined, 'USD', 'EUR']);
  });

  it('a list with no total asks about a line whose amount was not read, and not about the words under the list', () => {
    const list = [['Coffee', 'USD', '4.50'], ['Sandwich', 'USD', '9.25'], ['Water', 'EUR', '2.00'], ['Magazine', 'EUR', '6.40'], ['Cake', '', ''], ['', '', ''], ['Thank you', '', '']];
    const asked = (rows: string[][]) => read(rows, C3).flags.filter(f => f.why.startsWith('no amount was read'));
    expect(asked(list).map(f => [f.r, f.c, f.why])).toEqual([[4, 2, 'no amount was read for Cake: the sums leave it out']]);
    expect(asked(list.map(r => (r[0] === 'Cake' ? ['Cake', 'USD', '5.25'] : r)))).toEqual([]);
    expect(asked(list.map(r => (r[0] === 'Sandwich' ? ['Sandwich', '', ''] : r[0] === 'Cake' ? ['Cake', 'USD', '5.25'] : r))).map(f => f.r)).toEqual([1]);
    /* typed in, it is in its sum and the question goes */
    const t = read(list, C3); settle(t, 4, 2, 'USD 5.25'); expect(t.flags.some(f => f.why.startsWith('no amount'))).toBe(false); expect(below(t).out.map(o => o[1])).toEqual([19, 8.4]);
  });
});
