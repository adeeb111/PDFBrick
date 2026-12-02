// Sheets formulas against what Excel gives: the 0.7.1 production-grade test findings for the formula engine,
// references, and .xlsx read and write.
import { describe, it, expect } from 'vitest';
import { Calc, show, literal, Err, formatText, toFileFormula, fromFileFormula, typedFmt } from '../src/office/formula';
import { shiftRefs, shiftFormula, moveRefs, renameSheet, sheetNameProblem, decimalCommas, newSheet, key, writeXlsx, readXlsx, type Sheet } from '../src/office/sheet-io';

function calcOf(cells: Record<string, string>, more: Record<string, Record<string, string>> = {}) {
  const all: Record<string, Record<string, string>> = { Sheet1: cells, ...more };
  const at = (a: string) => { const m = /^([A-Z]+)(\d+)$/.exec(a)!; let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return `${Number(m[2]) - 1},${c - 1}`; };
  const map: Record<string, Map<string, string>> = {};
  for (const [s, cs] of Object.entries(all)) map[s] = new Map(Object.entries(cs).map(([a, v]) => [at(a), v]));
  return new Calc({ raw: (s, r, c) => map[s]?.get(`${r},${c}`) ?? '', sheets: () => Object.keys(all), extent: () => ({ rows: 50, cols: 10 }) });
}
const val = (f: string, cells: Record<string, string> = {}, more: Record<string, Record<string, string>> = {}) => {
  const v = calcOf({ ...cells, Z50: f }, more).value('Sheet1', 49, 25);
  return v instanceof Err ? v.code : v;
};

