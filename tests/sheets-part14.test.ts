// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { chartSvg, chartData, histogram, trendOf, CHART_TYPES, chartFromXml, type ChartType } from '../src/office/chart';
import { Calc } from '../src/office/formula';
import { newSheet, key, readXlsx, writeXlsx, chartXml, bookToJson, bookFromJson, formulaCells } from '../src/office/sheet-io';
import { mergeXlsx } from '../src/office/package';
import { sparksExt, replaceSparks, sparkSvg } from '../src/office/sheet-spark';
import { inspectBook } from '../src/office/sheet-inspect';
import { parseXml } from '../src/formats/xmlite';

const num = (v: string) => (v.trim() !== '' && !isNaN(Number(v)) ? Number(v) : null);
const cells = [['', 'Sales', 'Cost'], ['Jan', '10', '4'], ['Feb', '-3', '6'], ['Mar', '12', '5']];

describe('chart kinds and options', () => {
  test('every kind draws, with and without options', () => {
    for (const k of CHART_TYPES) {
      const plain = chartSvg(k, chartData(cells, num), 'T', 400, 260);
      expect(plain).toMatch(/^<svg/);
      expect(plain).not.toContain('NaN');
      const full = chartSvg(k, chartData(cells, num), 'T', 400, 260, { xTitle: 'Month', yTitle: 'Dollars', legend: 'right', labels: true, trend: true, fmt: 'currency' });
      expect(full).not.toContain('NaN');
      if (k !== 'pie') { expect(full).toContain('Month'); expect(full).toContain('Dollars'); }
    }
  });
  test('stacked columns stack, horizontal bars lie down, area fills, scatter plots numbers', () => {
    const d = chartData(cells, num);
    expect((chartSvg('stacked', d, '', 400, 260).match(/<rect x=/g) ?? []).length).toBeGreaterThanOrEqual(6);
    expect(chartSvg('area', d, '', 400, 260)).toContain('<polygon');
    const sc = chartSvg('scatter', chartData([['x', 'y'], ['1', '2'], ['2', '4'], ['3', '7']], num), '', 400, 260, { trend: true });
    expect((sc.match(/<circle/g) ?? []).length).toBe(3);
    expect(sc).toContain('stroke-dasharray');
  });
  test('the key goes where it is asked, or not at all', () => {
    const d = chartData(cells, num);
    expect(chartSvg('bar', d, '', 400, 260, { legend: 'none' })).not.toContain('>Sales<');
    expect(chartSvg('bar', d, '', 400, 260)).toContain('>Sales<');
    expect(chartSvg('line', chartData([['', 'One'], ['a', '1'], ['b', '2']], num), '', 400, 260, { legend: 'bottom' })).toContain('>One<');
  });
  test('values and number formats on the points', () => {
    expect(chartSvg('bar', chartData([['', 'v'], ['a', '0.25'], ['b', '0.5']], num), '', 400, 260, { labels: true, fmt: 'percent' })).toContain('>50%<');
  });
  test('a histogram counts values into bins; a trend line is the least-squares line', () => {
    const h = histogram({ labels: [], series: [{ name: 'x', values: [1, 2, 2, 3, 3, 3, 4, 4, 5, 9] }] });
    expect(h.series[0].values.reduce((a, b) => a! + b!, 0)).toBe(10);
    const f = trendOf([1, 2, 3], [2, 4, 6])!;
    expect(f(4)).toBeCloseTo(8);
    expect(trendOf([1], [1])).toBeNull();
  });
});

function sheetWith(type: ChartType, opts = {}) {
  const s = newSheet('Sheet1');
  cells.forEach((row, r) => row.forEach((v, c) => { if (v) s.cells.set(key(r, c), v); }));
  s.charts = [{ id: 'C1', type, title: 'T', range: { r: 0, c: 0, r2: 3, c2: 2 }, x: 0, y: 0, w: 400, h: 260, opts }];
  return s;
}

