// @vitest-environment happy-dom
// The Sheets grid in both reading directions: in Arabic it is mirrored (column A on the right, row numbers on the
// right, scrolling towards the left), and the sums that place cells and find the cell under the pointer work for both.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { pointerFromStart, columnAt, visibleColumns, scrollFromStart, scrollLeftFor, defaultAlign, widthDrag, entryDir, pageRtl } from '../src/office/sheet-geom';

/* the sheet window needs none of the PDF engine */
vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));

/* columns 100 px wide, 52 of them */
const colX = (c: number) => c * 100;

describe('sheet grid geometry', () => {
  afterEach(() => { document.documentElement.dir = ''; });

  it('scroll counts from the start in both directions', () => {
    expect(scrollFromStart(250)).toBe(250);
    expect(scrollFromStart(-250)).toBe(250);
    expect(scrollFromStart(0)).toBe(0);
    expect(scrollLeftFor(300, false)).toBe(300);
    expect(scrollLeftFor(300, true)).toBe(-300);
    expect(scrollLeftFor(-5, true) === 0).toBe(true);
  });

  it('the visible columns are the same for a left-to-right and a right-to-left scroll of the same size', () => {
    expect(visibleColumns(0, 450, colX, 52)).toEqual({ c0: 0, c1: 5 });
    expect(visibleColumns(-0, 450, colX, 52)).toEqual({ c0: 0, c1: 5 });
    expect(visibleColumns(1050, 450, colX, 52)).toEqual(visibleColumns(-1050, 450, colX, 52));
    expect(visibleColumns(-1050, 450, colX, 52).c0).toBe(10);
  });

  it('the pointer finds the same column in English and in the mirrored grid', () => {
    /* grid on screen from x=20, 800 wide inside, no border; in English the pointer 170 px in, in Arabic 170 px in from the right */
    const box = { left: 20, clientLeft: 0, clientWidth: 800, scrollLeft: 0 };
    expect(pointerFromStart(190, box, false)).toBe(170);
    expect(pointerFromStart(20 + 800 - 170, box, true)).toBe(170);
    /* scrolled 300 px: English scrollLeft 300, Arabic -300 */
    expect(pointerFromStart(190, { ...box, scrollLeft: 300 }, false)).toBe(470);
    expect(pointerFromStart(650, { ...box, scrollLeft: -300 }, true)).toBe(470);
    /* a scrollbar on the left in the mirrored grid is inside clientLeft and does not shift the columns */
    expect(pointerFromStart(20 + 15 + 800 - 170, { ...box, clientLeft: 15 }, true)).toBe(170);
    expect(columnAt(170 - 46, colX, 52)).toBe(1);
    expect(columnAt(0, colX, 52)).toBe(0);
    expect(columnAt(99, colX, 52)).toBe(0);
    expect(columnAt(100, colX, 52)).toBe(1);
    expect(columnAt(1e9, colX, 52)).toBe(51);
  });

  it('text starts at the reading start and numbers sit at the reading end', () => {
    expect(defaultAlign('abc', false, false)).toBe('left');
    expect(defaultAlign(12, false, false)).toBe('right');
    expect(defaultAlign('abc', false, true)).toBe('right');
    expect(defaultAlign(12, false, true)).toBe('left');
    expect(defaultAlign(true, false, true)).toBe('center');
    expect(defaultAlign('#DIV/0!', true, false)).toBe('center');
    expect(defaultAlign(null, false, true)).toBe('right');
  });

  it('dragging a column edge widens it towards the end of the line', () => {
    expect(widthDrag(30, false)).toBe(30);
    expect(widthDrag(-30, true)).toBe(30);
  });

  it('formulas read left to right, other entries follow their text', () => {
    expect(entryDir('=SUM(A1:A3)')).toBe('ltr');
    expect(entryDir('  =A1')).toBe('ltr');
    expect(entryDir('مرحبا')).toBe('auto');
    expect(entryDir('')).toBe('auto');
  });

  it('knows the page direction', () => {
    expect(pageRtl()).toBe(false);
    document.documentElement.dir = 'rtl';
    expect(pageRtl()).toBe(true);
  });
});

describe('the sheet window in Arabic', () => {
  afterEach(() => { document.querySelectorAll('.sheetapp').forEach(e => e.remove()); document.documentElement.dir = ''; });

  const open = async () => {
    const { openSheet } = await import('../src/office/sheet');
    const { newSheet } = await import('../src/office/sheet-io');
    const s = newSheet('Sheet1'); s.cells.set('0,0', 'abc'); s.cells.set('0,1', '42');
    openSheet(undefined, { id: 'Wtest', name: 'Book', book: [s] } as never);
    return document.querySelector<HTMLElement>('.sheetapp')!;
  };

  it('places headers, cells and the selection from the inline start, and the formula bar follows its text', async () => {
    document.documentElement.dir = 'rtl';
    const el = await open();
    const a = el.querySelector<HTMLElement>('.ch[data-col="0"]')!;
    expect(a.getAttribute('style')).toMatch(/inset-inline-start:\s*46px/);
    expect(a.getAttribute('style')).not.toMatch(/(^|;)\s*left:/);
    const cells = [...el.querySelectorAll<HTMLElement>('.gcells .cell')];
    expect(cells.length).toBeGreaterThan(0);
    for (const c of cells) expect(c.getAttribute('dir')).toBe('auto');
    expect(el.querySelector('.grows')!.getAttribute('style')).toMatch(/inset-inline-start/);
    const fin = el.querySelector<HTMLInputElement>('.finput')!;
    fin.value = '=A1+1'; fin.dispatchEvent(new Event('input'));
    expect(fin.dir).toBe('ltr');
    fin.value = 'نص'; fin.dispatchEvent(new Event('input'));
    expect(fin.dir).toBe('auto');
  }, 60_000);

  it('Save opens a menu as wide as its words: placed from the end edge, it lets go of the start edge', async () => {
    for (const dir of ['ltr', 'rtl']) {
      document.documentElement.dir = dir;
      const el = await open(); el.querySelector<HTMLElement>('[data-c="saveas"]')!.click();
      const m = document.querySelector<HTMLElement>('.newmenu')!;
      if (dir === 'ltr') { expect(m.style.right).toMatch(/px$/); expect(m.style.left).toBe('auto'); } else expect(m.style.left).toMatch(/px$/);
      m.remove(); el.remove();
    }
  }, 60_000);
});
