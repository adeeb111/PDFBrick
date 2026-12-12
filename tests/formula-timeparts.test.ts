import { it, expect } from 'vitest';
import { Calc } from '../src/office/formula';

const z = (f: string, cells: Record<string, string> = {}) => {
  const all: Record<string, string> = { ...cells, Z1: f };
  const v = new Calc({ raw: (_s, r, c) => all[`${String.fromCharCode(65 + c)}${r + 1}`] ?? '', sheets: () => ['Sheet1'] }).value('Sheet1', 0, 25);
  return typeof v === 'object' && v ? String(v) : v;
};

it('HOUR, MINUTE and SECOND read a time typed as text, as Excel does', () => {
  expect(z('=HOUR("12:30")')).toBe(12);
  expect(z('=MINUTE("12:30")')).toBe(30);
  expect(z('=SECOND("12:30:15")')).toBe(15);
  expect(z('=HOUR("6:05 PM")')).toBe(18);
  expect(z('=HOUR("2024-01-01 13:00")')).toBe(13);
  expect(z('=HOUR(A1)', { A1: '="9:45"' })).toBe(9);
  expect(z('=MINUTE(0.75)')).toBe(0);
  expect(z('=HOUR(0.75)')).toBe(18);
  expect(z('=SECOND(TIME(1,2,59))')).toBe(59);
  expect(z('=HOUR(A1)')).toBe(0);
  expect(z('=HOUR("soon")')).toBe('#VALUE!');
  expect(z('=HOUR(-1)')).toBe('#NUM!');
});
