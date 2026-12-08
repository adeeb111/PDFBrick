// @vitest-environment happy-dom
// Everything that reads a workbook works it out as Sheets does: Excel's tables, answers that spill, formats, all rows.
import { describe, expect, it } from 'vitest';
import { bookCalc, filled, gridsOf } from '../src/office/book-calc';
import { newSheet, key, writeXlsx, type Sheet } from '../src/office/sheet-io';
import { sheetRows } from '../src/bricks/builders';
import { readRows } from '../src/tools/automate/factory';
import { findIsbns, readCsl, readRis } from '../src/research/formats';
import { namesFrom } from '../src/research/meta';
import { normDoi } from '../src/research/ref';

const sheet = (rows: string[][]): Sheet => { const s = newSheet('Data'); rows.forEach((r, i) => r.forEach((v, c) => v && s.cells.set(key(i, c), v))); return s; };
const orders = () => { const s = sheet([['Item', 'Qty', 'Share'], ['a', '2', '0.25'], ['b', '3', '=SUM(Orders[Qty])/10']]); s.tables = [{ name: 'Orders', ref: 'A1:B3' }]; s.styles.set(key(1, 2), { fmt: 'percent' }); s.styles.set(key(2, 2), { fmt: 'percent' }); return s; };

describe('a workbook read outside Sheets', () => {
  it('formulas that name an Excel table are worked out, and formats shown', async () => {
    expect(gridsOf([orders()])[0].rows[2][2]).toBe('50%');
    const xlsx = writeXlsx([orders()], 't');
    expect((await sheetRows('t.xlsx', xlsx))[0].rows.map(r => r[2])).toEqual(['Share', '25.00%', '50.00%']);
    expect((await readRows({ name: 't.xlsx', bytes: xlsx })).rows.map(r => r[2])).toEqual(['25.00%', '50.00%']);
  });
  it('a spilled answer is read whole', () => {
    expect(gridsOf([sheet([['3', '=SORT(A1:A3)'], ['1'], ['2']])])[0].rows.map(r => r[1])).toEqual(['1', '2', '3']);
  });
  it('rows past 5,000 and columns past 60 are read; a sheet past the limit says so', () => {
    const s = newSheet('Big'); for (let r = 0; r < 6000; r++) s.cells.set(key(r, 0), String(r)); s.cells.set(key(0, 70), 'far');
    const [g] = gridsOf([s]);
    expect([g.rows.length, g.rows[5999][0], g.rows[0][70], g.all]).toEqual([6000, '5999', 'far', undefined]);
    expect(gridsOf([s], { rows: 10, cols: 200 })[0].all).toEqual({ rows: 6000, cols: 71 });
  });
  it('cells that only have a format are not rows', () => {
    const s = sheet([['a']]); s.styles.set(key(1_000_000, 3), { b: true });
    expect(filled(bookCalc(() => [s]), s)).toEqual({ rows: 1, cols: 1 });
  });
});

describe('references', () => {
  it('an ISBN with a year after it, names joined with &, a DOI that ends with its own bracket', () => {
    expect(findIsbns('ISBN 0-306-40615-2 2018, ISBN-13: 9780306406157 2020')).toEqual(['0306406152', '9780306406157']);
    expect(namesFrom('Ann Smith & Bo Lee')).toBe('Smith, Ann; Lee, Bo');
    expect([normDoi('doi:10.1016/0022(69)'), normDoi('10.1000/xyz).')]).toEqual(['10.1016/0022(69)', '10.1000/xyz']);
  });
  it('RIS: a line that goes on belongs to the line before it', () => {
    const [r] = readRis('TY  - JOUR\nAU  - Doe, Jane\nTI  - A title\nAU  - Roe,\n Rick\nER  - \n');
    expect([r.author, r.title]).toEqual(['Doe, Jane; Roe, Rick', 'A title']);
  });
  it('20,000 references are read in seconds', () => {
    const list = JSON.stringify(Array.from({ length: 20_000 }, (_, i) => ({ type: 'book', title: `T${i}`, author: [{ family: `N${i}x` }] }))), at = performance.now();
    expect(readCsl(list)).toHaveLength(20_000);
    expect(performance.now() - at).toBeLessThan(15_000);
  }, 30_000);
});
