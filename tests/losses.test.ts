import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { officeLosses } from '../src/office/losses';

const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));

describe('Office content PDFBrick does not keep', () => {
  it('finds comments, tracked changes and charts in Word files', () => {
    const f = zip({ 'word/document.xml': '<w:body><w:ins w:id="1"><w:r><w:t>new</w:t></w:r></w:ins></w:body>', 'word/comments.xml': '<x/>', 'word/charts/chart1.xml': '<c/>' });
    expect(officeLosses('a.docx', f)).toEqual(['charts', 'comments', 'tracked changes']);
  });
  it('says nothing for a plain file', () => {
    expect(officeLosses('a.docx', zip({ 'word/document.xml': '<w:body><w:p/></w:body>' }))).toEqual([]);
  });
  it('finds pivot tables and macros in Excel files', () => {
    expect(officeLosses('b.xlsm', zip({ 'xl/worksheets/sheet1.xml': '<sheetData/>', 'xl/pivotTables/pivotTable1.xml': '<p/>', 'xl/vbaProject.bin': 'x' }))).toEqual(['macros', 'pivot tables']);
  });
  it('does not throw on a damaged file', () => { expect(officeLosses('c.pptx', new Uint8Array([1, 2, 3]))).toEqual([]); });
});
