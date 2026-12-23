// @vitest-environment happy-dom
// Sheets' Home tools, cells clicked into a formula, borders, row heights and the right-click menu's own choices.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));
const { newSheet, key, readXlsx, writeXlsx } = await import('../src/office/sheet-io');
const { openSheet, placeCss } = await import('../src/office/sheet');
const { shownText, bookCalc } = await import('../src/office/book-calc');

type S = ReturnType<typeof newSheet>;
let el: HTMLElement;
const $ = <T extends HTMLElement>(q: string) => el.querySelector<T>(q)!;
const show = (fill: (s: S) => void) => { const s = newSheet('S'); fill(s); openSheet(undefined, { name: 'w', book: [s] } as never); el = document.querySelector<HTMLElement>('.sheetapp')!; };
/* the middle of a cell (each 96 wide and 24 high, after the headings) */
const mouse = (type: string, r: number, c: number, o: PointerEventInit = {}) => { const at = { clientX: 46 + 96 * c + 40, clientY: 24 + 24 * r + 12, bubbles: true, cancelable: true, button: 0, ...o }; (type === 'pointerdown' ? $('.grid') : window).dispatchEvent(new PointerEvent(type, at)); };
const click = (r: number, c: number, o?: PointerEventInit) => { mouse('pointerdown', r, c, o); mouse('pointerup', r, c, o); };
const press = (c: string) => $(`[data-c="${c}"]`).click();
const type = (text: string) => { const i = $<HTMLTextAreaElement>('.cedit') ?? (() => { $('.grid').dispatchEvent(new KeyboardEvent('keydown', { key: text[0], bubbles: true, cancelable: true })); return $<HTMLTextAreaElement>('.cedit'); })(); i.value = i.value.length === 1 && text.length ? text : i.value + text; i.setSelectionRange(i.value.length, i.value.length); i.dispatchEvent(new Event('input')); return i; };
const key1 = (k: string) => $('.cedit').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const cell = (text: string) => [...el.querySelectorAll<HTMLElement>('.gcells .cell')].find(x => x.textContent === text)!;
/* (a window of a real size: without one only the first two rows are drawn) */
for (const [k, n] of [['clientWidth', 1200], ['clientHeight', 600]] as const) Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: () => n });
beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { document.querySelectorAll('.sheetapp, .dialog-wrap, .menu').forEach(e => e.remove()); });

