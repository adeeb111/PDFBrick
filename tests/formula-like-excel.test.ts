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

/* the answers in Excel's own documentation where it gives one, the others worked out by a second spreadsheet */
describe('functions formula.js works out otherwise than Excel', () => {
  const D: unknown[][] = [...T, [], ['Region', 'Qty'], ['North', '>5'], ['South', null]];
  it.each([
    ['=DSUM(A1:E6,"Price",A8:B9)', 900],
    ['=DSUM(A1:E6,4,A8:B10)', 1150],
    ['=DCOUNT(A1:E6,"Qty",A8:A9)', 2],
    ['=DCOUNTA(A1:E6,"Client",A8:A9)', 2],
    ['=DMAX(A1:E6,"price",A8:A10)', 900],
    ['=DGET(A1:E6,"Client",A8:B9)', 'Delta*'],
    ['=DGET(A1:E6,"Client",A8:A9)', '#NUM!'],
    ['=DSUM(A1:E6,"Nope",A8:B9)', '#VALUE!'],
    ['=ROUND(MIRR({-120000,39000,30000,21000,37000,46000},10%,12%),4)', 0.1261],
    ['=ROUND(DB(1000000,100000,6,7,7),2)', 15845.1],
    ['=ROUND(DB(1000000,100000,6,1,7),2)', 186083.33],
    ['=ROUND(ACCRINT(39508,39691,39569,0.1,1000,2,0),4)', 16.6667],
    ['=ROUND(ACCRINT(DATE(2023,7,1),DATE(2024,1,1),DATE(2024,4,1),0.1,1000,2,1),4)', 75],
    ['=ROUND(TBILLPRICE(DATE(2008,3,31),DATE(2008,6,1),0.09),2)', 98.45],
    ['=ROUND(TBILLYIELD(DATE(2008,3,31),DATE(2008,6,1),98.45),6)', 0.091417],
    ['=ROUND(TBILLEQ(DATE(2008,3,31),DATE(2008,6,1),0.0914),6)', 0.094151],
    /* (over half a year Excel does not follow its own help, nor LibreOffice: the formula is that of ExcelFinancialFunctions,
       a library checked against Excel) */
    ['=ROUND(TBILLEQ(DATE(2008,1,1),DATE(2008,12,1),0.09),8)', 0.09743009],
    ['=QUARTILE(D2:D6,4)', 900], ['=QUARTILE(D2:D6,0)', 40], ['=PERCENTRANK(D2:D6,5000)', '#N/A'],
    ['=TRIMMEAN(C1:D6,0.2)', 60],
    ['=FLOOR(0.3,0.1)', 0.3], ['=FLOOR(0.7,0.1)', 0.7], ['=CEILING(1.1,0.1)', 1.1], ['=FLOOR(-4.1,2)', -6], ['=CEILING(2,-1)', '#NUM!'], ['=FLOOR.MATH(-5.5,2,1)', -4],
    ['=TRUNC(4.35,2)', 4.35], ['=TRUNC(-8.9)', -8],
    ['=DEC2HEX(255)', 'FF'], ['=BASE(48879,16)', 'BEEF'], ['=DEC2HEX(28,4)', '001C'], ['=ARABIC("mcmxii")', 1912],
    ['=NUMBERVALUE("2 500,5",",",".")', 2500.5], ['=NUMBERVALUE("1.234.567,8",",",".")', 1234567.8], ['=NUMBERVALUE("5%")', 0.05], ['=NUMBERVALUE("1.234,5",",")', '#VALUE!'], ['=NUMBERVALUE("1234,5",",")', 1234.5], ['=NUMBERVALUE("1,2.3,4")', '#VALUE!'],
    ['=CONVERT(68,"F","C")', 20], ['=CONVERT(100,"C","F")', 212], ['=CONVERT(1,"C","m")', '#N/A'], ['=CONVERT(1,"m","cm")', 100],
    ['=SUM(MODE.MULT({1,2,2,3,3}))', 5], ['=ROUND(SUM(GROWTH({1;2;4;8},{1;2;3;4},{5;6})),6)', 48], ['=ROUND(SUM(LOGEST({1;2;4;8},{1;2;3;4})),6)', 2.5],
    ['=SUM(LINEST({2;4;7},{1;2;3},FALSE))', 31 / 14], ['=COLUMNS(TREND({1,2,3},{1,2,3},{4,5}))', 2], ['=SERIESSUM(2,0,1,{1,1,1})', 7],
  ])('%s', (f, want) => { const v = answer(f, D); if (typeof want === 'number') expect(v).toBeCloseTo(want, 9); else expect(v).toBe(want); });
});

it.each([['=TRUE()', true], ['=IF(FALSE( ),1,2)', 2], ['=VLOOKUP("acme",A2:D6,3,FALSE())', 3], ['=SUMIFS(D2:D6,E2:E6,TRUE())', 200], ['=TRUE()&"()"', 'TRUE()']])('TRUE and FALSE written as functions, as LibreOffice saves them: %s', (f, want) => { expect(answer(f)).toBe(want); });

it.each([['=TEXT(-5,"0;;")', ''], ['=TEXT(0,"0;;")', ''], ['=TEXT(5,"0;;")', '5'], ['=TEXT(-5,"0;;;@")', ''], ['=TEXT(-5,"0;(0)")', '(5)'], ['=TEXT(-5,"0")', '-5']])('a format with an empty part shows nothing for it: %s', (f, want) => { expect(answer(f)).toBe(want); });

describe('a heading and blank cells in a range are left out, not counted as 0', () => {
  const N: unknown[][] = [['n', 'm'], [10, 1], [20, 2], [null, 9], [30, 4], [40, null]];
  it.each([
    ['=PERCENTILE(A1:A20,0.5)', 25], ['=PERCENTILE.EXC(A1:A20,0.2)', 10], ['=QUARTILE(A1:A20,1)', 17.5],
    ['=STDEVA(A2:A20)', Math.sqrt(500 / 3)], ['=VARPA(A2:A20)', 125], ['=VARA({1,TRUE,"a"})', 1 / 3], ['=LCM(A2:A20)', 120], ['=RANK.AVG(20,A1:A20)', 3],
    ['=COVAR(A1:A20,B1:B20)', 10], ['=SUMX2MY2(A1:A6,B1:B6)', 1379], ['=SKEW.P(A1:A20)', 0],
  ])('%s', (f, want) => { expect(answer(f, N)).toBeCloseTo(want, 9); });
});

it.each([['=HYPERLINK("https://example.org","Open")', 'Open'], ['=HYPERLINK("https://example.org/"&A2)', 'https://example.org/Acme'], ['=ROWS(A:B)', 1048576], ['=COLUMNS(2:3)', 16384], ['=ROWS(A1:A7)', 7], ['=COLUMNS(A:C)', 3]])('%s', (f, want) => { expect(answer(f)).toBe(want); });
