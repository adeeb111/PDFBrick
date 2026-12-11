import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { deflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream, PDFString, StandardFonts, degrees, decodePDFRawStream } from 'pdf-lib';
import { overlay, addBlank, addPicture, removeAnnotations, combineToOne } from '../src/core/pages-more';
import { addToc } from '../src/core/pages-tools';
import { extractFrom } from '../src/core/ops';
import { readLabels, writeLabels } from '../src/core/carry';
import { secureClean, CLEAN_DEFAULTS } from '../src/secure/clean';

async function pages(n: number, size: [number, number] = [200, 300]) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < n; i++) doc.addPage(size).drawText(`page ${i + 1}`, { x: 20, y: 100, size: 12, font });
  return doc;
}
const lastOps = (doc: PDFDocument, i = 0) => {
  const c = doc.getPage(i).node.lookup(PDFName.of('Contents'));
  const ref = c instanceof PDFArray ? c.get(c.size() - 1) : doc.getPage(i).node.get(PDFName.of('Contents'));
  return new TextDecoder().decode(decodePDFRawStream(doc.context.lookup(ref as PDFRef) as PDFRawStream).decode());
};
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));

describe('cropped pages', () => {
  it('overlay is fitted to the crop box (T17-4)', async () => {
    const base = await pages(1, [600, 800]); base.getPage(0).setCropBox(100, 100, 200, 300);
    const over = await pages(1);
    const out = await PDFDocument.load(await overlay(await base.save(), await over.save(), { behind: false, matchPages: false, opacity: 100 }));
    /* the overlay (200 x 300) fills the 200 x 300 crop box at 100, 100 */
    expect(lastOps(out)).toMatch(/1 0 0 1 100 100 cm/);
  });

  it('a blank beside a cropped page has its shown size (T17-6)', async () => {
    const doc = await pages(1, [600, 800]); doc.getPage(0).setCropBox(0, 0, 300, 400);
    const out = await PDFDocument.load(await addBlank(await doc.save(), 'end'));
    expect(out.getPage(1).getSize()).toEqual({ width: 300, height: 400 });
  });

  it('a picture is sized from the crop box (T18-4)', async () => {
    const doc = await pages(1, [612, 792]); doc.getPage(0).setCropBox(0, 0, 306, 396);
    const out = await PDFDocument.load(await addPicture(await doc.save(), PNG, 'png', { pages: [0], spot: 'center', widthShare: 0.5, opacity: 100, margin: 0 }));
    expect(lastOps(out)).toMatch(/153 0 0 153 /);
  });
});

describe('contents page', () => {
  it('takes the shape the pages show and keeps the page labels with their pages (T17-7, T13-2)', async () => {
    const doc = await pages(3, [612, 792]);
    for (const p of doc.getPages()) p.setRotation(degrees(90));
    writeLabels(doc, [{ style: 'r', prefix: '', n: 1 }, { style: 'D', prefix: '', n: 1 }, { style: 'D', prefix: '', n: 2 }]);
    const out = await PDFDocument.load(await addToc(await doc.save(), [{ title: 'Part', level: 0, page: 2 }]));
    expect(out.getPage(0).getSize()).toEqual({ width: 792, height: 612 });
    expect(readLabels(out)?.map(l => `${l.style}${l.n}`)).toEqual(['1', 'r1', 'D1', 'D2']);
  });
});

describe('removed links in a tagged file (T18-3)', () => {
  it('keep nothing of their address', async () => {
    const doc = await pages(1), ctx = doc.context;
    const link = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 50, 30], A: { S: 'URI', URI: PDFString.of('https://secret.example/x9') } }));
    doc.getPage(0).node.set(PDFName.of('Annots'), ctx.obj([link]));
    const objr = ctx.obj({ Type: 'OBJR', Obj: link });
    doc.catalog.set(PDFName.of('StructTreeRoot'), ctx.register(ctx.obj({ Type: 'StructTreeRoot', K: [ctx.obj({ S: 'Link', K: [objr] })] })));
    const { bytes } = await removeAnnotations(await doc.save(), false);
    const out = await PDFDocument.load(bytes);
    const left = out.context.enumerateIndirectObjects().some(([, o]) => o instanceof PDFDict && o.has(PDFName.of('A')));
    expect(left).toBe(false);
  });
});

describe('document info and link actions', () => {
  it('extract keeps the creating program and date (T17-5)', async () => {
    const doc = await pages(1); doc.setCreator('Word'); doc.setCreationDate(new Date('2020-01-02T00:00:00Z'));
    const out = await PDFDocument.load(await extractFrom(await PDFDocument.load(await doc.save(), { updateMetadata: false }), [0]), { updateMetadata: false });
    expect(out.getCreator()).toBe('Word');
    expect(out.getCreationDate()?.toISOString()).toBe('2020-01-02T00:00:00.000Z');
  });

  it('a link that opens another file survives combine to one page (T17-9)', async () => {
    const doc = await pages(1), ctx = doc.context;
    const link = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 50, 30], A: { S: 'GoToR', F: PDFString.of('other.pdf'), D: [0, PDFName.of('Fit')] } }));
    doc.getPage(0).node.set(PDFName.of('Annots'), ctx.obj([link]));
    const out = await PDFDocument.load(await combineToOne(await doc.save()));
    const a = (out.getPage(0).node.lookup(PDFName.of('Annots')) as PDFArray | undefined)?.lookup(0) as PDFDict | undefined;
    expect((a?.lookup(PDFName.of('A')) as PDFDict | undefined)?.get(PDFName.of('S'))?.toString()).toBe('/GoToR');
  });
});

describe('Secure Export: a JPEG behind a filter list (T17-10)', () => {
  it('loses its camera details too', async () => {
    const base = new Uint8Array(fs.readFileSync('tests/fixtures/photo.jpg')), len = 2 + 2 + ((base[4] << 8) | base[5]);
    const model = new TextEncoder().encode('Exif\0\0II*\0SERIAL-0042');
    const seg = new Uint8Array(4 + model.length); seg.set([0xff, 0xe1, (model.length + 2) >> 8, (model.length + 2) & 255]); seg.set(model, 4);
    const jpg = new Uint8Array([...base.subarray(0, len), ...seg, ...base.subarray(len)]);
    const doc = await PDFDocument.create(), img = await doc.embedJpg(base);
    doc.addPage([64, 48]).drawImage(img, { x: 0, y: 0, width: 64, height: 48 });
    await img.embed();
    const wrapped = deflateSync(jpg), dict = doc.context.obj({ Type: 'XObject', Subtype: 'Image', Width: 64, Height: 48, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: ['FlateDecode', 'DCTDecode'], Length: wrapped.length });
    doc.context.assign(img.ref, PDFRawStream.of(dict as PDFDict, wrapped));
    const { out } = await secureClean(await doc.save(), CLEAN_DEFAULTS);
    const d = await PDFDocument.load(out);
    const pics = d.context.enumerateIndirectObjects().map(([, o]) => o).filter((o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype'))?.toString() === '/Image');
    expect(pics).toHaveLength(1);
    expect(pics[0].dict.get(PDFName.of('Filter'))?.toString()).toBe('/DCTDecode');
    expect(Buffer.from(pics[0].contents).includes('SERIAL-0042')).toBe(false);
  });
});
