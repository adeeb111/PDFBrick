// @vitest-environment happy-dom
// Found by testing 1.3.0: numbers read a thousand times too big or small, and formats, notes and formulas lost on the way.
import { describe, expect, it, vi } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));
import { analyse } from '../src/office/dashboard-data';
import { readTable } from '../src/office/delimited';
import { csvFileBytes, csvShape } from '../src/office/sheet-csv';
import { key, newSheet, readXlsx, writeXlsx } from '../src/office/sheet-io';
import { bookCalc } from '../src/office/book-calc';
import { removeDuplicates } from '../src/office/sheet-clean';
import { pivotGrid } from '../src/office/sheet-pivot';
import { Err, Calc } from '../src/office/formula';
import { isoDate } from '../src/database/model';
import { mergeXlsx } from '../src/office/package';

const enc = (s: string) => new TextEncoder().encode(s), dec = (b: Uint8Array) => new TextDecoder().decode(b);

describe('numbers in text files', () => {
  it('a tab file with decimal commas is read as one, and one with decimal points or only 1,234 is left alone', () => {
    expect(readTable(enc('a\tb\nx\t1,5\ny\t1.234,56'), 'a.txt').rows.slice(1).map(r => r[1])).toEqual(['1.5', '1234.56']);
    expect(readTable(enc('a\tb\nx\t1,234\ny\t2,500'), 'a.txt').rows.slice(1).map(r => r[1])).toEqual(['1,234', '2,500']);
    expect(readTable(enc('a\tb\nx\t1,234.50\ny\t2,5'), 'a.txt').rows.slice(1).map(r => r[1])).toEqual(['1,234.50', '2,5']);
  });
  it('a ; file is saved with the decimal mark it had', () => {
    const point = enc('a;b\nx;1.25'), comma = enc('a;b\nx;1,25'), none = enc('a;b\nx;3');
    const back = (b: Uint8Array, v: string) => dec(csvFileBytes([['a', 'b'], ['x', v]], csvShape(b, 'a.csv')));
    expect(back(point, '1.25')).toContain('x;1.25'); expect(back(comma, '1.25')).toContain('x;1,25'); expect(back(none, '3.5')).toContain('x;3,5');
  });
  it('a chart from a ; file reads 1.250 as the file means it', async () => {
    const { readRows } = await import('../src/tools/automate/factory');
    expect(readTable(enc('a;b\nx;1.250\ny;3,5'), 'a.csv').rows[1][1]).toBe('1250');
    const got = JSON.stringify(await readRows({ name: 'a.csv', bytes: enc('name;price\nx;1.250\ny;3,5') }));
    expect(got).toContain('1.250'); expect(got).toContain('3,5');
  });
});

it('Dashboard adds up the cells, not the text shown, where the comma is the decimal mark', () => {
  const shown = [['Item', 'Amount'], ['a', '0,125'], ['b', '1,5'], ['c', '1,375']], num = [[], [undefined, 0.125], [undefined, 1.5], [undefined, 1.375]];
  const d = analyse(shown, true, num); if ('error' in d) throw new Error(d.error);
  expect(d.kpis[0].value).toBeCloseTo(3, 9);
  /* a percentage still counts as the figure shown */
  const p = analyse([['Item', 'Amount'], ['a', '12%'], ['b', '13%']], false, [[], [undefined, 0.12], [undefined, 0.13]]); if ('error' in p) throw new Error(p.error);
  expect(p.kpis[0].value).toBe(25);
});

it('a pivot shows an error in what it adds up; the counts go on', () => {
  const src = [['k', 'v'], ['a', 1], ['a', new Err('#DIV/0!')], ['b', 2]];
  const grid = (fn: 'sum' | 'count') => JSON.stringify(pivotGrid({ rows: ['k'], cols: [], values: [{ field: 'v', fn, name: 'V' }] } as never, src as never, { total: 'Total', blank: '(blank)' } as never));
  expect(grid('sum')).toContain('#DIV/0!'); expect(grid('count')).not.toContain('#DIV/0!');
});

it('TRIM keeps non-breaking spaces, as Excel does; a month name is a whole word', () => {
  const s = newSheet('S'); s.cells.set(key(0, 0), '\u00a0 a  b '); s.cells.set(key(0, 1), '=TRIM(A1)');
  expect(bookCalc(() => [s]).value('S', 0, 1)).toBe('\u00a0 a b');
  expect(isoDate('Market 5 2026')).toBeNull(); expect(isoDate('5 Decor 2026')).toBeNull();
  expect(isoDate('March 5 2026')).toBe('2026-03-05'); expect(isoDate('Sept. 5, 2026')).toBe('2026-09-05'); expect(isoDate('5 June 2026')).toBe('2026-06-05');
  void Calc;
});

