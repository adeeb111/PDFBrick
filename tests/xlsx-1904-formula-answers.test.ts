import { it, expect } from 'vitest';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { readXlsx, writeXlsx, key } from '../src/office/sheet-io';
import { mergeXlsx } from '../src/office/package';
import { bookCalc } from '../src/office/book-calc';

/* R5A-05: a workbook in the 1904 date system; after any edit the saved answers of date formulas stay on their day */
const STYLES = '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>';
function mac(rows: string) {
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr date1904="1"/><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029"/></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
    'xl/styles.xml': strToU8(STYLES),
    'xl/worksheets/sheet1.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`),
  });
}
function editSave(orig: Uint8Array, edit: (b: ReturnType<typeof readXlsx>) => void) {
  const b = readXlsx(orig); b.forEach((s, i) => { s.from = i; });
  const calc = bookCalc(() => b);
  edit(b);
  return mergeXlsx(orig, writeXlsx(b, 'x', (s, r, c) => calc.value(s.name, r, c)), b);
}
const cell = (b: Uint8Array, ref: string) => new RegExp(`<c r="${ref}"(?:\\s[^>]*)?(?:/>|>[\\s\\S]*?</c>)`).exec(strFromU8(safeUnzip(b)['xl/worksheets/sheet1.xml']))?.[0] ?? '';
const v = (b: Uint8Array, ref: string) => /<v>([^<]*)<\/v>/.exec(cell(b, ref))?.[1];

/* A1 = 40000 (2013-07-06 in 1904 serials); B1 = A1+30; C1 an input; D1 = C1*2; E1 = DATE(2020,1,1); F1 = YEAR(A1);
   G1 a count of days (not a date) */
const ROWS = '<row r="1"><c r="A1" s="1"><v>40000</v></c><c r="B1" s="1"><f>A1+30</f><v>40030</v></c><c r="C1"><v>5</v></c><c r="D1"><f>C1*2</f><v>10</v></c><c r="E1" s="1"><f>DATE(2020,1,1)</f><v>42369</v></c><c r="F1"><f>YEAR(A1)</f><v>2013</v></c><c r="G1"><f>A1-DATE(2013,1,1)</f><v>187</v></c><c r="H1" s="1"><f>C1+A1</f><v>40005</v></c></row>';

it('an unrelated edit keeps the dates formulas give in a 1904 workbook', () => {
  const saved = editSave(mac(ROWS), b => b[0].cells.set(key(0, 2), '6'));
  expect(v(saved, 'D1')).toBe('12');
  expect(v(saved, 'A1')).toBe('40000');
  expect(v(saved, 'B1')).toBe('40030');
  expect(v(saved, 'E1')).toBe('42369');
  expect(v(saved, 'F1')).toBe('2013');
  expect(v(saved, 'G1')).toBe('187');
  /* a date that depends on the edit: a day later, in 1904 serials */
  expect(v(saved, 'H1')).toBe('40006');
});

it('editing the date itself moves the dates formulas give by the same days', () => {
  const o = mac(ROWS), b0 = readXlsx(o);
  const saved = editSave(o, b => b[0].cells.set(key(0, 0), String(Number(b0[0].cells.get(key(0, 0))) + 1)));
  expect(v(saved, 'A1')).toBe('40001');
  expect(v(saved, 'B1')).toBe('40031');
  expect(v(saved, 'G1')).toBe('188');
  /* and PDFBrick reads it back on the same days */
  const back = readXlsx(saved)[0], calc = bookCalc(() => [back]);
  expect(calc.value('S', 0, 1)).toBe(40031 + 1462);
});

it('a formula typed into a 1904 workbook saves its date in 1904 serials', () => {
  const saved = editSave(mac(ROWS), b => { b[0].cells.set(key(1, 0), '=A1+1'); b[0].styles.set(key(1, 0), { fmt: 'date' }); b[0].cells.set(key(1, 1), '=A1+1'); });
  expect(cell(saved, 'A2')).toContain('<f>');
  expect(v(saved, 'A2')).toBe('40001');
  /* not formatted as a date: written as PDFBrick shows it */
  expect(v(saved, 'B2')).toBe(String(40001 + 1462));
});
