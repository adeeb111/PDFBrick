// @vitest-environment happy-dom
// Sheets Part 15: formula help (functions offered as a formula is typed, the argument hint, Evaluate formula),
// filters on conditions, sorting by several columns, and the pivot table form (several fields and values, report
// filters, dates grouped by month, quarter or year).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { fnMatches, formulaContext, FN_ARGS } from '../src/office/fn-catalog';
import { formulaSteps, Calc } from '../src/office/formula';
import { meets, applyFilter, sortRows } from '../src/office/sheet-data';
import { newSheet, key, readXlsx, writeXlsx, bookToJson, bookFromJson } from '../src/office/sheet-io';
import { pivotGrid, pivotXml, dateGroup, cleanPivot, type Pivot } from '../src/office/sheet-pivot';

vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));

describe('formula help', () => {
  it('offers functions by their first letters, the common ones first', () => {
    expect(fnMatches('su')[0]).toBe('SUM');
    expect(fnMatches('xl')).toEqual(['XLOOKUP']);
    expect(fnMatches('')).toEqual([]);
    expect(FN_ARGS.SUMIF).toContain('criteria');
  });
  it('knows the word being typed and the argument the caret is in', () => {
    expect(formulaContext('=SU', 3)).toEqual({ word: 'SU', fn: undefined, arg: 0 });
    expect(formulaContext('=SUMIF(A1:A9,">2",', 18)).toMatchObject({ fn: 'SUMIF', arg: 2 });
    expect(formulaContext('=IF(A1>0,SUM(B1,', 16)).toMatchObject({ fn: 'SUM', arg: 1 });
    expect(formulaContext('=IF(A1>0,SUM(B1),', 17)).toMatchObject({ fn: 'IF', arg: 2 });
    expect(formulaContext('="a,(b"&LE', 10)).toMatchObject({ word: 'LE' });
    expect(formulaContext('=A1', 3).word).toBe('');
    expect(formulaContext('plain text', 4).word).toBe('');
  });
  it('a formula\'s parts, innermost first, and blocks worked out as blocks', () => {
    expect(formulaSteps('=SUM(D2:D4)*2')).toEqual(['D2:D4', 'SUM(D2:D4)', 'SUM(D2:D4)*2']);
    expect(formulaSteps('=IF(A1>0,"y",B1)')).toEqual(['A1', 'A1>0', 'B1', 'IF(A1>0,"y",B1)']);
    expect(formulaSteps('=(')).toEqual([]);
    const c = new Calc({ raw: (_s, r, cc) => (cc === 3 && r >= 1 && r <= 3 ? String(r * 10) : ''), sheets: () => ['S'] });
    expect(c.evaluateBlock('S', '=D2:D4', 0, 0)).toEqual([[10], [20], [30]]);
    expect(c.evaluateBlock('S', '=SUM(D2:D4)', 0, 0)).toBe(60);
  });
});

describe('the formula help in the grid', () => {
  afterEach(() => { document.querySelectorAll('.sheetapp').forEach(e => e.remove()); });
  it('shows matching functions while a formula is typed; Tab takes one; the hint follows the argument', async () => {
    const { openSheet } = await import('../src/office/sheet');
    openSheet(undefined, { id: 'Wfh', name: 'Book', book: [newSheet('Sheet1')] } as never);
    const el = document.querySelector<HTMLElement>('.sheetapp')!, grid = el.querySelector<HTMLElement>('.grid')!;
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: '=', bubbles: true }));
    const inp = el.querySelector<HTMLInputElement>('.cedit')!;
    inp.value = '=SU'; inp.setSelectionRange(3, 3); inp.dispatchEvent(new Event('input'));
    const help = el.querySelector<HTMLElement>('.fhelp')!;
    expect(help.hidden).toBe(false);
    expect(help.querySelector('[aria-selected="true"]')!.textContent).toContain('SUM');
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(inp.value).toBe('=SUM(');
    expect(help.querySelector('.fsig')!.innerHTML).toContain('<u>number1</u>');
    inp.value = '=SUM(A1:A3,'; inp.setSelectionRange(11, 11); inp.dispatchEvent(new Event('input'));
    expect(help.querySelector('.fsig u')!.textContent).toBe('[number2]');
    expect(el.querySelectorAll('.refbox')).toHaveLength(1);
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(el.querySelectorAll('.refbox')).toHaveLength(0);
  }, 60_000);
});

