// Sheets: what the 1.1 hunt found (cut and paste between sheets, formats, pivots, errors saved, rules on empty cells).
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { moveRefs, newSheet, writeXlsx, key } from '../src/office/sheet-io';
import { Calc, formatText, Err, show } from '../src/office/formula';
import { pivotGrid, fitsExcel, readPivot, type Pivot } from '../src/office/sheet-pivot';
import { changeText } from '../src/office/sheet-clean';
import { cfLooks } from '../src/office/sheet-cf';
import { parseXml } from '../src/formats/xmlite';

const calcOf = (cells: Record<string, string>) => { const s = newSheet('Sheet1'); for (const [k, v] of Object.entries(cells)) { const m = /^([A-Z])(\d+)$/.exec(k)!; s.cells.set(key(Number(m[2]) - 1, m[1].charCodeAt(0) - 65), v); } return { s, c: new Calc({ raw: (_s, r, c) => s.cells.get(key(r, c)) ?? '', sheets: () => ['Sheet1'] }) }; };
const val = (f: string, cells: Record<string, string> = {}) => { const { c } = calcOf({ ...cells, Z1: f }); const v = c.value('Sheet1', 0, 25); return v instanceof Err ? v.code : v; };

describe('cells cut on one sheet and pasted on another', () => {
  const mv = { sheet: 'Sheet1', r1: 0, c1: 1, r2: 0, c2: 1, dr: 4, dc: 2, to: 'My data' };
  it('the moved formula still reads its old sheet', () => {
    expect(moveRefs('=A1+$C$2+Other!D1', 'Sheet1', { ...mv, self: true })).toBe('=Sheet1!A1+Sheet1!$C$2+Other!D1');
    expect(moveRefs('=SUM(A:A)+B1', 'Sheet1', { ...mv, self: true })).toBe('=SUM(Sheet1!A:A)+D5');
  });
  it('formulas that read the moved cell follow it', () => {
    expect(moveRefs('=B1+A1', 'Sheet1', mv)).toBe("='My data'!D5+A1");
    expect(moveRefs('=Sheet1!B1', 'Other', mv)).toBe("='My data'!D5"); expect(moveRefs('=B1', 'Other', mv)).toBe('=B1');
  });
});

describe('formulas', () => {
  it('IFS and SWITCH work out only the answer picked', () => {
    expect(val('=IFS(FALSE,1/0,TRUE,2)')).toBe(2); expect(val('=IFS(FALSE,1)')).toBe('#N/A'); expect(val('=IFS(1/0,1,TRUE,2)')).toBe('#DIV/0!');
    expect(val('=SWITCH(1,1,"a",2,1/0)')).toBe('a'); expect(val('=SWITCH("B","a",1,"b",2)')).toBe(2); expect(val('=SWITCH(9,1,"a","other")')).toBe('other'); expect(val('=SWITCH(9,1,"a")')).toBe('#N/A');
  });
  it('XLOOKUP gives an error in its mode back, UNIQUE compares 15 digits', () => {
    expect(val('=XLOOKUP(1,A1:A2,B1:B2,,1/0)', { A1: '1', A2: '2', B1: '5', B2: '6' })).toBe('#DIV/0!');
    expect(val('=ROWS(UNIQUE(A1:A2))', { A1: '=0.1+0.2', A2: '0.3' })).toBe(1);
  });
  it('number formats: conditions, ? places and parts of a second', () => {
    expect(formatText(50, '[>100]0.00;[Red]0.0;0')).toBe('50'); expect(formatText(150, '[>100]0.00;[Red]0.0;0')).toBe('150.00'); expect(formatText(-5, '[>100]0.00;[Red]0.0;0')).toBe('5.0');
    expect(formatText(5, '[<10]"low";"high"')).toBe('low'); expect(formatText(50, '[<10]"low";"high"')).toBe('high');
    expect(formatText(5, '??0.00')).toBe('  5.00'); expect(formatText(5.1, '0.??')).toBe('5.1 '); expect(formatText(1234.5, '#,##0.00')).toBe('1,234.50');
    expect(formatText(0.5 + 0.5 / 86400, 'h:mm:ss.000')).toBe('12:00:00.500'); expect(formatText(0.5, 'h:mm:ss')).toBe('12:00:00');
    expect(show(-3)).toBe('-3'); expect(formatText(-3, '0.0;(0.0)')).toBe('(3.0)');
  });
});

describe('pivot tables', () => {
  const labels = { total: 'Total', blank: '(blank)' }, p: Pivot = { name: 'P', ref: 'A1', rows: ['k'], cols: [], values: [{ field: 'v', fn: 'count', name: 'n' }] };
  it('1 and "1" are two items, and an error is counted', () => {
    const g = pivotGrid(p, [['k', 'v'], [1, 5], ['1', new Err('#DIV/0!')], [1, 6]], labels) as unknown[][];
    expect(g.slice(1)).toEqual([[1, 2], ['1', 1], ['Total', 3]]);
  });
  it('one with a page filter is known as Excel\'s alone, and layouts Excel\'s file cannot hold are told', () => {
    const def = (x: string) => parseXml(`<pivotTableDefinition name="P"><location ref="A3:B5"/><rowFields><field x="0"/></rowFields>${x}<dataFields><dataField fld="1" name="Sum"/></dataFields></pivotTableDefinition>`);
    const cache = parseXml('<pivotCacheDefinition><cacheFields><cacheField name="k"/><cacheField name="v"/></cacheFields></pivotCacheDefinition>');
    expect(readPivot(def(''), cache, 'a', 'b')!.odd).toBeUndefined(); expect(readPivot(def('<pageFields><pageField fld="1"/></pageFields>'), cache, 'a', 'b')!.odd).toBe(true);
    expect(fitsExcel(p)).toBe(true); expect(fitsExcel({ ...p, rows: ['k', 'v'] })).toBe(false);
  });
});

describe('cells', () => {
  it('an error is saved as Excel saves it', () => {
    const { s, c } = calcOf({ A1: '=1/0', B1: '=2+3' });
    const xml = strFromU8(unzipSync(writeXlsx([s], 'x', (q, r, k) => c.value(q.name, r, k)))['xl/worksheets/sheet1.xml']);
    expect(xml).toMatch(/<c r="A1"[^>]* t="e"><f>1\/0<\/f><v>#DIV\/0!<\/v>/); expect(xml).toMatch(/<f>2\+3<\/f><v>5<\/v>/);
  });
  it('a change of case reaches text marked with an apostrophe', () => {
    const { s } = calcOf({ A1: "'abc def" }); expect(changeText(s, { r1: 0, c1: 0, r2: 0, c2: 0 }, 'proper')).toBe(1); expect(s.cells.get('0,0')).toBe("'Abc Def");
  });
  it('a rule for blanks colours empty cells', () => {
    const got = cfLooks([{ ref: 'A1:A3', type: 'containsBlanks', look: { fill: '#FF0000' } } as never], ['0,0'], r => (r === 0 ? 5 : null), () => null);
    expect([...got.keys()].sort()).toEqual(['1,0', '2,0']);
  });
});
