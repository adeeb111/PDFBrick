// Formulas give what Excel gives (checked against Excel's documented behaviour): blanks and text left out of
// statistics, older function names, 15-digit equality, rounding, text from numbers, dates and times, errors.
import { describe, expect, test } from 'vitest';
import { Calc, Err, parseRef, type Val } from '../src/office/formula';

function book(cells: Record<string, string>) {
  const at = new Map<string, string>();
  for (const [k, v] of Object.entries(cells)) { const p = parseRef(k)!; at.set(`${p.r},${p.c}`, v); }
  const calc = new Calc({ raw: (_s, r, c) => at.get(`${r},${c}`) ?? '', sheets: () => ['S'], formulas: () => [...at].filter(([, v]) => v.startsWith('=')).map(([k, v]) => { const [r, c] = k.split(',').map(Number); return [r, c, v] as [number, number, string]; }) });
  return (f: string): Val => { at.set('99,0', f); calc.reset(); const x = calc.value('S', 99, 0); return x instanceof Err ? x.code : x; };
}
const DATA = { A1: '1', A2: '2', A3: '4', A4: '7', A5: '8', A6: '9', A7: '10', A8: '12', K1: '1', K3: '5', K5: '4', L1: '2', L3: '10', L5: '8', F1: 'TRUE', F2: "'5", F3: '2' };
const ev = book(DATA);
const close = (x: Val, y: number) => expect(Number(x)).toBeCloseTo(y, 9);

describe('statistics leave out blanks, text and truth values in ranges', () => {
  test.each([
    ['=MEDIAN(A1:A9)', 7.5], ['=MEDIAN(K1:K5)', 4], ['=SMALL(K1:K5,1)', 1], ['=LARGE(K1:K5,1)', 5],
    ['=GEOMEAN(K1:K5)', Math.cbrt(20)], ['=HARMEAN(K1:K5)', 3 / (1 + 1 / 5 + 1 / 4)], ['=MAXA(F1:F3)', 2], ['=RANK.EQ(5,K1:K5)', 1],
    ['=CORREL(K1:K5,L1:L5)', 1], ['=STDEV(A1:A8)', 4.0], ['=COUNT("1",2)', 2], ['=COUNT(TRUE,1)', 2], ['=COUNT(A1:A9)', 8],
  ])('%s', (f, want) => { const x = ev(f); if (typeof want === 'number' && !Number.isInteger(want)) close(x, want); else if (f === '=STDEV(A1:A8)') close(x, Math.sqrt(((1 - 6.625) ** 2 + (2 - 6.625) ** 2 + (4 - 6.625) ** 2 + (7 - 6.625) ** 2 + (8 - 6.625) ** 2 + (9 - 6.625) ** 2 + (10 - 6.625) ** 2 + (12 - 6.625) ** 2) / 7)); else expect(x).toBe(want); });
  test.each([
    ['=MODE.SNGL(K1:K5)', '#N/A'], ['=RANK.EQ(6,K1:K5)', '#N/A'], ['=LARGE(K1:K5,9)', '#NUM!'], ['=STDEV.S(5)', '#DIV/0!'],
  ])('%s is %s', (f, want) => expect(ev(f)).toBe(want));
  test('old names work: VAR, MODE, RANK, PERCENTILE, QUARTILE, PERCENTRANK, NORM.S.DIST', () => {
    for (const f of ['=VAR(A1:A8)', '=MODE(A1,A1,A2)', '=RANK(4,A1:A8)', '=PERCENTILE(A1:A8,0.5)', '=QUARTILE(A1:A8,1)', '=PERCENTRANK(A1:A8,4)', '=NORM.S.DIST(0,TRUE)', '=NORM.S.INV(0.5)'])
      expect(typeof ev(f), f).toBe('number');
    expect(ev('=MODE(A1,A1,A2)')).toBe(1); expect(ev('=RANK(4,A1:A8)')).toBe(6); close(ev('=NORM.S.DIST(0,TRUE)'), 0.5);
  });
  test('FREQUENCY, LINEST and TREND give their blocks', () => {
    expect(ev('=INDEX(FREQUENCY(A1:A8,{5,10}),1)')).toBe(3);
    close(ev('=INDEX(LINEST(L1:L5,K1:K5),1,1)'), 2);
    close(ev('=INDEX(TREND(L1:L5,K1:K5,{6}),1)'), 12);
  });
});

describe('numbers', () => {
  test.each([
    ['=0.1+0.2=0.3', true], ['=1-0.9=0.1', true], ['=MATCH(0.1+0.2,{0.1,0.3},0)', 2], ['=COUNTIF(A1:A3,0.1+0.2+0.7)', 1],
    ['=MOD(-3,-2)', -1], ['=MOD(3,-2)', -1], ['=MOD(-3,2)', 1], ['=ISO.CEILING(-4.1,-2)', -4], ['=SUMPRODUCT(A1:A2,A1:A3)', '#VALUE!'],
    ['=ROUND(0.0000001234,9)', 1.23e-7], ['=ROUND(1E+20,2)', 1e20], ['=ROUND(2.5,0)', 3], ['=ROUND(-2.5,0)', -3], ['=ROUND(1.005,2)', 1.01], ['=ROUNDUP(3.2,0)', 4], ['=ROUNDDOWN(-3.9,0)', -3],
    ['=0^0', '#NUM!'], ['=0^-1', '#DIV/0!'], ['=POWER(0,-1)', '#DIV/0!'], ['=LOG(10,1)', '#DIV/0!'], ['=FACT(-1)', '#NUM!'], ['=FACT(5)', 120],
  ])('%s', (f, want) => expect(ev(f)).toBe(want));
});

