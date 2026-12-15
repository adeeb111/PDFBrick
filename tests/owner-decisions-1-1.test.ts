// @vitest-environment happy-dom
// What Adeeb decided for 1.1: Excel's sort order, sheet protection kept to, a slide's own background kept under a new
// design, hidden slides left out of print and PDF.
import { describe, it, expect, afterEach, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { compareCells, columnValues } from '../src/office/sheet-data';
import { readXlsx, writeXlsx, newSheet, key, bookToJson, bookFromJson, type Sheet } from '../src/office/sheet-io';
import { mergeXlsx } from '../src/office/package';
import { locked, broken, passwordOk, isOn } from '../src/office/sheet-protect';
import { chosenPages, type PrintOpts } from '../src/app/print-layout';

describe("Excel's order", () => {
  /* as Excel itself sorted them */
  const excel = "_x|1a|a b|A1|A10|A2|ab|ac|a-c|ad|apple|con|coop|co-op|ONeil|O'Neil|resume|résumé|Zed".split('|');
  it('sorts words as Excel does', () => {
    expect([...excel].reverse().sort((a, b) => compareCells(a, b, false, 'en'))).toEqual(excel);
  });
  it('lists a filter\'s values in it, numbers by size', () => {
    const v: unknown[] = ['h', 10, 9, 'A2', 'A10', 100];
    expect(columnValues({ r1: 0, c1: 0, r2: 5, c2: 0 }, 0, r => String(v[r]), r => v[r])).toEqual(['9', '10', '100', 'A10', 'A2']);
  });
});

/* the protection Excel writes for the password "brick1", with column E and cell B2 unlocked */
const PROT = '<sheetProtection algorithmName="SHA-512" hashValue="fk/1vdwFDwXXwWd0xyhMF3QDkO/+zl4s9OqvLMR0OVp9JnU1OnwBJeWDaBNjtfLRh0Z5aPet+HBdcMfebFsX8A==" saltValue="f5RPmRfDJhTKYWcgR6vU9g==" spinCount="100000" sheet="1" objects="1" scenarios="1"/>';
function file(prot = PROT): Uint8Array {
  const s = newSheet('Prices'); [['Name', 'Price'], ['Pen', '3'], ['', '=B2*2']].forEach((row, r) => row.forEach((v, c) => { if (v) s.cells.set(key(r, c), v); }));
  s.styles.set(key(1, 1), { open: true }); s.styles.set(key(40, 4), { open: true });
  const z = unzipSync(writeXlsx([s], 'Prices')), p = 'xl/worksheets/sheet1.xml', id = /<c r="B2" s="(\d+)"/.exec(strFromU8(z[p]))![1];
  z[p] = strToU8(strFromU8(z[p]).replace('<sheetData>', `<cols><col min="5" max="5" width="9" style="${id}"/></cols><sheetData>`).replace('</sheetData>', `</sheetData>${prot}`));
  return zipSync(z);
}
const copy = (s: Sheet): Sheet => bookFromJson(JSON.parse(JSON.stringify(bookToJson([s]))))[0];

describe('a protected sheet', () => {
  it('knows its locked cells, and keeps them through a project', () => {
    const [s] = readXlsx(file());
    for (const x of [s, copy(s)]) expect([locked(x, 1, 0), locked(x, 1, 1), locked(x, 2, 1), locked(x, 60, 4), locked(x, 60, 5)]).toEqual([true, false, true, false, true]);
    expect(readXlsx(file(PROT.replace(' sheet="1"', '')))[0].protect).toBeUndefined();
  });
  it('lets only unlocked cells change', () => {
    const [was] = readXlsx(file()), now = (f: (s: Sheet) => void) => { const s = copy(was); f(s); return broken(was, s); };
    expect(now(s => { s.cells.set(key(1, 1), '5'); })).toBe(false);
    expect(now(s => { s.cells.set(key(9, 4), 'new'); })).toBe(false);
    expect(now(s => { s.cells.set(key(1, 0), 'Pencil'); })).toBe(true);
    expect(now(s => { s.cells.delete(key(2, 1)); })).toBe(true);
    expect(now(s => { s.styles.set(key(1, 1), { open: true, b: true }); })).toBe(true);
    expect(now(s => { s.colW.set(0, 300); })).toBe(true);
    expect(now(s => { s.moves = [{ row: true, at: 1, d: 1 }]; })).toBe(true);
    expect(now(s => { s.filter = { ref: 'A1:B3' }; })).toBe(true);
    /* what the protection allows */
    const [free] = readXlsx(file(PROT.replace('/>', ' formatColumns="0" insertRows="0"/>'))), s2 = copy(free); s2.colW.set(0, 300);
    expect(broken(free, s2)).toBe(false);
    const s3 = copy(free); s3.moves = [{ row: true, at: 1, d: 1 }]; expect(broken(free, s3)).toBe(false);
  });
  it('checks the password as Excel keeps it', async () => {
    const p = readXlsx(file())[0].protect!;
    expect(await passwordOk(p, 'brick1')).toBe(true);
    /* (a wrong one, without the hundred thousand turns) */
    expect(await passwordOk({ a: { ...p.a, spinCount: '10' } }, 'Brick1')).toBe(false);
    /* Excel 97's check value */
    expect(await passwordOk({ a: { sheet: '1', password: 'CE4B' } }, '')).toBe(false);
    expect(await passwordOk({ a: { sheet: '1', password: '83AF' } }, 'password')).toBe(true);
  }, 180_000);
  it('goes back into the file as it came, with typed cells still unlocked; taken off, it is gone', () => {
    const orig = file(), book = readXlsx(orig).map((s, i) => ({ ...s, from: i }));
    book[0].cells.set(key(1, 1), '7');
    const back = mergeXlsx(orig, writeXlsx(book, 'x'), book);
    expect(strFromU8(unzipSync(back)['xl/worksheets/sheet1.xml'])).toContain(PROT);
    const [again] = readXlsx(back); expect([again.cells.get(key(1, 1)), locked(again, 1, 1), locked(again, 1, 0)]).toEqual(['7', false, true]);
    /* a new file has it too */
    const [fresh] = readXlsx(writeXlsx(book, 'x')); expect([isOn(fresh), locked(fresh, 1, 1), locked(fresh, 80, 4), locked(fresh, 0, 0)]).toEqual([true, false, false, true]);
    book[0].protect = { ...book[0].protect!, off: true };
    expect(readXlsx(mergeXlsx(orig, writeXlsx(book, 'x'), book))[0].protect).toBeUndefined();
  });
});

describe('the grid of a protected sheet', () => {
  afterEach(() => { document.querySelectorAll('.sheetapp').forEach(e => e.remove()); });
  it('refuses typing and Delete on a locked cell, takes them on an unlocked one', async () => {
    const { openSheet } = await import('../src/office/sheet');
    const book = readXlsx(file());
    openSheet(undefined, { id: `W${Math.random()}`, name: 'Book', book } as never);
    const el = document.querySelector<HTMLElement>('.sheetapp')!, grid = el.querySelector<HTMLElement>('.grid')!;
    Object.defineProperty(grid, 'clientWidth', { value: 900 }); Object.defineProperty(grid, 'clientHeight', { value: 500 });
    const press = (k: string) => grid.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    const bar = () => el.querySelector<HTMLTextAreaElement>('textarea.finput, .fbar textarea')!.value;
    press('Delete'); expect(bar()).toBe('Name');
    press('x'); expect(el.querySelector('.cedit')).toBeNull();
    press('ArrowDown'); press('ArrowRight'); expect(bar()).toBe('3');
    press('Delete'); expect(bar()).toBe('');
  }, 60_000);
});

describe('hidden slides', () => {
  const o = (x: Partial<PrintOpts>) => ({ which: 'all', range: '', subset: 'all', reverse: false, hide: [1, 3], ...x }) as PrintOpts;
  it('are left out of a printout, unless the page is asked for by itself or every slide is hidden', () => {
    expect(chosenPages(o({}), 5, 0)).toEqual([0, 2, 4]);
    expect(chosenPages(o({ which: 'custom', range: '1-2' }), 5, 0)).toEqual([0]);
    expect(chosenPages(o({ which: 'current' }), 5, 1)).toEqual([1]);
    expect(chosenPages(o({ hide: [0, 1] }), 2, 0)).toEqual([0, 1]);
  });
  it('are not in the PDF that goes out, not even as hidden data; the deck keeps them', async () => {
    const { PDFDocument, decodePDFRawStream, PDFRawStream } = await import('pdf-lib'), { controller } = await import('../src/app/state'), { drawings } = await import('../src/draw/store'), { emptyPage } = await import('../src/draw/model');
    const H = await import('../src/office/hidden-slides'), d = await PDFDocument.create(); for (let i = 0; i < 3; i++) d.addPage([400 + i, 300]);
    const id = await controller.open('deck.pdf', await d.save());
    for (const i of [0, 1, 2]) drawings.change(id, i, p => { Object.assign(p, emptyPage()); p.texts.push({ id: `DT:${i}`, text: `Slide word${i}`, x: 40, y: 60, size: 14 }); if (i === 1) p.hidden = true; });
    expect(H.hiddenSlides(id)).toEqual([1]);
    const out = await PDFDocument.load(await H.withoutHidden(id, [1]));
    expect(out.getPages().map(p => p.getWidth())).toEqual([400, 402]);
    const all = out.context.enumerateIndirectObjects().map(([, o]) => (o instanceof PDFRawStream ? `${o.dict}${new TextDecoder('latin1').decode(decodePDFRawStream(o).decode())}` : String(o))).join(' ');
    expect(all).not.toContain('word1'); expect(all).not.toMatch(/MediaBox \[ 0 0 401 300 \][\s\S]{0,200}Contents/);
    expect(controller.current(id).pageCount).toBe(3); expect(drawings.page(id, 1).hidden).toBe(true);
    drawings.change(id, 0, p => { p.hidden = true; }); drawings.change(id, 2, p => { p.hidden = true; });
    expect(H.hiddenSlides(id)).toEqual([]);
  }, 60_000);
});

describe("a slide's own background", () => {
  const bg = (c: string) => ({ id: `CV:bg${c}`, x: 0, y: 0, w: 960, h: 540, fill: c });
  it('is told from one the whole deck has, whatever program wrote it on each slide', async () => {
    const { slidesToPptx, pptxToSlides } = await import('../src/office/pptx-io'), { emptyPage, sanitizePage } = await import('../src/draw/model');
    const pages = ['#112233', '#112233', '#AA0000', '#112233'].map(c => ({ ...emptyPage(), covers: [bg(c)] }));
    const got = pptxToSlides(slidesToPptx(pages, { w: 960, h: 540 }, 'x')).slides;
    expect(got.map(p => !!p.ownBg)).toEqual([false, false, true, false]);
    expect(sanitizePage(got[2])!.ownBg).toBe(true);
  });
});
