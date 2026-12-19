// @vitest-environment happy-dom
// Version 1.2 findings, Excel: XL-01 to XL-07 (the calculator's, XL-08 to XL-22, are in excel-answers.test.ts).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { newSheet, readXlsx, shiftRefs, writeXlsx, type Sheet } from '../src/office/sheet-io';
import { bookCalc } from '../src/office/book-calc';
import { mergeXlsx } from '../src/office/package';
import { brokenPart } from '../src/office/check-package';
import { sortRows } from '../src/office/sheet-data';

const file = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/v121/xl-${n}.xlsx`));
const saveBack = (bytes: Uint8Array, edit: (s: Sheet, value: (r: number, c: number) => unknown) => void) => {
  const book = readXlsx(bytes); book.forEach((s, i) => { s.from = i; });
  const calc = bookCalc(() => book), s = book[0];
  edit(s, (r, c) => calc.value(s.name, r, c)); calc.reset();
  return mergeXlsx(bytes, writeXlsx(book, 'Test', (sh, r, c) => calc.value(sh.name, r, c)), book);
};
const part = (b: Uint8Array, re: RegExp) => { const z = unzipSync(b), n = Object.keys(z).find(x => re.test(x))!; return strFromU8(z[n]); };
const sheetXml = (b: Uint8Array) => part(b, /worksheets\/sheet1\.xml$/);
const cell = (xml: string, ref: string) => new RegExp(`<c\\b[^>]*\\br="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`).exec(xml)?.[0] ?? '';

describe('saving back', () => {
  it('XL-01: an empty or space-padded answer is written once', () => {
    for (const n of ['empty', 'spaces']) {
      const out = saveBack(file(n), s => s.cells.set('0,7', 'Test note'));
      expect(cell(sheetXml(out), 'B1').match(/<v\b/g) ?? []).toHaveLength(1);
      expect(brokenPart(out, 'xlsx', file(n))).toBeNull();
    }
  });
  it('XL-01, XL-02: a workbook Excel refuses is not written over the original', () => {
    expect(brokenPart(file('empty-bad'), 'xlsx', file('empty'))).toMatch(/sheet1\.xml: B1/);
    expect(brokenPart(file('year-bad'), 'xlsx', file('empty'))).toMatch(/sheet1\.xml: B1/);
  });
  it('XL-02: an answer that is no number is written as an error', () => {
    const s = newSheet('A'); s.cells.set('0,0', '=1'); s.cells.set('1,0', '=2');
    const xml = sheetXml(writeXlsx([s], 'x', (_s, r) => (r ? Infinity : NaN)));
    expect(xml).not.toMatch(/NaN|Infinity/);
    expect(cell(xml, 'A1')).toMatch(/t="e".*#NUM!/);
  });
  it('XL-03: notes and links follow their rows when they are sorted, and come back when they are sorted back', () => {
    /* where each item's note, its box and its link are */
    const at = (b: Uint8Array) => {
      const rows: Record<string, (string | undefined)[]> = {}, put = (n: string, v?: string) => (rows[n] ??= []).push(v);
      for (const m of part(b, /comments[^/]*\.xml$/).matchAll(/<comment\b[^>]*\bref="([^"]*)"[\s\S]*?<t>Note(\d)/g)) put(m[2], m[1]);
      for (const m of sheetXml(b).matchAll(/<hyperlink\b[^>]*\bref="([^"]*)"[^>]*item(\d)/g)) put(m[2], m[1]);
      return rows;
    };
    const was = { 3: ['B2', 'B2'], 2: ['B3', 'B3'], 1: ['B4', 'B4'] }, box = { r1: 0, c1: 0, r2: 3, c2: 2 };
    expect(at(file('ledger'))).toEqual(was);
    const out = saveBack(file('ledger'), (s, v) => { sortRows(s, box, 0, false, v, true); });
    expect(at(out)).toEqual({ 1: ['B2', 'B2'], 2: ['B3', 'B3'], 3: ['B4', 'B4'] });
    expect([...part(out, /vmlDrawing[^/]*\.vml$/).matchAll(/<x:Row>\s*(\d)/g)].map(m => m[1]).sort()).toEqual(['1', '2', '3']);
    const back = saveBack(out, (s, v) => { sortRows(s, box, 0, true, v, true); });
    expect(at(back)).toEqual(was);
  });
  it('XL-05: an error the edit made replaces the old answer', () => {
    const out = saveBack(file('formulaError'), s => s.cells.set('1,0', '0'));
    expect(cell(sheetXml(out), 'B2')).toMatch(/t="e"[\s\S]*<v>#DIV\/0!<\/v>/);
  });
});
describe('rows put in and taken out', () => {
  const at = (f: string, d: 1 | -1) => shiftRefs(f, { target: 'A', home: 'A', row: true, at: 2, d });
  it('XL-06: a range written last cell first keeps its cells', () => {
    expect(at('=SUM(A5:A1)', 1)).toBe('=SUM(A6:A1)');
    expect(at('=SUM(A5:A1)', -1)).toBe('=SUM(A4:A1)');
    expect(at('=SUM(A3:A1)', -1)).toBe('=SUM(A2:A1)');
  });
  it('XL-07: a range to the last row still ends there; a single cell pushed off the sheet is gone', () => {
    expect(at('=SUM(A2:A1048576)', 1)).toBe('=SUM(A2:A1048576)');
    expect(at('=A1048576', 1)).toBe('=#REF!');
  });
});
