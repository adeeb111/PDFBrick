// @vitest-environment happy-dom
// What a new user met in the first hour (the hunt before 1.3.0): words typed in Draw with a mouse, a double click on a
// line of a PDF, the second press of a double click on a dialog's button, a signature below the window, form fields
// on the page, and choices in Print that were taken as something else without a word.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';

const H = vi.hoisted(() => ({ said: [] as string[] }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: (s: string) => { H.said.push(s); } }));
vi.mock('../src/engine/pdfium', () => {
  class Renderer {
    loaded = new Map<string, unknown>();
    async sync(id: string, revId: number) { const l = { revId, doc: { pages: [{ index: 0, size: { width: 595, height: 842 } }] } }; this.loaded.set(id, l); return l; }
    get(id: string) { return this.loaded.get(id); }
    async page() { return 'data:,'; }
    async close() { /* nothing held */ }
    async textRuns() { return []; }
    async links() { return []; }
    async pageText() { return ''; }
    warm() { /* nothing to start */ }
  }
  return { Renderer, fitScale: (_w: number, _h: number, s: number) => s, MAX_RENDER_PIXELS: 16e6, MAX_VIEW_PIXELS: 64e6 };
});
const LINE = { text: 'Line 1', x: 72, y: 100, w: 200, h: 14, size: 12, family: 'Arial', bold: false, italic: false, color: '#000000' };
vi.mock('../src/text/pdf-lines', async orig => ({ ...(await orig<typeof import('../src/text/pdf-lines')>()), pageLines: async () => [LINE] }));
/* (not in happy-dom) */
document.queryCommandState = () => false; document.queryCommandValue = () => '';
const wait = (ms = 0) => new Promise(r => setTimeout(r, ms));
const box = (w: number, h: number) => () => ({ left: 0, top: 0, width: w, height: h, right: w, bottom: h, x: 0, y: 0, toJSON() { return {}; } });

async function open(name: string, workspace: 'draw' | 'edit') {
  const { controller, state } = await import('../src/app/state');
  const { drawings } = await import('../src/draw/store');
  const pdf = await PDFDocument.create(); pdf.addPage([595, 842]);
  const id = await controller.open(name, await pdf.save());
  Object.assign(state, { activeDoc: id, workspace, atStart: false, currentPage: 0, zoom: 1 });
  const el = document.createElement('div'); document.body.append(el);
  return { id, el, p: () => drawings.page(id, 0) };
}

