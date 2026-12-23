// @vitest-environment happy-dom
// Sheets: what is typed in the formula bar goes into its own cell however the bar is left, and Save as another Excel
// file makes that the workbook's file.
import { describe, it, expect, afterEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));
const H = vi.hoisted(() => ({ written: [] as { path: string; bytes: Uint8Array; stamp?: string }[], next: '', slow: null as Promise<void> | null, fail: false }));
vi.mock('../src/app/native', async orig => ({ ...(await orig<object>()), isTauri: () => true, fileOwner: async () => undefined, claimFile: async () => false, fileStamp: async () => undefined,
  saveToPath: async (path: string, bytes: Uint8Array, _o: boolean, stamp?: string) => { H.written.push({ path, bytes, stamp }); return 'S9'; },
  pickSave: async () => ({ token: 't', path: H.next, kind: H.next.split('.').pop() }),
  writePlace: async (p: { path: string }, bytes: Uint8Array, got?: { stamp?: string }) => { if (H.slow) await H.slow; if (H.fail) throw new Error('disk full'); H.written.push({ path: p.path, bytes }); if (got) got.stamp = 'NEW'; return p.path; } }));

const { openSheet, sheetInFront, unsavedSheets } = await import('../src/office/sheet');
const { newSheet } = await import('../src/office/sheet-io');
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
const open = (origin?: { path: string; stamp: string }) => {
  const s = newSheet('Sheet1'); s.cells.set('0,0', '100'); s.cells.set('2,2', 'KEEP ME');
  openSheet(undefined, { id: 'W1', name: 'Budget', book: [s] }, origin ? { origin: { ...origin, kind: 'xlsx', shown: 'Budget.xlsx' } } : {});
  const el = document.querySelector<HTMLElement>('.sheetapp')!, grid = el.querySelector<HTMLElement>('.grid')!, bar = el.querySelector<HTMLTextAreaElement>('.finput')!;
  Object.defineProperty(grid, 'clientWidth', { value: 900 }); Object.defineProperty(grid, 'clientHeight', { value: 500 });
  const key = (k: string, on: HTMLElement = grid, more = {}) => on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
  const type = (v: string) => { bar.focus(); bar.value = v; bar.dispatchEvent(new Event('input')); };
  const cell = (r: number, c: number) => sheetInFront()!.sheets[0].cells.get(`${r},${c}`);
  return { el, grid, bar, key, type, cell };
};
afterEach(() => { document.querySelectorAll('.sheetapp, .dialog-wrap, .menu').forEach(e => e.remove()); H.written.length = 0; H.slow = null; H.fail = false; });

describe('the formula bar', () => {
  it('keeps what was typed when another cell is clicked, and then shows that cell', () => {
    const { grid, bar, type, cell, key } = open();
    type('200');
    grid.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 46 + 96 * 2 + 10, clientY: 24 + 24 * 2 + 5 }));
    expect(cell(0, 0)).toBe('200');
    expect(document.activeElement).not.toBe(bar);
    bar.focus(); key('Enter', bar);
    expect([...sheetInFront()!.sheets[0].cells]).toEqual([['0,0', '200'], ['2,2', 'KEEP ME']]);
  });
  it('shows the cell gone to after a look in the bar without typing', () => {
    const { bar, key, cell } = open();
    bar.focus(); key('ArrowDown'); bar.blur();
    expect(bar.value).toBe('');
    bar.focus(); key('Enter', bar);
    expect(cell(1, 0) ?? '').toBe('');
  });
  it('is in the file saved by Save, and by Ctrl+S in the bar', async () => {
    const { el, bar, type, cell, key } = open({ path: 'C:\\w\\Budget.xlsx', stamp: 'S1' });
    type('200'); expect(unsavedSheets()).toEqual(['Budget']);
    el.querySelector<HTMLElement>('[data-c="save"]')!.click();
    await vi.waitFor(() => expect(H.written).toHaveLength(1));
    expect(cell(0, 0)).toBe('200');
    type('300'); key('s', bar, { ctrlKey: true });
    await vi.waitFor(() => expect(H.written).toHaveLength(2));
    expect(cell(0, 0)).toBe('300');
  });
  it('counts as unsaved when the window is closed; Escape drops it', async () => {
    const { el, bar, type, cell, key } = open();
    type('x'); key('Escape', bar); expect(cell(0, 0)).toBe('100'); expect(unsavedSheets()).toEqual([]);
    type('a long note');
    el.querySelector<HTMLElement>('.sgroup [data-c="close"]')!.click();
    await vi.waitFor(() => expect(document.querySelector('.dialog-wrap')).toBeTruthy());
    expect(el.isConnected).toBe(true);
  });
  it('goes into the sheet it was begun in', () => {
    const { el, type } = open();
    el.querySelector<HTMLElement>('[data-c="addsheet"]')!.click();
    el.querySelector<HTMLElement>('footer [data-sheet="0"]')!.click();
    type('first sheet');
    el.querySelector<HTMLElement>('footer [data-sheet="1"]')!.click();
    expect(sheetInFront()!.sheets.map(s => s.cells.get('0,0'))).toEqual(['first sheet', undefined]);
  });
});

