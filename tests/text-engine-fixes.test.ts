// Text read from a PDF: the hyphen at a line's end, where each line's words start in the page's text, the reader
// chosen for a line, and a phrase looked for over a page's end.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
vi.mock('../src/app/state', () => ({ renderer: {} }));
const { readPage, useWasm } = await import('../src/engine/text-read');
const { buildRuns } = await import('../src/engine/text-chars');
const { linesOf } = await import('../src/text/pdf-lines');
const { linesPlaced } = await import('../src/text/page-text');
const { ocrLangOf } = await import('../src/text/indic-ocr');
const { checkPdf } = await import('../src/terminal/check');
import type { Line } from '../src/text/pdf-lines';
import type { Renderer } from '../src/engine/pdfium';
useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));

describe('text read from a PDF', () => {
  it('a word broken at a line\'s end keeps its hyphen', async () => {
    const d = await PDFDocument.create(), p = d.addPage([400, 400]), f = await d.embedFont(StandardFonts.Helvetica);
    p.drawText('This is a long exam-', { x: 20, y: 300, size: 12, font: f }); p.drawText('ple of a split word.', { x: 20, y: 285, size: 12, font: f });
    const r = await readPage({ id: 1, key: 'hyphen', bytes: await d.save(), page: 0 });
    expect(linesOf(buildRuns(r.page!, r.fonts)).map(l => l.text)).toEqual(['This is a long exam-', 'ple of a split word.']);
  });
  it('a line that repeats is placed where it stands, not at the first one like it', () => {
    const line = (text: string, y: number) => ({ text, x: 10, y, w: 100, h: 10 }) as Line;
    const ls = [line('मूल्य', 10), line('एक', 30), line('मूल्य', 50)], { text, at } = linesPlaced(ls);
    expect(text).toBe('मूल्य\nएक\nमूल्य');
    expect(ls.map(l => at.get(l))).toEqual([0, text.indexOf('एक'), text.lastIndexOf('मूल्य')]);
  });
  it('the reader for a line: its script, a second one when a word is in it, Marathi by its page', () => {
    expect(ocrLangOf('আমার বাংলা')).toBe('ben'); expect(ocrLangOf('আমার PDF বাংলা')).toBe('ben+eng');
    expect(ocrLangOf('আমার বাংলা السلام')).toBe('ben+ara'); expect(ocrLangOf('আমার বাংলা ا')).toBe('ben');
    expect(ocrLangOf('यह घर है')).toBe('hin'); expect(ocrLangOf('हे घर आहे', 'हे घर आहे\nकाळा')).toBe('mar');
    expect(ocrLangOf('plain')).toBeNull();
  });
  it('--contains finds a phrase over a page\'s end, and Turkish capitals', async () => {
    const d = await PDFDocument.create(); d.addPage(); d.addPage();
    const pages = ['ends with the annual', 'report of ISPARTA'];
    const fake = { withDoc: async (_: Uint8Array, fn: (e: unknown, d: unknown) => Promise<unknown>) => fn({ getPageTextRuns: (_d: unknown, p: { index: number }) => ({ toPromise: async () => ({ runs: [{ text: pages[p.index] }] }) }), extractText: (_d: unknown, [i]: number[]) => ({ toPromise: async () => pages[i] }) }, { pages: [{ index: 0 }, { index: 1 }] }) } as unknown as Renderer;
    const r = await checkPdf(await d.save(), new Map([['contains', ['Annual Report', 'ısparta', 'report ends']]]), fake);
    expect(r.map(x => x.ok)).toEqual([true, true, false]); expect(r[0].detail).toBe('over pages 1 and 2');
  });
});
