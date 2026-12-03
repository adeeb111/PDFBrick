// @vitest-environment happy-dom
/* 1.1 Part 4: Excel features in Sheets, read from the file, edited, and written back (and laid into the original). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergeXlsx } from '../src/office/package';
import { readXlsx, writeXlsx } from '../src/office/sheet-io';

const load = (f: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus', f)));
const sheet1 = (b: Uint8Array) => strFromU8(safeUnzip(b)['xl/worksheets/sheet1.xml']);

describe('4a merged cells', () => {
  it('read, written, and a merge made or taken out in Sheets laid into the original', () => {
    const o = load('merged-form.xlsx'), book = readXlsx(o);
    expect(book[0].merges).toEqual(['A1:D1', 'B3:D3']);
    expect(sheet1(writeXlsx(book, 'x'))).toContain('<mergeCells count="2"><mergeCell ref="A1:D1"/><mergeCell ref="B3:D3"/></mergeCells>');
    book[0].merges = ['A1:D1', 'A5:B6'];
    const x = sheet1(mergeXlsx(o, writeXlsx(book, 'x'), book));
    expect(x).toContain('<mergeCell ref="A5:B6"/>');
    expect(x).not.toContain('B3:D3');
    expect(readXlsx(mergeXlsx(o, writeXlsx(book, 'x'), book))[0].merges).toEqual(['A1:D1', 'A5:B6']);
  });
  it('a workbook with no merges gets its first one in the schema\'s place', () => {
    const o = load('budget.xlsx'), book = readXlsx(o);
    book[0].merges = ['A1:B1'];
    const x = sheet1(mergeXlsx(o, writeXlsx(book, 'x'), book));
    expect(x.indexOf('<mergeCells')).toBeGreaterThan(x.indexOf('</sheetData>'));
    const after = x.search(/<(conditionalFormatting|dataValidations|hyperlinks|pageMargins|pageSetup|drawing|tableParts)\b/);
    if (after >= 0) expect(x.indexOf('<mergeCells')).toBeLessThan(after);
  });
});
