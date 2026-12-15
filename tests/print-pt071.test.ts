// Print Studio fixes from the 0.7.1 production test: margins wider than the paper, poster sheet names and size,
// two-sided settings for modes that cannot use them, crop boxes past the media box, odd Rotate values, booklet blanks,
// backwards page ranges, and header or watermark letters no font has.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import { PDFDocument, PDFName, PDFNumber, PDFArray, PDFDict,PDFRawStream, decodePDFRawStream, StandardFonts, type PDFPage } from 'pdf-lib';
import { layoutSheets, duplexFor, paperUse, marginOn, type PrintOpts } from '../src/app/print-layout';
import { parsePages } from '../src/app/form';
import { examine, doctorCache } from '../src/print/doctor';
import { printSource, buildPrintPdf, rowName, quarterTurns, shownBox, canWrite } from '../src/print/build';
import type { Renderer } from '../src/engine/pdfium';

const base: PrintOpts = { which: 'all', range: '', subset: 'all', reverse: false, handling: 'scale', sizing: 'fit', scale: 100, paper: 'letter', orient: 'auto', perSheet: 1, gray: false, marks: true, white: false };
const letter = { w: 612, h: 792 };
const MM = 72 / 25.4;
/** A page's content as text (all its content streams, decoded). */
const contentOf = (p: PDFPage) => {
  const c = p.node.Contents(), list = c instanceof PDFArray ? c.asArray().map(r => p.doc.context.lookup(r)) : [c];
  return list.map(s => (s instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()) : '')).join(' ');
};

beforeAll(() => {
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

describe('margins as wide as the paper', () => {
  it('a poster on small custom paper with 50 mm margins ends, with sheets that have room to print', () => {
    const o: PrintOpts = { ...base, handling: 'tile', paper: 'custom', paperW: 100 * MM, paperH: 100 * MM, margin: 50 * MM, scale: 200 };
    const sheets = layoutSheets([letter], [0], o);
    expect(sheets.length).toBeGreaterThan(0);
    expect(sheets.length).toBeLessThan(400);
    for (const s of sheets) for (const c of s.cells) expect(c.clip ? c.clip.w : c.w).toBeGreaterThan(0);
  });
  it('Standard and Several a sheet never get a turned or negative page', () => {
    for (const [w, h, m] of [[20, 20, 50], [80, 50, 30]]) for (const handling of ['scale', 'multi', 'handout', 'booklet'] as const) {
      const sheets = layoutSheets([letter, letter], [0, 1], { ...base, handling, perSheet: 2, paper: 'custom', paperW: w * MM, paperH: h * MM, margin: m * MM });
      expect(sheets.length).toBeGreaterThan(0);
      for (const s of sheets) for (const c of s.cells) { expect(c.w).toBeGreaterThan(0); expect(c.h).toBeGreaterThan(0); }
    }
  });
  it('limits the margin to a quarter of the shorter side', () => {
    expect(marginOn(50, 100, 400)).toBe(25);
    expect(marginOn(10, 100, 400)).toBe(10);
  });
});

describe('posters', () => {
  it('names rows past Z as AA, AB…, so no two sheets share a name', () => {
    expect([0, 25, 26, 27, 51, 52, 701, 702].map(rowName)).toEqual(['A', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA']);
    const names = new Set(Array.from({ length: 59 }, (_, r) => rowName(r)));
    expect(names.size).toBe(59);
  });
  it('refuses a poster of more than 400 sheets instead of laying out thousands', () => {
    const a0 = { w: 841 * MM, h: 1189 * MM };
    expect(() => layoutSheets([a0], [0], { ...base, handling: 'tile', scale: 1000 })).toThrow(/at most 400/);
  });
});

describe('two-sided printing', () => {
  it('a booklet is sent short-edge and posters, labels and photos one-sided, whatever was remembered', () => {
    expect(duplexFor({ handling: 'booklet', duplex: 'long' })).toBe('short');
    expect(duplexFor({ handling: 'booklet', duplex: 'off' })).toBe('short');
    expect(duplexFor({ handling: 'booklet', duplex: 'long' }, true)).toBe('off');
    for (const h of ['tile', 'labels', 'photo'] as const) expect(duplexFor({ handling: h, duplex: 'long' })).toBe('off');
    expect(duplexFor({ handling: 'scale', duplex: 'long' })).toBe('long');
  });
  it('counts poster tiles one to a sheet of paper', () => {
    expect(paperUse(10, { handling: 'tile', duplex: 'long' }).paper).toBe(10);
    expect(paperUse(10, { handling: 'scale', duplex: 'long' }).paper).toBe(5);
  });
});

describe('the page as the preview shows it', () => {
  it('uses the crop box cut to the media box', async () => {
    const d = await PDFDocument.create(), p = d.addPage([612, 792]);
    p.setCropBox(300, 400, 600, 600);
    expect(shownBox(p)).toEqual({ left: 300, bottom: 400, right: 612, top: 792 });
    p.setCropBox(-100, -100, 812, 992);
    expect(shownBox(p)).toEqual({ left: 0, bottom: 0, right: 612, top: 792 });
  });
  it('places a page with a crop box past its media box at the layout size', async () => {
    const d = await PDFDocument.create(), p = d.addPage([612, 792]);
    p.drawText('Hi', { x: 400, y: 500, size: 20, font: await d.embedFont(StandardFonts.Helvetica) });
    p.setCropBox(300, 400, 600, 600);
    const sizes = [{ w: 312, h: 392 }], sheets = layoutSheets(sizes, [0], base);
    const out = await PDFDocument.load(await buildPrintPdf(await printSource(await d.save(), [0], true), sheets, base, { name: 'x.pdf' }));
    const xo = out.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict);
    const form = out.context.lookup(xo.values()[0]) as PDFRawStream;
    expect(form.dict.lookup(PDFName.of('BBox'), PDFArray).asArray().map(n => (n as PDFNumber).asNumber())).toEqual([300, 400, 612, 792]);
  });
  it('reads Rotate in whole quarter turns, as PDFium does', () => {
    expect([0, 45, 90, 100, 180, 270, 360, 450, -90, -45].map(quarterTurns)).toEqual([0, 0, 90, 90, 180, 270, 0, 90, 270, 0]);
  });
  it('a page with Rotate 45 is drawn upright', async () => {
    const d = await PDFDocument.create(), p = d.addPage([612, 792]);
    p.node.set(PDFName.of('Rotate'), PDFNumber.of(45));
    const sheets = layoutSheets([letter], [0], base);
    const out = await PDFDocument.load(await buildPrintPdf(await printSource(await d.save(), [0], true), sheets, base, { name: 'x.pdf' }));
    const content = contentOf(out.getPage(0));
    expect(content).toMatch(/ cm/);
    expect(content).not.toMatch(/0\.7071/);
  });
});

describe('Print Doctor, booklets with signatures', () => {
  it('counts the blank pages the last signature gets', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 7; i++) doc.addPage([612, 792]);
    const bytes = await doc.save();
    const white = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255), width: w, height: h });
    const renderer = { withDoc: async <T>(_b: Uint8Array, fn: (e: unknown, d: unknown) => Promise<T>) => fn({}, {}), pixels: async (_e: unknown, _d: unknown, _i: number, s: number) => white(Math.ceil(8.5 * s * 10), Math.ceil(11 * s * 10)) } as unknown as Renderer;
    const sizes = Array(7).fill(letter), pages = [...Array(7).keys()], o: PrintOpts = { ...base, handling: 'booklet', signature: 1 };
    const found = await examine({ bytes, sizes, pages, sheets: layoutSheets(sizes, pages, o), o, colored: false, renderer, cache: doctorCache() });
    const b = found.find(f => f.id === 'booklet')!;
    expect(b.title).toBe('1 blank page added to the last signature');
  });
});

