/* "1.234 €" is one thousand two hundred and thirty-four in a database column and on a chart's axis too (1.3, item 6). */
import { it, expect } from 'vitest';
import { amount } from '../src/database/model';
import { axisNumber, withSigns } from '../src/inspect/chart-data';
import { money } from '../src/agent/evidence';

it.each([['1.234 €', 1234], ['€1.234', 1234], ['-1.234 €', -1234], ['1.234,50 €', 1234.5], ['€12.50', 12.5], ['€0.234', 0.234], ['$1.234', 1.234], ['1.234', 1.234]] as [string, number][])('%s in a column', (s, v) => { expect(amount(s)?.v).toBe(v); });
it('on an axis', () => { expect([axisNumber('€1.000'), axisNumber('€1.50'), axisNumber('1.000')]).toEqual([1000, 1.5, 1]); expect(['1.000 €', '500 €', '-2.500 €', '12,5 €', '3k €', '€'].map(axisNumber)).toEqual([1000, 500, -2500, 12.5, 3000, undefined]); });
it('on an axis with the sign after the number, in one piece or drawn apart', () => {
  expect(['1.000 €', '-1.500 €', '1.000 €-', '2,50 €', '12 $'].map(axisNumber)).toEqual([1000, -1500, -1000, 2.5, 12]);
  const at = (text: string, x: number, w: number) => ({ text, x, y: 100, w, h: 7.5 });
  expect(withSigns([{ ...at('\u2212', 12, 5), y: 103, h: 0.8 }, at('1.000', 17, 29), at('€', 49.5, 6), at('0', 200, 5)]).map(w => w.text)).toEqual(['-1.000 €', '0']);
});
it('as Ask reads it', () => { expect(money('1.234 €')[0].n).toBe(1234); });
