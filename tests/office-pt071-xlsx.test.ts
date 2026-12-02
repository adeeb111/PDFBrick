// 0.7.1 PT fixes in Excel files: number formats kept, hidden rows and columns, _xHHHH_ escapes, formulas on tables
// and other workbooks, Excel's cell length limit.
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { readXlsx, writeXlsx, readNotes, writeNotes, newSheet, key, bookToJson, bookFromJson } from '../src/office/sheet-io';
import { officeLosses } from '../src/office/losses';
import { pack, XMLH, rels, rel } from './office-make';

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const book = (sheet: string, o: { shared?: string[]; numFmts?: string; xfs?: string; extra?: Record<string, string> } = {}) => pack({
  '[Content_Types].xml': `${XMLH}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
  '_rels/.rels': rels(rel('rId1', 'officeDocument', 'xl/workbook.xml')),
  'xl/workbook.xml': `${XMLH}<workbook ${NS}><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': rels(rel('rId1', 'worksheet', 'worksheets/sheet1.xml') + rel('rId2', 'styles', 'styles.xml') + rel('rId3', 'sharedStrings', 'sharedStrings.xml')),
  'xl/styles.xml': `${XMLH}<styleSheet ${NS}>${o.numFmts ?? ''}<fonts count="1"><font/></fonts><fills count="1"><fill/></fills><cellXfs>${o.xfs ?? '<xf numFmtId="0"/>'}</cellXfs></styleSheet>`,
  'xl/sharedStrings.xml': `${XMLH}<sst ${NS}>${(o.shared ?? []).map(t => `<si><t xml:space="preserve">${t}</t></si>`).join('')}</sst>`,
  'xl/worksheets/sheet1.xml': `${XMLH}<worksheet ${NS}>${sheet}</worksheet>`,
  ...(o.extra ?? {}),
});
const saved = (bytes: Uint8Array) => { const z = unzipSync(writeXlsx(readXlsx(bytes), 'T')); return { sheet: strFromU8(z['xl/worksheets/sheet1.xml']), styles: strFromU8(z['xl/styles.xml']) }; };

describe('Excel files', () => {
  it('PT-203 number formats are written back as they came', () => {
    const b = book('<sheetData><row r="1"><c r="A1" s="1"><v>1234567</v></c><c r="B1" s="2"><v>1.23456</v></c><c r="C1" s="3"><v>1234.5</v></c></row></sheetData>',
      { numFmts: '<numFmts count="2"><numFmt numFmtId="164" formatCode="0.000"/><numFmt numFmtId="165" formatCode="&quot;$&quot;#,##0.00"/></numFmts>', xfs: '<xf numFmtId="0"/><xf numFmtId="3"/><xf numFmtId="164"/><xf numFmtId="165"/>' });
    const s = readXlsx(b)[0];
    expect(s.styles.get(key(0, 2))?.fmt).toBe('currency');
    const out = saved(b);
    expect(out.styles).toContain('formatCode="0.000"');
    expect(out.styles).toContain('formatCode="&quot;$&quot;#,##0.00"');
    expect(out.styles).toMatch(/<xf numFmtId="3" /);
  });
  it('PT-204 hidden rows and columns stay hidden when saved, and the opening note says so', () => {
    const b = book('<cols><col min="3" max="3" width="0" hidden="1" customWidth="1"/></cols><sheetData><row r="1"><c r="A1"><v>1</v></c></row><row r="3" hidden="1"><c r="A3"><v>200</v></c></row></sheetData>');
    const s = readXlsx(b)[0];
    expect(s.hiddenRows).toEqual([2]); expect(s.hiddenCols).toEqual([2]);
    expect(readNotes.join(' ')).toMatch(/1 row and 1 column hidden in Excel show here/);
    const out = saved(b).sheet;
    expect(out).toMatch(/<row r="3" hidden="1">/);
    expect(out).toMatch(/<col min="3" max="3" [^>]*hidden="1"\/>/);
    expect(bookFromJson(bookToJson([s]))[0].hiddenRows).toEqual([2]);
  });
  it('PT-205 _xHHHH_ escapes are read as the characters', () => {
    const s = readXlsx(book('<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row></sheetData>', { shared: ['Line one_x000D_\nLine two', 'Tab_x0009_here'] }))[0];
    expect(s.cells.get(key(0, 0))).toBe('Line one\r\nLine two');
    expect(s.cells.get(key(0, 1))).toBe('Tab\there');
  });
  it('PT-206 formulas on Excel tables or other workbooks show their saved value; the parts are named as lost', () => {
    const b = book('<sheetData><row r="5"><c r="B5"><f>SUM(Table1[Value])</f><v>600</v></c><c r="D5"><f>[1]Rates!$B$2*2</f><v>3.5</v></c><c r="E5"><f>SUM(B5,D5)</f><v>603.5</v></c></row></sheetData>',
      { extra: { 'xl/tables/table1.xml': '<table/>', 'xl/externalLinks/externalLink1.xml': '<externalLink/>' } });
    const s = readXlsx(b)[0];
    expect(s.cells.get(key(4, 1))).toBe('600');
    expect(s.cells.get(key(4, 3))).toBe('3.5');
    expect(s.cells.get(key(4, 4))).toBe('=SUM(B5,D5)');
    expect(readNotes.join(' ')).toMatch(/2 formulas use an Excel table or another workbook/);
    expect(officeLosses('book.xlsx', b)).toEqual(expect.arrayContaining(['tables', 'links to other workbooks']));
  });
  it('PT-211 a cell over 32,767 characters is cut to Excel\'s limit, with a note', () => {
    const s = newSheet('S'); s.cells.set(key(0, 0), 'x'.repeat(40_000));
    const x = strFromU8(unzipSync(writeXlsx([s], 'T'))['xl/worksheets/sheet1.xml']);
    expect(/<t xml:space="preserve">(x+)<\/t>/.exec(x)![1].length).toBe(32_767);
    expect(writeNotes.join(' ')).toMatch(/1 cell longer than Excel's limit of 32,767 characters was cut/);
  });
});
