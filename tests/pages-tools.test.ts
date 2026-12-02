// @vitest-environment happy-dom
// The newer tools' work on made-up PDFs: forms, stamps, the dark copy, trimming, contents, repeated pages, counting.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { PDFDocument, PDFName, PDFArray, PDFDict, StandardFonts } from 'pdf-lib';
import * as T from '../src/core/pages-tools';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

async function pdf(pages = 2, form = false) {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage([595, 842]).drawText(`Page ${i + 1}`, { x: 60, y: 760, size: 12, font: await d.embedFont(StandardFonts.Helvetica) });
  if (form) {
    const f = d.getForm(), p = d.getPage(0);
    f.createTextField('Name').addToPage(p, { x: 60, y: 600, width: 200, height: 20 });
    f.createCheckBox('Agree').addToPage(p, { x: 60, y: 560, width: 14, height: 14 });
    const dd = f.createDropdown('Province'); dd.addOptions(['Ontario', 'Quebec']); dd.addToPage(p, { x: 60, y: 520, width: 120, height: 20 });
  }
  return d.save();
}

describe('forms', () => {
  it('lists fields and fills them in', async () => {
    const b = await pdf(1, true);
    expect((await T.formFields(b)).map(f => [f.name, f.kind])).toEqual([['Name', 'text'], ['Agree', 'check'], ['Province', 'choice']]);
    const r = await T.fillForm(b, { Name: 'Jane Doe', Agree: 'yes', Province: 'Quebec' });
    expect(r.changed).toBe(3);
    expect((await T.formFields(r.bytes)).map(f => f.value)).toEqual(['Jane Doe', 'yes', 'Quebec']);
  });
  it('finds blanks in text and makes fields of them', async () => {
    // "Name: __________" set in 12 pt Helvetica: the label is 38.7 pt wide and the line 66.7 pt
    const blanks = T.findBlanks([{ text: 'Name: __________', x: 60, y: 100, w: 105.4, h: 12 }, { text: '☐ I agree', x: 60, y: 130, w: 90, h: 12 }], 0);
    expect(blanks.map(b => b.kind)).toEqual(['text', 'check']);
    expect(blanks[0].x).toBeCloseTo(60 + 38.7, 0);
    expect(blanks[0].w).toBeCloseTo(66.7, 0);
    const r = await T.addFields(await pdf(1), blanks);
    expect(r.added).toBe(2);
    expect((await T.formFields(r.bytes)).map(f => f.kind)).toEqual(['text', 'check']);
  });
});

describe('stamps, dark copy, trimming', () => {
  it('stamps the pages asked for', async () => {
    const out = await T.stamp(await pdf(2), { word: 'Approved', color: '#1E8E5A', pages: [1], spot: 'tr', sub: '29 Nov 2026' });
    const d = await PDFDocument.load(out);
    const len = (i: number) => String(d.getPage(i).node.Contents()?.toString() ?? '').length;
    expect(d.getPage(1).node.Resources()?.get(PDFName.of('Font'))).toBeTruthy();
    expect(len(1)).toBeGreaterThan(0);
  });
  it('the dark copy lays a difference layer over every page', async () => {
    const d = await PDFDocument.load(await T.darkCopy(await pdf(2)));
    for (const p of d.getPages()) {
      const gs = p.node.Resources()!.lookup(PDFName.of('ExtGState'), PDFDict);
      expect([...gs.values()].some(v => String(d.context.lookup(v)).includes('/BM /Difference'))).toBe(true);
    }
  });
  it('finds the ink and trims to it with room round it', async () => {
    const W = 100, H = 140, data = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 20; y < 60; y++) for (let x = 10; x < 50; x++) { const o = (y * W + x) * 4; data[o] = data[o + 1] = data[o + 2] = 0; }
    const box = T.inkBox({ width: W, height: H, data }, 0.5)!;
    expect(box).toEqual({ x: 20, y: 40, w: 80, h: 80 });
    expect(T.inkBox({ width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(255) }, 1)).toBeNull();
    const r = await T.cropTo(await pdf(1), [box], 10);
    expect(r.cropped).toBe(1);
    const cb = (await PDFDocument.load(r.bytes)).getPage(0).getCropBox();
    expect([cb.x, cb.y, cb.width, cb.height]).toEqual([10, 842 - 30 - 100, 100, 100]);
  });
});

describe('contents, repeats, counting', () => {
  it('headings are the larger short lines', () => {
    const pages = [[{ size: 20, text: 'Introduction', y: 50 }, { size: 11, text: 'Body text goes on here.', y: 90 }], [{ size: 14, text: 'Background', y: 50 }, { size: 20, text: 'Results', y: 300 }, { size: 20, text: 'A sentence that ends.', y: 400 }]];
    expect(T.findHeadings(pages, 11)).toEqual([{ title: 'Introduction', level: 0, page: 0 }, { title: 'Background', level: 1, page: 1 }, { title: 'Results', level: 0, page: 1 }]);
  });
  it('a contents page goes first and links to the pages', async () => {
    const d = await PDFDocument.load(await T.addToc(await pdf(3), [{ title: 'Introduction', level: 0, page: 0 }, { title: 'Results', level: 0, page: 2 }]));
    expect(d.getPageCount()).toBe(4);
    const annots = d.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray);
    expect(annots.size()).toBe(2);
    const dest = (d.context.lookup(annots.get(1)) as PDFDict).lookup(PDFName.of('Dest'), PDFArray);
    expect(dest.get(0)).toBe(d.getPage(3).ref);
  });
  it('a page that repeats an earlier one is found, a different one is not', () => {
    const a = Array(256).fill(250), b = Array(256).fill(250); b[3] = 0;
    expect(T.repeats([{ text: 'Invoice 1', print: a }, { text: 'Invoice 2', print: a }, { text: 'Invoice  1', print: a.map(v => v - 2) }, { text: 'Invoice 1', print: b.map(() => 10) }])).toEqual([[2, 0]]);
  });
  it('counts words in any script, and reading time', () => {
    const c = T.countText(['Hello world, it’s 2026.', 'আমি বাংলায় গান গাই', '']);
    expect(c.perPage).toEqual([4, 4, 0]);
    expect(c.words).toBe(8);
    expect(c.empty).toBe(1);
    expect(c.minutes).toBe(1);
  });
});