describe('Sheets formulas match Excel (PT 0.7.1)', () => {
  const text = { A1: '12 apples', A2: '5', A3: 'Room 101', A4: '2024-01-31 (paid)', A5: '7%off' };
  it('PT-133: text inside ranges is left out of SUM, PRODUCT, SUMPRODUCT', () => {
    expect(val('=SUM(A1:A5)', text)).toBe(5);
    expect(val('=PRODUCT(A1:A5)', text)).toBe(5);
    expect(val('=SUMPRODUCT(A1:A5,A1:A5)', text)).toBe(25);
    expect(val('=AVERAGE(A1:A5)', text)).toBe(5);
    expect(val('=SUM(A1)', text)).toBe(0);
    expect(val('=SUM("5",TRUE)')).toBe(6);
    expect(val('=SUM("abc")')).toBe('#VALUE!');
  });
  const data = { A1: '1', A2: '2', A3: '3', B1: 'a', B2: 'b', B3: 'c', C1: '10', C2: '20', C3: '30', D1: '#DIV/0!', D2: 'x', E1: '=1/0' };
  it('PT-134: ISERROR, ISERR, ISNA, IFNA, ERROR.TYPE see errors', () => {
    expect(val('=ISERROR(1/0)')).toBe(true);
    expect(val('=ISERR(1/0)')).toBe(true);
    expect(val('=ISERROR(E1)', data)).toBe(true);
    expect(val('=ISNA(NA())')).toBe(true);
    expect(val('=ISERR(NA())')).toBe(false);
    expect(val('=IFNA(NA(),"na")')).toBe('na');
    expect(val('=IFNA(VLOOKUP(9,A1:C3,2,FALSE),"na")', data)).toBe('na');
    expect(val('=ERROR.TYPE(E1)', data)).toBe(2);
  });
  it('PT-135: an error elsewhere in a looked-up range does not matter; COUNT skips errors', () => {
    expect(val('=VLOOKUP("b",B1:D3,3,FALSE)', data)).toBe('x');
    expect(val('=MATCH("c",B1:D1,0)', data)).toBe('#N/A');
    expect(val('=INDEX(A1:D3,1,1)', data)).toBe(1);
    expect(val('=INDEX(A1:D3,1,4)', data)).toBe('#DIV/0!');
    expect(val('=COUNT(E1,1)', data)).toBe(1);
    expect(val('=SUM(D1:D2)', data)).toBe('#DIV/0!');
  });
  it('PT-136: ^ works left to right', () => { expect(val('=2^3^2')).toBe(64); expect(val('=-2^2')).toBe(4); });
  it('PT-137: a running balance thousands of rows long', () => {
    for (const n of [3000, 20000]) {
      const cells = new Map<string, string>();
      for (let r = 0; r < n; r++) { cells.set(`${r},0`, '1'); cells.set(`${r},1`, r === 0 ? '=A1' : `=B${r}+A${r + 1}`); }
      const calc = new Calc({ raw: (_s, r, c) => cells.get(`${r},${c}`) ?? '', sheets: () => ['S'] });
      expect(calc.value('S', n - 1, 1)).toBe(n);
    }
    // a loop as long is still found
    const loop = new Map<string, string>();
    for (let r = 0; r < 1000; r++) loop.set(`${r},0`, `=A${r === 999 ? 1 : r + 2}`);
    expect(show(new Calc({ raw: (_s, r, c) => loop.get(`${r},${c}`) ?? '', sheets: () => ['S'] }).value('S', 0, 0))).toBe('#CIRC!');
  });
  it('PT-335: running totals over 5,000 rows in well under a few seconds', () => {
    const n = 5000, cells = new Map<string, string>();
    for (let r = 0; r < n; r++) { cells.set(`${r},0`, '1'); cells.set(`${r},1`, `=SUM($A$1:A${r + 1})`); }
    const calc = new Calc({ raw: (_s, r, c) => cells.get(`${r},${c}`) ?? '', sheets: () => ['S'] }), t = performance.now();
    for (let r = 0; r < n; r++) calc.value('S', r, 1);
    expect(calc.value('S', n - 1, 1)).toBe(n);
    expect(performance.now() - t).toBeLessThan(4000);
  });
  it('PT-138, PT-139: dates are whole days whatever the time zone', () => {
    expect(val('=DATEVALUE("2024-01-31")')).toBe(45322);
    expect(val('=DATE(1937,6,1)=DATEVALUE("1937-06-01")')).toBe(true);
    expect(val('=DATE(1937,6,1)')).toBe(13667);
    expect(val('=DATE(1900,3,1)')).toBe(61);
    expect(val('=DAY(DATE(1937,6,1))')).toBe(1);
  });
  it('PT-140: functions with the _xlfn. prefix', () => {
    expect(val('=_xlfn.CONCAT("a","b")')).toBe('ab');
    expect(val('=_xlfn.STDEV.S(1,2,3)')).toBe(1);
    expect(fromFileFormula('_xlfn.IFS(A1>0,"_xlfn.")')).toBe('IFS(A1>0,"_xlfn.")');
  });
  it('PT-141: sheet names with letters outside A-Z need no quotes', () => {
    expect(val('=Données!A1*2', {}, { Données: { A1: '20' } })).toBe(40);
    expect(val('=SUM(Données!A:A)', {}, { Données: { A1: '20', A2: '3' } })).toBe(23);
  });
  it('PT-157: TEXT with date, padding and time codes', () => {
    expect(val('=TEXT(45351,"yyyy-mm-dd")')).toBe('2024-02-29');
    expect(val('=TEXT(5,"000")')).toBe('005');
    expect(val('=TEXT(0.5,"h:mm")')).toBe('12:00');
    expect(val('=TEXT(1234.567,"#,##0.00")')).toBe('1,234.57');
    expect(val('=TEXT(0.256,"0.0%")')).toBe('25.6%');
    expect(val('=TEXT(1234.5,"$#,##0")')).toBe('$1,235');
    expect(formatText(45351.75, 'd mmm yyyy h:mm AM/PM')).toBe('29 Feb 2024 6:00 PM');
    expect(formatText(12345, '0.00E+00')).toBe('1.23E+04');
  });
  it('PT-158: SUBSTITUTE replaces only the given occurrence', () => { expect(val('=SUBSTITUTE("aaa","a","b",2)')).toBe('aba'); expect(val('=SUBSTITUTE("aaa","a","b")')).toBe('bbb'); });
  it('PT-159: numbers become text with 15 significant digits', () => { expect(val('=0.1+0.2&""')).toBe('0.3'); expect(val('=1/3&""')).toBe('0.333333333333333'); });
  it('PT-160: hex and blank text are not numbers', () => {
    expect(val('=F1+1', { F1: '0x10' })).toBe('#VALUE!');
    expect(val('=F2+1', { F2: ' ' })).toBe('#VALUE!');
    expect(val('=" 5"+1')).toBe(6);
    expect(val('="2024-01-31"+1')).toBe(45323);
  });
  it('PT-163: typed percentages, money, accounting negatives, times and dates', () => {
    expect(literal('$1,234.50')).toBe(1234.5);
    expect(literal('(100)')).toBe(-100);
    expect(literal('14:30')).toBeCloseTo(14.5 / 24, 12);
    expect(literal('2024-01-31 14:30')).toBeCloseTo(45322 + 14.5 / 24, 9);
    expect(typedFmt('12.5%')).toBe('percent');
    expect(typedFmt('14:30')).toBe('time');
    expect(typedFmt('$5')).toBe('currency');
    expect(literal('Room 101')).toBe('Room 101');
  });
  it('PT-164, PT-165, PT-166, PT-156: what cells show', () => {
    expect(show(123456789012345678)).toBe('1.23457E+17');
    expect(show(1.5e20)).toBe('1.5E+20');
    expect(val('=A99')).toBe(0);
    expect(val('=MONTH(60)')).toBe(2);
    expect(val('=DAY(60)')).toBe(29);
    expect(show(60, 'date')).toBe('1900-02-29');
    expect(show(59, 'date')).toBe('1900-02-28');
    expect(show(0.5, 'time')).toBe('12:00');
    expect(show(45322.75, 'date')).toBe('2024-01-31 18:00');
  });
  it('PT-460, PT-461: array constants, the intersection space, XLOOKUP', () => {
    expect(val('=SUM({1,2,3})')).toBe(6);
    expect(val('=SUM({1;2;3})')).toBe(6);
    expect(val('=SUM(C1:C3 C2:C3)', data)).toBe(50);
    expect(val('=SUM(A1:A2 C1:C2)', data)).toBe('#NULL!');
    expect(val('=XLOOKUP("b",B1:B3,C1:C3)', data)).toBe(20);
    expect(val('=XLOOKUP("z",B1:B3,C1:C3,"none")', data)).toBe('none');
    expect(val('=XLOOKUP(2.5,A1:A3,C1:C3,,-1)', data)).toBe(20);
    expect(val('=XLOOKUP("z",B1:B3,C1:C3)', data)).toBe('#N/A');
  });
});