describe('page ranges', () => {
  it('a backwards range means the same pages', () => {
    expect(parsePages('3-1', 7)).toEqual([0, 1, 2]);
    expect(() => parsePages('9-', 7)).toThrow(/1 to 7/);
  });
});

describe('header and watermark letters', () => {
  it('says no for letters no font here has, so they are written as question marks rather than nothing', async () => {
    expect(await canWrite('Report')).toBe(true);
    expect(await canWrite('تقرير')).toBe(true);
    expect(await canWrite('机密')).toBe(true);
    expect(await canWrite('ᚠᚢ')).toBe(false);
    const sheets = layoutSheets([letter], [0], base);
    const d = await PDFDocument.create(); d.addPage([612, 792]);
    const o = { ...base, header: 'ᚠᚢᚦᚨ', watermark: 'ᚠᚢ' };
    const out = await PDFDocument.load(await buildPrintPdf(await printSource(await d.save(), [0], true), sheets, o, { name: 'x.pdf' }));
    const text = contentOf(out.getPage(0));
    expect(text).toContain('<3F3F3F3F>');
    expect(text).not.toContain('<00000000>');
  });
});

describe('the date in a header', () => {
  it('is written, not turned into question marks, when this computer writes dates in Arabic digits', async () => {
    const { setSubsetWasm } = await import('../src/text/embed');
    const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
    setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
    const real = Date.prototype.toLocaleDateString;
    Date.prototype.toLocaleDateString = function () { return '١٢‏/١٢‏/٢٠٢٦'; };
    try {
      const sheets = layoutSheets([letter], [0], base);
      const d = await PDFDocument.create(); d.addPage([612, 792]);
      const out = await PDFDocument.load(await buildPrintPdf(await printSource(await d.save(), [0], true), sheets, { ...base, header: 'Printed {date}' }, { name: 'x.pdf' }));
      const text = contentOf(out.getPage(0));
      /* written in Helvetica, the date's digits would be ? (hex 3F) */
      expect(text).not.toMatch(/3F3F3F/);
    } finally { Date.prototype.toLocaleDateString = real; }
  });
});
