// @vitest-environment happy-dom
/* 1.1 Part 4: Excel features in Sheets, read from the file, edited, and written back (and laid into the original). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergeXlsx } from '../src/office/package';
import { readXlsx, writeXlsx } from '../src/office/sheet-io';

const load = (f: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus', f)));
const sheet1 = (b: Uint8Array) => strFromU8(safeUnzip(b)['xl/worksheets/sheet1.xml']);
/** A package with some of its parts changed. */
const edit = (b: Uint8Array, ch: Record<string, (s: string) => string>) => { const z = { ...safeUnzip(b) }; for (const [k, f] of Object.entries(ch)) z[k] = strToU8(f(z[k] ? strFromU8(z[k]) : '')); return zipSync(z); };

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

describe('4c sort and filter', () => {
  const vals = (s: ReturnType<typeof readXlsx>[number]) => (r: number, c: number) => { const v = s.cells.get(`${r},${c}`); return v === undefined ? null : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v; };
  it('reads the AutoFilter, its filtered column and the rows it hides', () => {
    const s = readXlsx(load('filtered.xlsx'))[0];
    expect(s.filter).toEqual({ ref: 'A1:D6', cols: [{ c: 0, vals: ['East'] }] });
    expect(s.hiddenRows).toEqual([2, 4, 5]);
  });
  it('the region around a cell, and whether it has a header', async () => {
    const { currentRegion, hasHeader } = await import('../src/office/sheet-data');
    const s = readXlsx(load('filtered.xlsx'))[0];
    const b = currentRegion(s, 3, 1);
    expect(b).toEqual({ r1: 0, c1: 0, r2: 5, c2: 4 });
    expect(hasHeader(s, { r1: 0, c1: 0, r2: 5, c2: 2 }, vals(s))).toBe(true);
    expect(hasHeader(s, { r1: 1, c1: 0, r2: 5, c2: 2 }, vals(s))).toBe(false);
  });
  it('sorts rows by a column: numbers, words, blanks last; formulas follow their row', async () => {
    const { sortRows } = await import('../src/office/sheet-data');
    const s = readXlsx(load('filtered.xlsx'))[0]; delete s.hiddenRows;
    expect(sortRows(s, { r1: 0, c1: 0, r2: 5, c2: 3 }, 2, true, vals(s), true)).toBe('');
    expect([1, 2, 3, 4, 5].map(r => s.cells.get(`${r},1`))).toEqual(['Cy', 'Ed', 'Ann', 'Bob', 'Di']);
    expect(s.cells.get('1,3')).toBe('=C2*2');
    expect(s.cells.get('0,1')).toBe('Rep');
    // the total beside the block is not moved
    expect(s.cells.get('1,4')).toBe('=SUM(C2:C6)');
  });
  it('hidden rows stay where they are; merged cells stop a sort', async () => {
    const { sortRows } = await import('../src/office/sheet-data');
    const s = readXlsx(load('filtered.xlsx'))[0];
    sortRows(s, { r1: 0, c1: 0, r2: 5, c2: 3 }, 2, false, vals(s), true);
    expect([1, 2, 3, 4, 5].map(r => s.cells.get(`${r},1`))).toEqual(['Ann', 'Bob', 'Cy', 'Di', 'Ed']);
    s.merges = ['A2:B2'];
    expect(sortRows(s, { r1: 0, c1: 0, r2: 5, c2: 3 }, 2, false, vals(s), true)).toBe('merged');
  });
  it('a filter hides the rows whose value is not chosen, and grows with rows typed under it', async () => {
    const { applyFilter } = await import('../src/office/sheet-data');
    const s = readXlsx(load('filtered.xlsx'))[0], text = (r: number, c: number) => s.cells.get(`${r},${c}`) ?? '';
    s.filter = { ref: 'A1:D6', cols: [{ c: 0, vals: ['West'] }] };
    s.cells.set('6,0', 'West'); s.cells.set('6,1', 'Fay');
    expect(applyFilter(s, text)).toBe(3);
    expect(s.filter.ref).toBe('A1:D7');
    expect(s.hiddenRows).toEqual([1, 3, 4]);
    s.filter.cols = [];
    applyFilter(s, text);
    expect(s.hiddenRows).toBeUndefined();
  });
  it('written and laid into the original: the filter, its name once, hidden rows', () => {
    const o = load('filtered.xlsx'), book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    expect(sheet1(writeXlsx(book, 'x'))).toContain('<autoFilter ref="A1:D6"><filterColumn colId="0"><filters><filter val="East"/></filters></filterColumn></autoFilter>');
    book[0].filter = { ref: 'A1:D6', cols: [{ c: 0, vals: ['West', ''] }] }; book[0].hiddenRows = [1, 3, 4];
    const m = mergeXlsx(o, writeXlsx(book, 'x'), book), x = sheet1(m);
    expect(x).toContain('<filterColumn colId="0"><filters blank="1"><filter val="West"/></filters></filterColumn>');
    expect((x.match(/<autoFilter\b/g) ?? []).length).toBe(1);
    expect(x.indexOf('<autoFilter')).toBeGreaterThan(x.indexOf('</sheetData>'));
    const wb = strFromU8(safeUnzip(m)['xl/workbook.xml']);
    expect((wb.match(/_xlnm\._FilterDatabase/g) ?? []).length).toBe(1);
    expect(readXlsx(m)[0].hiddenRows).toEqual([1, 3, 4]);
    // taken off: gone from the file
    delete book[0].filter; delete book[0].hiddenRows;
    expect(sheet1(mergeXlsx(o, writeXlsx(book, 'x'), book))).not.toContain('<autoFilter');
    // put on a sheet that had none: in the schema's place
    const o2 = load('budget.xlsx'), b2 = readXlsx(o2); b2.forEach((b, i) => { b.from = i; });
    b2[0].filter = { ref: 'A1:E5' };
    const x2 = sheet1(mergeXlsx(o2, writeXlsx(b2, 'x'), b2));
    expect(x2).toContain('<autoFilter ref="A1:E5"/>');
    const after = x2.search(/<(mergeCells|conditionalFormatting|dataValidations|pageMargins|pageSetup|drawing|tableParts)\b/);
    if (after >= 0) expect(x2.indexOf('<autoFilter')).toBeLessThan(after);
  });
});

