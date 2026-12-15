/* TEXT keeps the signs and words between digit places, filling the digits from the right, as Excel does. */
import { it, expect } from 'vitest';
import { Calc, formatText } from '../src/office/formula';

const cases: [string, string][] = [
  ['TEXT(1234567890,"(000) 000-0000")', '(123) 456-7890'],
  ['TEXT(42,"(000) 000-0000")', '(000) 000-0042'],
  ['TEXT(123456789,"000-00-0000")', '123-45-6789'],
  ['TEXT(1234567,"0 000")', '1234 567'],
  ['TEXT(5,"#0-00")', '0-05'],
  ['TEXT(0.125,"0.0%")', '12.5%'],
  ['TEXT(1234.5,"#,##0.00")', '1,234.50'],
  ['TEXT(42,"00000")', '00042'],
  ['TEXT(0,"0;-0;""-""")', '-'],
  ['TEXT(-1234567890,"(000) 000-0000")', '-(123) 456-7890'],
];
for (const [f, want] of cases) it(f, () => {
  const c = new Calc({ raw: (_s, r, col) => (r === 0 && col === 0 ? `=${f}` : ''), sheets: () => ['Sheet1'] });
  expect(c.value('Sheet1', 0, 0)).toBe(want);
});

it('formats without signs between digit places are as before', () => {
  expect(formatText(1234.567, '#,##0.0')).toBe('1,234.6');
  expect(formatText(0.5, '0.00 "kg"')).toBe('0.50 kg');
  expect(formatText(1234, '$#,##0_);($#,##0)')).toBe('$1,234 ');
  expect(formatText(12345, '0.00E+00')).toBe('1.23E+04');
  expect(formatText(3.14159, '0.0" x "00')).toBe('3.1 x 42');
});
