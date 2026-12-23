// @vitest-environment happy-dom
// Sheets, found in the check before 1.3: times and dates that start with 0 are values in the .xlsx, a row put in on one
// sheet leaves the rules of the others alone, and Delete in a filtered list keeps the rows it hides.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { unzipSync, strFromU8, strToU8 } from 'fflate';
vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));
const { openSheet, sheetInFront } = await import('../src/office/sheet');
const { newSheet, tableSheet, writeXlsx } = await import('../src/office/sheet-io');
const { literal, show, typedHere } = await import('../src/office/formula');
const { readTable } = await import('../src/office/delimited');
const { asWritten, csvFileBytes, csvShape } = await import('../src/office/sheet-csv');
const { bookCalc } = await import('../src/office/book-calc');
const { analyse } = await import('../src/office/dashboard-data');
const { tileSvg } = await import('../src/viz/dashboard');
const { vizSvg } = await import('../src/viz/render');
const { readNumber } = await import('../src/apps/runtime.js');
const { useTable } = await import('../src/i18n/i18n');
type S = ReturnType<typeof newSheet>;
const sheet = (name: string, cells: Record<string, string>, more: Partial<S> = {}) => { const s = newSheet(name); for (const [k, v] of Object.entries(cells)) s.cells.set(k, v); return Object.assign(s, more); };
const open = (...book: S[]) => {
  openSheet(undefined, { id: 'W1', name: 'Book', book }, {});
  const el = document.querySelector<HTMLElement>('.sheetapp')!, grid = el.querySelector<HTMLElement>('.grid')!;
  Object.defineProperty(grid, 'clientWidth', { value: 900 }); Object.defineProperty(grid, 'clientHeight', { value: 500 });
  const key = (k: string, more = {}) => grid.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
  return { el, grid, key, now: () => sheetInFront()!.sheets };
};
afterEach(() => { document.querySelectorAll('.sheetapp, .dialog-wrap, .menu').forEach(e => e.remove()); });

describe('times and dates that start with 0', () => {
  it('are values in the Excel file, and a code such as 007 stays text', () => {
    const s = sheet('Hours', { '0,0': '08:30', '1,0': '17:00', '2,0': '03/05/2024', '3,0': '12/05/2024', '4,0': '007', '5,0': '0123456', '6,0': '01:05 PM' });
    const xml = strFromU8(unzipSync(writeXlsx([s], 'Hours'))['xl/worksheets/sheet1.xml']);
    const cell = (r: string) => new RegExp(`<c r="${r}"[^>]*?(?:/>|>.*?</c>)`).exec(xml)![0];
    for (const r of ['A1', 'A2', 'A3', 'A4', 'A7']) expect(cell(r), r).toMatch(/<v>\d+(\.\d+)?<\/v>/);
    for (const r of ['A1', 'A2', 'A3', 'A4', 'A7']) expect(cell(r), r).not.toMatch(/t="(s|str|inlineStr)"/);
    expect(cell('A1')).toContain(`<v>${8.5 / 24}`.slice(0, 12));
    for (const r of ['A5', 'A6']) expect(cell(r), r).toMatch(/t="(s|str|inlineStr)"/);
  });
});

describe('a row put in on one sheet', () => {
  it('leaves the rules of another sheet on their own cells, and moves those that name this sheet', () => {
    const data = sheet('Data', { '0,0': 'a', '1,0': 'b' });
    const calc = sheet('Calc', { '1,1': '50' }, {
      cf: [{ ref: 'A2:B9', type: 'expression', f: ['$B2>100'] }, { ref: 'C2:C9', type: 'expression', f: ['C2>Data!$A$2'] }] as unknown as S['cf'],
      valid: [{ ref: 'D2:D9', type: 'list', f: ['$E$1:$E$3'] }, { ref: 'F2:F9', type: 'list', f: ['Data!$A$1:$A$2'] }] as unknown as S['valid'] });
    const { el, now } = open(data, calc);
    el.querySelector<HTMLElement>('[data-c="rowins"]')!.click();
    expect(now()[1].cf!.map(r => r.f![0])).toEqual(['$B2>100', 'C2>Data!$A$3']);
    expect(now()[1].valid!.map(r => r.f![0])).toEqual(['$E$1:$E$3', 'Data!$A$2:$A$3']);
  });
});

describe('a filtered list', () => {
  const list = () => sheet('List', { '0,0': 'Kind', '0,1': 'Amount', '1,0': 'A', '1,1': '1', '2,0': 'B', '2,1': '2', '3,0': 'A', '3,1': '3' },
    { filter: { ref: 'A1:B4', cols: [{ c: 0, vals: ['A'] }] } as unknown as S['filter'], hiddenRows: [2] });
  const amounts = (s: S) => [1, 2, 3].map(r => s.cells.get(`${r},1`) ?? '');
  const pick = (key: (k: string, m?: object) => void) => { key('ArrowRight'); key('ArrowDown'); key('End', { ctrlKey: true, shiftKey: true }); };
  it('keeps the rows the filter hides when the shown ones are cleared', () => {
    const { key, now } = open(list()); pick(key); key('Delete');
    expect(amounts(now()[0])).toEqual(['', '2', '']);
  });
  it('clears every row when nothing is filtered', () => {
    const s = list(); delete s.filter; delete s.hiddenRows;
    const { key, now } = open(s); pick(key); key('Delete');
    expect(amounts(now()[0])).toEqual(['', '', '']);
  });
});

