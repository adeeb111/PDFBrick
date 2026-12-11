import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict } from 'pdf-lib';
import { flattenForPrint } from '../src/print/annots';
import { examine, doctorCache } from '../src/print/doctor';
import { layoutSheets, type PrintOpts } from '../src/app/print-layout';
import type { Renderer } from '../src/engine/pdfium';

const base: PrintOpts = { which: 'all', range: '', subset: 'all', reverse: false, handling: 'scale', sizing: 'fit', scale: 100, paper: 'letter', orient: 'auto', perSheet: 1, gray: false, marks: true, white: false };
const letter = { w: 612, h: 792 };

function marks(doc: PDFDocument) {
  const xo = doc.getPages()[0].node.Resources()?.lookup(PDFName.of('XObject'));
  return xo instanceof PDFDict ? xo.keys().filter(k => k.toString().startsWith('/PrintMark')).length : 0;
}

describe('Print: markups drawn into the page', () => {
  it('keeps a link written directly in the Annots list (T128-1)', async () => {
    const doc = await PDFDocument.create();
    const p = doc.addPage([612, 792]);
    const link = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 100, 30], F: 4 });
    p.node.set(PDFName.of('Annots'), doc.context.obj([link]));
    flattenForPrint(doc, [0], true);
    const a = p.node.Annots();
    expect(a?.size()).toBe(1);
  });
  it('draws a printable markup that has no appearance of its own (T96-2)', async () => {
    const doc = await PDFDocument.create();
    const p = doc.addPage([612, 792]);
    const sq = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Square', Rect: [50, 50, 150, 150], F: 4, C: [1, 0, 0] }));
    p.node.set(PDFName.of('Annots'), doc.context.obj([sq]));
    flattenForPrint(doc, [0], true);
    expect(marks(doc)).toBe(1);
  });
  it('a box with states and no chosen state prints its Off look (H9-37)', async () => {
    const doc = await PDFDocument.create();
    const p = doc.addPage([612, 792]);
    const box = (s: string) => doc.context.register(doc.context.stream(s, { BBox: [0, 0, 10, 10] }));
    const n = doc.context.obj({ Yes: box('0 0 10 10 re f'), Off: box('0 0 10 10 re S') });
    const a = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Ink', Rect: [50, 50, 60, 60], F: 4, AP: { N: n } }));
    p.node.set(PDFName.of('Annots'), doc.context.obj([a]));
    flattenForPrint(doc, [0], true);
    expect(marks(doc)).toBe(1);
  });
});

describe('Print Doctor', () => {
  const white = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255), width: w, height: h });
  const renderer = {
    withDoc: async <T>(_b: Uint8Array, fn: (e: unknown, d: unknown) => Promise<T>) => fn({}, {}),
    pixels: async (_e: unknown, _d: unknown, _i: number, scale: number) => white(Math.ceil(8.5 * scale * 10), Math.ceil(11 * scale * 10)),
  } as unknown as Renderer;
  async function file(n: number) { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([612, 792]); return d.save(); }

  it('warns when every page is blank (T9-2)', async () => {
    const bytes = await file(2), sizes = [letter, letter], pages = [0, 1];
    const out = await examine({ bytes, sizes, pages, sheets: layoutSheets(sizes, pages, base), o: base, colored: false, renderer, cache: doctorCache() });
    const b = out.find(f => f.id === 'blank')!;
    expect(b.level).toBe('warn');
    expect(b.fix).toBeUndefined();
  });
  it('passes over a sheet naming a page that is gone (H9-38)', async () => {
    const bytes = await file(3), sizes = [letter, letter, letter], pages = [0, 1, 2];
    const sheets = layoutSheets([...sizes, letter, letter], [0, 1, 2, 3, 4], base);
    const out = await examine({ bytes, sizes, pages, sheets, o: { ...base, orient: 'portrait' }, colored: false, renderer, cache: doctorCache() });
    expect(out.length).toBeGreaterThan(0);
  });
  it('names the pages checked for QR codes when printing does not start at page 1 (T9-8)', async () => {
    const bytes = await file(25), sizes = Array.from({ length: 25 }, () => letter), pages = Array.from({ length: 22 }, (_, k) => k + 3);
    const out = await examine({ bytes, sizes, pages, sheets: layoutSheets(sizes, pages, base), o: base, colored: false, renderer, cache: doctorCache() });
    const q = out.find(f => f.id === 'qr' && f.level === 'note')!;
    expect(q.title).not.toContain('first 20');
    expect(q.title).toContain('4, 5');
  });
});
