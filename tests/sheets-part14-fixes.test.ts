// @vitest-environment happy-dom
// Fixes from the testers of Sheets Part 14: sparklines drawn from cells on their own sheet, moving with rows and
// printed past the typed cells; page breaks and the header kept when saved into the original; fit to the page width
// staying one page wide; frozen panes drawing merged cells, sparklines and filter buttons; a whole spill copied as its
// formula.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { newSheet, key, readXlsx, writeXlsx } from '../src/office/sheet-io';
import { mergeXlsx } from '../src/office/package';

vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));

describe('printing and saving', () => {
  it('page breaks and the header changed here are saved into the original', () => {
    const s = newSheet('S'); s.cells.set(key(0, 0), 'x'); s.print = { grid: true, breaks: [5], head: '&COld' };
    const orig = writeXlsx([s], 't'), book = readXlsx(orig);
    book[0].print = { ...book[0].print, breaks: [9], colBreaks: [2] }; delete book[0].print!.head;
    const back = readXlsx(mergeXlsx(orig, writeXlsx(book, 't'), book))[0].print!;
    expect(back.breaks).toEqual([9]);
    expect(back.colBreaks).toEqual([2]);
    expect(back.head).toBeUndefined();
  });
  it('fitted to the page width prints one page wide, whatever the number of columns', async () => {
    const { spreadsheetToPdf, printNotes } = await import('../src/office/sheet');
    for (const n of [20, 33, 40, 41]) {
      const s = newSheet('S'); for (let c = 0; c < n; c++) s.cells.set(key(0, c), String(c)); s.print = { fitW: 1, fitH: 0 };
      await spreadsheetToPdf({ name: 'a.xlsx', bytes: writeXlsx([s], 't') });
      expect(printNotes).toEqual([]);
    }
  }, 60_000);
  it('a sparkline past the typed cells is printed', async () => {
    const { spreadsheetToPdf } = await import('../src/office/sheet');
    const make = (spark: boolean) => { const s = newSheet('S'); s.cells.set(key(0, 0), '1'); s.cells.set(key(0, 1), '3'); if (spark) s.sparks = [{ ref: 'D1', src: 'A1:B1', type: 'line' }]; return writeXlsx([s], 't'); };
    const a = await spreadsheetToPdf({ name: 'a.xlsx', bytes: make(false) }), b = await spreadsheetToPdf({ name: 'a.xlsx', bytes: make(true) });
    expect(b.length).toBeGreaterThan(a.length);
  }, 60_000);
});

describe('the grid', () => {
  afterEach(() => { document.querySelectorAll('.sheetapp').forEach(e => e.remove()); });
  const key2 = (el: HTMLElement, k: string, shift = false) => el.querySelector<HTMLElement>('.grid')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true }));
  const open = async (setup: (s: ReturnType<typeof newSheet>) => void) => {
    const { openSheet } = await import('../src/office/sheet');
    const s = newSheet('Sheet1'); setup(s);
    openSheet(undefined, { id: `W${Math.random()}`, name: 'Book', book: [s] } as never);
    const el = document.querySelector<HTMLElement>('.sheetapp')!, grid = el.querySelector<HTMLElement>('.grid')!;
    Object.defineProperty(grid, 'clientWidth', { value: 900 }); Object.defineProperty(grid, 'clientHeight', { value: 500 });
    key2(el, 'ArrowRight'); key2(el, 'ArrowLeft');
    return el;
  };

  it('a sparkline drawing cells on its own sheet shows', async () => {
    const el = await open(s => { ['1', '3', '2'].forEach((v, c) => s.cells.set(key(0, c), v)); s.sparks = [{ ref: 'E1', src: 'A1:C1', type: 'line' }]; });
    expect(el.querySelector('.gcells svg.spark')).not.toBeNull();
  }, 60_000);
  it('frozen rows draw merged cells whole, sparklines, and their filter buttons', async () => {
    const el = await open(s => {
      s.cells.set(key(0, 0), 'A long merged title'); s.merges = ['A1:C1']; s.freeze = true;
      s.cells.set(key(1, 0), 'h1'); s.cells.set(key(1, 1), 'h2'); s.filter = { ref: 'A2:B9' }; s.split = { rows: 2, cols: 0 };
      ['1', '2'].forEach((v, c) => s.cells.set(key(2, c), v)); s.sparks = [{ ref: 'D1', src: 'A3:B3', type: 'column' }];
    });
    const frozen = [...el.querySelectorAll<HTMLElement>('.cell.frozen')];
    const title = frozen.find(c => c.textContent === 'A long merged title')!;
    expect(title.style.width).toBe('288px');
    expect(frozen.filter(c => /left:\s*(142|238)px/.test(c.getAttribute('style') ?? '') && /top:\s*24px/.test(c.getAttribute('style') ?? ''))).toHaveLength(0);
    expect(el.querySelector('.cell.frozen svg.spark')).not.toBeNull();
    expect(el.querySelectorAll('.fbtn')).toHaveLength(2);
  }, 60_000);
  it('a whole spill copied pastes as its formula, which spills again', async () => {
    const el = await open(s => { s.cells.set(key(0, 0), '=SEQUENCE(3)'); });
    const grid = el.querySelector<HTMLElement>('.grid')!;
    key2(el, 'ArrowDown', true); key2(el, 'ArrowDown', true);
    const data = new Map<string, string>(), clip = { setData: (t: string, v: string) => data.set(t, v), getData: (t: string) => data.get(t) ?? '' };
    const ce = new Event('copy', { bubbles: true }); Object.defineProperty(ce, 'clipboardData', { value: clip }); grid.dispatchEvent(ce);
    key2(el, 'ArrowRight'); key2(el, 'ArrowRight');
    const pe = new Event('paste', { bubbles: true }); Object.defineProperty(pe, 'clipboardData', { value: clip }); grid.dispatchEvent(pe);
    const texts = [...el.querySelectorAll<HTMLElement>('.gcells .cell')].map(c => c.textContent);
    expect(texts.filter(x => x === '#SPILL!')).toHaveLength(0);
    expect(texts.filter(x => x === '3')).toHaveLength(2);
  }, 60_000);
});

describe('sparklines move with rows', () => {
  afterEach(() => { document.querySelectorAll('.sheetapp').forEach(e => e.remove()); });
  it('a row inserted above moves the sparkline and the cells it draws', async () => {
    const { openSheet } = await import('../src/office/sheet');
    const s = newSheet('Sheet1'); ['1', '3'].forEach((v, c) => s.cells.set(key(0, c), v)); s.sparks = [{ ref: 'D1', src: 'A1:B1', type: 'line' }];
    openSheet(undefined, { id: 'Wsp', name: 'Book', book: [s] } as never);
    const el = document.querySelector<HTMLElement>('.sheetapp')!, grid = el.querySelector<HTMLElement>('.grid')!;
    Object.defineProperty(grid, 'clientWidth', { value: 900 }); Object.defineProperty(grid, 'clientHeight', { value: 500 });
    el.querySelector<HTMLElement>('[data-c="rowins"]')!.click();
    const cell = [...el.querySelectorAll<HTMLElement>('.gcells .cell')].find(c => c.querySelector('svg.spark'))!;
    expect(cell).toBeTruthy();
    /* row 2 now (the header row is 24 px, each row 24 px) */
    expect(cell.getAttribute('style')).toMatch(/top:\s*48px/);
    expect(cell.querySelector('polyline')).not.toBeNull();
  }, 60_000);
});
