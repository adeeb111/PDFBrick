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

describe('nearest lookups pass over the heading, the blanks under a table and text among numbers', () => {
  const G: unknown[][] = [['Score', 'Grade', null, 'n'], [0, 'F', null, 1], [50, 'D', null, 3], [70, 'B', null, 3], [90, 'A', null, 4], ['See note', null, null, 5]];
  it.each([
    ['=VLOOKUP(95,A:B,2)', 'A'],
    ['=VLOOKUP(95,A1:B30,2,TRUE)', 'A'],
    ['=VLOOKUP(70,A2:B5,2,TRUE)', 'B'],
    ['=VLOOKUP(-1,A2:B5,2)', '#N/A'],
    ['=VLOOKUP(50,A2:B5,2,)', 'D'],
    ['=HLOOKUP(5,{1,2,9;"x","y","z"},2)', 'y'],
    ['=MATCH(95,A1:A30)', 5],
    ['=MATCH(3,D2:D6,1)', 3],
    ['=MATCH("bb",{"A","B","C"},1)', 2],
    ['=MATCH(4,{7,5,3},-1)', 2],
    ['=LOOKUP(60,A1:A30,B1:B30)', 'D'],
    ['=LOOKUP(60,A2:B5)', 'D'],
    ['=LOOKUP(3,{1,2,3,4;"a","b","c","d"})', 'c'],
    ['=LOOKUP(1,0/(A2:A5>10),B2:B5)', 'A'],
    ['=LOOKUP(9.9E+307,A:A)', 90],
    ['=VLOOKUP("D",CHOOSE({1,2},B2:B5,A2:A5),2,FALSE)', 50],
  ])('%s', (f, want) => { expect(answer(f, G)).toBe(want); });
});