describe('4d conditional formatting', () => {
  it('reads the rules Sheets draws, with their looks; other kinds are left for the file', () => {
    const s = readXlsx(load('cond-format.xlsx'))[0];
    expect(s.cf!.map(r => r.type)).toEqual(['cellIs', 'colorScale', 'dataBar', 'expression', 'containsText']);
    expect(s.cf![0]).toMatchObject({ ref: 'B2:B6', op: 'lessThan', f: ['50'], look: { fill: '#FFC7CE', color: '#9C0006' } });
    expect(s.cf![3]).toMatchObject({ f: ['$B2>80'], look: { b: true } });
  });
  it('works the rules out: a value below, a scale, a bar, a formula, words', async () => {
    const { cfLooks } = await import('../src/office/sheet-cf');
    const { shiftFormula } = await import('../src/office/sheet-io');
    const s = readXlsx(load('cond-format.xlsx'))[0];
    const val = (r: number, c: number) => { const v = s.cells.get(`${r},${c}`); return v === undefined ? null : /^-?\d+$/.test(v) ? Number(v) : v; };
    // the formula rule: $B2>80 moved to each row
    const formula = (f: string, r: number, c: number, r0: number, c0: number) => { const g = /^\$B(\d+)>(\d+)$/.exec(shiftFormula(`=${f}`, r - r0, c - c0).slice(1)); return g ? (val(Number(g[1]) - 1, 1) as number) > Number(g[2]) : Number(f); };
    const m = cfLooks(s.cf!, s.cells.keys(), val, formula);
    expect(m.get('2,1')).toMatchObject({ fill: '#FFC7CE', color: '#9C0006' });
    expect(m.get('1,1')!.fill).toBe('#63BE7B');
    expect(m.get('1,3')!.bar).toBe(1);
    expect(m.get('2,3')!.bar).toBeCloseTo(0.1);
    expect(m.get('1,0')).toMatchObject({ b: true });
    expect(m.get('2,0')?.b).toBeUndefined();
    expect(m.get('2,2')).toMatchObject({ fill: '#FFEB9C' });
  });
  it('rules made here are written with their looks, and laid into the original after its own looks; icon sets stay', () => {
    const o = load('cond-format.xlsx'), book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    const fresh = writeXlsx(book, 'x');
    expect(sheet1(fresh)).toContain('<conditionalFormatting sqref="B2:B6"><cfRule type="cellIs" dxfId="0" priority="1" operator="lessThan"><formula>50</formula></cfRule></conditionalFormatting>');
    expect(strFromU8(safeUnzip(fresh)['xl/styles.xml'])).toMatch(/<dxfs count="3">/);
    book[0].cf = [{ ref: 'B2:B6', type: 'cellIs', op: 'greaterThan', f: ['80'], look: { fill: '#C6EFCE', color: '#006100' } }, ...book[0].cf!];
    const m = mergeXlsx(o, writeXlsx(book, 'x'), book), x = sheet1(m), st = strFromU8(safeUnzip(m)['xl/styles.xml']);
    expect(st).toMatch(/<dxfs count="(\d+)">/);
    expect(Number(/<dxfs count="(\d+)">/.exec(st)![1])).toBe(3 + 4);
    const first = /<cfRule type="cellIs" dxfId="(\d+)" priority="1" operator="greaterThan">/.exec(x)!;
    expect(Number(first[1])).toBeGreaterThanOrEqual(3);
    expect(x).toContain('type="iconSet"');
    const prios = [...x.matchAll(/priority="(\d+)"/g)].map(p => Number(p[1]));
    expect(new Set(prios).size).toBe(prios.length);
    expect(readXlsx(m)[0].cf![0]).toMatchObject({ op: 'greaterThan', look: { fill: '#C6EFCE' } });
    // nothing changed: the original exactly
    const same = readXlsx(o); same.forEach((b, i) => { b.from = i; });
    expect(mergeXlsx(o, writeXlsx(same, 'x'), same)).toBe(o);
  });
  it('rules move with inserted rows and are checked when read from a project', async () => {
    const { moveRules, cleanRule } = await import('../src/office/sheet-cf');
    expect(moveRules([{ ref: 'B2:B6 D1', type: 'dataBar', bar: '#638EC6' }], true, 3, 1)[0].ref).toBe('B2:B7 D1');
    expect(moveRules([{ ref: 'B2', type: 'dataBar', bar: '#638EC6' }], true, 1, -1)).toEqual([]);
    expect(cleanRule({ ref: 'A1', type: 'cellIs', look: { fill: 'red;x' } })).toEqual({ ref: 'A1', type: 'cellIs', look: {} });
    expect(cleanRule({ ref: 'A1:Z', type: 'cellIs' })).toBeNull();
  });
});

