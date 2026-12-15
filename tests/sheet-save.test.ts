// @vitest-environment happy-dom
// Sheets saving, as the 1.1 black-box test asked (2026-12-14): a Save button that saves where Ctrl+S does, a mark that
// says saved or not, Ctrl+S on a CSV that saves the CSV in place (asking first only when something would be left
// out), and Close with unsaved work offering Save, Don't save and Cancel. Also cells with two lines show both.
import { describe, it, expect, afterEach, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));
const written: { path: string; bytes: Uint8Array; stamp?: string }[] = [];
vi.mock('../src/app/native', async orig => ({ ...(await orig<object>()), isTauri: () => true, saveToPath: async (path: string, bytes: Uint8Array, _o: boolean, stamp?: string) => { written.push({ path, bytes, stamp }); return 'S2'; } }));

const enc = (s: string) => new TextEncoder().encode(s);
const tick = () => new Promise(r => setTimeout(r, 0));

describe('saving in Sheets', () => {
  afterEach(() => { document.querySelectorAll('.sheetapp, .dialog-wrap, .menu').forEach(e => e.remove()); written.length = 0; });

  const openCsv = async (text: string, name = 'people.csv') => {
    const { openSheet, sheetInFront } = await import('../src/office/sheet');
    const { readTable } = await import('../src/office/delimited');
    const bytes = enc(text);
    openSheet({ name, bytes }, undefined, { table: readTable(bytes, name), csv: { path: `C:\\work\\${name}`, stamp: 'S1' } });
    const el = document.querySelector<HTMLElement>('.sheetapp')!, grid = el.querySelector<HTMLElement>('.grid')!;
    Object.defineProperty(grid, 'clientWidth', { value: 900 }); Object.defineProperty(grid, 'clientHeight', { value: 500 });
    const bar = el.querySelector<HTMLTextAreaElement>('.finput')!;
    const type = (v: string) => { bar.focus(); bar.value = v; bar.dispatchEvent(new Event('input')); bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); };
    const mark = () => el.querySelector('.sstate')!.textContent;
    return { el, grid, type, mark, book: () => sheetInFront()!.sheets };
  };

  it('has a Save button beside Save as, and a mark that says saved or not', async () => {
    const { el, type, mark } = await openCsv('Name,Amount\r\nAda,5\r\n');
    expect(el.querySelector('[data-c="save"]')?.textContent).toBe('Save');
    expect(el.querySelector('[data-c="saveas"]')).toBeTruthy();
    expect(mark()).toBe('Saved');
    type('Bea');
    expect(mark()).toBe('Unsaved changes');
  }, 60_000);

  it('Save writes the CSV back in place, in its own shape, with nothing to ask when nothing is lost', async () => {
    const { el, type, mark } = await openCsv('Name;Amount\r\nAda;1,5\r\n', 'eu.csv');
    type('Bea');
    el.querySelector<HTMLElement>('[data-c="save"]')!.click();
    await vi.waitFor(() => expect(written).toHaveLength(1));
    expect(document.querySelector('.dialog-wrap')).toBeNull();
    expect(written[0].path).toBe('C:\\work\\eu.csv');
    expect(written[0].stamp).toBe('S1');
    /* the separator and the decimal comma of the file are kept; no byte order mark is added to a file without one */
    expect(new TextDecoder().decode(written[0].bytes)).toBe('Bea;Amount\r\nAda;1,5');
    await vi.waitFor(() => expect(mark()).toBe('Saved'));
  }, 60_000);

  it('Ctrl+S on a CSV saves it too; a formula is said to be left out first', async () => {
    const { grid, type } = await openCsv('a,b\r\n1,2\r\n');
    type('=1+1');
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await vi.waitFor(() => expect(document.querySelector('.dialog-wrap')).toBeTruthy());
    expect(document.querySelector('.dialog-wrap')!.textContent).toContain('formulas (their results are kept)');
    document.querySelector<HTMLElement>('.dialog-wrap .primary')!.click();
    await vi.waitFor(() => expect(written).toHaveLength(1));
    expect(new TextDecoder().decode(written[0].bytes)).toBe('2,b\r\n1,2');
  }, 60_000);

  it('Close with unsaved changes offers Save, Don\'t save and Cancel', async () => {
    const { el, type } = await openCsv('a\r\n1\r\n');
    type('2');
    el.querySelector<HTMLElement>('.sgroup [data-c="close"]')!.click();
    await vi.waitFor(() => expect(document.querySelector('.dialog-wrap')).toBeTruthy());
    const dlg = document.querySelector<HTMLElement>('.dialog-wrap')!;
    expect(dlg.textContent).toContain('has unsaved changes');
    expect(dlg.querySelector('[data-also]')?.textContent).toBe("Don't save");
    expect(dlg.querySelector('.primary')?.textContent).toBe('Save');
    /* Cancel keeps the window */
    dlg.querySelector<HTMLElement>('[data-x]')!.click(); await tick();
    expect(el.isConnected).toBe(true);
    /* Save saves, then closes */
    el.querySelector<HTMLElement>('.sgroup [data-c="close"]')!.click();
    await vi.waitFor(() => expect(document.querySelector('.dialog-wrap')).toBeTruthy());
    document.querySelector<HTMLElement>('.dialog-wrap .primary')!.click();
    await vi.waitFor(() => expect(el.isConnected).toBe(false));
    expect(written).toHaveLength(1);
  }, 60_000);

  it("Don't save closes without writing", async () => {
    const { el, type } = await openCsv('a\r\n1\r\n');
    type('2');
    el.querySelector<HTMLElement>('.sgroup [data-c="close"]')!.click();
    await vi.waitFor(() => expect(document.querySelector('.dialog-wrap [data-also]')).toBeTruthy());
    document.querySelector<HTMLElement>('.dialog-wrap [data-also]')!.click();
    await vi.waitFor(() => expect(el.isConnected).toBe(false));
    expect(written).toHaveLength(0);
  }, 60_000);
});