describe('charts in an Excel file', () => {
  const order = (xml: string, tags: string[]) => { const at = tags.map(t => xml.indexOf(t)).filter(i => i >= 0); return at.every((v, i) => !i || v > at[i - 1]); };
  test('each kind is Excel\'s own chart, elements in the schema order', () => {
    const want: Record<ChartType, string> = { bar: '<c:barDir val="col"/><c:grouping val="clustered"/>', hbar: '<c:barDir val="bar"/>', stacked: '<c:grouping val="stacked"/>', line: '<c:lineChart>', area: '<c:areaChart>', scatter: '<c:scatterChart>', pie: '<c:pieChart>', histogram: '<c:gapWidth val="0"/>' };
    for (const k of CHART_TYPES) {
      const xml = chartXml(sheetWith(k, { labels: true, trend: true, xTitle: 'X', yTitle: 'Y', legend: 'right', fmt: 'percent' }), sheetWith(k).charts![0]);
      expect(xml).toContain(want[k]);
      expect(() => parseXml(xml)).not.toThrow();
      for (const ser of xml.match(/<c:ser>[\s\S]*?<\/c:ser>/g) ?? []) expect(order(ser, ['<c:idx', '<c:order', '<c:tx>', '<c:spPr>', '<c:dLbls>', '<c:trendline>', '<c:cat>', '<c:xVal>', '<c:val>', '<c:yVal>'])).toBe(true);
    }
  });
  test('options are written: titles, key, values, trend line, number format', () => {
    const xml = chartXml(sheetWith('line', { labels: true, trend: true, xTitle: 'Month', yTitle: 'Dollars', legend: 'top', fmt: 'currency' }), sheetWith('line', { labels: true, trend: true, xTitle: 'Month', yTitle: 'Dollars', legend: 'top', fmt: 'currency' }).charts![0]);
    expect(xml).toContain('<c:legendPos val="t"/>');
    expect(xml).toContain('<c:showVal val="1"/>');
    expect(xml).toContain('<c:trendlineType val="linear"/>');
    expect(xml).toContain('<a:t>Month</a:t>');
    expect(xml).toContain('formatCode="&quot;$&quot;#,##0"');
    expect(chartXml(sheetWith('line', { legend: 'none' }), sheetWith('line', { legend: 'none' }).charts![0])).not.toContain('<c:legend>');
  });
  test('a chart from a file is read back as its kind', () => {
    for (const k of ['hbar', 'stacked', 'area'] as ChartType[]) expect(chartFromXml(chartXml(sheetWith(k), sheetWith(k).charts![0]), 400, 260)).toBe(chartSvg(k, chartData(cells, num), 'T', 400, 260));
    expect(chartFromXml(chartXml(sheetWith('scatter'), sheetWith('scatter').charts![0]), 400, 260)).toContain('<circle');
  });
  test('kinds and options are kept with the workbook', () => {
    const back = bookFromJson(bookToJson([sheetWith('scatter', { trend: true, legend: 'right', xTitle: 'X', bogus: 1 } as never)]));
    expect(back[0].charts![0]).toMatchObject({ type: 'scatter', opts: { trend: true, legend: 'right', xTitle: 'X' } });
    expect((back[0].charts![0].opts as Record<string, unknown>).bogus).toBeUndefined();
  });
});

