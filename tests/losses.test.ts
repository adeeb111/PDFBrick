import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { UNCHECKED, officeLosses } from '../src/office/losses';

const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));

describe('Office content PDFBrick does not keep', () => {
  /* 1.1: tracked changes are read, shown and written back, so they are no longer reported */
  it('finds comments and charts in Word files', () => {
    const f = zip({ 'word/document.xml': '<w:body><w:ins w:id="1"><w:r><w:t>new</w:t></w:r></w:ins></w:body>', 'word/comments.xml': '<x/>', 'word/charts/chart1.xml': '<c/>' });
    expect(officeLosses('a.docx', f)).toEqual(['charts', 'comments']);
  });
  it('says nothing for a plain file', () => {
    expect(officeLosses('a.docx', zip({ 'word/document.xml': '<w:body><w:p/></w:body>' }))).toEqual([]);
  });
  it('finds pivot tables and macros in Excel files', () => {
    expect(officeLosses('b.xlsm', zip({ 'xl/worksheets/sheet1.xml': '<sheetData/>', 'xl/pivotTables/pivotTable1.xml': '<p/>', 'xl/vbaProject.bin': 'x' }))).toEqual(['macros', 'pivot tables']);
  });
  // a file that cannot be looked into is never reported as "nothing will be lost"
  it('says a damaged file could not be checked, without throwing', () => { expect(officeLosses('c.pptx', new Uint8Array([1, 2, 3]))).toEqual([UNCHECKED]); });
});