describe('dark copy and comments', () => {
  it('draws comments into the page (so they turn dark with it) and keeps links', async () => {
    const { PDFDocument, PDFName, PDFArray } = await import('pdf-lib');
    const d = await PDFDocument.create(), page = d.addPage([300, 300]), ctx = d.context;
    const ap = ctx.register(ctx.stream('0 0 1 rg 0 0 50 20 re f', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 50, 20] }));
    const note = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'FreeText', Rect: [100, 100, 150, 120], AP: { N: ap }, Contents: 'Note' }));
    const link = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 40, 20] }));
    page.node.set(PDFName.of('Annots'), ctx.obj([note, link]));
    const out = await PDFDocument.load(await T.darkCopy(await d.save()));
    const annots = out.getPage(0).node.lookup(PDFName.of('Annots'));
    expect(annots instanceof PDFArray ? annots.size() : 0).toBe(1);        /* the link stays */
    const xo = out.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'));
    expect(String(xo)).toMatch(/Annot/);                                   /* the comment is drawn in the page */
  });
  it('keeps a hidden comment as it was instead of deleting it', async () => {
    const d = await PDFDocument.create(), page = d.addPage([300, 300]), ctx = d.context;
    const ap = ctx.register(ctx.stream('0 0 1 rg 0 0 50 20 re f', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 50, 20] }));
    const shown = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'FreeText', Rect: [100, 100, 150, 120], AP: { N: ap }, Contents: 'Shown' }));
    const hidden = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', F: 2, Rect: [10, 10, 30, 30], AP: { N: ap }, Contents: 'Hidden' }));
    page.node.set(PDFName.of('Annots'), ctx.obj([shown, hidden]));
    const out = await PDFDocument.load(await T.darkCopy(await d.save()));
    const annots = out.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray);
    expect(annots.asArray().map(r => String((out.context.lookup(r) as PDFDict).get(PDFName.of('Contents'))))).toEqual(['/Hidden']);
  });
});

describe('0.7.1 checks', () => {
  it('a stamp on a turned page keeps its frame', async () => {
    const d = await PDFDocument.load(await pdf(1)); d.getPage(0).setRotation((await import('pdf-lib')).degrees(90));
    const out = await PDFDocument.load(await T.stamp(await d.save(), { word: 'Paid', color: '#1E8E5A', pages: [0], spot: 'tr' }));
    const streams = (out.getPage(0).node.Contents() as PDFArray).asArray().map(r => out.context.lookup(r));
    const { decodePDFRawStream } = await import('pdf-lib');
    const text = streams.map(s => new TextDecoder('latin1').decode(decodePDFRawStream(s as never).decode())).join('\n');
    /* pdf-lib draws the frame as a closed path that is stroked */
    expect(text).toMatch(/\bh\s+[BS]\b/);
  });
  it('a stamp checks its pages, word and size', async () => {
    const b = await pdf(1);
    await expect(T.stamp(b, { word: 'Paid', color: '#000000', pages: [3], spot: 'tr' })).rejects.toThrow(/None of those pages/);
    await expect(T.stamp(b, { word: '  ', color: '#000000', pages: [0], spot: 'tr' })).rejects.toThrow(/word/);
    await expect(T.stamp(b, { word: 'Paid', color: '#000000', pages: [0], spot: 'tr', size: 0 })).rejects.toThrow(/size/);
  });
  it('a radio choice can be cleared, and misspelt names are listed', async () => {
    const d = await PDFDocument.create(), p = d.addPage([300, 300]), r = d.getForm().createRadioGroup('Size');
    r.addOptionToPage('S', p, { x: 10, y: 10, width: 12, height: 12 }); r.addOptionToPage('L', p, { x: 40, y: 10, width: 12, height: 12 }); r.select('L');
    const out = await T.fillForm(await d.save(), { Size: '', Nmae: 'x' });
    expect(out.changed).toBe(1);
    expect(out.unknown).toEqual(['Nmae']);
    expect((await T.formFields(out.bytes))[0].value).toBe('');
  });
  it('three underscores are a blank', () => {
    expect(T.findBlanks([{ text: 'Date ___', x: 0, y: 0, w: 50, h: 10 }], 0)).toHaveLength(1);
  });
  it('signature fields are counted', async () => {
    const d = await PDFDocument.create(); d.addPage();
    const ctx = d.context, sig = ctx.register(ctx.obj({ FT: 'Sig', T: (await import('pdf-lib')).PDFHexString.fromText('Sign here'), Kids: [] }));
    d.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [sig] }));
    const b = await d.save();
    expect(await T.formFields(b)).toEqual([]);
    expect(await T.signatureFields(b)).toBe(1);
  });
  it('a crop margin below 0 is refused', async () => {
    await expect(T.cropTo(await pdf(1), [{ x: 10, y: 10, w: 200, h: 200 }], -5)).rejects.toThrow(/margin/);
  });
});
