// Formulas over ranges as people have them: longer than the data, with blanks and text in between. Each answer was
// compared with LibreOffice's on the same workbook; before, blanks counted as 0 and were found by a nearest lookup.
import { describe, expect, test } from 'vitest';
import { Calc, Err, parseRef, type Val } from '../src/office/formula';

function book(cells: Record<string, string>) {
  const at = new Map<string, string>();
  for (const [k, v] of Object.entries(cells)) { const p = parseRef(k)!; at.set(`${p.r},${p.c}`, v); }
  const calc = new Calc({ raw: (_s, r, c) => at.get(`${r},${c}`) ?? '', sheets: () => ['S'], formulas: () => [...at].filter(([, v]) => v.startsWith('=')).map(([k, v]) => { const [r, c] = k.split(',').map(Number); return [r, c, v] as [number, number, string]; }) });
  return (f: string): Val => { at.set('99,0', f); calc.reset(); const x = calc.value('S', 99, 0); return x instanceof Err ? x.code : x; };
}
const check = (ev: (f: string) => Val, list: [string, Val][]) => test.each(list)('%s', (f, want) => { const x = ev(f); if (typeof want === 'number') expect(Number(x)).toBeCloseTo(want, 8); else expect(x).toBe(want); });

describe('nearest lookups in a range that runs on past its data', () => {
  const ev = book({ D1: '10', D2: '20', D3: '30', D4: '40', D5: '50', G1: '1', G2: '2', G3: '3', G4: '4', G5: '5', E1: 'Name', E2: 'apple', E3: 'banana', E4: 'cherry', F2: '7', F3: '8', F4: '9', H1: '3', H2: '1', H3: '2', H4: '2' });
  check(ev, [
    ['=VLOOKUP(99,D1:G10,4)', 5], ['=VLOOKUP(99,D1:G10,4,TRUE)', 5], ['=VLOOKUP(35,D1:G10,4)', 3], ['=VLOOKUP(5,D1:G10,4)', '#N/A'], ['=VLOOKUP(30,D1:G10,4)', 3],
    ['=MATCH(5,D1:D10)', '#N/A'], ['=MATCH(99,D1:D10,1)', 5], ['=MATCH(1E+99,D1:D10)', 5], ['=LOOKUP(99,D1:D10)', 50], ['=LOOKUP(99,D1:D10,G1:G10)', 5],
    ['=MATCH("BANANA",E2:E10)', 2], ['=MATCH("b",E2:E10,1)', 1], ['=VLOOKUP("zzz",E2:F10,2)', 9], ['=LOOKUP(25,D1:G10)', 2],
    ['=LOOKUP(2,1/(H1:H4=2),G1:G4)', 4],
  ]);
  test('a last argument left empty after its comma is FALSE', () => { expect(ev('=VLOOKUP(35,D1:G10,4,)')).toBe('#N/A'); expect(ev('=VLOOKUP(30,D1:G10,4,)')).toBe(3); });
  test('downwards: the last one not below', () => { const d = book({ A1: '50', A2: '40', A3: '30' }); expect(d('=MATCH(35,A1:A9,-1)')).toBe(2); expect(d('=MATCH(0,A1:A9,-1)')).toBe(3); expect(d('=MATCH(60,A1:A9,-1)')).toBe('#N/A'); });
});