describe('references move as in Excel (PT-144, PT-145)', () => {
  const t = (f: string, o: { row: boolean; at: number; d: 1 | -1 }, home = 'Sheet1') => shiftRefs(f, { target: 'Sheet1', home, ...o });
  it('whole columns and rows, and ranges through several sheets', () => {
    expect(t('=SUM(B:B)', { row: false, at: 0, d: 1 })).toBe('=SUM(C:C)');
    expect(t('=SUM(A:C)', { row: false, at: 1, d: 1 })).toBe('=SUM(A:D)');
    expect(t('=SUM(2:5)', { row: true, at: 0, d: 1 })).toBe('=SUM(3:6)');
    expect(t('=SUM(B:B)', { row: false, at: 1, d: -1 })).toBe('=SUM(#REF!)');
    expect(t('=SUM(B:B)', { row: true, at: 0, d: 1 })).toBe('=SUM(B:B)');
    expect(t('=SUM(Sheet1:Sheet3!A5)', { row: true, at: 0, d: 1 }, 'Other')).toBe('=SUM(Sheet1:Sheet3!A6)');
    expect(shiftRefs('=SUM(Jan:Mar!A5)', { target: 'Feb', home: 'X', row: true, at: 0, d: 1, sheets: ['Jan', 'Feb', 'Mar'] })).toBe('=SUM(Jan:Mar!A6)');
    expect(t('="A5"&A5&LOG10(A5)', { row: true, at: 0, d: 1 })).toBe('="A5"&A6&LOG10(A6)');
    expect(shiftFormula('=SUM(A:A)', 0, 1)).toBe('=SUM(B:B)');
    expect(shiftFormula('=SUM(1:1)', 1, 0)).toBe('=SUM(2:2)');
  });
  it('cut and paste moves the references to the cells moved', () => {
    const mv = { sheet: 'Sheet1', r1: 0, c1: 1, r2: 0, c2: 1, dr: 2, dc: 0 };
    expect(moveRefs('=B1+1', 'Sheet1', mv)).toBe('=B3+1');
    expect(moveRefs('=$B$1+A1', 'Sheet1', mv)).toBe('=$B$3+A1');
    expect(moveRefs('=Sheet1!B1', 'Other', mv)).toBe('=Sheet1!B3');
    expect(moveRefs('=B1', 'Other', mv)).toBe('=B1');
    expect(moveRefs('=SUM(B1:C1)', 'Sheet1', mv)).toBe('=SUM(B1:C1)');
  });
});

