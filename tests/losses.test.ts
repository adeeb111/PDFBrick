import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { UNCHECKED, officeLosses, keptOnSave } from '../src/office/losses';

const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));

describe('Office content PDFBrick does not keep', () => {
  /* 1.1: tracked changes and comments are read, shown and written back, so they are no longer reported */
  it('finds charts in Word files', () => {
    const f = zip({ 'word/document.xml': '<w:body><w:ins w:id="1"><w:r><w:t>new</w:t></w:r></w:ins></w:body>', 'word/comments.xml': '<x/>', 'word/charts/chart1.xml': '<c/>' });
    expect(officeLosses('a.docx', f)).toEqual(['charts']);
  });
  it('says nothing for a plain file', () => {
    expect(officeLosses('a.docx', zip({ 'word/document.xml': '<w:body><w:p/></w:body>' }))).toEqual([]);
  });
  it('finds pivot tables and macros in Excel files', () => {
    expect(officeLosses('b.xlsm', zip({ 'xl/worksheets/sheet1.xml': '<sheetData/>', 'xl/pivotTables/pivotTable1.xml': '<p/>', 'xl/vbaProject.bin': 'x' }))).toEqual(['macros', 'pivot tables']);
  });
  it('looks for what Excel has only in a file whose name ends in .xlsx or .xlsm', () => {
    const f = zip({ 'xl/worksheets/sheet1.xml': '<sheetData/>', 'xl/externalLinks/externalLink1.xml': '<x/>' });
    expect(officeLosses('b.xlsm', f)).toEqual(['links to other workbooks']);
    expect(officeLosses('B.XLSX', f)).toEqual(['links to other workbooks']);
    expect(officeLosses('b.xlsx.pptx', f)).toEqual([]);
    expect(officeLosses('b.xlsm.docx', f)).toEqual([]);
    /* an .xlsm is saved as a new file, never into itself: what it has is lost there */
    expect(keptOnSave('b.xlsm', ['links to other workbooks']).lost).toEqual(['links to other workbooks']);
  });
  // a file that cannot be looked into is never reported as "nothing will be lost"
  it('says a damaged file could not be checked, without throwing', () => { expect(officeLosses('c.pptx', new Uint8Array([1, 2, 3]))).toEqual([UNCHECKED]); });
});