describe('statistics leave blanks and text in a range out', () => {
  check(book({ D1: '10', D2: '20', D3: '30', D4: '40', D5: '50', H1: '2', H2: '7', H3: '1', H4: '8', H5: '2', H6: '8', H7: '1', B1: '-1000', B3: '300', B4: '420', B7: '680', T1: '5', T3: 'n/a', T4: '8', T5: '2' }), [
    ['=PERCENTILE(D1:D10,0)', 10], ['=PERCENTILE(D1:D10,0.33)', 23.2], ['=QUARTILE(D1:D10,0)', 10], ['=QUARTILE(D1:D10,4)', 50], ['=QUARTILE(D1:D10,5)', '#NUM!'],
    ['=STDEVA(D1:D10)', Math.sqrt(250)], ['=VARA(D1:D10)', 250], ['=STDEVPA(D1:D10)', Math.sqrt(200)], ['=VARPA(T1:T5)', 9.1875],
    ['=TRIMMEAN(D1:D10,0)', 30], ['=TRIMMEAN(D1:D10,0.4)', 30], ['=TRIMMEAN(H1:H5,0.4)', 11 / 3], ['=PERCENTRANK(D1:D10,20)', 0.25], ['=PERCENTRANK(D1:D10,5)', '#N/A'], ['=RANK.AVG(20,D1:D10,1)', 2], ['=RANK.AVG(5,D1:D10)', '#N/A'], ['=RANK.AVG(8,H1:H7)', 1.5],
    ['=MIRR(B1:B10,0.1,0.12)', 0.151471336646763], ['=COVAR(D1:D10,H1:H10)', 2], ['=COVARIANCE.S(D1:D10,H1:H10)', 2.5], ['=SUMX2MY2(D1:D10,H1:H10)', 5378], ['=SKEW.P(D1:D10)', 0], ['=LCM(D1:D10)', 600],
  ]);
  test('GROWTH and LOGEST give their curve', () => { const ev = book({ A1: '2', A2: '4', A3: '8', B1: '1', B2: '2', B3: '3' }); expect(ev('=GROWTH(A1:A3,B1:B3,4)')).toBeCloseTo(16, 9); expect(ev('=LOGEST(A1:A3,B1:B3)')).toBeCloseTo(2, 9); });
});

describe('MAXIFS and MINIFS take the criteria SUMIFS takes', () => {
  check(book({ A1: 'Alpha', A2: 'beta', A3: 'alpha', A4: '', A5: '7', B1: '5', B2: '9', B3: '6', B4: '20', B5: '3' }), [
    ['=MAXIFS(B1:B5,A1:A5,"alpha")', 6], ['=MAXIFS(B1:B5,A1:A5,"a*")', 6], ['=MINIFS(B1:B5,A1:A5,"*a")', 5], ['=MAXIFS(B1:B5,A1:A5,">5")', 3], ['=MAXIFS(B1:B5,A1:A5,"")', 20], ['=MINIFS(B1:B5,A1:A5,"none")', 0],
  ]);
});

describe('database functions read a list by rows', () => {
  check(book({ J1: 'Name', K1: 'Dept', L1: 'Pay', J2: 'Ann', K2: 'Ops', L2: '100', J3: 'Bob', K3: 'Ops', L3: '200', J4: 'Cy', K4: 'IT', L4: '300', J5: 'Andy', K5: 'IT', L5: '400', O1: 'Dept', O2: 'Ops', P1: 'Pay', P2: '>100', Q1: 'Name', Q2: 'An', Q3: 'Bob' }), [
    ['=DSUM(J1:L5,"Pay",O1:O2)', 300], ['=DSUM(J1:L5,3,O1:P2)', 200], ['=DSUM(J1:L5,"pay",Q1:Q3)', 700], ['=DCOUNT(J1:L5,"Pay",P1:P2)', 3], ['=DCOUNTA(J1:L5,"Name",O1:O2)', 2], ['=DAVERAGE(J1:L5,"Pay",O1:O2)', 150],
    ['=DMAX(J1:L5,"Pay",O1:O2)', 200], ['=DMIN(J1:L5,"Pay",P1:P2)', 200], ['=DGET(J1:L5,"Name",O1:P2)', 'Bob'], ['=DGET(J1:L5,"Name",O1:O2)', '#NUM!'], ['=DSTDEV(J1:L5,"Pay",O1:O2)', Math.sqrt(5000)], ['=DSUM(J1:L5,"Bonus",O1:O2)', '#VALUE!'],
  ]);
});

