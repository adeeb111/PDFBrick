// Version 1.2 findings, Print Studio: PT-01 to PT-08.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { chosenPages, layoutSheets, textOver, type PrintOpts } from '../src/app/print-layout';
import { buildPrintPdf, printSource, smallestLine } from '../src/print/build';
import { booklet } from '../src/core/pages-more';

globalThis.fetch = (async (u: string) => new Response(readFileSync(String(u).includes('harfbuzz-subset.wasm') ? 'node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm' : `public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
const R = nodeRenderer() as any;
const base: PrintOpts = { which: 'all', range: '', subset: 'all', reverse: false, handling: 'scale', sizing: 'actual', scale: 100, paper: 'auto', orient: 'auto', perSheet: 1, gray: false, marks: true, white: false };
const file = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/v121/${n}.pdf`));
const blank = async (w: number, h: number) => { const d = await PDFDocument.create(); d.addPage([w, h]); return d.save(); };
const make = async (bytes: Uint8Array, w: number, h: number, o: Partial<PrintOpts>) => { const all = { ...base, ...o }, sheets = layoutSheets([{ w, h }], [0], all); return { sheets, o: all, pdf: await buildPrintPdf(await printSource(bytes, [0], true), sheets, all, { name: 'demo.pdf' }) }; };
const runs = (b: Uint8Array, i = 0) => R.withDoc(b, async (e: any, d: any) => (await e.getPageTextRuns(d, d.pages[i]).toPromise()).runs.map((r: any) => ({ s: r.text as string, x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height }))) as Promise<{ s: string; x: number; y: number; w: number; h: number }[]>;
const red = (b: Uint8Array) => R.withDoc(b, async (e: any, d: any) => { const p = await R.pixels(e, d, 0, 0.5); let n = 0; for (let k = 0; k < p.data.length; k += 4) if (p.data[k] > 180 && p.data[k + 1] < 90) n++; return n; }) as Promise<number>;

describe('Print Studio', () => {
  it('PT-01: a layer that does not print is left out, one that does is there', async () => {
    const size = async (n: string) => (await PDFDocument.load(file(n))).getPage(0).getSize();
    for (const extra of [{}, { paper: 'letter', sizing: 'fit' }] as Partial<PrintOpts>[]) {
      const off = await size('layer0'), on = await size('layer1');
      expect(await red((await make(file('layer0'), off.width, off.height, extra)).pdf)).toBe(0);
      expect(await red((await make(file('layer1'), on.width, on.height, extra)).pdf)).toBeGreaterThan(50);
    }
    expect(await red(await booklet(file('layer0')))).toBe(0);
  });
  it('PT-02: hidden slides stay out whatever else is chosen, unless the deck has no others', () => {
    const hide = [1, 3, 5, 7], pick = (o: Partial<PrintOpts>) => chosenPages({ ...base, hide, ...o }, 8, 1);
    expect(() => pick({ subset: 'even' })).toThrow(); expect(() => pick({ which: 'custom', range: '2,4' })).toThrow(); expect(() => pick({ skip: [0, 2, 4, 6] })).toThrow();
    expect(pick({})).toEqual([0, 2, 4, 6]); expect(pick({ which: 'current' })).toEqual([1]);
    expect(pick({ hide: [0, 1, 2, 3, 4, 5, 6, 7] })).toHaveLength(8);
  });
  it('PT-03, PT-08: a poster is cut where its sheets overlap, and the cut is named only when it is drawn', async () => {
    const o = { handling: 'tile', paper: 'custom', paperW: 144, paperH: 288, orient: 'portrait', overlap: 84, cutGuides: true, tileLabels: true } as Partial<PrintOpts>;
    const { sheets, pdf } = await make(await blank(400, 400), 400, 400, o), step = sheets[0].cells[0].x - sheets[1].cells[0].x;
    expect(sheets[1].extra!.tile!.ov).toBeCloseTo(sheets[0].cells[0].clip!.w - step, 5);
    const says = async (b: Uint8Array) => (await runs(b, 1)).map(r => r.s).join('');
    expect(await says(pdf)).toContain('dashed'); expect(await says((await make(await blank(400, 400), 400, 400, { ...o, cutGuides: false })).pdf)).not.toContain('dashed');
  });
  it('PT-04: a page that may shrink leaves room for a header and footer; at true size the window says they overlap', async () => {
    const t = { header: 'HEADER', footer: 'FOOTER' }, at = (sizing: PrintOpts['sizing']) => { const o = { ...base, sizing, ...t }; return textOver(layoutSheets([{ w: 612, h: 792 }], [0], o), o); };
    expect([at('shrink'), at('fit'), at('actual')]).toEqual([false, false, true]);
  });
  it('PT-05: a long header or footer is all there, inside the sheet', async () => {
    for (const s of ['W'.repeat(180) + 'END', 'Ωμέγα '.repeat(40) + 'ΤΕΛΟΣ', 'i'.repeat(260) + 'END']) {
      const { pdf, sheets, o } = await make(await blank(300, 400), 300, 400, { header: s });
      const all = await runs(pdf); expect(all.map(r => r.s).join('')).toContain(s.slice(-3));
      for (const r of all) { expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.w).toBeLessThanOrEqual(301); }
      expect(await smallestLine(sheets, o, 'demo.pdf')).toBeLessThan(8);
    }
  });
  it('PT-06: the ruler fits narrow paper and says its own length', async () => {
    const label = async (o: Partial<PrintOpts>) => (await runs((await make(await blank(200, 200), 200, 200, { handling: 'engineering', ruler: true, scaleFrom: 1, scaleTo: 2, ...o })).pdf)).find(r => / cm$/.test(r.s.trim()))!;
    const small = await label({ paper: 'photo4x6' }); expect(small.s.trim()).toBe('8 cm'); expect(small.x + small.w).toBeLessThan(288);
    expect((await label({ paper: 'letter' })).s.trim()).toBe('10 cm');
  });
  it('PT-07: slide numbers are on the sheet without a margin', () => {
    for (const perSheet of [1, 2, 3, 4, 6, 9]) for (const margin of [0, 5, 18]) for (const noteLines of [true, false]) {
      const sh = layoutSheets(Array(9).fill({ w: 600, h: 400 }), [...Array(9).keys()], { ...base, handling: 'handout', perSheet, margin, noteLines, slideNumbers: true })[0];
      for (const s of sh.extra!.slide!) expect(s.y).toBeLessThanOrEqual(sh.h - 1.5);
    }
  });
});
