import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFBool, StandardFonts } from 'pdf-lib';
import { pdfaProblems, makePdfa } from '../src/tools/convert/pdfa';

async function base() { const d = await PDFDocument.create(); d.addPage([612, 792]); return d; }
function annot(d: PDFDocument, o: Record<string, unknown>) {
  const p = d.getPage(0), a = d.context.register(d.context.obj({ Type: 'Annot', Rect: [10, 10, 60, 60], ...o } as never));
  const list = p.node.lookup(PDFName.of('Annots'));
  if (list instanceof PDFArray) list.push(a); else p.node.set(PDFName.of('Annots'), d.context.obj([a]));
}
const ap = (d: PDFDocument) => ({ N: d.context.register(d.context.stream('', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 50, 50] })) });
const has = (d: PDFDocument, re: RegExp) => pdfaProblems(d).some(p => re.test(p));

describe('PDF/A check', () => {
  it('a plain file has nothing to report', async () => { expect(pdfaProblems(await base())).toEqual([]); });
  it('LZW and XFA (T15-5)', async () => {
    const d = await base(); d.context.register(d.context.stream('x', { Filter: 'LZWDecode' }));
    expect(has(d, /compressed.*LZWDecode/)).toBe(true);
    const e = await base(); e.catalog.set(PDFName.of('AcroForm'), e.context.obj({ Fields: [], XFA: e.context.obj([]) }));
    expect(has(e, /XFA/)).toBe(true);
  });
  it('a stream compressed with a filter outside the standard ones (T32-6)', async () => {
    const d = await base(); d.context.register(d.context.stream('x', { Filter: 'BrotliDecode' }));
    expect(has(d, /BrotliDecode/)).toBe(true);
  });
  it('attachments (T16-6)', async () => {
    const d = await base(); await d.attach(new Uint8Array([1, 2]), 'sheet.xlsx', { mimeType: 'application/vnd.ms-excel' });
    expect(has(await PDFDocument.load(await d.save()), /attachments/)).toBe(true);
  });
  it('comments with no appearance, and NeedAppearances (T29-3)', async () => {
    const d = await base(); annot(d, { Subtype: 'Square', F: 4 });
    expect(has(d, /no fixed appearance/)).toBe(true);
    const e = await base(); e.catalog.set(PDFName.of('AcroForm'), e.context.obj({ Fields: [], NeedAppearances: PDFBool.True }));
    expect(has(e, /NeedAppearances/)).toBe(true);
  });
  it('comments not set to print, or hidden (T30-2)', async () => {
    const d = await base(); annot(d, { Subtype: 'Square', F: 0, AP: ap(d) });
    expect(has(d, /hidden or not set to print/)).toBe(true);
    const e = await base(); annot(e, { Subtype: 'Square', F: 4 | 2, AP: ap(e) });
    expect(has(e, /hidden or not set to print/)).toBe(true);
  });
  it('media annotations and barred actions (T30-3)', async () => {
    const d = await base(); annot(d, { Subtype: 'Screen', F: 4, AP: ap(d) });
    expect(has(d, /media/)).toBe(true);
    const e = await base(); annot(e, { Subtype: 'Link', F: 4, A: { S: 'Launch', F: 'calc.exe' } });
    expect(has(e, /actions/)).toBe(true);
  });
  it('a Named action other than turning pages (T31-1)', async () => {
    const d = await base(); annot(d, { Subtype: 'Link', F: 4, A: { S: 'Named', N: 'Print' } });
    expect(has(d, /actions/)).toBe(true);
    const e = await base(); annot(e, { Subtype: 'Link', F: 4, A: { S: 'Named', N: 'NextPage' } });
    expect(has(e, /actions/)).toBe(false);
  });
  it('appearance dictionaries of the wrong shape (T31-2)', async () => {
    const d = await base(); annot(d, { Subtype: 'Square', F: 4, AP: { ...ap(d), R: ap(d).N } });
    expect(has(d, /no fixed appearance/)).toBe(true);
  });
  it('a widget with an action of its own (T31-3)', async () => {
    const d = await base(); annot(d, { Subtype: 'Widget', FT: 'Btn', F: 4, AP: { N: { Off: ap(d).N } }, A: { S: 'GoTo', D: [d.getPage(0).ref, 'Fit'] } });
    expect(has(d, /actions/)).toBe(true);
  });
  it('entries that must not be there (T31-5, T31-7, T32-1, T32-3)', async () => {
    const d = await base();
    d.catalog.set(PDFName.of('Requirements'), d.context.obj([]));
    d.context.register(d.context.obj({ Type: 'ExtGState', TR: 'Identity' }));
    d.context.register(d.context.stream('', { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 8, ColorSpace: 'DeviceGray', Interpolate: true }));
    d.context.register(d.context.stream('', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 1, 1], OPI: {} }));
    const msg = pdfaProblems(d).find(p => /entries/.test(p)) ?? '';
    for (const k of ['Requirements', 'TR', 'Interpolate', 'OPI']) expect(msg).toContain(k);
  });
  it('a blend mode or rendering intent outside the standard ones (T32-2)', async () => {
    const d = await base(); d.context.register(d.context.obj({ Type: 'ExtGState', BM: 'Weird', RI: 'Odd' }));
    expect(has(d, /BM \/Weird/)).toBe(true);
    expect(has(d, /RI \/Odd/)).toBe(true);
  });
  it('a page smaller than 3 units (T32-8)', async () => {
    const d = await PDFDocument.create(); d.addPage([2, 100]);
    expect(has(d, /smaller than 3/)).toBe(true);
  });
  it('a signed file is named, since the copy no longer matches its signatures (T32-7)', async () => {
    const d = await base(); d.context.register(d.context.obj({ Type: 'Sig', ByteRange: [0, 10, 20, 30], Contents: d.context.obj([]) }));
    expect(has(d, /signed/)).toBe(true);
  });
  it('CMYK colour without a CMYK profile (T31-6), and no leftover objects (T35-3)', async () => {
    const d = await base();
    d.getPage(0).node.set(PDFName.of('Contents'), d.context.register(d.context.stream('0.1 0.2 0.3 0.4 k 0 0 10 10 re f')));
    const font = await d.embedFont(StandardFonts.Helvetica); void font;
    d.context.register(d.context.stream('ORPHANED-OLD-PAGE-BYTES'));
    const r = await makePdfa(await d.save(), 'x');
    expect(r.problems.some(p => /CMYK/.test(p))).toBe(true);
    expect(new TextDecoder('latin1').decode(r.out)).not.toContain('ORPHANED-OLD-PAGE-BYTES');
    expect((await PDFDocument.load(r.out)).catalog.lookup(PDFName.of('OutputIntents'))).toBeInstanceOf(PDFArray);
    void PDFDict;
  });
});