describe('an entry still being typed in the cell', () => {
  const inCell = (v: string) => { const o = open({ path: 'C:\\w\\Budget.xlsx', stamp: 'S1' }); o.key('F2'); const ed = o.el.querySelector<HTMLTextAreaElement>('.cedit')!; ed.value = v; ed.dispatchEvent(new Event('input')); return { ...o, ed }; };
  const inFile = async (b: Uint8Array) => { const { unzipSync, strFromU8 } = await import('fflate'), z = unzipSync(b); return Object.keys(z).filter(k => /sheet1|sharedStrings/.test(k)).map(k => strFromU8(z[k])).join(''); };
  it('is saved by Ctrl+S', async () => {
    const { ed, key } = inCell('777'); key('s', ed, { ctrlKey: true });
    await vi.waitFor(() => expect(H.written).toHaveLength(1));
    expect(await inFile(H.written[0].bytes)).toContain('777');
  });
  it('is in the file written by Save as', async () => {
    const { el } = inCell('777'); H.next = 'C:\\w\\Two.xlsx';
    el.querySelector<HTMLElement>('[data-c="saveas"]')!.click(); document.querySelector<HTMLElement>('.newmenu [data-k="xlsx"]')!.click();
    await vi.waitFor(() => expect(H.written).toHaveLength(1));
    expect(await inFile(H.written[0].bytes)).toContain('777');
  });
  it('is asked about by Close', async () => {
    const { el } = inCell('777'); el.querySelector<HTMLElement>('.sgroup [data-c="close"]')!.click();
    await vi.waitFor(() => expect(document.querySelector('.dialog-wrap')).toBeTruthy());
    expect(el.isConnected).toBe(true);
  });
});

describe('Save as, then Ctrl+S', () => {
  const saveAs = async (el: HTMLElement, kind: string, path: string) => { H.next = path; const n = H.written.length; el.querySelector<HTMLElement>('[data-c="saveas"]')!.click(); document.querySelector<HTMLElement>(`.newmenu [data-k="${kind}"]`)!.click(); await vi.waitFor(() => expect(H.written).toHaveLength(n + 1)); await tick(30); };
  it('saves into the new Excel file', async () => {
    const { el, key, type } = open({ path: 'C:\\w\\Budget.xlsx', stamp: 'S1' });
    await saveAs(el, 'xlsx', 'C:\\w\\Plan B.xlsx');
    expect(el.querySelector<HTMLInputElement>('.sname')!.value).toBe('Plan B');
    type('5'); key('s', el.querySelector<HTMLElement>('.grid')!, { ctrlKey: true });
    await vi.waitFor(() => expect(H.written).toHaveLength(2));
    expect(H.written[1]).toMatchObject({ path: 'C:\\w\\Plan B.xlsx', stamp: 'NEW' });
  });
  it('a new workbook saved once has its file; a CSV copy moves nothing', async () => {
    const { el, key, type } = open();
    await saveAs(el, 'xlsx', 'C:\\w\\New.xlsx');
    await saveAs(el, 'csv', 'C:\\w\\New.csv');
    type('5'); key('s', el.querySelector<HTMLElement>('.grid')!, { ctrlKey: true });
    await vi.waitFor(() => expect(H.written).toHaveLength(3));
    expect(H.written[2].path).toBe('C:\\w\\New.xlsx');
  });
});

