// @vitest-environment happy-dom
// A cell holding two lines (a wrapped cell from an .xlsx): opened in the formula bar or in the cell and left as it was,
// it stays exactly as it was, with nothing to undo and nothing unsaved; edited, it keeps its line break.
import { describe, it, expect, afterEach, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));

describe('a cell with two lines', () => {
  afterEach(() => { document.querySelectorAll('.sheetapp').forEach(e => e.remove()); });

  const open = async (held = 'first\nsecond') => {
    const { openSheet, sheetInFront, unsavedSheets } = await import('../src/office/sheet');
    const { newSheet } = await import('../src/office/sheet-io');
    const s = newSheet('Sheet1');
    s.cells.set('0,0', held);
    openSheet(undefined, { id: `W${Math.random()}`, name: 'Book', book: [s] } as never);
    const el = document.querySelector<HTMLElement>('.sheetapp')!, grid = el.querySelector<HTMLElement>('.grid')!;
    Object.defineProperty(grid, 'clientWidth', { value: 900 }); Object.defineProperty(grid, 'clientHeight', { value: 500 });
    const bar = el.querySelector<HTMLTextAreaElement>('.finput')!;
    const a1 = () => sheetInFront()!.sheets[0].cells.get('0,0');
    const press = (at: HTMLElement, k: string, more: KeyboardEventInit = {}) => at.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...more }));
    return { el, grid, bar, a1, press, unsaved: () => unsavedSheets().length > 0 };
  };

  it('shows both lines in the formula bar, and Enter with nothing typed changes nothing', async () => {
    const { bar, a1, press, unsaved } = await open();
    expect(bar.value).toBe('first\nsecond');
    bar.focus(); press(bar, 'Enter');
    expect(a1()).toBe('first\nsecond');
    expect(unsaved()).toBe(false);
  }, 60_000);

  it('a line break held as \\r\\n is left alone too', async () => {
    const { bar, a1, press, unsaved } = await open('first\r\nsecond');
    bar.focus(); bar.value = bar.value.replace(/\r\n/g, '\n'); press(bar, 'Enter');
    expect(a1()).toBe('first\r\nsecond');
    expect(unsaved()).toBe(false);
  }, 60_000);

  it('opened in the cell (F2) and left with Enter, it changes nothing', async () => {
    const { el, grid, a1, press, unsaved } = await open();
    press(grid, 'F2');
    const ed = el.querySelector<HTMLTextAreaElement>('.cedit')!;
    expect(ed.value).toBe('first\nsecond');
    press(ed, 'Enter');
    expect(a1()).toBe('first\nsecond');
    expect(unsaved()).toBe(false);
  }, 60_000);

  it('editing the second line in the formula bar keeps the line break', async () => {
    const { bar, a1, press, unsaved } = await open();
    bar.focus(); bar.value = 'first\nsecond line'; bar.dispatchEvent(new Event('input')); press(bar, 'Enter');
    expect(a1()).toBe('first\nsecond line');
    expect(unsaved()).toBe(true);
  }, 60_000);

  it('Alt+Enter in the cell starts a new line, as in Excel', async () => {
    const { el, grid, a1, press } = await open('one');
    press(grid, 'F2');
    const ed = el.querySelector<HTMLTextAreaElement>('.cedit')!;
    ed.setSelectionRange(3, 3); press(ed, 'Enter', { altKey: true });
    expect(el.querySelector('.cedit')).toBe(ed);
    ed.value += 'two'; press(ed, 'Enter');
    expect(a1()).toBe('one\ntwo');
  }, 60_000);
});
