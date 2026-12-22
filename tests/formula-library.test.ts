import { describe, it, expect } from 'vitest';
import { newSheet, key } from '../src/office/sheet-io';
import { bookCalc } from '../src/office/book-calc';
import { Err } from '../src/office/formula';

/* Functions the formula library (formula.js) answers wrongly. The expected numbers are LibreOffice's on the same
   cells, or the examples in Excel's own help. */
const s = newSheet('S');
const put = (r: number, c: number, rows: (string | number | null)[][]) => rows.forEach((l, i) => l.forEach((v, j) => { if (v !== null) s.cells.set(key(r + i, c + j), String(v)); }));
put(0, 0, [['Tree', 'Height', 'Age', 'Yield', 'Profit'], ['Apple', 18, 20, 14, 105], ['Pear', 12, 12, 10, 96], ['Cherry', 13, 14, 9, 105], ['Apple', 14, 15, 10, 75], ['Pear', 9, 8, 8, 76.8], ['Apple', 8, 9, 6, 45]]);
put(0, 6, [['Tree', 'Height', 'Height'], ['Apple', '>10', '<16'], ['Pear', null, null]]);
put(0, 10, [['Tree'], ['Cherry']]);
[3, 5, 2.5, 8, 13, 1, 7, 7, 9, 4].forEach((v, i) => put(i, 16, [[v, Math.round((v * 1.7 + (i % 3) - 1) * 100) / 100, i * i % 7]]));
put(0, 20, [['1', 'TRUE'], ['2', 'x'], ['4', "'5"], [null, null], ['0', 'FALSE']]);
[-1000, 200, 300, -50, 400, 500].forEach((v, i) => put(i, 23, [[v]]));
const calc = bookCalc(() => [s]);
let row = 100;
const ev = (f: string) => { const r = row++; s.cells.set(key(r, 0), `=${f}`); calc.reset(); const v = calc.value('S', r, 0); s.cells.delete(key(r, 0)); return v instanceof Err ? v.code : v; };
const near = (f: string, v: number) => expect(ev(f), f).toBeCloseTo(v, 6);

