// Printing on Linux: CUPS is told the paper by the job, not by the PDF, and never makes a page larger or smaller by itself
// (src/print/native.ts); the print counter says done only when CUPS says printed (src/counter/machine.ts).
import { beforeEach, expect, test, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';

let printers: unknown[] = [], queue: (() => unknown)[] = [], sent: { sheet?: number[]; bytes: Uint8Array; duplex: string } | null = null, asked: string[] = [];
vi.mock('../src/app/native', () => ({ isTauri: () => true, fromDesktop: (e: unknown) => String((e as Error)?.message ?? e) }));
vi.mock('../src/app/state', () => ({ renderer: null }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, a: { only?: string } | Uint8Array | undefined, o?: { headers: Record<string, string> }) => {
    if (cmd === 'list_printers') { const only = (a as { only?: string } | undefined)?.only; if (only) { asked.push(only); return [{ name: only, papers: PAPERS, margin: 50, duplex: false, unknown: false }]; } return printers; }
    if (cmd === 'print_pdf') { sent = { ...JSON.parse(decodeURIComponent(o!.headers['x-settings'])), bytes: a as Uint8Array }; return 'Sent to the printer.'; }
    if (cmd === 'list_jobs') return (queue.length > 1 ? queue.shift()! : queue[0])();
    throw new Error(cmd);
  },
}));
const { fitPaper, printPdf, printers: list } = await import('../src/print/native');
const { printed } = await import('../src/counter/machine');

const size = (w: number, h: number) => ({ width: w / 25.4 * 72, height: h / 25.4 * 72 });
const A4 = size(210, 297), LETTER = size(215.9, 279.4), LYING = size(297, 210), PHOTO = size(100, 150), A5 = size(148, 210), A3 = size(297, 420);
const PAPERS = [{ name: 'Letter', w: 2159, h: 2794 }, { name: 'A4 fullbleed', w: 2099, h: 2970 }, { name: 'A4', w: 2100, h: 2970 }, { name: 'Legal', w: 2159, h: 3556 }], P = { papers: PAPERS, margin: 50 };
const settings = { printer: 'Office', copies: 1, duplex: 'off', collate: true, gray: false, name: 'x' } as const;
beforeEach(() => { (globalThis as { __PDFBRICK_LINUX__?: boolean }).__PDFBRICK_LINUX__ = true; queue = []; sent = null; asked = []; });

test('every sheet that fits a paper of the printer keeps its size, whichever way up it is', () => {
  expect(fitPaper([A4, LYING], P)).toEqual({ sheet: [2100, 2970], other: '', smaller: [] });
  expect(fitPaper([LETTER], P)).toEqual({ sheet: [2159, 2794], other: '', smaller: [] });
  /* smaller sheets, alone or among others, are not enlarged: said on which paper they come out */
  expect(fitPaper([PHOTO], P)).toMatchObject({ other: 'Letter', smaller: [] });
  /* (the paper that is in the printer, when it holds them) */
  expect(fitPaper([PHOTO], { ...P, usual: PAPERS[2] })).toEqual({ sheet: [2100, 2970], other: 'A4', smaller: [] });
  expect(fitPaper([LETTER], { ...P, usual: PAPERS[2] })).toMatchObject({ other: '', sheet: [2159, 2794] });
  expect(fitPaper([A5, A4], P)).toEqual({ sheet: [2100, 2970], other: '', smaller: [] });
  /* A4 and Letter together: the paper that holds both */
  expect(fitPaper([A4, LETTER], P)).toMatchObject({ sheet: [2159, 3556], other: 'Legal', smaller: [] });
  expect(fitPaper([], P).sheet).toBeUndefined();
  expect(fitPaper([PHOTO])).toEqual({ sheet: [1000, 1500], other: '', smaller: [] });
});
test('only a sheet larger than every paper is made smaller, inside the edge the printer leaves, and it is told', () => {
  const plan = fitPaper([A4, A3], P);
  expect(plan).toMatchObject({ sheet: [2159, 3556], other: 'Legal' });
  expect(plan.smaller.map(s => s.i)).toEqual([1]);
  expect(plan.smaller[0].k).toBeCloseTo(2059 / 2970, 3);
  /* 2 mm too wide for A4 is larger than A4 */
  expect(fitPaper([size(212, 297)], { papers: [PAPERS[2]], margin: 0 }).smaller[0].k).toBeCloseTo(210 / 212, 3);
});
test('what is sent: the paper, and the PDF with only the large sheet made smaller', async () => {
  printers = [{ name: 'Office', papers: [], unknown: true }]; await list(true);
  const doc = await PDFDocument.create(); for (const s of [A4, A3]) doc.addPage([s.width, s.height]);
  expect(await printPdf(await doc.save(), settings)).toBe('Sent to the printer.');
  /* (a printer found on the network was asked first what it has) */
  expect(asked).toEqual(['Office']); expect(sent!.sheet).toEqual([2159, 3556]);
  const pages = (await PDFDocument.load(sent!.bytes)).getPages().map(p => Math.round(p.getWidth() / 72 * 25.4));
  expect(pages).toEqual([210, 206]);
});
test('the system print window: how much smaller the sheets come out', async () => {
  const { windowSize } = await import('../src/app/print');
  const pt = (s: { width: number; height: number }) => ({ w: s.width, h: s.height });
  expect(windowSize([pt(A4)])).toBe(82); expect(windowSize([pt(A4), pt(size(215.9, 355.6))])).toBe(70);
});

const job = (status: string, over = false) => () => [{ id: 1, document: 'PDFBrick order 1. abc', status, pages: 1, printed: 0, mine: true, over }];
const wait = (most = 5000) => printed('Office', 'PDFBrick order 1. abc', () => {}, 1, most);
test('an order is done only when it is known to be printed', async () => {
  /* a queue that cannot be read for a moment is asked again */
  queue = [job('Printing'), () => { throw new Error('CUPS is not answering.'); }, job('Printing'), job('Printed', true)];
  await wait(); expect(queue).toHaveLength(1);
  queue = [job('Printing'), job('Cancelled', true)]; await expect(wait()).rejects.toThrow('Cancelled');
  queue = [job('Paper jam')]; await expect(wait()).rejects.toThrow('Paper jam');
  queue = [job('Printing'), () => []]; await expect(wait()).rejects.toThrow('no longer shows');
  queue = [() => { throw new Error('dead'); }]; await expect(wait(20)).rejects.toThrow('not known whether');
  /* Windows' queue tells no more than that it is empty; one that cannot be read is not empty */
  (globalThis as { __PDFBRICK_LINUX__?: boolean }).__PDFBRICK_LINUX__ = false;
  queue = [() => { throw new Error('busy'); }, () => []]; await wait(); expect(queue).toHaveLength(1);
});
