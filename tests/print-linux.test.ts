// Printing on Linux: CUPS is told the paper by the job, not by the PDF (src/print/native.ts paperOf).
import { expect, test } from 'vitest';
import { paperOf } from '../src/print/native';

const A4 = { width: 595.28, height: 841.89 }, LETTER = { width: 612, height: 792 }, LYING = { width: 841.89, height: 595.28 };

test('the sheets give the paper, whichever way up they are', () => {
  expect(paperOf([A4, LYING])).toEqual({ sheet: [2100, 2970], mixed: false });
  expect(paperOf([LETTER])).toEqual({ sheet: [2159, 2794], mixed: false });
  expect(paperOf([LETTER, A4])).toEqual({ sheet: [2100, 2970], mixed: true });
  expect(paperOf([])).toEqual({ sheet: undefined, mixed: false });
});