describe('functions the formula library works out wrong', () => {
  it('sums, counts and picks rows of a list by its criteria (DSUM and its family)', () => {
    near('DSUM(A1:E7,"Profit",G1:I2)', 75); near('DSUM(A1:E7,"Profit",G1:G3)', 397.8); near('DSUM(A1:E7,4,G1:G2)', 30); near('DSUM(A1:E7,"yield",G1:I3)', 28);
    near('DCOUNT(A1:E7,"Profit",G1:G2)', 3); near('DCOUNT(A1:E7,,G1:G2)', 3); near('DCOUNT(A1:E7,"Tree",G1:G2)', 0); near('DCOUNTA(A1:E7,"Tree",G1:G2)', 3);
    near('DAVERAGE(A1:E7,5,G1:I3)', 82.6); near('DMAX(A1:E7,"Profit",G1:G2)', 105); near('DMIN(A1:E7,"Profit",G1:G2)', 45); near('DPRODUCT(A1:E7,"Yield",G1:G2)', 840);
    near('DSTDEV(A1:E7,"Yield",G1:G2)', 4); near('DVARP(A1:E7,"Profit",G1:G2)', 600); near('DGET(A1:E7,"Yield",K1:K2)', 9);
    expect(ev('DGET(A1:E7,"Yield",G1:G2)')).toBe('#NUM!'); expect(ev('DSUM(A1:E7,"Nothing",G1:G2)')).toBe('#VALUE!');
    /* an error in a column that is not asked for does not matter */
    s.cells.set('3,2', '=1/0'); near('DSUM(A1:E7,"Profit",K1:K2)', 105); expect(ev('DSUM(A1:E7,"Age",K1:K2)')).toBe('#DIV/0!'); s.cells.set('3,2', '14');
  });
  it('fits lines and growth with their options (LINEST, LOGEST, TREND, GROWTH)', () => {
    near('INDEX(LINEST(Q1:Q10,R1:R10,FALSE),1)', 0.592279644508231); near('INDEX(LINEST(Q1:Q10,R1:R10,TRUE,TRUE),3,1)', 0.979286148749044);
    near('INDEX(LOGEST(Q1:Q10,R1:R10),1)', 1.11752236653492); near('INDEX(LOGEST(Q1:Q10,R1:R10),1,2)', 1.58661017495357);
    near('GROWTH(Q1:Q10,R1:R10,30)', 44.4791988346739); near('SUM(GROWTH(Q1:Q10,R1:R10))', 60.4992397395611); near('INDEX(GROWTH(Q1:Q10),3)', 4.21971559086859);
    /* two variables: the last one's number comes first */
    s.cells.set('0,30', '=2*R1-3*S1+4'); for (let i = 1; i < 10; i++) s.cells.set(key(i, 30), `=2*R${i + 1}-3*S${i + 1}+4`);
    near('INDEX(LINEST(AE1:AE10,R1:S10),1,1)', -3); near('INDEX(LINEST(AE1:AE10,R1:S10),1,2)', 2); near('INDEX(LINEST(AE1:AE10,R1:S10),1,3)', 4); near('TREND(AE1:AE10,R1:S10,{10,1})', 21);
    /* a gap in the numbers is an error, never two lists that slipped against each other */
    expect(ev('LINEST(U1:U5,Q1:Q5)')).toBe('#VALUE!');
  });
  it('counts, trims and ranks as Excel does', () => {
    near('VARA(U1:V5)', 2); near('STDEVPA(U1:U5)', 1.4790199457749); near('TRIMMEAN(Q1:Q10,0.1)', 5.95); near('TRIMMEAN(Q1:Q10,0.2)', 5.6875);
    near('QUARTILE(Q1:Q10,0)', 1); near('QUARTILE(Q1:Q10,4)', 13); near('QUARTILE(Q1:Q10,1)', 3.25); expect(ev('RANK.AVG(6,Q1:Q10)')).toBe('#N/A'); near('RANK.AVG(7,Q1:Q10)', 4.5);
    near('GCD(24.9,36)', 12); near('LCM(5,2.9)', 10); near('BETA.DIST(2,8,10,FALSE,1,3)', 1.4837646484375);
    near('POISSON(2,5,TRUE)', 0.124652019483081); near('WEIBULL(105,20,100,TRUE)', 0.929581390069277); near('CONFIDENCE(0.05,2.5,50)', 0.692951912174839);
  });
  it('works out returns, interest and bills', () => {
    near('MIRR(X1:X6,0.1,0.12)', 0.101728778026754); near('ACCRINT(DATE(2024,3,1),DATE(2024,8,31),DATE(2024,5,1),0.1,1000,2,0)', 16.6666666667);
    near('TBILLPRICE(DATE(2008,3,31),DATE(2008,6,1),0.09)', 98.45); near('TBILLYIELD(DATE(2008,3,31),DATE(2008,6,1),98.45)', 0.0914169629253423); near('TBILLEQ(DATE(2008,3,31),DATE(2008,6,1),0.0914)', 0.094151493565943);
    near('DB(1000000,100000,6,1,7)', 186083.333333333); near('DB(1000000,100000,6,7,7)', 15845.0984738481);
  });
  it('converts units: temperatures, pressure, areas, and the ones it had wrong', () => {
    near('CONVERT(68,"F","C")', 20); near('CONVERT(20,"C","F")', 68); near('CONVERT(300,"K","C")', 26.85); near('CONVERT(1,"atm","Pa")', 101325); near('CONVERT(1,"kPa","psi")', 0.1450377377);
    near('CONVERT(1,"m2","ft2")', 10.7639104167097); near('CONVERT(1,"km2","ha")', 100); near('CONVERT(1,"T","ga")', 10000); near('CONVERT(1,"mi","km")', 1.609344); near('CONVERT(1,"gal","l")', 3.785411784);
    near('CONVERT(1,"Mibyte","byte")', 1048576); near('CONVERT(1,"km/h","m/s")', 1 / 3.6); near('CONVERT(1,"in","Pica")', 72); expect(ev('CONVERT(1,"ft","sec")')).toBe('#N/A'); expect(ev('CONVERT(1,"mm","xx")')).toBe('#N/A');
  });
  it('reads TRUE() and FALSE(), as LibreOffice saves every truth value, and shows the words of a link', () => {
    expect(ev('TRUE()')).toBe(true); expect(ev('IF(FALSE(),1,2)')).toBe(2); expect(ev('VLOOKUP("Pear",A1:E7,2,FALSE())')).toBe(12); expect(ev('AND(TRUE(),NOT(FALSE()))')).toBe(true); expect(ev('TRUE(1)')).toBe('#VALUE!');
    expect(ev('HYPERLINK("https://example.org","Our site")')).toBe('Our site'); expect(ev('HYPERLINK("https://example.org")')).toBe('https://example.org');
  });
  it('writes hexadecimal in capitals', () => { expect(ev('DEC2HEX(255,4)')).toBe('00FF'); expect(ev('BASE(255,16)')).toBe('FF'); expect(ev('BIN2HEX("1110")')).toBe('E'); });
});
