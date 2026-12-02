import { describe, it, expect } from 'vitest';
import { PDFDocument, StandardFonts, PDFName, PDFDict } from 'pdf-lib';
import { layoutSheets, chosenPages, areaOn, areaFromDrag, fitToPrinter, paperUse, type PrintOpts } from '../src/app/print-layout';
import { inkKey } from '../src/print/ink';
import { examine, doctorCache } from '../src/print/doctor';
import { printSource, buildPrintPdf } from '../src/print/build';
import type { Renderer } from '../src/engine/pdfium';

const base: PrintOpts = { which: 'all', range: '', subset: 'all', reverse: false, handling: 'scale', sizing: 'fit', scale: 100, paper: 'letter', orient: 'auto', perSheet: 1, gray: false, marks: true, white: false };
const letter = { w: 612, h: 792 };

describe('Only part of the page', () => {
  it('prints the page the area was chosen on, not the one open', () => {
    const area = { x: 10, y: 10, w: 100, h: 100, i: 4 };
    expect(chosenPages({ ...base, area }, 6, 0)).toEqual([4]);
    expect(chosenPages({ ...base, which: 'current', area }, 6, 1)).toEqual([4]);
    expect(chosenPages({ ...base, area, areaAll: true }, 3, 0)).toEqual([0, 1, 2]);
  });
  it('refuses a drag entirely in the margin', () => {
    const [sh] = layoutSheets([letter], [0], { ...base, paper: 'a3' });
    const c = sh.cells[0];
    expect(areaFromDrag({ x: 1, y: 1, w: c.x - 2, h: 200 }, c, letter)).toBeNull();
    expect(areaFromDrag({ x: c.x + c.w + 2, y: c.y, w: 30, h: 200 }, c, letter)).toBeNull();
    const a = areaFromDrag({ x: c.x - 20, y: c.y + 10, w: 120, h: 100 }, c, letter)!;
    expect(a.i).toBe(0);
    expect(a.x).toBe(0);
    expect(a.w).toBeGreaterThan(0);
  });
  it('on a smaller page, keeps the same place scaled to that page', () => {
    const A = { x: 400, y: 600, w: 150, h: 150, i: 0 };
    const half = areaOn(A, { w: 306, h: 396 }, letter);
    expect(half.x).toBeCloseTo(200); expect(half.y).toBeCloseTo(300);
    expect(half.w).toBeCloseTo(75); expect(half.h).toBeCloseTo(75);
    // a larger page keeps the same part as chosen
    expect(areaOn(A, { w: 1000, h: 1000 }, letter)).toMatchObject({ x: 400, y: 600, w: 150, h: 150 });
    const s = layoutSheets([letter, { w: 306, h: 396 }], [0, 1], { ...base, area: A, areaAll: true });
    expect(s[1].cells[0].clip!.w).toBeGreaterThan(100);
  });
});

describe('Printer abilities', () => {
  it('a one-sided printer is sent a one-sided job; black and white prints grayscale', () => {
    expect(fitToPrinter({ duplex: 'long', gray: false }, { duplex: false, colour: true })).toEqual({ duplex: 'off', gray: false });
    expect(fitToPrinter({ duplex: 'short', gray: false }, { duplex: true, colour: false })).toEqual({ duplex: 'short', gray: true });
    expect(fitToPrinter({ duplex: 'long', gray: false }, undefined)).toEqual({ duplex: 'long', gray: false });
  });
  it('a booklet on a one-sided printer counts one side a sheet', () => {
    expect(paperUse(4, { handling: 'booklet' }).paper).toBe(2);
    expect(paperUse(4, { handling: 'booklet' }, true).paper).toBe(4);
  });
  it('a header keeps the margin wide enough not to sit on the page', () => {
    const [sh] = layoutSheets([letter], [0], { ...base, margin: 0, header: 'Hello' });
    expect(sh.cells[0].y).toBeGreaterThanOrEqual(18);
  });
});

describe('Ink estimate cache', () => {
  it('measures a sheet again only when what it shows changes', () => {
    const [sh] = layoutSheets([letter], [0], base);
    const k = inkKey(sh, base);
    expect(inkKey(sh, { ...base, header: 'x', footer: 'y', copies: 5, duplex: 'long', which: 'custom', range: '1' })).toBe(k);
    expect(inkKey(sh, { ...base, watermark: 'DRAFT' })).not.toBe(k);
    expect(inkKey(sh, { ...base, gray: true })).not.toBe(k);
    expect(inkKey(sh, { ...base, paint: [{ i: 3, x: 0, y: 0, w: 1, h: 1, kind: 'cover' }] })).toBe(k);
    expect(inkKey(sh, { ...base, paint: [{ i: 0, x: 0, y: 0, w: 1, h: 1, kind: 'cover' }] })).not.toBe(k);
  });
});

describe('Print Doctor cache', () => {
  it('draws each page once while the window is open, and stops when a newer check starts', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 3; i++) doc.addPage([612, 792]).drawText('Hi', { x: 100, y: 700, size: 20, font: await doc.embedFont(StandardFonts.Helvetica) });
    const bytes = await doc.save();
    let drawn = 0;
    const white = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255), width: w, height: h });
    const renderer = {
      withDoc: async <T>(_b: Uint8Array, fn: (e: unknown, d: unknown) => Promise<T>) => fn({}, {}),
      pixels: async (_e: unknown, _d: unknown, _i: number, scale: number) => { drawn++; return white(Math.ceil(8.5 * scale * 10), Math.ceil(11 * scale * 10)); },
    } as unknown as Renderer;
    const sizes = [letter, letter, letter], pages = [0, 1, 2];
    const sheets = layoutSheets(sizes, pages, base);
    const cache = doctorCache();
    const one = await examine({ bytes, sizes, pages, sheets, o: base, colored: false, renderer, cache });
    expect(drawn).toBe(6); /* ink and QR for each page */
    const two = await examine({ bytes, sizes, pages, sheets: layoutSheets(sizes, pages, { ...base, paper: 'a4' }), o: { ...base, paper: 'a4' }, colored: false, renderer, cache });
    expect(drawn).toBe(6);
    expect(two.map(f => f.id)).toEqual(one.map(f => f.id));
    const stopped = await examine({ bytes, sizes, pages, sheets, o: base, colored: false, renderer, cache: doctorCache(), stale: () => true });
    expect(stopped).toEqual([]);
  });
});

describe('Print-ready PDF text', () => {
  it('builds with a long header, and never loses a non-Latin line (written with the app fonts, or plainly when none load)', async () => {
    const doc = await PDFDocument.create(); doc.addPage([612, 792]);
    const src = await printSource(await doc.save(), [0], true);
    const sheets = layoutSheets([letter], [0], base);
    const long = await buildPrintPdf(src, sheets, { ...base, header: 'x'.repeat(190) }, { name: 'a.pdf' });
    expect(long.length).toBeGreaterThan(0);
    const arabic = await PDFDocument.load(await buildPrintPdf(src, sheets, { ...base, watermark: 'مسودة', header: '日本 {file}' }, { name: 'a.pdf' }));
    const fonts = arabic.getPage(0).node.Resources()!.lookup(PDFName.of('Font'), PDFDict);
    expect(fonts.keys().length).toBeGreaterThan(0);
  });
});