const sheetOf = (name: string, cells: Record<string, string>) => { const s = newSheet(name); for (const [a, v] of Object.entries(cells)) s.cells.set(key(Number(a.slice(1)) - 1, a.charCodeAt(0) - 65), v); return s; };
const bookCalc = (book: Sheet[]) => new Calc({ raw: (s, r, c) => book.find(b => b.name === s)?.cells.get(key(r, c)) ?? '', sheets: () => book.map(b => b.name), names: s => book.find(b => b.name === s)?.names });

describe('sheet names (PT-142, PT-143)', () => {
  it('renaming a sheet changes the formulas that use it', () => {
    const book = [sheetOf('Sheet1', { A1: '42' }), sheetOf('Sheet2', { A1: '=Sheet1!A1*2', A2: '="Sheet1!A1"' })];
    book[1].names = { TOTAL: 'Sheet1!$A$1' };
    renameSheet(book, 0, 'Income Q1');
    expect(book[1].cells.get(key(0, 0))).toBe("='Income Q1'!A1*2");
    expect(book[1].cells.get(key(1, 0))).toBe('="Sheet1!A1"');
    expect(book[1].names.TOTAL).toBe("'Income Q1'!$A$1");
    expect(bookCalc(book).value('Sheet2', 0, 0)).toBe(84);
  });
  it("names are checked by Excel's rules", () => {
    expect(sheetNameProblem('a'.repeat(32), [])).toMatch(/31/);
    expect(sheetNameProblem('Q1: north/south?', [])).toMatch(/cannot/);
    expect(sheetNameProblem("'Q1", [])).toMatch(/apostrophe/);
    expect(sheetNameProblem('DATA', ['data'])).toMatch(/already/);
    expect(sheetNameProblem('Données 2024', ['data'])).toBeUndefined();
  });
  it('saving renames formulas with the names written, and writes the file form of formulas (PT-167)', () => {
    const book = [sheetOf('2024/25', { A1: '7' }), sheetOf('data', { A1: '13' }), sheetOf('Data', { A1: '17' }), sheetOf('Summary', { A1: "='2024/25'!A1", A2: '=Data!A1', A3: '=SUM(1;2)', A4: '=CONCAT("a";"b")', A5: '=SUM({1,2;3,4})' })];
    const back = readXlsx(writeXlsx(book, 't'));
    const calc = bookCalc(back);
    expect(back.map(s => s.name)).toEqual(['2024 25', 'data', 'Data (2)', 'Summary']);
    expect(calc.value('Summary', 0, 0)).toBe(7);
    expect(calc.value('Summary', 1, 0)).toBe(17);
    expect(back[3].cells.get(key(2, 0))).toBe('=SUM(1,2)');
    expect(calc.value('Summary', 4, 0)).toBe(10);
    expect(toFileFormula('CONCAT("a;b";1)&IFNA(x,1)&SORT(A1:A3)')).toBe('_xlfn.CONCAT("a;b",1)&_xlfn.IFNA(x,1)&_xlfn._xlws.SORT(A1:A3)');
  });
});

describe('CSV with decimal commas (PT-155)', () => {
  it('reads 1,25 and 1.234,56 as numbers', () => {
    expect(decimalCommas([['Kiste', '1.234,56', '1,25', '3', '1.5', 'a,b']])).toEqual([['Kiste', '1234.56', '1.25', '3', '1.5', 'a,b']]);
  });
});