describe('4e data validation', () => {
  it('reads lists and number ranges, whether Excel checks them, and writes them back', async () => {
    const o = load('conditional-validation.xlsx'), s = readXlsx(o)[0];
    expect(s.valid).toEqual([{ ref: 'C2:C5', type: 'list', f: ['"A,B,C,D"'], blank: true, check: false }, { ref: 'B2:B5', type: 'whole', op: 'between', f: ['0', '100'], check: false }]);
    const x = sheet1(writeXlsx([s], 'x'));
    expect(x).toContain('<dataValidation type="list" allowBlank="1" sqref="C2:C5"><formula1>&quot;A,B,C,D&quot;</formula1></dataValidation>');
    expect(x.indexOf('<dataValidations')).toBeGreaterThan(x.indexOf('<conditionalFormatting'));
  });
  it('checks a typed value: list (any case), whole numbers between, dates, text length, a formula', async () => {
    const { allowed, choices } = await import('../src/office/sheet-valid');
    const num = (f: string) => Number(f), none = () => [];
    expect(allowed({ ref: 'A1', type: 'list', f: ['"Yes,No"'] }, 'yes', num, none)).toBe(true);
    expect(allowed({ ref: 'A1', type: 'list', f: ['"Yes,No"'] }, 'Maybe', num, none)).toBe(false);
    expect(choices({ ref: 'A1', type: 'list', f: ['$D$1:$D$3'] }, () => ['x', null, 'y'])).toEqual(['x', 'y']);
    const w = { ref: 'A1', type: 'whole' as const, op: 'between' as const, f: ['1', '10'] };
    expect(allowed(w, '5', num, none)).toBe(true); expect(allowed(w, '5.5', num, none)).toBe(false); expect(allowed(w, '11', num, none)).toBe(false); expect(allowed(w, 'ten', num, none)).toBe(false);
    expect(allowed({ ...w, blank: true }, '', num, none)).toBe(true);
    expect(allowed({ ref: 'A1', type: 'textLength', op: 'lessThanOrEqual', f: ['3'] }, 'abcd', num, none)).toBe(false);
    expect(allowed({ ref: 'A1', type: 'custom', f: ['A1>0'] }, 'x', () => true, none)).toBe(true);
  });
  it('a rule made here goes into the original; removed rules leave it', () => {
    const o = load('conditional-validation.xlsx'), book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    book[0].valid = [...book[0].valid!, { ref: 'D2:D9', type: 'decimal', op: 'greaterThanOrEqual', f: ['0'], error: 'No negatives' }];
    const x = sheet1(mergeXlsx(o, writeXlsx(book, 'x'), book));
    expect((x.match(/<dataValidations\b/g) ?? []).length).toBe(1);
    expect(x).toContain('<dataValidation type="decimal" operator="greaterThanOrEqual" showErrorMessage="1" error="No negatives" sqref="D2:D9"><formula1>0</formula1></dataValidation>');
    expect(readXlsx(mergeXlsx(o, writeXlsx(book, 'x'), book))[0].valid!.length).toBe(3);
    delete book[0].valid;
    expect(sheet1(mergeXlsx(o, writeXlsx(book, 'x'), book))).not.toContain('<dataValidation');
  });
});