describe('filters on conditions', () => {
  it('numbers compared, text matched, top and average', () => {
    expect(meets({ op: 'gt', a: '10' }, 12, '12')).toBe(true);
    expect(meets({ op: 'gt', a: '10' }, 'x', 'x')).toBe(false);
    expect(meets({ op: 'between', a: '20', b: '10' }, 15, '15')).toBe(true);
    expect(meets({ op: 'contains', a: 'AN' }, 'Banana', 'Banana')).toBe(true);
    expect(meets({ op: 'begins', a: 'ba' }, 'Banana', 'Banana')).toBe(true);
    expect(meets({ op: 'ends', a: 'x' }, 'Banana', 'Banana')).toBe(false);
    expect(meets({ op: 'eq', a: '2024-01-31' }, 45322, '2024-01-31')).toBe(true);
  });
  it('applied to the rows, top 2 and above average', () => {
    const s = newSheet('S'); ['n', '5', '1', '9', '3'].forEach((v, r) => s.cells.set(key(r, 0), v));
    const txt = (r: number, c: number) => s.cells.get(key(r, c)) ?? '';
    s.filter = { ref: 'A1:A5', cols: [{ c: 0, vals: [], cond: { op: 'top', a: '2' } }] };
    applyFilter(s, txt); expect(s.hiddenRows).toEqual([2, 4]);
    s.filter.cols = [{ c: 0, vals: [], cond: { op: 'above' } }]; delete s.hiddenRows;
    applyFilter(s, txt); expect(s.hiddenRows).toEqual([2, 4]);
  });
  it('kept in Excel\'s file and the workbook', () => {
    const s = newSheet('S'); ['n', '5', '1'].forEach((v, r) => s.cells.set(key(r, 0), v)); s.cells.set(key(0, 1), 'w'); s.cells.set(key(1, 1), 'ab*c');
    const conds = [{ op: 'between', a: '2', b: '8' }, { op: 'contains', a: 'b*c' }, { op: 'top', a: '3' }, { op: 'below' }, { op: 'ne', a: 'x' }, { op: 'begins', a: 'a' }, { op: 'ends', a: 'c' }, { op: 'le', a: '4' }] as const;
    for (const cond of conds) {
      s.filter = { ref: 'A1:B3', cols: [{ c: 0, vals: [], cond: { ...cond } }] };
      const xml = strFromU8(unzipSync(writeXlsx([s], 't'))['xl/worksheets/sheet1.xml']);
      expect(xml).toMatch(/<filterColumn colId="0">/);
      expect(readXlsx(writeXlsx([s], 't'))[0].filter!.cols![0].cond).toEqual(cond);
      expect(bookFromJson(bookToJson([s]))[0].filter!.cols![0].cond).toEqual(cond);
    }
  });
});

describe('sorting by several columns', () => {
  it('the first column decides, the next settle ties', () => {
    const s = newSheet('S');
    [['b', '2'], ['a', '9'], ['b', '1'], ['a', '3']].forEach((row, r) => row.forEach((v, c) => s.cells.set(key(r, c), v)));
    sortRows(s, { r1: 0, c1: 0, r2: 3, c2: 1 }, [{ c: 0, desc: false }, { c: 1, desc: true }], false, (r, c) => { const v = s.cells.get(key(r, c)) ?? ''; return isNaN(Number(v)) ? v : Number(v); }, false);
    expect([0, 1, 2, 3].map(r => `${s.cells.get(key(r, 0))}${s.cells.get(key(r, 1))}`)).toEqual(['a9', 'a3', 'b2', 'b1']);
  });
});

describe('pivot tables', () => {
  const src = [['Region', 'Date', 'Sales', 'Cost'], ['East', 45292, 10, 4], ['West', 45323, 20, 5], ['East', 45383, 5, 1], ['North', 45658, 7, 2]];
  const base: Pivot = { name: 'P', ref: 'A3', source: { sheet: 'S', ref: 'A1:D5' }, rows: ['Region'], cols: [], values: [{ field: 'Sales', fn: 'sum', name: 'Sum of Sales' }] };
  const labels = { total: 'Grand Total', blank: '(blank)' };
  it('several values side by side, and several fields down the side', () => {
    const g = pivotGrid({ ...base, values: [...base.values, { field: 'Cost', fn: 'max', name: 'Max of Cost' }] }, src, labels) as unknown[][];
    expect(g[0]).toEqual(['Region', 'Sum of Sales', 'Max of Cost']);
    expect(g[1]).toEqual(['East', 15, 4]);
    const g2 = pivotGrid({ ...base, rows: ['Region', 'Cost'] }, src, labels) as unknown[][];
    expect(g2[1].slice(0, 2)).toEqual(['East', 1]);
  });
  it('a report filter keeps only rows with the values chosen', () => {
    const g = pivotGrid({ ...base, filters: [{ field: 'Region', vals: ['east'] }] }, src, labels) as unknown[][];
    expect(g.map(r => r[0])).toEqual(['Region', 'East', 'Grand Total']);
    expect(pivotGrid({ ...base, filters: [{ field: 'Nope', vals: ['x'] }] }, src, labels)).toBe('Nope');
  });
  it('dates grouped by year, quarter or month', () => {
    expect(dateGroup(45292, 'year')).toBe('2024');
    expect(dateGroup(45383, 'quarter')).toBe('2024 Q2');
    expect(dateGroup(45323, 'month')).toBe('2024-02');
    expect(dateGroup('x', 'month')).toBe('x');
    const g = pivotGrid({ ...base, rows: ['Date'], group: [{ field: 'Date', by: 'year' }] }, src, labels) as unknown[][];
    expect(g.map(r => r[0])).toEqual(['Date', '2024', '2025', 'Grand Total']);
    expect(g[1][1]).toBe(35);
  });
  it('Excel keeps several values with nothing across; other layouts keep their cells only', () => {
    const two = pivotXml({ ...base, values: [...base.values, { field: 'Cost', fn: 'average', name: 'Average of Cost' }] }, src, 1)!;
    expect(two.table).toContain('<dataFields count="2">');
    expect(two.table).toContain('<field x="-2"/>');
    expect(two.table).toContain('subtotal="average"');
    expect(pivotXml({ ...base, filters: [{ field: 'Region', vals: ['East'] }] }, src, 1)).toBeNull();
    expect(pivotXml({ ...base, rows: ['Region', 'Cost'] }, src, 1)).toBeNull();
  });
  it('filters, groups and the part it replaced are kept with the workbook', () => {
    const p = cleanPivot({ ...base, filters: [{ field: 'Region', vals: ['East'] }], group: [{ field: 'Date', by: 'quarter' }, { field: 'x', by: 'day' }], was: 'xl/pivotTables/pivotTable1.xml' })!;
    expect(p.filters).toEqual([{ field: 'Region', vals: ['East'] }]);
    expect(p.group).toEqual([{ field: 'Date', by: 'quarter' }]);
    expect(p.was).toBe('xl/pivotTables/pivotTable1.xml');
  });
});