const euro = (v: string) => literal(typedHere(v, 'fr'));
describe('amounts written with a decimal comma', () => {
  it('typed with their sign after them are numbers in French and Spanish', () => {
    expect(['12,50 €', '1 234,50 €', '7,5 €', '100 €', '€12,50', '-5,25 €', '1.234 €'].map(euro)).toEqual([12.5, 1234.5, 7.5, 100, 12.5, -5.25, 1234]);
    expect(literal(typedHere('1.234,50 €', 'es'))).toBe(1234.5);
    expect(['1.234', '€ 5 €', 'rue 5 €'].map(v => typedHere(v, 'fr'))).toEqual(['1.234', '€ 5 €', 'rue 5 €']);
    expect(typedHere('12,50 €', 'en')).toBe('12,50 €');
  });
  it('pasted from another program are read the same way, and a cell formatted as text keeps what was pasted', () => {
    useTable('fr', {});
    try {
      const s = sheet('S', {}); s.styles.set('3,0', { fmt: 'text' });
      const { grid, now } = open(s), data = new DataTransfer(); data.setData('text/plain', '1,234\n12 345,5\n12,50 €\n1,5\n12,5%');
      grid.dispatchEvent(Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: data }));
      expect([0, 1, 2, 3, 4].map(r => now()[0].cells.get(`${r},0`))).toEqual(['1.234', '12345.5', '€12.50', '1,5', '12.5%']);
    } finally { useTable('en', {}); }
  });
  it('in a CSV with ; are added up, and go back into the file as they were', () => {
    const text = 'a;b;c;d\r\n1.234 €;€ 1.234;12,5 €;12,5%\r\n2.500 €;€ 2.500;7,25 €;50%\r\n500 €;€ 12,50;-3 €;37,5 %\r\n1.234,50 €;€1,250;(2,5 €);1000,5', f = strToU8(text);
    const s = tableSheet(readTable(f, 'a.csv'), 'a'), c = bookCalc(() => [s]), at = (col: number) => [1, 2, 3, 4].map(r => c.value('a', r, col));
    expect(at(0)).toEqual([1234, 2500, 500, 1234.5]);
    expect(at(1)).toEqual([1234, 2500, 12.5, 1250]);
    expect(at(2)).toEqual([12.5, 7.25, -3, -2.5]);
    expect(at(3)).toEqual([0.125, 0.5, 0.375, 1000.5]);
    const rows = () => [0, 1, 2, 3, 4].map(r => [0, 1, 2, 3].map(k => { const v = c.value('a', r, k); return asWritten(s, r, k, v) ?? String(v); }));
    const save = () => new TextDecoder().decode(csvFileBytes(rows(), csvShape(f, 'a.csv')));
    expect(save()).toBe(text);
    s.cells.set('1,0', '€99'); c.reset();
    expect(save()).toBe(text.replace('1.234 €;€ 1.234', '€99;€ 1.234'));
  });
  it('with a decimal point keep it', () => {
    expect(readTable(strToU8('a;b\nx;€1.5\ny;€1.234\nz;1.25 €'), 'a.csv').rows.slice(1).map(r => r[1])).toEqual(['€1.5', '€1.234', '€1.25']);
  });
});

describe('0,125 in a web app', () => {
  it('is an eighth, not 125', () => {
    expect(['0,125', '-0,125', '0,125 €', '1,234', '12,345,678'].map(v => readNumber(v, false))).toEqual([0.125, -0.125, 0.125, 1234, 12345678]);
  });
});

describe('a dashboard over several currencies', () => {
  const grid = [['Item', 'Region', 'Amount'], ['a', 'N', '$100'], ['b', 'N', '€50'], ['c', 'S', '£20'], ['d', 'S', '$30']];
  it('gives each its own total, and no average or chart', () => {
    const d = analyse(grid, false); if ('error' in d) throw new Error(d.error);
    expect(d.kpis.map(k => [k.value, k.money])).toEqual([[130, '$'], [50, '€'], [20, '£'], [4, undefined]]);
    expect([d.mixed, d.byCat, d.byMonth, d.cur]).toEqual([['$', '€', '£'], undefined, undefined, '']);
    expect(d.top).toEqual([{ label: '$', value: 130, money: '$' }, { label: '€', value: 50, money: '€' }, { label: '£', value: 20, money: '£' }]);
  });
  it('takes the currency from the cell’s format, and shows € for a column in euros', () => {
    const plain = grid.map((r, i) => [r[0], r[1], i ? r[2].slice(1) : r[2]]), of = (l: string[]) => [[], ...l.map(u => [undefined, undefined, u])];
    const one = analyse(plain, false, undefined, of(['EUR', 'EUR', 'EUR', 'EUR'])), two = analyse(plain, false, undefined, of(['USD', 'CAD', 'USD', 'CAD']));
    if ('error' in one || 'error' in two) throw new Error('no numbers');
    expect([one.kpis[0], one.mixed]).toEqual([{ label: 'Total amount', value: 200, money: '€' }, undefined]);
    expect(two.kpis.slice(0, 2).map(k => [k.value, k.money])).toEqual([[120, 'USD '], [80, 'CAD ']]);
  });
  it('and so does a headline number, with a note', async () => {
    const tile = { id: 'T', kind: 'number' as const, fields: { value: 2 }, title: 'Total', src: 'f:x', srcName: 'x', grid, agg: 'sum' as const };
    const s = await tileSvg(tile as never, 430, 150);
    expect(s.svg).toContain('$130 · €50 · £20'); expect(s.svg).not.toContain('200<');
    expect(s.notes.join()).toContain('3 currencies');
    const e = await tileSvg({ ...tile, grid: grid.map((r, i) => (i ? [r[0], r[1], r[2].replace(/[$£]/, '€')] : r)) } as never, 430, 150);
    expect(e.svg).toContain('>€200<'); expect(e.notes).toEqual([]);
  });
});

