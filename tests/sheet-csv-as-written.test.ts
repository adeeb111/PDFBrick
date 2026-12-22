// Saving a CSV back into itself: what was not touched stays as it was written, and no number loses digits.
import { expect, it } from 'vitest';
import { bookCalc } from '../src/office/book-calc';
import { asWritten, plainText } from '../src/office/sheet-csv';
import { key, tableSheet } from '../src/office/sheet-io';
import { readTable } from '../src/office/delimited';

const open = (text: string) => { const s = tableSheet(readTable(new TextEncoder().encode(text), 'a.csv'), 'a'), calc = bookCalc(() => [s]); return { s, back: (r: number, c: number) => { const v = calc.value('a', r, c); return asWritten(s, r, c, v) ?? plainText(v, calc.fmtAt('a', r, c, s.styles.get(key(r, c))?.fmt)); } }; };

it('keeps ids, dates, amounts and long decimals as the file has them', () => {
  const row = ['4111111111111111', '01/02/2024', '12.50', '3.14159265358979', '1.23456e-12', '12.5%', '"1,234.50"', 'text', '007'];
  const { back } = open(`${row.join(',')}\n`);
  expect(row.map((_, c) => back(0, c))).toEqual(row.map(v => v.replace(/"/g, '')));
});
it('writes a formula and a cell given a format of its own by their value', () => {
  const { s, back } = open('45322,1\n');
  s.styles.set(key(0, 0), { fmt: 'date' }); s.cells.set(key(0, 1), '=2/3');
  expect([back(0, 0), back(0, 1)]).toEqual(['2024-01-31', '0.666666666666667']);
});
it('gives another program every digit, never the short form a cell shows', () => {
  expect(plainText(4111111111111111)).toBe('4111111111111111');
  expect(plainText(0.1 + 0.2)).toBe('0.3');
  expect(plainText(1.10416666666667, 'time')).toBe('1.10416666666667');
  expect(plainText(0.5, 'time')).toBe('12:00');
});
it('tells two 16-digit ids apart in a comparison, a count and a lookup', () => {
  const { s } = open('4111111111111111,Ann\n4111111111111112,Ben\n4111111111111113,Cy\n'), calc = bookCalc(() => [s]);
  ['=A1=A2', '=MATCH(A2,A1:A3,0)', '=VLOOKUP(A3,A1:B3,2,FALSE)', '=A2&""'].forEach((f, r) => s.cells.set(key(r, 5), f));
  expect([0, 1, 2, 3].map(r => calc.value('a', r, 5))).toEqual([false, 2, 'Cy', '4111111111111112']);
});
