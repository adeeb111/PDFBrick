// @vitest-environment happy-dom
/* A CSV's codes stay as written: zeros in front and every digit of a long one, on screen and in the PDF; its amounts are
   still numbers. */
import { describe, it, expect } from 'vitest';
import { readTable } from '../src/office/delimited';
import { tableSheet } from '../src/office/sheet-io';
import { bookCalc, shownText } from '../src/office/book-calc';

describe('codes in a CSV', () => {
  const s = tableSheet(readTable(new TextEncoder().encode('code,long,price,zero\n00012,12345678901234567890,1.50,0\n00013,9007199254740993,"1,250.75",0.5\n'), 'c.csv'), 'S');
  const calc = bookCalc(() => [s]), at = (r: number, c: number) => shownText(calc, s, r, c);
  it('keep their digits', () => { expect([at(1, 0), at(2, 0), at(1, 1), at(2, 1)]).toEqual(['00012', '00013', '12345678901234567890', '9007199254740993']); });
  it('amounts stay numbers', () => { expect([calc.value('S', 1, 2), calc.value('S', 2, 2), calc.value('S', 1, 3), calc.value('S', 2, 3)]).toEqual([1.5, 1250.75, 0, 0.5]); });
});