describe('Draw: words typed with a mouse', () => {
  async function draw(name: string) {
    const D = await import('../src/workspaces/draw'), d = await open(name, 'draw');
    D.mountDraw(d.el); await wait(20);
    const svg = d.el.querySelector<SVGSVGElement>('svg.ink')!, ta = d.el.querySelector<HTMLTextAreaElement>('.inplace')!;
    svg.getBoundingClientRect = box(595, 842) as never;
    /* a press as the browser sends it: pointerdown, then mousedown, then the rest */
    const press = (x: number, y: number, pointerType = 'mouse') => {
      const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 1, pointerType };
      svg.dispatchEvent(new PointerEvent('pointerdown', o)); svg.dispatchEvent(new MouseEvent('mousedown', o)); svg.dispatchEvent(new PointerEvent('pointerup', o));
    };
    const key = (k: string, on: EventTarget = document.body) => on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    return { ...d, D, svg, ta, press, key, done: () => { D.unmountDraw(); d.el.remove(); } };
  }
  for (const pointer of ['mouse', 'pen']) it(`a text keeps its field open after the press that made it (${pointer}), and the next press keeps the words`, async () => {
    const w = await draw(`text-${pointer}.pdf`);
    w.key('t'); w.press(100, 100, pointer);
    expect(w.ta.hidden).toBe(false);
    expect(document.activeElement).toBe(w.ta);
    w.ta.value = 'Hello';
    w.press(300, 300, pointer);
    expect(w.p().texts.map(t => t.text)).toEqual(['Hello', '']);
    /* Escape lets go of the new empty one only, once */
    w.key('Escape', w.ta);
    expect(w.p().texts.map(t => t.text)).toEqual(['Hello']);
    /* the tool keys work again */
    w.key('n'); w.press(200, 500, pointer);
    expect(w.p().notes).toHaveLength(1);
    w.done();
  }, 60_000);
  it('Escape lets a changed label go, also when hiding the field takes the focus from it (as a browser does)', async () => {
    const w = await draw('label.pdf');
    w.key('b'); w.press(100, 100); w.ta.value = 'One'; w.key('Enter', w.ta);
    expect(w.p().boxes[0].text).toBe('One');
    let hid = w.ta.hidden;
    Object.defineProperty(w.ta, 'hidden', { configurable: true, get: () => hid, set: (v: boolean) => { hid = v; if (v) w.ta.onblur?.(new FocusEvent('blur')); } });
    /* the press is captured, so the double click names the canvas: the box under the pointer is found */
    document.elementsFromPoint = () => [w.svg.querySelector(`[data-id="${w.p().boxes[0].id}"]`)!];
    w.svg.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 100, clientY: 100 }));
    expect(w.ta.hidden).toBe(false);
    w.ta.value = 'Two'; w.key('Escape', w.ta);
    expect(w.p().boxes[0].text).toBe('One');
    w.done();
  }, 60_000);
  it('a picture just put on the page is picked and brought into view', async () => {
    const w = await draw('sign.pdf'), { drawings } = await import('../src/draw/store');
    const stage = w.el.querySelector<HTMLElement>('.drawstage')!;
    Object.defineProperty(stage, 'clientHeight', { value: 300 });
    const to: number[] = []; stage.scrollTo = ((o: ScrollToOptions) => { to.push(o.top!); }) as never;
    drawings.change(w.id, 0, q => { q.pics.push({ id: 'DI:1', x: 200, y: 640, w: 150, h: 40, src: 'data:,' } as never); });
    await w.D.showItem('DI:1');
    expect([...w.D.selection()]).toEqual(['DI:1']);
    expect(to).toHaveLength(1);
    expect(to[0]).toBeGreaterThan(300);
    w.done();
  }, 60_000);
});

describe('Edit: a double click on a line of the PDF', () => {
  it('makes one editable copy, not two on top of each other', async () => {
    const E = await import('../src/workspaces/edit'), d = await open('line.pdf', 'edit');
    E.mountEdit(d.el); await wait(50);
    const stage = d.el.querySelector<HTMLElement>('.editpage')!; stage.getBoundingClientRect = box(794, 1123) as never;
    const at = { bubbles: true, clientX: 120, clientY: 142, button: 0 };
    stage.dispatchEvent(new MouseEvent('click', at)); stage.dispatchEvent(new MouseEvent('click', at));
    await vi.waitFor(() => expect(d.p().frames.length).toBeGreaterThan(0));
    await wait(100);
    expect(d.p().frames).toHaveLength(1);
    expect(d.p().covers).toHaveLength(1);
    E.unmountEdit(); d.el.remove();
  }, 60_000);
});

describe('the second press of a double click on a dialog\'s button', () => {
  it('does not reach what was under the dialog; a later press and a key\'s click do', async () => {
    const { dropStrayPress } = await import('../src/app/layers'); dropStrayPress();
    const page = document.createElement('div'), got: string[] = []; document.body.append(page);
    for (const k of ['pointerdown', 'click', 'dblclick']) page.addEventListener(k, () => got.push(k));
    const wrap = document.createElement('div'); wrap.className = 'dialog-wrap'; wrap.innerHTML = '<button>Save</button>'; document.body.append(wrap);
    const press = (el: Element, detail: number, x = 50) => { const o = { bubbles: true, cancelable: true, clientX: x, clientY: 50, detail }; el.dispatchEvent(new PointerEvent('pointerdown', { ...o, detail: 0 })); el.dispatchEvent(new MouseEvent('click', o)); };
    wrap.querySelector('button')!.addEventListener('click', () => wrap.remove());
    press(wrap.firstElementChild!, 1);
    press(page, 2); page.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));
    expect(got).toEqual([]);
    page.click();
    expect(got).toEqual(['click']);
    press(page, 1, 90);
    expect(got).toEqual(['click', 'pointerdown', 'click']);
    page.remove();
  });
});

