// A data-validation list of numbers or dates takes a typed value that is the same number or date, as Excel does.
import { it, expect } from 'vitest';
import { allowed } from '../src/office/sheet-valid';

const num = (f: string) => Number(f), none = () => [];
const list = (f: string) => ({ ref: 'A1', type: 'list' as const, f: [f] });

it('a list of cells holding dates or numbers takes the same date or number typed', () => {
  const cells = () => [45366, 1.5, 'Other'];
  expect(allowed(list('$D$1:$D$3'), '2024-03-15', num, cells)).toBe(true);
  expect(allowed(list('$D$1:$D$3'), '2024-03-16', num, cells)).toBe(false);
  expect(allowed(list('$D$1:$D$3'), '1.50', num, cells)).toBe(true);
  expect(allowed(list('$D$1:$D$3'), '1.5', num, cells)).toBe(true);
  expect(allowed(list('$D$1:$D$3'), '45366', num, cells)).toBe(true);
  expect(allowed(list('$D$1:$D$3'), 'other', num, cells)).toBe(true);
  expect(allowed(list('$D$1:$D$3'), '2', num, cells)).toBe(false);
});

it('a list written in the rule compares numbers by value too, and text as text', () => {
  expect(allowed(list('"1.50,2.00,3"'), '1.5', num, none)).toBe(true);
  expect(allowed(list('"1.50,2.00,3"'), '2', num, none)).toBe(true);
  expect(allowed(list('"1.50,2.00,3"'), '2.5', num, none)).toBe(false);
  expect(allowed(list('"Yes,No"'), 'YES', num, none)).toBe(true);
  expect(allowed(list('"Yes,No"'), 'Ye', num, none)).toBe(false);
  expect(allowed(list('"007,A"'), '007', num, none)).toBe(true);
});
