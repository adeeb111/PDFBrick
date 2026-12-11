// H3-6: the .xlsx loss list names only what Sheets cannot write itself. Merged cells, tables, data validation, the
// usual highlight rules and simple pivot tables are written by writeXlsx, so a workbook saved fresh (an .xlsm) keeps
// them; icon sets, Excel's newer rules, pivot tables with report filters, cell links and links to other workbooks do not.
import { describe, it, expect } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { newSheet, key, writeXlsx, readXlsx } from '../src/office/sheet-io';
import { officeLosses } from '../src/office/losses';

function book(): Uint8Array {
  const s = newSheet('S');
  [['Name', 'Price'], ['Pen', '3'], ['Ink', '5'], ['Pen', '2']].forEach((row, r) => row.forEach((v, c) => s.cells.set(key(r, c), v)));
  s.merges = ['D1:E1'];
  s.cf = [{ ref: 'B2:B4', type: 'cellIs', op: 'greaterThan', f: ['2'], look: { b: true } }];
  s.valid = [{ ref: 'B2:B4', type: 'whole', op: 'between', f: ['0', '9'] }];
  s.tables = [{ name: 'Prices', ref: 'A1:B4' }];
  s.pivots = [{ name: 'P1', ref: 'G1', source: { sheet: 'S', ref: 'A1:B4' }, rows: ['Name'], cols: [], values: [{ field: 'Price', fn: 'sum', name: 'Sum of Price' }] }];
  return writeXlsx([s], 'S');
}
const edit = (b: Uint8Array, part: RegExp, f: (x: string) => string) => {
  const z = unzipSync(b);
  for (const n of Object.keys(z)) if (part.test(n)) z[n] = strToU8(f(strFromU8(z[n])));
  return zipSync(z);
};

describe('what an Excel workbook saved here loses', () => {
  it('writes merged cells, tables, validation, highlight rules and a simple pivot table itself', () => {
    const b = book(), z = unzipSync(b);
    expect(Object.keys(z).some(n => /^xl\/pivotTables\/[^/]+\.xml$/.test(n))).toBe(true);
    expect(readXlsx(b)[0].pivots?.length).toBe(1);
    expect(officeLosses('b.xlsm', b)).toEqual([]);
    expect(officeLosses('b.xlsx', b)).toEqual([]);
  });
  it('still names what it cannot write', () => {
    const icons = edit(book(), /^xl\/worksheets\/sheet1\.xml$/, x => x.replace('</conditionalFormatting>', '<cfRule type="iconSet" priority="9"><iconSet><cfvo type="percent" val="0"/><cfvo type="percent" val="50"/></iconSet></cfRule></conditionalFormatting>'));
    expect(officeLosses('b.xlsm', icons)).toEqual(['conditional formatting']);
    const filtered = edit(book(), /^xl\/pivotTables\/[^/]+\.xml$/, x => x.replace('<dataFields', '<pageFields count="1"><pageField fld="0"/></pageFields><dataFields'));
    expect(officeLosses('b.xlsm', filtered)).toEqual(['pivot tables']);
    const links = edit(book(), /^xl\/worksheets\/sheet1\.xml$/, x => x.replace('</worksheet>', '<hyperlinks><hyperlink ref="A2" display="x"/></hyperlinks></worksheet>'));
    expect(officeLosses('b.xlsm', links)).toEqual(['cell links']);
    const named = edit(book(), /^xl\/worksheets\/sheet1\.xml$/, x => x.replace('</sheetData>', '<row r="9"><c r="A9"><f>SUM(Prices[Price])</f><v>10</v></c></row></sheetData>'));
    expect(officeLosses('b.xlsm', named)).toEqual(['tables']);
  });
});
