// @vitest-environment happy-dom
// Spilled answers in the Sheets grid: shown in the cells beside the formula, outlined when one of them is selected,
// the formula shown greyed for them, and not typed over by accident.
import { describe, it, expect, afterEach, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));

describe('spilled answers in the grid', () => {
  afterEach(() => { document.querySelectorAll('.sheetapp').forEach(e => e.remove()); });

  const open = async () => {
    const { openSheet } = await import('../src/office/sheet');
    const { newSheet } = await import('../src/office/sheet-io');
    const s = newSheet('Sheet1');
    ['3', '1', '2'].forEach((v, i) => s.cells.set(`${i},0`, v));
    s.cells.set('0,2', '=SORT(A1:A3)');
    openSheet(undefined, { id: 'Wspill', name: 'Book', book: [s] } as never);
    return { el: document.querySelector<HTMLElement>('.sheetapp')!, s };
  };
  const key = (el: HTMLElement, k: string) => el.querySelector<HTMLElement>('.grid')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

  it('shows the spilled values, outlines the block and greys the formula', async () => {
    const { el } = await open();
    /* a grid with room on screen (happy-dom lays nothing out), drawn again by a move */
    const grid = el.querySelector<HTMLElement>('.grid')!;
    Object.defineProperty(grid, 'clientWidth', { value: 900 }); Object.defineProperty(grid, 'clientHeight', { value: 500 });
    key(el, 'ArrowRight'); key(el, 'ArrowLeft');
    const texts = [...el.querySelectorAll<HTMLElement>('.gcells .cell')].map(c => c.textContent);
    expect(texts.filter(x => x === '1').length).toBe(2);
    expect(texts.filter(x => x === '3').length).toBe(2);
    key(el, 'ArrowRight'); key(el, 'ArrowRight'); key(el, 'ArrowDown');
    expect(el.querySelector('.fref')!.textContent).toBe('C2');
    const fin = el.querySelector<HTMLInputElement>('.finput')!;
    expect(fin.value).toBe('=SORT(A1:A3)');
    expect(fin.readOnly).toBe(true);
    expect(fin.classList.contains('ghost')).toBe(true);
    expect(el.querySelector('.spillbox')).not.toBeNull();
    key(el, 'ArrowUp'); key(el, 'ArrowLeft');
    expect(el.querySelector('.spillbox')).toBeNull();
    expect(fin.readOnly).toBe(false);
  }, 60_000);

  it('typing over a spilled cell is refused', async () => {
    const { el, s } = await open();
    key(el, 'ArrowRight'); key(el, 'ArrowRight'); key(el, 'ArrowDown');
    key(el, 'x');
    const inp = el.querySelector<HTMLInputElement>('.cedit');
    if (inp) { inp.value = 'x'; inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }
    expect(s.cells.has('1,2')).toBe(false);
    expect(document.body.textContent).toContain('C1');
  }, 60_000);

  it('a copied spilled cell pastes its value', async () => {
    const { el, s } = await open();
    const grid = el.querySelector<HTMLElement>('.grid')!;
    key(el, 'ArrowRight'); key(el, 'ArrowRight');
    const before = JSON.stringify([...s.cells]);
    /* copy C2 (spilled) and paste at E5 */
    key(el, 'ArrowDown');
    const data = new Map<string, string>();
    const clip = { setData: (t: string, v: string) => data.set(t, v), getData: (t: string) => data.get(t) ?? '' };
    const ce = new Event('copy', { bubbles: true }) as Event & { clipboardData: unknown }; Object.defineProperty(ce, 'clipboardData', { value: clip }); grid.dispatchEvent(ce);
    key(el, 'ArrowRight'); key(el, 'ArrowRight'); key(el, 'ArrowDown'); key(el, 'ArrowDown'); key(el, 'ArrowDown');
    const pe = new Event('paste', { bubbles: true }) as Event & { clipboardData: unknown }; Object.defineProperty(pe, 'clipboardData', { value: clip }); grid.dispatchEvent(pe);
    /* (the window works on its own copy of the workbook: what it holds is read from the formula bar) */
    void before; void s;
    expect(el.querySelector<HTMLInputElement>('.finput')!.value).toBe('2');
  }, 60_000);
});