describe('Print', () => {
  it('Pages with nothing typed is said, not taken as every page', async () => {
    const { chosenPages } = await import('../src/app/print-layout');
    const o = { which: 'custom', range: ' ', subset: 'all', reverse: false } as never;
    expect(() => chosenPages(o, 5, 0)).toThrow('Type the pages to print');
    expect(chosenPages({ ...(o as object), range: '2-3' } as never, 5, 0)).toEqual([1, 2]);
  });
  it('its window is placed by the dialog, not pinned to the corner as a full window is', () => {
    expect(readFileSync('src/ui/workspaces.css', 'utf8')).toMatch(/\.printdlg\.studio \{ position: relative; inset: auto;/);
  });
});

describe('Sheets: a formula as it is typed', () => {
  afterEach(() => { document.querySelectorAll('.sheetapp').forEach(e => e.remove()); H.said.length = 0; });
  it('open brackets are closed; one that cannot be read is told from one only unknown here', async () => {
    const { takenFormula } = await import('../src/office/formula');
    expect(takenFormula('=AVERAGE(F2:F5')).toBe('=AVERAGE(F2:F5)');
    expect(takenFormula('=IF(A1>5,ROUND(A2/3,1')).toBe('=IF(A1>5,ROUND(A2/3,1))');
    expect(takenFormula('="a)b"&LEFT("x(",1')).toBe('="a)b"&LEFT("x(",1)');
    for (const f of ['=SUM(A1:A2)', '=T1[[#All],[x]]', '=SUM(T1[x])*[@y]', '=[1]Data!A1', "='[b.xlsx]My data'!A1", '=Sheet9!foo', '=NEWFN(1)', '={1,2;3,4}']) expect(takenFormula(f)).toBe(f);
    for (const f of ['=5+', '=SUM(A1:A2))', '=*3', '=(1+2)3']) expect(takenFormula(f)).toBeUndefined();
  });
  it('is saved closed, or as text with a word about it, never as a broken formula', async () => {
    const { openSheet, sheetInFront } = await import('../src/office/sheet'), { writeXlsx } = await import('../src/office/sheet-io'), { unzipSync, strFromU8 } = await import('fflate');
    openSheet();
    const el = document.querySelector<HTMLElement>('.sheetapp')!, grid = el.querySelector<HTMLElement>('.grid')!, bar = el.querySelector<HTMLTextAreaElement>('.finput')!;
    Object.defineProperty(grid, 'clientWidth', { value: 900 }); Object.defineProperty(grid, 'clientHeight', { value: 500 });
    for (const v of ['=SUM(1,2', '=5+']) { bar.focus(); bar.value = v; bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }
    expect(H.said.join()).toContain('kept as text: =5+');
    const x = strFromU8(unzipSync(writeXlsx(sheetInFront()!.sheets, 'x'))['xl/worksheets/sheet1.xml']);
    expect(x).toContain('<f>SUM(1,2)</f>');
    expect(x).not.toContain('<f>5+</f>');
    expect(x).toContain('=5+</t>');
  }, 60_000);
  it('after Save as the keys are the cells\' again', async () => {
    const { openSheet } = await import('../src/office/sheet');
    openSheet();
    const el = document.querySelector<HTMLElement>('.sheetapp')!, b = el.querySelector<HTMLElement>('[data-c="saveas"]')!;
    b.focus(); b.click(); await wait();
    document.querySelector<HTMLElement>('.newmenu [data-k="csv"]')!.click();
    await wait(100);
    expect(el.querySelector('.grid')!.contains(document.activeElement)).toBe(true);
  }, 60_000);
});

describe('valid Excel formulas not worked out here', () => {
  it('stay formulas when typed', async () => {
    const { takenFormula } = await import('../src/office/formula');
    for (const f of ['=A1#', '=SUM(A1.:.A9)', '=INDIRECT("A1")#', '=SUM(A1:B2:C3)', "='[b.xlsx]S'!A1", '=T[@[a b]]*2', '=LAMBDA(x,x+1)(2)', '=NoSuch(1)', '={1,2;3,4}', '=#REF!']) expect(takenFormula(f)).toBe(f);
    expect(takenFormula('=SUM(A1')).toBe('=SUM(A1)'); expect(takenFormula('=5+')).toBeUndefined();
  });
});
