// @vitest-environment happy-dom
// Version 1.2 findings, Paper to Data and OCR: OC-01 to OC-09.
import { describe, expect, it, vi } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { paperBook, readNumber, readPaper, settle, type PaperTable } from '../src/paper/table';
import { bookCalc, shownText } from '../src/office/book-calc';
import { reviewFlags } from '../src/paper/review';

const table = (rows: string[][]) => readPaper(rows.flatMap((row, i) => row.map((s, c) => ({ s, x: c * 240 + 15, y: i * 22 + 10, w: s.length * 6, h: 12, c: 96 }))));
const sheetOf = (t: PaperTable) => { const book = paperBook([{ page: 0, t }]), calc = bookCalc(() => book); return { s: book[0], v: (r: number, c: number) => calc.value(book[0].name, r, c), shown: (r: number, c: number) => shownText(calc, book[0], r, c) }; };

describe('receipts', () => {
  it('OC-01: amounts in two currencies are never added together', () => {
    const t = table([['Hotel', 'USD 80.00'], ['Meals', 'EUR 20.00'], ['Total', 'USD 100.00']]), { s, v } = sheetOf(t);
    expect(t.flags.map(f => f.why).join()).toMatch(/USD, EUR/);
    expect([s.cells.get('4,0'), v(4, 1), s.cells.get('5,0'), v(5, 1)]).toEqual(['USD amounts add up to', 80, 'EUR amounts add up to', 20]);
    const one = table([['Hotel', 'USD 80.00'], ['Meals', 'USD 20.00'], ['Total', 'USD 100.00']]);
    expect(one.flags).toEqual([]); expect(sheetOf(one).v(4, 1)).toBe(100);
  });
  it.each<[string, string[][], number, number]>([
    ['OC-05: cash, change and nothing left to pay', [['Coffee', '4.00'], ['Tea', '3.00'], ['Total', '7.00'], ['Cash', '10.00'], ['Change', '3.00'], ['Balance Due', '0.00']], 7, 2],
    ['OC-05: paid by card', [['Book', '20.00'], ['Total', '20.00'], ['Credit Card', '20.00'], ['Balance Due', '0.00']], 20, 1],
    ['OC-06: a tax the subtotal includes', [['Book', '10.00'], ['Tax', '1.00'], ['Subtotal', '11.00'], ['Tip', '1.00'], ['Total', '12.00']], 11, 4],
    ['OC-06: a tax above a subtotal that leaves it out', [['Book', '10.00'], ['Tax', '1.00'], ['Subtotal', '10.00'], ['Total', '11.00']], 10, 3],
    ['OC-06: a running subtotal', [['Tea', '10.00'], ['Subtotal', '10.00'], ['Cake', '5.00'], ['Subtotal', '15.00'], ['Total', '15.00']], 10, 4],
    ['OC-06: a subtotal of its own part', [['Tea', '10.00'], ['Subtotal', '10.00'], ['Cake', '5.00'], ['Subtotal', '5.00'], ['Total', '15.00']], 10, 4],
    ['a fee after the subtotal', [['Book', '10.00'], ['Subtotal', '10.00'], ['Card fee', '0.50'], ['Total', '10.50']], 10, 3],
  ])('%s', (_n, rows, sum, total) => {
    const t = table(rows);
    expect(t.flags).toEqual([]); expect(t.receipt!.totalRow).toBe(total); expect(sheetOf(t).v(rows.length + 1, 1)).toBe(sum);
  });
  it('OC-06: a subtotal that fits neither is asked about', () => {
    const t = table([['Tea', '10.00'], ['Subtotal', '10.00'], ['Cake', '5.00'], ['Subtotal', '16.00'], ['Total', '16.00']]);
    expect(t.flags.map(f => f.r)).toEqual([3]);
  });
});
describe('values', () => {
  it('OC-02: a printed code says which currency it is', () => {
    for (const [s, cur] of [['CNY ¥', 'CNY'], ['PKR Rs.', 'PKR'], ['¥', 'JPY'], ['Rs.', 'INR'], ['S$', 'SGD'], ['RMB', 'CNY']]) expect(readNumber(`${s} 42.00`)?.cur).toBe(cur);
  });
  it('numbers with the marks of other scripts', () => { expect(readNumber('٣٫٥٠')?.v).toBe(3.5); expect(readNumber(',50')?.v).toBe(0.5); });
  it('OC-03: a code that was confirmed or typed stays as it is; the number is offered beside it', async () => {
    const t = table([['SKU', '1B']]);
    const done = reviewFlags([{ page: 0, t }], { withDoc: async () => { throw Error('no scan'); } } as never, new Uint8Array());
    const input = await vi.waitFor(() => { const i = document.querySelector<HTMLInputElement>('#p2d-v'); expect(i).toBeTruthy(); return i!; });
    expect(input.value).toBe('1B'); expect(document.querySelector('[data-other]')!.textContent).toContain('18');
    document.querySelector('form.p2d-review')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await done;
    expect(t.flags).toEqual([]); expect(sheetOf(t).shown(0, 1)).toBe('1B');
    settle(t, 0, 1, '2B'); expect(sheetOf(t).shown(0, 1)).toBe('2B');
  });
  it('OC-03: an amount read with letters starts as the number', async () => {
    const t = table([['Pens', '1O.5O']]);
    const done = reviewFlags([{ page: 0, t }], { withDoc: async () => { throw Error('no scan'); } } as never, new Uint8Array());
    const input = await vi.waitFor(() => { const i = document.querySelector<HTMLInputElement>('#p2d-v'); expect(i).toBeTruthy(); return i!; });
    expect(input.value).toBe('10.50');
    document.querySelector('form.p2d-review')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await done; expect(t.nums[0][1]).toBe(10.5);
  });
  it('OC-04: long account numbers keep every digit and are not equal', () => {
    const t = table([['Account', '123456789012345678'], ['Account', '123456789012345679']]), { s, v, shown } = sheetOf(t);
    expect(shown(0, 1)).toBe('123456789012345678');
    s.cells.set('2,0', '=B1=B2'); expect(v(2, 0)).toBe(false);
  });
  it('OC-07: the page is in the currency it has after a correction', () => {
    const t = table([['Food', 'USD 12.00'], ['Tea', '3.00'], ['Total', '15.00']]);
    settle(t, 0, 1, 'EUR 12.00');
    const { s } = sheetOf(t); for (const k of ['0,1', '2,1', '4,1']) expect(s.styles.get(k)?.cur).toBe('EUR');
    const w = table([['Volume', 'USD 12.50'], ['Weight', '3.50']]); settle(w, 0, 1, '12.50');
    expect(w.money).toBe(false); expect(sheetOf(w).s.styles.get('0,1')?.fmt).not.toBe('currency');
  });
});

