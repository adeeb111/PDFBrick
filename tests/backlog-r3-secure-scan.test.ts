// Backlog round 3 (secure group): what scanPage sees: drawings nested deep (H2-9), the crop box (T17-8), and what
// comments and stamps draw (T22-5, T23-4, T24-4).
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, type PDFRef } from 'pdf-lib';
import { scanPage } from '../src/core/content';

async function withPicture(doc: PDFDocument) {
  return doc.context.register(doc.context.stream('x', { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 8, ColorSpace: 'DeviceGray' }));
}

describe('scanPage', () => {
  it('finds a picture inside six reused drawings nested in one another (H2-9)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([300, 300]);
    let inner: PDFRef = await withPicture(doc), name = 'Im0';
    for (let k = 0; k < 6; k++) {
      const op = k ? `/${name} Do` : `q 100 0 0 100 10 10 cm /${name} Do Q`;
      inner = ctx.register(ctx.stream(op, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 300, 300], Resources: { XObject: { [name]: inner } } }));
      name = `Fm${k}`;
    }
    p.node.set(PDFName.of('Contents'), ctx.register(ctx.stream(`/${name} Do`)));
    p.node.set(PDFName.of('Resources'), ctx.obj({ XObject: { [name]: inner } }));
    const s = scanPage(doc, p);
    expect(s.images.length).toBe(1);
    expect(s.cut).toBe(0);
  });
  it('a picture between the crop box and the media box is off the page (T17-8)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([612, 792]);
    p.node.set(PDFName.of('CropBox'), ctx.obj([0, 396, 306, 792]));
    p.node.set(PDFName.of('Contents'), ctx.register(ctx.stream('q 50 0 0 50 400 100 cm /Im0 Do Q')));
    p.node.set(PDFName.of('Resources'), ctx.obj({ XObject: { Im0: await withPicture(doc) } }));
    const s = scanPage(doc, p);
    expect(s.images.length).toBe(0);
    expect(s.offPage).toBe(1);
  });
  it('counts the picture, white text and thin lines a stamp draws, placed in its box (T22-5, T23-4, T24-4)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([600, 800]);
    const look = ctx.register(ctx.stream('q 0.1 w 0 0 m 10 0 l S Q 1 g BT /F1 9 Tf (sig) Tj ET q 100 0 0 50 0 0 cm /Im0 Do Q', {
      Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 100, 50], Resources: { XObject: { Im0: await withPicture(doc) } } }));
    p.node.set(PDFName.of('Annots'), ctx.obj([ctx.obj({ Type: 'Annot', Subtype: 'Stamp', Rect: [100, 100, 300, 200], AP: { N: look } })]));
    const s = scanPage(doc, p);
    expect(s.images.length).toBe(1);
    expect(Math.round(s.images[0].x)).toBe(100);
    expect(Math.round(s.images[0].w)).toBe(200);
    expect(Math.round(s.images[0].y)).toBe(600);
    expect(s.whiteText).toBe(1);
    expect(s.strokes).toBe(1);
    expect(s.thinStrokes).toBe(1);
  });
});

describe('stripText', () => {
  it('takes the text out of a tiling pattern too (H2-11)', async () => {
    const { stripText } = await import('../src/core/content');
    const { decodePDFRawStream, PDFRawStream } = await import('pdf-lib');
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([300, 300]);
    const pat = ctx.register(ctx.stream('BT /F1 9 Tf (PATTERNWORD) Tj ET', { Type: 'Pattern', PatternType: 1, PaintType: 1, TilingType: 1, BBox: [0, 0, 50, 50], XStep: 50, YStep: 50, Resources: {} }));
    p.node.set(PDFName.of('Resources'), ctx.obj({ Pattern: { P0: pat } }));
    p.node.set(PDFName.of('Contents'), ctx.register(ctx.stream('/Pattern cs /P0 scn 0 0 300 300 re f')));
    const out = await PDFDocument.load(await stripText(await doc.save()));
    const all: string[] = [];
    for (const [, o] of out.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream) all.push(new TextDecoder('latin1').decode(decodePDFRawStream(o).decode()));
    expect(all.some(s => s.includes('PATTERNWORD'))).toBe(false);
    expect(all.some(s => s.includes('re f'))).toBe(true);
  });
});
