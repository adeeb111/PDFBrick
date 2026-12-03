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

describe('4b charts made in Sheets go into the Excel file', () => {
  const parts = (b: Uint8Array) => safeUnzip(b);
  const s = (p: Record<string, Uint8Array>, n: string) => strFromU8(p[n]);
  const bar = { id: 'a', type: 'bar' as const, title: 'Budget', range: { r: 0, c: 0, r2: 3, c2: 2 }, x: 300, y: 20, w: 420, h: 260 };
  it('written: a drawing, its chart with the cells it is drawn from and their values, and content types', () => {
    const book = readXlsx(load('budget.xlsx'));
    book[0].charts = [bar, { ...bar, id: 'b', type: 'pie', title: '', range: { r: 0, c: 0, r2: 3, c2: 1 } }];
    const p = parts(writeXlsx(book, 'x'));
    expect(s(p, 'xl/worksheets/sheet1.xml')).toMatch(/<\/mergeCells>?.*<drawing [^>]*r:id="rIdDr"\/><\/worksheet>|<drawing [^>]*r:id="rIdDr"\/><\/worksheet>/);
    const c = s(p, 'xl/charts/chart1_1.xml');
    expect(c).toContain('<c:barChart>');
    expect(c).toContain(`<c:f>${book[0].name}!$A$2:$A$4</c:f>`);
    expect(c).toContain('<c:numCache>');
    expect(c).toContain('<a:t>Budget</a:t>');
    expect(s(p, 'xl/charts/chart1_2.xml')).toContain('<c:dPt>');
    expect(s(p, '[Content_Types].xml')).toContain('/xl/charts/chart1_2.xml');
    expect(s(p, '[Content_Types].xml')).toContain('/xl/drawings/drawing1.xml');
  });
  it('a sheet name that needs quotes is quoted in the chart', () => {
    const book = readXlsx(load('budget.xlsx'));
    book[0].name = "Q1 Bob's"; book[0].charts = [bar];
    expect(s(parts(writeXlsx(book, 'x')), 'xl/charts/chart1_1.xml')).toContain("<c:f>'Q1 Bob''s'!$B$1</c:f>");
  });
  it('laid into an original with no drawing: the sheet gets one in the schema\'s place, nothing else changes', () => {
    const o = load('budget.xlsx'), book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    book[0].charts = [bar];
    const m = mergeXlsx(o, writeXlsx(book, 'x'), book), p = parts(m), x = sheet1(m);
    const tag = /<drawing [^>]*r:id="([^"]+)"\/>/.exec(x);
    expect(tag).toBeTruthy();
    const after = x.search(/<(legacyDrawing|tableParts|extLst)\b/);
    if (after >= 0) expect(x.indexOf('<drawing')).toBeLessThan(after);
    const rel = /<Relationship [^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/.exec(s(p, 'xl/worksheets/_rels/sheet1.xml.rels').split('<Relationship ').find(r => r.includes(tag![1]))!.replace(/^/, '<Relationship '))!;
    const dr = `xl/drawings/${rel[2].split('/').pop()}`;
    expect(s(p, dr)).toContain('<xdr:absoluteAnchor>');
    const chart = Object.keys(p).find(n => /^xl\/charts\/chart[^/]*\.xml$/.test(n))!;
    expect(s(p, chart)).toContain('<c:barChart>');
    expect(s(p, '[Content_Types].xml')).toContain(`/${chart}`);
    // no change at all: the original file exactly
    book[0].charts = [];
    expect(mergeXlsx(o, writeXlsx(book, 'x'), book)).toBe(o);
  });
  it('laid into a sheet that has Excel\'s own chart: that chart stays, the new one is added with ids not used', () => {
    const o = load('table-chart.xlsx'), book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    const before = parts(o), oldCharts = Object.keys(before).filter(n => /^xl\/charts\/chart[^/]*\.xml$/.test(n));
    const sheetWith = Object.keys(before).find(n => /worksheets\/_rels\//.test(n) && /drawing/.test(s(before, n)))!;
    const idx = Number(/sheet(\d+)\.xml\.rels/.exec(sheetWith)![1]) - 1;
    book[idx].charts = [{ ...bar, type: 'line' }];
    const p = parts(mergeXlsx(o, writeXlsx(book, 'x'), book));
    for (const n of oldCharts) expect(s(p, n)).toBe(s(before, n));
    const newCharts = Object.keys(p).filter(n => /^xl\/charts\/chart[^/]*\.xml$/.test(n) && !oldCharts.includes(n));
    expect(newCharts.length).toBe(1);
    expect(s(p, newCharts[0])).toContain('<c:lineChart>');
    const dr = Object.keys(p).find(n => /^xl\/drawings\/[^/]*\.xml$/.test(n))!, d = s(p, dr);
    const ids = [...d.matchAll(/cNvPr\b[^>]*\sid="(\d+)"/g)].map(m => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(d).toContain('absoluteAnchor');
    const drRels = s(p, dr.replace('drawings/', 'drawings/_rels/') + '.rels');
    expect(drRels).toContain(newCharts[0].split('/').pop());
  });
});