describe('single values', () => {
  check(book({ A1: '12345' }), [
    ['=TRUNC(1.15,2)', 1.15], ['=TRUNC(1.005,3)', 1.005], ['=TRUNC(-8.9)', -8], ['=FLOOR(4.35,0.01)', 4.35], ['=FLOOR(0.3,0.1)', 0.3], ['=FLOOR(-2.5,-2)', -2], ['=FLOOR(-2.5,2)', -4], ['=FLOOR(2.5,-2)', '#NUM!'],
    ['=NUMBERVALUE("1.234.567,89",",",".")', 1234567.89], ['=NUMBERVALUE("1,234,567")', 1234567], ['=NUMBERVALUE("12%")', 0.12], ['=NUMBERVALUE("1.2.3")', '#VALUE!'],
    ['=TEXT(2.5,"@")', '2.5'], ['=TEXT(-2.5,"@")', '-2.5'], ['=TEXT("007","@")', '007'], ['=REPLACE(A1,1,1,"9")', '92345'], ['=CLEAN(A1)', '12345'], ['=CHAR(149)', '•'], ['=CODE("€")', 128], ['=CODE(A1)', 49],
    ['=DEC2HEX(255,4)', '00FF'], ['=BASE(48879,16)', 'BEEF'], ['=CONVERT(98.6,"F","C")', 37], ['=CONVERT(0,"C","K")', 273.15], ['=CONVERT(1,"km","m")', 1000],
    ['=DATEVALUE("Room 12")', '#VALUE!'], ['=DATEVALUE("Unit 5, March")', '#VALUE!'], ['=YEAR("Unit 5")', '#VALUE!'], ['=DATEVALUE("12%")', '#VALUE!'], ['=DATEVALUE("1 Jan 2024")', 45292], ['=DATEVALUE("January 1, 2024")', 45292],
    ['=TBILLPRICE(45000,45100,0.05)', 100 * (1 - 5 / 360)], ['=TBILLYIELD(45000,45100,98.6)', 1.4 / 98.6 * 3.6], ['=ACCRINT(45000,45181,45300,0.05,1000,2)', 40.8333333333333], ['=POISSON(3,2.5,FALSE)', 0.213763017249736],
  ]);
});

describe('blocks as arguments, and regression with its options', () => {
  const ev = book({ A1: 'N', A2: 'S', A3: 'E', B1: 'tea', B2: 'coffee', B3: 'milk', C1: '4', C2: '9', C3: '7', D1: '2', D2: '4', D3: '7', X1: '1', X2: '2', X3: '3' });
  check(ev, [
    ['=SUM(LARGE(C1:C3,{1,2}))', 16], ['=SUM(SMALL(C1:C3,{1,2}))', 11], ['=SUM(LARGE(C1:C3,ROW(INDIRECT("1:3"))))', 20], ['=LARGE(C1:C3,2)', 7],
    ['=VLOOKUP("coffee",CHOOSE({1,2},B1:B3,A1:A3),2,0)', 'S'], ['=SUM(CHOOSE({1,2},C1:C3,D1:D3))', 33], ['=CHOOSE(2,"a","b")', 'b'], ['=CHOOSE(3,"a","b")', '#VALUE!'],
    ['=HYPERLINK("https://example.com","Open")', 'Open'], ['=HYPERLINK("https://example.com")', 'https://example.com'],
    /* y = 2, 4, 7 at 1, 2, 3: through 0 the slope is 31/14 */
    ['=INDEX(LINEST(D1:D3,X1:X3),1,1)', 2.5], ['=INDEX(LINEST(D1:D3,X1:X3,FALSE),1,1)', 31 / 14], ['=INDEX(LINEST(D1:D3,X1:X3,FALSE),1,2)', 0], ['=TREND(D1:D3,X1:X3,4,FALSE)', 124 / 14],
    ['=INDEX(LINEST(D1:D3,X1:X3,TRUE,TRUE),3,1)', 0.986842105263158], ['=INDEX(LINEST(D1:D3,X1:X3,TRUE,TRUE),4,2)', 1], ['=INDEX(LINEST(D1:D3,X1:X3,TRUE,TRUE),5,2)', 1 / 6],
  ]);
});