it('a cell clicked after = goes into the formula, a drag puts in a range, and it is worked out', () => {
  show(s => { s.cells.set(key(3, 5), '4'); s.cells.set(key(4, 5), '5'); });
  click(5, 5); type('='); click(3, 5); expect($<HTMLTextAreaElement>('.cedit').value).toBe('=F4');
  click(4, 5); expect($<HTMLTextAreaElement>('.cedit').value).toBe('=F5');
  click(3, 5); type('+'); click(4, 5); expect($<HTMLTextAreaElement>('.cedit').value).toBe('=F4+F5');
  key1('Enter'); expect($('.gcells').textContent).toContain('9');
  click(0, 0); type('=SUM('); mouse('pointerdown', 3, 5); mouse('pointermove', 4, 5); mouse('pointerup', 4, 5);
  expect($<HTMLTextAreaElement>('.cedit').value).toBe('=SUM(F4:F5');
  click(5, 0, { button: 0 }); key1('Escape');
});
it('a finished formula, or words, are kept by a click elsewhere', () => {
  show(s => { s.cells.set(key(0, 0), '4'); });
  click(1, 0); type('=A1*2'); click(5, 5); expect($('.cedit')).toBeNull(); expect(cell('8')).toBeTruthy();
  click(2, 0); type('a (b,'); click(5, 5); expect(cell('a (b,')).toBeTruthy();
});
it('an arrow key points at a cell from the one being typed in', () => {
  show(s => { s.cells.set(key(0, 0), '4'); s.cells.set(key(1, 0), '5'); });
  click(2, 0); type('='); key1('ArrowUp'); key1('ArrowUp'); expect($<HTMLTextAreaElement>('.cedit').value).toBe('=A1');
  type('*'); key1('ArrowUp'); key1('Enter'); expect($('.gcells').textContent).toContain('20');
});
it('the lines between the cells are drawn both ways', () => {
  show(() => undefined); const d = $('.glines path').getAttribute('d')!;
  expect(d.match(/V/g)!.length).toBeGreaterThan(0); expect(d.match(/H/g)!.length).toBeGreaterThan(0);
});
it('underline, wrap and the middle show, and the row grows for the text and goes back', () => {
  show(s => { s.cells.set(key(0, 0), 'a long text that has to wrap over lines'); });
  click(0, 0); press('u'); press('wrap'); press('vmid');
  const h = () => $('[data-row="0"]').style.height;
  expect($('.cell').style.cssText).toContain('underline'); expect(parseInt(h())).toBeGreaterThan(48); expect(placeCss('center', 60, '')).toContain('align-content:center');
  press('wrap'); expect(h()).toBe('24px');
});
it('decimals are added and taken away, in the cell\'s own currency too', () => {
  show(s => { s.cells.set(key(0, 0), '1234.5'); s.cells.set(key(1, 0), '2'); s.styles.set(key(1, 0), { fmt: 'currency', cur: 'EUR' }); });
  click(0, 0); press('decup'); expect($('.cell').textContent).toBe('1234.50'); press('decdown'); press('decdown'); expect($('.cell').textContent).toMatch(/^123[45]$/);
  click(1, 0); press('decup'); expect(cell('€2.000')).toBeTruthy();
});
it('borders go round, between and off, and none is left on the cell next to them', async () => {
  show(s => { s.cells.set(key(1, 1), 'x'); });
  const lines = (r: number, c: number) => { click(r, c); return el.querySelectorAll('.cell[style*="box-shadow"]').length; };
  mouse('pointerdown', 1, 1); mouse('pointermove', 2, 2); mouse('pointerup', 2, 2);
  const go = async (v: string) => { press('borders'); await vi.waitFor(() => expect(document.querySelector('.bmenu')).not.toBeNull()); document.querySelector<HTMLElement>(`.bmenu [data-k="${v}"]`)!.click(); };
  await go('all'); expect(lines(5, 5)).toBe(4);
  mouse('pointerdown', 1, 1); mouse('pointerup', 1, 1); await go('none'); expect(lines(5, 5)).toBe(3);
});
it('right-click offers what can be done with cells, rows and columns, and keeps the selection', () => {
  show(s => { s.cells.set(key(1, 1), 'x'); });
  const menu = () => { const out: { label: string; run: () => void }[] = []; $('.grid').dispatchEvent(new CustomEvent('pb-menu', { detail: out })); return out; };
  mouse('pointerdown', 1, 1); mouse('pointermove', 3, 3); mouse('pointerup', 3, 3); click(2, 2, { button: 2 });
  expect($('.gsel').style.height).toBe('72px');
  expect(menu().map(x => x.label)).toEqual(expect.arrayContaining(['Insert row above', 'Delete column', 'Clear contents', 'Borders', 'Sort A to Z', 'Filter']));
  menu().find(x => x.label === 'Clear contents')!.run(); expect(cell('x')).toBeUndefined();
});
it('row heights, fonts and decimals come back from the saved Excel file', () => {
  const s = newSheet('S'); s.cells.set(key(0, 0), '2'); s.rowH = [[0, 30]];
  s.styles.set(key(0, 0), { u: true, wrap: true, va: 'center', font: 'Georgia', size: 20, fmt: 'currency', cur: 'EUR', xl: { code: '#,##0.000 [$EUR]', fmt: 'currency' } });
  const [b] = readXlsx(writeXlsx([s], 'w')), st = b.styles.get(key(0, 0))!;
  expect(b.rowH).toEqual([[0, 30]]); expect(st).toMatchObject({ u: true, wrap: true, va: 'center', font: 'Georgia', size: 20, cur: 'EUR' });
  expect(shownText(bookCalc(() => [b]), b, 0, 0)).toBe('€2.000');
});
