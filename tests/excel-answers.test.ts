// What Excel 16 answers to 1,638 formulas over the same few awkward cells (errors, text that looks like numbers,
// formulas that answer with nothing, month ends), asked of the Sheets calculator. The answers were read from the file
// Excel saved. Compared within 1 part in a billion; text, TRUE/FALSE and errors must be the same.
import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { newSheet, key } from '../src/office/sheet-io';
import { bookCalc } from '../src/office/book-calc';
import { Err } from '../src/office/formula';

const { cells, answers } = JSON.parse(readFileSync('tests/fixtures/excel/answers.json', 'utf8')) as { cells: [string, string][]; answers: [string, unknown][] };
it('answers as Excel does', () => {
  const s = newSheet('Sales Q1'); for (const [k, v] of cells) s.cells.set(k, v);
  /* typed as text: the words "1", "7" and "8" */
  for (const k of ['1,0', '11,0', '12,0']) s.styles.set(k, { fmt: 'text' });
  answers.forEach(([f], i) => s.cells.set(key(i, 5), f));
  const calc = bookCalc(() => [s]), bad: unknown[] = [];
  answers.forEach(([f, want], i) => {
    const v = calc.value(s.name, i, 5), got = v instanceof Err ? v.code : v;
    const same = typeof got === 'number' && typeof want === 'number' ? Math.abs(got - want) <= 1e-9 * Math.max(1, Math.abs(got), Math.abs(want)) : got === want || want === null && (got === '' || got === undefined);
    if (!same) bad.push([f, 'Excel', want, 'here', got]);
  });
  expect(bad).toEqual([]);
});