it('a formula on a table of the same file goes on working after the file is opened again', () => {
  const s = newSheet('S');
  ([['Item', 'Qty', 'Price', 'Line'], ['a', '2', '3', '=T_1[@Qty]*T_1[@Price]'], ['b', '4', '5', '=[@Qty]*[@Price]']] as string[][]).forEach((r, i) => r.forEach((v, j) => s.cells.set(key(i, j), v)));
  s.cells.set(key(0, 6), '=SUM(T_1[Line])'); s.cells.set(key(1, 6), '=SUM(T_1[Qty])');
  s.tables = [{ name: 'T_1', ref: 'A1:D3', cols: ['Item', 'Qty', 'Price', 'Line'] }];
  const c = bookCalc(() => [s]), back = readXlsx(writeXlsx([s], 'T', (x, r, k) => c.value(x.name, r, k)));
  const b = bookCalc(() => back);
  expect(b.value('S', 0, 6)).toBe(26); expect(back[0].cells.get(key(0, 6))).toMatch(/^=/); expect(back[0].cells.get(key(1, 3))).toMatch(/^=/);
  back[0].cells.set(key(1, 1), '10');
  const b2 = bookCalc(() => back); expect(b2.value('S', 1, 6)).toBe(14); expect(b2.value('S', 1, 3)).toBe(30); expect(b2.value('S', 0, 6)).toBe(50);
});

it('Remove duplicates: links follow their rows into the saved file, and a removed row takes its own', () => {
  const s = newSheet('S'); ['h', 'a', 'a', 'b', 'c'].forEach((v, i) => s.cells.set(key(i, 0), v));
  const plain = writeXlsx([s], 'T'), z = unzipSync(plain), p = 'xl/worksheets/sheet1.xml';
  void z; void p;
  const link = (n: number) => `<hyperlink ref="A${n}" location="S!Z${n}"/>`;
  return import('fflate').then(({ zipSync, strToU8 }) => {
    z[p] = strToU8(strFromU8(z[p]).replace(/(<\/sheetData>(?:<autoFilter[^>]*\/>)?)/, `$1<hyperlinks>${[3, 4, 5].map(link).join('')}</hyperlinks>`));
    const file = zipSync(z), book = readXlsx(file), c = bookCalc(() => book);
    expect(removeDuplicates(book[0], { r1: 0, c1: 0, r2: 4, c2: 0 }, true, (r, k) => c.value('S', r, k))).toBe(1);
    const out = strFromU8(unzipSync(mergeXlsx(file, writeXlsx(book, 'T'), book))[p]);
    const links = [...out.matchAll(/<hyperlink\b[^>]*>/g)].map(m => `${/ref="([^"]*)"/.exec(m[0])![1]}>${/location="([^"]*)"/.exec(m[0])![1]}`);
    expect(links).toEqual(['A3>S!Z4', 'A4>S!Z5']);
  });
});

it.each(['copy', 'cut'])('Sheets: %s and paste brings the formats, and a text code stays text', async how => {
  const s = newSheet('S'); s.cells.set(key(0, 0), '00123'); s.styles.set(key(0, 0), { fmt: 'text' }); s.cells.set(key(0, 1), '1.5'); s.styles.set(key(0, 1), { fmt: 'percent', b: true });
  const { openSheet, sheetInFront } = await import('../src/office/sheet');
  openSheet({ name: 'r.xlsx', bytes: writeXlsx([s], 'T') });
  const el = document.querySelector<HTMLElement>('.sheetapp')!, grid = el.querySelector<HTMLElement>('.grid')!;
  const kd = (k: string, o = {}) => grid.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
  const kinds = new Map<string, string>(), cd = { setData: (t: string, v: string) => { kinds.set(t, v); }, getData: (t: string) => kinds.get(t) ?? '' };
  const Clip = class extends Event { clipboardData: unknown; constructor(n: string, o: EventInit & { clipboardData?: unknown }) { super(n, { bubbles: true, cancelable: true, ...o }); this.clipboardData = o.clipboardData; } };
  vi.stubGlobal('ClipboardEvent', Clip);
  kd('ArrowRight', { shiftKey: true }); grid.dispatchEvent(new Clip(how, { clipboardData: cd }));
  kd('ArrowDown'); kd('ArrowDown'); kd('ArrowDown'); kd('ArrowLeft'); kd('ArrowLeft'); grid.dispatchEvent(new Clip('paste', { clipboardData: cd }));
  const got = sheetInFront()!.sheets[0], at = [...got.cells.keys()].filter(k => !k.startsWith('0,'));
  expect(at.length).toBe(2);
  expect(at.map(k => got.cells.get(k))).toEqual(['00123', '1.5']);
  expect(got.styles.get(at[0])?.fmt).toBe('text'); expect(got.styles.get(at[1])).toMatchObject({ fmt: 'percent', b: true });
  expect(got.cells.has(key(0, 0))).toBe(how === 'copy'); expect(got.styles.has(key(0, 0))).toBe(how === 'copy');
  document.querySelectorAll('.sheetapp, .dialog-wrap, .menu').forEach(e => e.remove()); vi.unstubAllGlobals();
});