describe('4f tables', () => {
  const calcOf = async (book: ReturnType<typeof readXlsx>) => {
    const { Calc } = await import('../src/office/formula');
    const { structured } = await import('../src/office/sheet-table');
    const raw = (s: string, r: number, c: number) => book.find(b => b.name === s)?.cells.get(`${r},${c}`) ?? '';
    return new Calc({ raw, sheets: () => book.map(b => b.name), plain: (f, sn, r, c) => structured(f, book.flatMap(b => (b.tables ?? []).map(t => ({ sheet: b.name, t }))), { sheet: sn, r, c }, raw) });
  };
  it('reads a table, and works out formulas that name its parts', async () => {
    const book = readXlsx(load('orders-table.xlsx'));
    expect(book[0].tables).toMatchObject([{ name: 'Orders', ref: 'A1:D4', style: 'TableStyleMedium9', cols: ['Item', 'Qty', 'Price', 'Line'] }]);
    const calc = await calcOf(book);
    expect(calc.value('Orders', 1, 3)).toBe(4.5);
    expect(calc.value('Orders', 1, 5)).toBe(4.5 + 8 + 10);
    expect(calc.value('Orders', 1, 6)).toBe(16);
    expect(calc.value('Orders', 1, 7)).toBe('Price');
    expect(calc.value('Report', 0, 0)).toBe(10);
  });
  it('[@Column] inside the table is this row\'s cell, written to the file as [#This Row]', async () => {
    const { structured, toFileStructured } = await import('../src/office/sheet-table');
    const tables = [{ sheet: 'S', t: { name: 'T1', ref: 'B2:D5' } }], cell = (_s: string, r: number, c: number) => (r === 1 ? ['', 'Name', 'Qty', 'Price'][c] : '');
    expect(structured('=[@Qty]*[@[Price]]', tables, { sheet: 'S', r: 3, c: 3 }, cell)).toBe('=$C$4*$D$4');
    expect(structured('=SUM(T1[[#Headers],[Qty]:[Price]])', tables, { sheet: 'X', r: 0, c: 0 }, cell)).toBe("=SUM(S!$C$2:$D$2)");
    expect(structured('=T1[Nope]', tables, { sheet: 'S', r: 0, c: 0 }, cell)).toBe('=#REF!');
    expect(structured('="[@Qty]"&[1]Sheet!A1', tables, { sheet: 'S', r: 3, c: 3 }, cell)).toBe('="[@Qty]"&[1]Sheet!A1');
    expect(toFileStructured('=[@Qty]+T1[@Price]', tables, { sheet: 'S', r: 3, c: 3 })).toBe('=T1[[#This Row],[Qty]]+T1[[#This Row],[Price]]');
  });
  it('a table made here is written with its part, and laid into the original', () => {
    const o = load('budget.xlsx'), book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    book[0].tables = [{ name: 'Budget1', ref: 'A1:E5' }];
    const fresh = safeUnzip(writeXlsx(book, 'x'));
    expect(strFromU8(fresh['xl/tables/table1.xml'])).toContain('<tableColumn id="1" name="Item"/>');
    expect(strFromU8(fresh['xl/worksheets/sheet1.xml'])).toMatch(/<tableParts count="1"><tablePart [^>]*r:id="rIdTb1"\/><\/tableParts><\/worksheet>$/);
    const m = mergeXlsx(o, writeXlsx(book, 'x'), book), z = safeUnzip(m);
    const tp = Object.keys(z).find(n => /^xl\/tables\//.test(n))!;
    expect(strFromU8(z[tp])).toContain('ref="A1:E5"');
    expect(strFromU8(z['[Content_Types].xml'])).toContain(`/${tp}`);
    expect(sheet1(m)).toMatch(/<tableParts count="1"><tablePart [^>]*r:id="[^"]+"\/><\/tableParts>/);
    expect(readXlsx(m)[0].tables![0]).toMatchObject({ name: 'Budget1', ref: 'A1:E5' });
  });
  it('the original\'s table grows, gets a total row, or goes', () => {
    const o = load('orders-table.xlsx'), book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    const t = book[0].tables![0];
    book[0].cells.set('4,0', 'Cap'); book[0].cells.set('5,0', 'Total'); t.ref = 'A1:D6'; t.totals = true;
    let z = safeUnzip(mergeXlsx(o, writeXlsx(book, 'x'), book)), x = strFromU8(z[t.part!]);
    expect(x).toContain('ref="A1:D6"'); expect(x).toMatch(/<autoFilter ref="A1:D5"/); expect(x).toContain('totalsRowCount="1"');
    delete book[0].tables;
    z = safeUnzip(mergeXlsx(o, writeXlsx(book, 'x'), book));
    expect(z[t.part!]).toBeUndefined();
    expect(strFromU8(z['xl/worksheets/sheet1.xml'])).not.toContain('<tablePart');
  });
});

describe('4g pivot tables', () => {
  it('reads a pivot table: its place, fields and source', () => {
    const book = readXlsx(load('pivot.xlsx'));
    expect(book[1].pivots).toEqual([{ name: 'PivotTable1', ref: 'A3:B7', source: { sheet: 'Data', ref: 'A1:C7' }, rows: ['Region'], cols: [], values: [{ field: 'Amount', fn: 'sum', name: 'Sum of Amount' }], part: 'xl/pivotTables/pivotTable1.xml', cache: 'xl/pivotCache/pivotCacheDefinition1.xml' }]);
  });
  it('works it out again from the source; with a column field, and other kinds of value', async () => {
    const { pivotGrid } = await import('../src/office/sheet-pivot');
    const src = [['Region', 'Rep', 'Amount'], ['East', 'Ann', 120], ['West', 'Bob', 80], ['East', 'Cy', 300], ['North', 'Di', 50], ['West', 'Ed', 210], ['East', 'Ann', 30]];
    const L = { total: 'Grand Total', blank: '(blank)' };
    expect(pivotGrid({ name: 'P', ref: 'A3', rows: ['Region'], cols: [], values: [{ field: 'Amount', fn: 'sum', name: 'Sum of Amount' }] }, src, L))
      .toEqual([['Region', 'Sum of Amount'], ['East', 450], ['North', 50], ['West', 290], ['Grand Total', 790]]);
    const g = pivotGrid({ name: 'P', ref: 'A3', rows: ['Region'], cols: ['Rep'], values: [{ field: 'Amount', fn: 'count', name: 'Count' }] }, src, L) as unknown[][];
    expect(g[0]).toEqual(['Region', 'Ann', 'Bob', 'Cy', 'Di', 'Ed', 'Grand Total']);
    expect(g[1]).toEqual(['East', 2, null, 1, null, null, 3]);
    expect(g.at(-1)).toEqual(['Grand Total', 2, 1, 1, 1, 1, 6]);
    expect(pivotGrid({ name: 'P', ref: 'A3', rows: ['Zone'], cols: [], values: [] }, src, L)).toBe('Zone');
  });
  it('refreshed: saved back with its place and a refresh when Excel opens it; untouched otherwise', () => {
    const o = load('pivot.xlsx'), book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    const pv = book[1].pivots![0];
    book[1].cells.set('3,1', '450'); book[1].cells.set('6,1', '790'); pv.refreshed = true; pv.ref = 'A3:B7';
    const z = safeUnzip(mergeXlsx(o, writeXlsx(book, 'x'), book));
    expect(strFromU8(z['xl/pivotCache/pivotCacheDefinition1.xml'])).toContain('<pivotCacheDefinition refreshOnLoad="1"');
    expect(strFromU8(z['xl/pivotCache/pivotCacheRecords1.xml'])).toBe(strFromU8(safeUnzip(o)['xl/pivotCache/pivotCacheRecords1.xml']));
    const same = readXlsx(o); same.forEach((b, i) => { b.from = i; });
    expect(mergeXlsx(o, writeXlsx(same, 'x'), same)).toBe(o);
  });
});

describe('4h print area and page setup', () => {
  it('reads the print area, the rows on every page and the page', () => {
    const s = readXlsx(load('print-setup.xlsx'))[0];
    expect(s.print).toEqual({ area: 'A1:C100', titles: [0, 0], land: true, paper: 'a4', fitW: 1, fitH: 0, grid: true, margins: [0.75, 0.75, 1, 1] });
  });
  it('writes them as Excel does, and lays a change into the original', () => {
    const o = load('print-setup.xlsx'), book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    const fx = sheet1(writeXlsx(book, 'x'));
    expect(fx).toMatch(/<worksheet [^>]*><sheetPr><pageSetUpPr fitToPage="1"\/><\/sheetPr>/);
    expect(fx).toContain('<printOptions gridLines="1"/><pageMargins left="0.75" right="0.75" top="1" bottom="1" header="0.3" footer="0.3"/><pageSetup paperSize="9" fitToWidth="1" fitToHeight="0" orientation="landscape"/>');
    book[0].print = { area: 'A1:C50', titles: [0, 1], paper: 'letter' };
    const m = mergeXlsx(o, writeXlsx(book, 'x'), book), x = sheet1(m), wb = strFromU8(safeUnzip(m)['xl/workbook.xml']);
    expect(x).toContain('<pageSetup paperSize="1"/>'); expect(x).not.toContain('gridLines'); expect(x).not.toContain('fitToPage="1"');
    expect((wb.match(/_xlnm\.Print_Area/g) ?? []).length).toBe(1);
    expect(wb).toContain("Ledger!$A$1:$C$50"); expect(wb).toContain('Ledger!$1:$2');
    expect(readXlsx(m)[0].print).toMatchObject({ area: 'A1:C50', titles: [0, 1], paper: 'letter' });
    // a print area set on a workbook with no names
    const o2 = load('budget.xlsx'), b2 = readXlsx(o2); b2.forEach((b, i) => { b.from = i; }); b2[0].print = { area: 'A1:B3' };
    expect(strFromU8(safeUnzip(mergeXlsx(o2, writeXlsx(b2, 'x'), b2))['xl/workbook.xml'])).toMatch(/<\/sheets><definedNames><definedName name="_xlnm\.Print_Area" localSheetId="0">Budget!\$A\$1:\$B\$3<\/definedName><\/definedNames>/);
  });
});

describe('Part 4 testers I and J', () => {
  it('a table\'s column names: headings as typed, a repeated one numbered after its whole name, never a formula', async () => {
    const { columns, boxOf } = await import('../src/office/sheet-table');
    const cells: Record<string, string> = { '0,0': 'Amount', '0,1': 'Amount', '0,2': ' Qty', '0,3': '=A1', '0,4': '2024', '0,5': '2024' };
    expect(columns({ name: 'T', ref: 'A1:F3', cols: ['a', 'b', 'c', 'Fourth'] }, (r, c) => cells[`${r},${c}`] ?? '')).toEqual(['Amount', 'Amount2', 'Qty', 'Fourth', '2024', '20242']);
    expect(boxOf('A1:ZZZ99')).toBeNull(); expect(boxOf('C5:A1')).toBeNull();
  });
  it('a table with a name in another script is read, and kept when other cells change', () => {
    const o = edit(load('orders-table.xlsx'), { 'xl/tables/table1.xml': x => x.replace(/displayName="Orders"/, 'displayName="订单"').replace(/name="Orders"/, 'name="订单"') });
    const book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    expect(book[0].tables![0].name).toBe('订单');
    book[0].cells.set('40,9', 'x');
    expect(safeUnzip(mergeXlsx(o, writeXlsx(book, 'x'), book))['xl/tables/table1.xml']).toBeTruthy();
  });
  it('a table\'s name alone is its data; a heading typed over renames it in formulas', async () => {
    const { structured, renameColumn } = await import('../src/office/sheet-table');
    const t = { sheet: 'S', t: { name: 'Orders', ref: 'A1:B4' } }, cell = (_s: string, r: number, c: number) => (r === 0 ? ['Item', 'Qty'][c] : '');
    expect(structured('=SUM(Orders)+ROWS(Orders[#All])', [t], { sheet: 'S', r: 9, c: 9 }, cell)).toBe('=SUM($A$2:$B$4)+ROWS($A$1:$B$4)');
    expect(structured('=OrdersX+"Orders"', [t], { sheet: 'S', r: 9, c: 9 }, cell)).toBe('=OrdersX+"Orders"');
    expect(renameColumn('=SUM(Orders[Qty])+[@Qty]', t, 'Qty', 'Count', [t], { sheet: 'S', r: 2, c: 1 })).toBe('=SUM(Orders[Count])+[@Count]');
  });
  it('an empty <definedNames/> is replaced, not left beside a new list', () => {
    const o = edit(load('budget.xlsx'), { 'xl/workbook.xml': x => (/<definedNames/.test(x) ? x : x.replace('</sheets>', '</sheets><definedNames/>')) });
    const b = readXlsx(o); b.forEach((s0, i) => { s0.from = i; }); b[0].print = { area: 'A1:B3' };
    const wb = strFromU8(safeUnzip(mergeXlsx(o, writeXlsx(b, 'x'), b))['xl/workbook.xml']);
    expect((wb.match(/<definedNames/g) ?? []).length).toBe(1);
  });
  it('changing only the print area leaves the page setup as the file had it', () => {
    const o = load('print-setup.xlsx'), book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    book[0].print = { ...book[0].print!, area: 'A1:C40' };
    const x = sheet1(mergeXlsx(o, writeXlsx(book, 'x'), book)), ox = sheet1(o);
    for (const tag of ['printOptions', 'pageMargins', 'pageSetup']) expect(new RegExp(`<${tag}\\b[^>]*>`).exec(x)![0]).toBe(new RegExp(`<${tag}\\b[^>]*>`).exec(ox)![0]);
  });
  it('a rule added keeps the file\'s other rules exactly', () => {
    const o = load('cond-format.xlsx'), book = readXlsx(o); book.forEach((b, i) => { b.from = i; });
    const ox = sheet1(o), bar = /<cfRule type="dataBar"[\s\S]*?<\/cfRule>/.exec(ox)![0];
    book[0].cf = [{ ref: 'A2:A6', type: 'duplicateValues', look: { b: true } }, ...book[0].cf!];
    expect(sheet1(mergeXlsx(o, writeXlsx(book, 'x'), book))).toContain(bar.replace(/priority="\d+"/, 'priority="4"'));
  });
  it('a pivot groups letter case together, blanks last, under Row Labels', async () => {
    const { pivotGrid } = await import('../src/office/sheet-pivot');
    const g = pivotGrid({ name: 'P', ref: 'A1', rows: ['R'], cols: [], values: [{ field: 'N', fn: 'sum', name: 'Sum' }] }, [['R', 'N'], ['west', 1], ['West', 2], ['', 4], ['East', 3]], { total: 'T', blank: '(blank)', rowLabels: 'Row Labels' });
    expect(g).toEqual([['Row Labels', 'Sum'], ['East', 3], ['west', 3], ['(blank)', 4], ['T', 10]]);
  });
  it('the current region of a long list is found quickly', async () => {
    const { currentRegion } = await import('../src/office/sheet-data');
    const s = readXlsx(load('budget.xlsx'))[0];
    for (let r = 0; r < 20_000; r++) for (let c = 0; c < 5; c++) s.cells.set(`${r},${c}`, 'x');
    const t0 = Date.now(); const b = currentRegion(s, 5, 2);
    expect(b).toEqual({ r1: 0, c1: 0, r2: 19_999, c2: 4 }); expect(Date.now() - t0).toBeLessThan(6000);
  });
  it('a long column\'s colour scale does not overflow', async () => {
    const { cfLooks } = await import('../src/office/sheet-cf');
    const keys = Array.from({ length: 150_000 }, (_, i) => `${i},0`);
    expect(() => cfLooks([{ ref: 'A1:A150000', type: 'dataBar', bar: '#638EC6' }], keys, r => r, () => 0)).not.toThrow();
  });
});