describe('sparklines', () => {
  const s0 = () => { const s = newSheet('Data'); ['1', '3', '-2', '5'].forEach((v, c) => s.cells.set(key(0, c), v)); s.sparks = [{ ref: 'E1', src: 'A1:D1', type: 'column' }, { ref: 'E2', src: 'A1:D1', type: 'line' }]; return s; };
  test('written as Excel\'s sparkline groups and read back', () => {
    const bytes = writeXlsx([s0()], 't'), xml = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
    expect(xml).toMatch(/<extLst><ext uri="\{05C60535-1F16-4fd2-B633-F4F36F0B64E0\}"/);
    expect(xml).toContain('<xm:f>Data!A1:D1</xm:f><xm:sqref>E1</xm:sqref>');
    expect(xml.indexOf('<extLst>')).toBeGreaterThan(xml.indexOf('</sheetData>'));
    const back = readXlsx(bytes)[0].sparks!;
    expect(back.map(x => [x.ref, x.type])).toEqual([['E1', 'column'], ['E2', 'line']]);
  });
  test('saved into the original: added sparklines go into its extension list, removed ones leave', () => {
    const orig = writeXlsx([s0()], 't'), book = readXlsx(orig);
    book[0].sparks = [{ ref: 'F1', src: 'Data!A1:D1', type: 'stacked' }];
    const calc = new Calc({ raw: (_n, r, c) => book[0].cells.get(key(r, c)) ?? '', sheets: () => ['Data'], formulas: () => formulaCells(book[0]) });
    const merged = mergeXlsx(orig, writeXlsx(book, 't', (s, r, c) => calc.value(s.name, r, c)), book);
    const xml = strFromU8(unzipSync(merged)['xl/worksheets/sheet1.xml']);
    expect(xml).toContain('<xm:sqref>F1</xm:sqref>');
    expect(xml).not.toContain('<xm:sqref>E1</xm:sqref>');
    expect(xml.match(/<extLst>/g)).toHaveLength(1);
  });
  test('replacing keeps other extensions and drops an empty list', () => {
    const xml = '<worksheet><sheetData/><extLst><ext uri="{OTHER}"><x/></ext></extLst></worksheet>';
    expect(replaceSparks(xml, '')).toBe(xml);
    const withS = replaceSparks(xml, sparksExt([{ ref: 'A1', src: 'B1:C1', type: 'line' }], 'S'));
    expect(withS).toContain('{OTHER}');
    expect(replaceSparks(withS, '')).toBe(xml);
    expect(replaceSparks('<worksheet><sheetData/></worksheet>', sparksExt([{ ref: 'A1', src: 'B1:C1', type: 'line' }], 'S'))).toMatch(/<extLst><ext[\s\S]*<\/ext><\/extLst><\/worksheet>$/);
  });
  test('drawn in a cell', () => {
    expect(sparkSvg([1, 3, null, 2], 'line', 80, 22)).toContain('<polyline');
    expect((sparkSvg([1, -3, 2], 'column', 80, 22).match(/<rect/g) ?? []).length).toBe(3);
    expect(sparkSvg([null], 'line', 80, 22)).toBe('');
  });
  test('a renamed sheet keeps its sparklines\' cells', async () => {
    const { renameSheet } = await import('../src/office/sheet-io');
    const s = s0(); s.sparks = [{ ref: 'E1', src: 'Data!A1:D1', type: 'line' }];
    renameSheet([s], 0, 'Numbers');
    expect(s.sparks[0].src).toBe('Numbers!A1:D1');
  });
});

describe('check workbook', () => {
  test('lists formulas with errors, hidden sheets and rows, broken names and file parts', () => {
    const a = newSheet('A'), b = newSheet('B');
    a.cells.set(key(0, 0), '=1/0'); a.cells.set(key(1, 0), '=SEQUENCE(3)'); a.cells.set(key(2, 0), 'x');
    a.hiddenRows = [5, 6]; b.hidden = true; a.names = { BAD: '#REF!' };
    const book = [a, b];
    const calc = new Calc({ raw: (n, r, c) => book.find(x => x.name === n)!.cells.get(key(r, c)) ?? '', sheets: () => ['A', 'B'], formulas: n => formulaCells(book.find(x => x.name === n)) });
    const f = inspectBook(book, calc, ['macros']);
    const texts = f.map(x => x.text);
    expect(texts[0]).toContain('A!A1');
    expect(texts.some(x => x.includes('#SPILL!'))).toBe(true);
    expect(texts.some(x => x.includes('B') && x.includes('hidden'))).toBe(true);
    expect(texts.some(x => x.includes('2 rows'))).toBe(true);
    expect(texts.some(x => x.includes('BAD'))).toBe(true);
    expect(texts.at(-1)).toContain('macros');
    expect(f[0].at).toEqual({ sheet: 'A', r: 0, c: 0 });
  });
  test('nothing to say about a clean workbook', () => {
    const a = newSheet('A'); a.cells.set(key(0, 0), '=1+1');
    expect(inspectBook([a], new Calc({ raw: (_n, r, c) => a.cells.get(key(r, c)) ?? '', sheets: () => ['A'] }))).toEqual([]);
  });
});

describe('freeze panes', () => {
  test('rows and columns frozen at a cell are written and read back', () => {
    const s = newSheet('S'); s.cells.set(key(0, 0), 'x'); s.freeze = true; s.split = { rows: 2, cols: 1 };
    const back = readXlsx(writeXlsx([s], 't'))[0];
    expect(back.freeze).toBe(true);
    expect(back.split).toEqual({ rows: 2, cols: 1 });
  });
});

// keep the imports used
void zipSync; void strToU8;