/* the reader stands in: it finds "Invoice" where the page's own text is, and "Scanned" lower down */
vi.mock('tesseract.js', () => ({ createWorker: async () => ({ setParameters: async () => {}, terminate: async () => {}, recognize: async () => ({ data: { blocks: [{ paragraphs: [{ lines: [{ words: [['Invoice', 100], ['Scanned', 900]].map(([text, y]) => ({ text, confidence: 95, bbox: { x0: 100, y0: y, x1: 400, y1: (y as number) + 50 } })) }] }] }] } }) }) }));
describe('reading pages', () => {
  const run = async (picture: boolean, skip: boolean, signal?: AbortController) => {
    const doc = await PDFDocument.create(), p = doc.addPage([500, 340]);
    p.drawText('Invoice 4471', { x: 35, y: 290, size: 20, font: await doc.embedFont(StandardFonts.Helvetica) });
    if (picture) p.drawImage(await doc.embedPng('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), { x: 0, y: 0, width: 500, height: 200 });
    const e = { extractText: () => ({ toPromise: async () => 'Invoice 4471' }), getPageTextRuns: () => ({ toPromise: async () => ({ runs: [{ text: 'Invoice 4471', rect: { origin: { x: 20, y: 20 }, size: { width: 120, height: 24 } } }] }) }) };
    const renderer = { withDoc: async (_b: Uint8Array, f: (e: unknown, d: unknown) => unknown) => f(e, { pages: [{ size: { width: 500, height: 340 } }] }), pixels: async () => { signal?.abort(); return { data: new Uint8ClampedArray(4), width: 1, height: 1 }; } };
    HTMLCanvasElement.prototype.getContext = (() => ({ putImageData() {} })) as never;
    vi.stubGlobal('ImageData', class {});
    const { recognise } = await import('../src/tools/optimize/ocr');
    return recognise(renderer as never, await doc.save(), 'eng', null, skip, undefined, 30, signal?.signal);
  };
  it('OC-08: a page with only text is skipped however short it is', async () => expect([...await run(false, true)]).toEqual([]));
  it('OC-08: a scan with a little text of its own is read, and that text is not added twice', async () => expect((await run(true, true)).get(0)!.map(w => w.s)).toEqual(['Scanned']));
  it('OC-09: a Stop pressed while the page is drawn stops the reading', async () => { await expect(run(false, false, new AbortController())).rejects.toThrow('cancelled'); });
});
