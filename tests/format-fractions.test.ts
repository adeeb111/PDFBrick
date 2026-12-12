// Fraction number formats, as Excel writes them: TEXT(1.25,"# ?/?") is "1 1/4".
import { it, expect } from 'vitest';
import { formatText } from '../src/office/formula';

it('a whole part and a fraction of up to one, two or three digits', () => {
  expect(formatText(1.25, '# ?/?')).toBe('1 1/4');
  expect(formatText(-1.25, '# ?/?')).toBe('-1 1/4');
  expect(formatText(0.5, '# ?/?')).toBe(' 1/2');
  expect(formatText(2, '# ?/?')).toBe('2    ');
  expect(formatText(0, '# ?/?')).toBe('0    ');
  expect(formatText(3.14159, '# ?/?')).toBe('3 1/7');
  expect(formatText(3.14159, '# ??/??')).toBe('3 14/99');
  expect(formatText(1.75, '# ??/??')).toBe('1  3/4 ');
  expect(formatText(3.14159, '# ???/???')).toBe('3  16/113');
  expect(formatText(0.999, '# ?/?')).toBe('1    ');
  expect(formatText(1.5, '0 ?/?')).toBe('1 1/2');
});

it('a fixed denominator, and a fraction with no whole part', () => {
  expect(formatText(1.3, '?/4')).toBe('5/4');
  expect(formatText(1.3, '# ?/4')).toBe('1 1/4');
  expect(formatText(0.3, '# ?/8')).toBe(' 2/8');
  expect(formatText(0.3, '# ??/16')).toBe('  5/16');
  expect(formatText(1.25, '?/?')).toBe('5/4');
  expect(formatText(2.5, '#,##0 ?/?')).toBe('2 1/2');
  expect(formatText(1234.5, '#,##0 ?/?')).toBe('1,234 1/2');
  expect(formatText(1.25, '# ?/?" in"')).toBe('1 1/4 in');
});

it('formats that are not fractions are not taken as one', () => {
  expect(formatText(45000, 'd/m/yyyy')).toBe('15/3/2023');
  expect(formatText(1.5, '0.00')).toBe('1.50');
});