describe('Tab and Enter', () => {
  it('Enter after a row filled with Tab goes to the start of the next row; after a click or an arrow it goes down', () => {
    const { grid, key } = open();
    const put = (v: string, then: string) => { key(v); const ed = grid.querySelector<HTMLTextAreaElement>('.cedit')!; ed.value = v; key(then, ed); };
    put('a', 'Tab'); put('b', 'Tab'); put('c', 'Enter'); put('d', 'Tab'); put('e', 'Enter'); put('f', 'Enter'); put('g', 'Tab'); key('ArrowRight'); put('h', 'Enter'); put('i', 'Enter');
    const c = sheetInFront()!.sheets[0].cells;
    expect(['0,0', '0,1', '0,2', '1,0', '1,1', '2,0', '3,0', '3,2', '4,2'].map(k => c.get(k)).join('')).toBe('abcdefghi');
  });
});

describe('Tab, away and back', () => {
  it('Enter goes down after a click elsewhere and a click back on the cell Tab ended on', () => {
    const { grid, key } = open();
    const at = (r: number, c: number) => grid.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 46 + 96 * c + 10, clientY: 24 + 24 * r + 5 }));
    key('Tab'); key('Tab'); at(5, 0); at(0, 2); key('Enter'); key('x'); key('Enter', grid.querySelector<HTMLElement>('.cedit')!);
    const c = sheetInFront()!.sheets[0].cells; expect(c.get('1,2')).toBe('x'); expect(c.get('1,0')).toBeUndefined();
  });
});

describe('while Save as is still writing', () => {
  const inFile = async (b: Uint8Array) => { const { unzipSync, strFromU8 } = await import('fflate'), z = unzipSync(b); return Object.keys(z).filter(k => /sheet1|sharedStrings/.test(k)).map(k => strFromU8(z[k])).join(''); };
  const begin = async (origin = true) => {
    const o = open(origin ? { path: 'C:\\w\\Budget.xlsx', stamp: 'S1' } : undefined); let go = () => {}; H.slow = new Promise<void>(r => { go = r; }); H.next = 'C:\\w\\Two.xlsx';
    o.type('200'); o.el.querySelector<HTMLElement>('[data-c="saveas"]')!.click(); document.querySelector<HTMLElement>('.newmenu [data-k="xlsx"]')!.click(); await tick(60);
    return { ...o, go };
  };
  it('counts as unsaved, and closing asks', async () => {
    const { el, go } = await begin();
    expect(unsavedSheets()).toEqual(['Budget']);
    el.querySelector<HTMLElement>('.sgroup [data-c="close"]')!.click(); await vi.waitFor(() => expect(document.querySelector('.dialog-wrap')).toBeTruthy()); expect(el.isConnected).toBe(true); go();
  });
  it('a write that fails leaves it unsaved', async () => {
    const { el, go } = await begin(); H.fail = true; go(); await tick(60);
    expect(H.written).toHaveLength(0); expect(el.isConnected).toBe(true); expect(unsavedSheets()).toEqual(['Budget']);
  });
  for (const origin of [true, false]) it(`Ctrl+S waits, then writes the newer work into the new file${origin ? '' : ' (a new workbook)'}`, async () => {
    const { grid, key, type, go } = await begin(origin);
    type('300'); key('s', grid, { ctrlKey: true }); await tick(60); expect(H.written).toHaveLength(0);
    go(); await vi.waitFor(() => expect(H.written).toHaveLength(2));
    expect(H.written.map(w => w.path)).toEqual(['C:\\w\\Two.xlsx', 'C:\\w\\Two.xlsx']);
    expect(await inFile(H.written[0].bytes)).toContain('200'); expect(await inFile(H.written[1].bytes)).toContain('300');
    await vi.waitFor(() => expect(unsavedSheets()).toEqual([]));
  });
});
