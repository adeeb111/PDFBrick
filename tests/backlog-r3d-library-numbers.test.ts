// @vitest-environment happy-dom
/* Round 3, phase 2 (library), T57-5: "1.234" and "1,234" are read by one rule in Your files, the Vault and Ask: this
   PC's decimal mark is the decimal point, the other mark groups thousands. */
import { describe, it, expect, afterEach } from 'vitest';
import { factsOf as filed, readAmount } from '../src/library/sort';
import { factsOf as asked, money } from '../src/agent/ontology';
import { decimalMark, oneGroup, setDecimalMark } from '../src/library/number-style';
import type { Doc } from '../src/agent/find';

let n = 0;
const doc = (text: string): Doc => ({ path: `C:/t/${++n}/f.pdf`, name: 'f.pdf', units: [{ where: 'Page 1', page: 1, text }] });
const both = (text: string) => [filed(text).amount, asked(doc(text)).total?.value];

describe('T57-5: one rule for a single dot or comma before three digits', () => {
  afterEach(() => setDecimalMark());
  it('on a PC that writes 1,5: a dot groups thousands, a comma is the decimal point, on every surface', () => {
    setDecimalMark(',');
    expect(both('Total: 1.234')).toEqual([1234, 1234]);
    expect(both('Total: 12.345')).toEqual([12345, 12345]);
    expect(both('Total: 1,234')).toEqual([1.234, 1.234]);
    expect([readAmount('-1.234'), money('-1.234')]).toEqual([-1234, -1234]);
  });
  it('on a PC that writes 1.5: a dot is the decimal point, a comma groups thousands, on every surface', () => {
    setDecimalMark('.');
    expect(both('Total: 1.234')).toEqual([1.234, 1.234]);
    expect(both('Total: 1,234')).toEqual([1234, 1234]);
    expect([readAmount('1.234'), money('1.234'), readAmount('12,345'), money('12,345')]).toEqual([1.234, 1.234, 12345, 12345]);
  });
  it('leaves what is not ambiguous as it was', () => {
    for (const m of ['.', ','] as const) {
      setDecimalMark(m);
      expect(both('Total: 1.234,56')).toEqual([1234.56, 1234.56]);
      expect(both('Total: 1,234.56')).toEqual([1234.56, 1234.56]);
      expect(both('Total: 1.234.567')).toEqual([1234567, 1234567]);
      expect([oneGroup('0.125'), oneGroup('0,125'), oneGroup('1234'), oneGroup('1.23')]).toEqual([0.125, 0.125, undefined, undefined]);
    }
  });
  it('reads the mark from this PC when none is set', () => {
    expect(decimalMark()).toBe(new Intl.NumberFormat().format(1.5).includes(',') ? ',' : '.');
  });
});