describe('what a CSV leaves out', () => {
  it('names the other sheets, formulas, formatting, merged cells and charts; text starting = is no formula', async () => {
    const { csvLosses, joinList } = await import('../src/office/sheet-csv');
    const { newSheet } = await import('../src/office/sheet-io');
    const a = newSheet('A');
    a.cells.set('0,0', '=SUM(B1)'); a.cells.set('1,0', '=text'); a.styles.set('1,0', { fmt: 'text' });
    expect(csvLosses([a], 0)).toEqual(['formulas (their results are kept)']);
    a.cells.delete('0,0');
    expect(csvLosses([a], 0)).toEqual([]);
    a.styles.set('2,2', { b: true }); a.merges = ['A1:B1']; a.charts = [{} as never];
    expect(csvLosses([a, newSheet('B')], 0)).toEqual(['the other sheets', 'formatting', 'merged cells', 'charts and pictures']);
    expect(joinList(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('a cell with two lines', () => {
  it('shows both lines in the row, closer together; a one-line cell is left as it was', async () => {
    const { linesCss } = await import('../src/office/sheet');
    expect(linesCss('one', false, 96, 24)).toBe('');
    expect(linesCss('first\nsecond', false, 96, 24)).toContain('white-space:pre-wrap');
    expect(linesCss('first\nsecond', false, 96, 24)).toContain('line-height:12px');
    /* a wrapped cell with more words than its width holds */
    expect(linesCss('a long sentence that does not fit', true, 96, 24)).toContain('line-height:12px');
    /* a taller (merged) cell has room for each line at the usual spacing */
    expect(linesCss('a\nb', false, 96, 48)).toContain('line-height:18px');
  });

  it('keeps Excel\'s Wrap text when the workbook is read and written', async () => {
    const { newSheet, writeXlsx, readXlsx } = await import('../src/office/sheet-io');
    const s = newSheet('S'); s.cells.set('0,0', 'a\nb'); s.styles.set('0,0', { wrap: true });
    const back = readXlsx(writeXlsx([s], 'Book', () => 'a\nb'));
    expect(back[0].styles.get('0,0')?.wrap).toBe(true);
  });
});
