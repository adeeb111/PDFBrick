import { describe, it, expect } from 'vitest';
import { Calc } from '../src/office/formula';

/** The answer of a formula beside a table (rows from A1), an error as its code. */
const T: unknown[][] = [
  ['Client', 'Region', 'Qty', 'Price', 'Paid'],
  ['Acme', 'North', 3, 100, true],
  ['Beta & Co', 'South', 8, 250, false],
  ['acme', 'East', 12, 40, true],
  ['Delta*', 'North', 7, 900, false],
  ['Beta & Co', null, 1, 60, true],
];
const answer = (f: string, table = T) => {
  const at = (r: number, c: number) => { const v = table[r]?.[c]; return v === null || v === undefined ? '' : typeof v === 'boolean' ? String(v).toUpperCase() : String(v); };
  const c = new Calc({ raw: (_s, r, col) => (r === 50 ? f : at(r, col)), sheets: () => ['S'], extent: () => ({ rows: 40, cols: 12 }) });
  const v = c.value('S', 50, 0) as unknown;
  return v !== null && typeof v === 'object' && 'code' in v ? (v as { code: string }).code : v;
};

describe('MAXIFS and MINIFS take criteria as SUMIFS does', () => {
  it.each([
    ['=MAXIFS(D2:D6,A2:A6,"acme")', 100],
    ['=MINIFS(D2:D6,A2:A6,"ACME")', 40],
    ['=MAXIFS(D2:D6,A2:A6,"Beta*")', 250],
    ['=MAXIFS(D2:D6,A2:A6,"Delta~*")', 900],
    ['=MAXIFS(D2:D6,B2:B6,"")', 60],
    ['=MAXIFS(D2:D6,E2:E6,TRUE)', 100],
    ['=MINIFS(D2:D6,C2:C6,">=7",B2:B6,"<>North")', 40],
    ['=MAXIFS(D2:D6,A2:A6,"nobody")', 0],
    ['=SUM(MAXIFS(D2:D6,B2:B6,{"North","South"}))', 1150],
    ['=SUM(LARGE(D2:D6,{1,2,3}))', 1250],
  ])('%s', (f, want) => { expect(answer(f)).toBe(want); });
});
