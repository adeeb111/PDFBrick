// Hours counted past a day ([h]:mm, a timesheet's total), and functions whose answers were wrong or missing: each
// expected value is Excel's documented example or LibreOffice's answer.
import { describe, expect, it } from 'vitest';
import { strToU8, strFromU8, unzipSync, zipSync } from 'fflate';
import { bookCalc, gridsOf, shownText } from '../src/office/book-calc';
import { key, newSheet, readXlsx, writeXlsx } from '../src/office/sheet-io';

/** A workbook whose A1 is this number in this format. */
function cellIn(code: string, v: number) {
  const s = newSheet('S'); s.cells.set(key(0, 0), String(v)); s.styles.set(key(0, 0), { xl: { code } });
  const z = unzipSync(writeXlsx([s], 't'));
  expect(strFromU8(z['xl/styles.xml'])).toContain('formatCode');
  return readXlsx(zipSync({ ...z, 'x.txt': strToU8('') }));
}
const shown = (code: string, v: number) => { const b = cellIn(code, v); return shownText(bookCalc(() => b), b[0], 0, 0); };

describe('hours counted on', () => {
  it('shows a total over 24 hours as hours, not as a date or a time of day', () => {
    expect(shown('[h]:mm', 26.5 / 24)).toBe('26:30');
    expect(shown('[h]:mm', 8.5 / 24)).toBe('8:30');
    expect(shown('[hh]:mm', 8.5 / 24)).toBe('08:30');
    expect(shown('[h]:mm:ss', 40 / 24)).toBe('40:00:00');
    expect(shown('[mm]:ss', 90 / 1440)).toBe('90:00');
    expect(shown('h:mm', 26.5 / 24)).toBe('2:30');
    expect(shown('d/m/yyyy h:mm', 45322.75)).toBe('2024-01-31 18:00');
  });
  it('gives the same text to mail merge, charts and Database', () => {
    expect(gridsOf(cellIn('[h]:mm', 26.5 / 24))[0].rows[0][0]).toBe('26:30');
  });
  it('does not take a unit written after a backslash for a time', () => {
    expect(shown('0.0\\h', 7.25)).toBe('7.3h');
    expect(shown('0\\d', 3)).toBe('3d');
  });
});

describe('functions as Excel answers them', () => {
  const s = newSheet('S'); ['TRUE', 'FALSE', 'text', '4', '', '2'].forEach((v, i) => { if (v) s.cells.set(key(i, 0), v); });
  const calc = bookCalc(() => [s]);
  const val = (f: string) => { s.cells.set(key(0, 5), f); calc.reset(); return calc.value('S', 0, 5); };
  it.each([
    ['=GROWTH({1,2,4},{1,2,3},4)', 8],
    ['=LOGEST({1,2,4},{1,2,3})', 2],
    ['=ACCRINT(DATE(2008,3,1),DATE(2008,8,31),DATE(2008,5,1),0.1,1000,2,0)', 16.666667],
    ['=TBILLPRICE(DATE(2008,3,31),DATE(2008,6,1),0.09)', 98.45],
    ['=TBILLYIELD(DATE(2008,3,31),DATE(2008,6,1),98.45)', 0.091417],
    ['=TBILLEQ(DATE(2008,3,31),DATE(2008,6,1),0.0914)', 0.094151],
    ['=VARA(A1:A6)', 2.8], ['=VARPA(A1:A6)', 2.24], ['=CONVERT(68,"F","C")', 20], ['=CONVERT(1,"in","cm")', 2.54],
  ] as [string, number][])('%s', (f, want) => expect((val(f) as number) / want).toBeCloseTo(1, 4));
  it('writes hexadecimal in capitals', () => { expect(val('=DEC2HEX(255)')).toBe('FF'); expect(val('=BASE(255,16,4)')).toBe('00FF'); });
});