describe('text', () => {
  test.each([
    ['=LEN(1/3)', 17], ['=LEN(0.1+0.2)', 3], ['=CONCAT(0.1+0.2)', '0.3'], ['=LEN(1E+20)', 5], ['=TEXTJOIN(",",TRUE,TRUE,1)', 'TRUE,1'], ['=1E15&""', '1E+15'],
    ['=VALUE("abc")', '#VALUE!'], ['=VALUE("TRUE")', '#VALUE!'], ['=VALUE("(100)")', -100], ['=VALUE("12:00")', 0.5], ['=TIMEVALUE("2:24 AM")', 0.1],
    ['=FIXED(1.005,2)', '1.01'], ['=FIXED(1234.567,1)', '1,234.6'], ['=FIXED(1234.567,-2,TRUE)', '1200'], ['=DOLLAR(-1234.567,-2)', '($1,200)'], ['=DOLLAR(1234.5)', '$1,234.50'],
    ['=LEFT("abc",-1)', '#VALUE!'], ['=RIGHT("abc",-1)', '#VALUE!'], ['=FIND("a","abc",0)', '#VALUE!'], ['=REPT("ab",2.9)', 'abab'], ['=SEARCH("?c","abc")', 2], ['=SEARCH("b*","aBc")', 2],
    ['=TEXT(TRUE,"0")', 'TRUE'], ['=PROPER("o\'neil 2nd")', "O'Neil 2Nd"], ['=MID("abcdef",2,3)', 'bcd'],
  ])('%s', (f, want) => { const x = ev(f); if (typeof want === 'number' && !Number.isInteger(want)) close(x, want); else expect(x).toBe(want); });
});

describe('dates and times', () => {
  test.each([
    ['=WEEKNUM(DATE(2023,1,1),2)', 1], ['=WEEKNUM(DATE(2023,1,8),2)', 2], ['=WEEKNUM(DATE(2023,1,8),1)', 2], ['=WEEKNUM(DATE(2024,3,15),11)', 11], ['=WEEKNUM(DATE(2024,3,15))', 11],
    ['=NETWORKDAYS(DATE(2024,1,31),DATE(2024,1,1))', -23], ['=NETWORKDAYS(DATE(2024,1,1),DATE(2024,1,31))', 23],
    ['=DATEDIF(DATE(2020,1,15),DATE(2024,1,14),"MD")', 30], ['=DATEDIF(DATE(2020,1,15),DATE(2024,1,14),"YD")', 365], ['=DATEDIF(DATE(2020,1,15),DATE(2024,1,14),"Y")', 3], ['=DATEDIF(DATE(2020,1,15),DATE(2024,1,14),"M")', 47], ['=DATEDIF(DATE(2020,1,15),DATE(2024,1,14),"YM")', 11],
    ['=DATEDIF(DATE(2024,1,2),DATE(2024,1,1),"D")', '#NUM!'], ['=DATEDIF(1,2,"Q")', '#NUM!'],
    ['=TIME(25,0,0)', 1 / 24], ['=TIME(1,-30,0)', 0.5 / 24],
    ['=DATE(1900,2,29)', 60], ['=DATE(1900,1,61)', 61], ['=DATE(1900,3,1)', 61], ['=DATE(2024,14,1)', 45689], ['=DATE(2024,1,1)', 45292], ['=DATE(10000,1,1)', '#NUM!'], ['=WEEKDAY(1)', 1], ['=WEEKDAY(DATE(2024,3,15))', 6], ['=WEEKDAY(DATE(2024,3,15),2)', 5], ['=WEEKDAY(DATE(2024,3,15),3)', 4], ['=WEEKDAY(45000,4)', '#NUM!'],
    /* (from the last day of February, the 31st stays the 31st: Excel 2010 gives 1 + 31/360 for the first of these) */
    ['=YEARFRAC(DATE(1995,2,28),DATE(1996,3,31),0)', 391 / 360], ['=YEARFRAC(DATE(2024,2,29),DATE(2024,3,31),0)', 31 / 360],
  ])('%s', (f, want) => { const x = ev(f); if (typeof want === 'number' && !Number.isInteger(want)) close(x, want); else expect(x).toBe(want); });
});

describe('money', () => {
  test.each([
    ['=IPMT(0.1,4,3,8000)', '#NUM!'], ['=PPMT(0.1,0,3,8000)', '#NUM!'],
  ])('%s', (f, want) => expect(ev(f)).toBe(want));
  test('IPMT within the term, and NPV over a range with text left out', () => {
    close(ev('=IPMT(0.1,1,3,8000)'), -800);
    const b = book({ A1: '100', A2: 'note', A3: '100' });
    close(b('=NPV(0.1,A1:A3)'), 100 / 1.1 + 100 / 1.21);
  });
});