describe('a chart over several currencies', () => {
  const grid = [['Item', 'Region', 'Amount', 'Euros'], ['a', 'N', '$100', '€1'], ['b', 'N', '€50', '€2'], ['c', 'S', '$30', '€3']];
  it('is not drawn: it says why, in every kind that reads the amounts', async () => {
    const all = [['pie', { label: 0, value: 2 }], ['bar', { label: 0, values: [2] }], ['treemap', { label: 1, value: 2 }], ['sankey', { from: 0, to: 1, value: 2 }], ['heatmap', { row: 0, col: 1, value: 2 }], ['stacked', { label: 0, values: [2, 3] }]] as const;
    for (const [kind, fields] of all) {
      const s = (await vizSvg(kind, grid, fields as never, 'T', 430, 300)).svg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      expect(s, kind).toContain('The amounts are in 2 currencies ($, €), so they are not added together.');
    }
  });
  it('is drawn when the column is in one', async () => {
    const one = await vizSvg('treemap', grid, { label: 1, value: 3 }, '', 430, 300), bar = await vizSvg('bar', grid, { label: 0, values: [3] }, '', 430, 300);
    for (const s of [one.svg, bar.svg]) { expect(s).not.toContain('currencies'); expect((s.match(/<rect/g) ?? []).length).toBeGreaterThan(2); }
  });
});

describe('rows of a list', () => {
  const list = () => sheet('L', { '0,0': 'Item', '0,1': 'Amount', '1,0': 'Plum', '1,1': '30', '2,0': 'Fig', '2,1': '10', '3,0': 'Pear', '3,1': '20' });
  const rows = (s: S) => [0, 1, 2, 3].map(r => `${s.cells.get(`${r},0`) ?? ''} ${s.cells.get(`${r},1`) ?? ''}`.trim());
  const sortAZ = async (el: HTMLElement) => { el.querySelector<HTMLElement>('[data-c="data"]')!.click(); await vi.waitFor(() => { const b = document.querySelector<HTMLElement>('[data-k="sortaz"]'); if (!b) throw new Error('no menu yet'); b.click(); }); };
  it('stay together when one column is selected and sorted', async () => {
    const { el, key, now } = open(list()); key('ArrowRight'); key('ArrowDown'); key('ArrowDown', { shiftKey: true }); key('ArrowDown', { shiftKey: true });
    await sortAZ(el);
    expect(rows(now()[0])).toEqual(['Item Amount', 'Fig 10', 'Pear 20', 'Plum 30']);
  });
  it('are all deleted, or as many put in, when several are selected, and one Undo brings them back', () => {
    const { el, key, now } = open(list()), before = rows(now()[0]);
    key('ArrowDown'); key('ArrowDown', { shiftKey: true });
    el.querySelector<HTMLElement>('[data-c="rowdel"]')!.click();
    expect(rows(now()[0])).toEqual(['Item Amount', 'Pear 20', '', '']);
    el.querySelector<HTMLElement>('[data-c="undo"]')!.click(); expect(rows(now()[0])).toEqual(before);
    el.querySelector<HTMLElement>('[data-c="rowins"]')!.click();
    expect(now()[0].cells.get('3,0') ?? now()[0].cells.get('2,0')).toBe('Plum');
  });
  it('that a filter hides are kept when the shown ones are deleted', () => {
    const s = list(); s.filter = { ref: 'A1:B4', cols: [{ c: 0, vals: ['Plum', 'Pear'] }] } as unknown as S['filter']; s.hiddenRows = [2];
    const { el, key, now } = open(s); key('ArrowDown'); key('ArrowDown', { shiftKey: true });
    el.querySelector<HTMLElement>('[data-c="rowdel"]')!.click();
    expect(rows(now()[0])).toEqual(['Item Amount', 'Fig 10', '', '']);
  });
});

it('a long number shows no digits it does not have', () => {
  expect([show(123456789012.123), show(0.1 + 0.2), show(1 / 3)]).toEqual(['123456789012.123', '0.3', '0.3333333333']);
});
