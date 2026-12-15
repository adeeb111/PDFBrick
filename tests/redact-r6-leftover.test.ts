// Round 6 (R5R-08): the original of a picture blacked out stayed in the file when a comment never shown drew it, or
// when a second copy of it, stored another way and drawn by no page, was listed where the page takes its pictures
// from. A comment that is shown or printed, or a form field's box, still keeps it.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, PDFDict, decodePDFRawStream } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { installCanvas } from './helpers/offscreen-canvas';
import { redact } from '../src/secure/redact';
installCanvas();

const W = 40, H = 40, PIX = new Uint8Array(W * H * 3);
for (let i = 0; i < W * H; i++) { PIX[i * 3] = 0x5a; PIX[i * 3 + 1] = 0xe1; PIX[i * 3 + 2] = 0x7c; }
const SEC = '5ae17c'.repeat(30);
const img = (doc: PDFDocument) => doc.context.register(doc.context.flateStream(PIX, { Type: 'XObject', Subtype: 'Image', Width: W, Height: H, ColorSpace: 'DeviceRGB', BitsPerComponent: 8 } as never));
const C = (doc: PDFDocument, s: string, d: Record<string, unknown> = {}) => doc.context.register(doc.context.flateStream(s, d as never));
const left = (doc: PDFDocument) => [...doc.context.enumerateIndirectObjects()].filter(([, o]) => { if (!(o instanceof PDFRawStream)) return false; try { return Buffer.from(decodePDFRawStream(o).decode()).toString('hex').includes(SEC); } catch { return false; } }).length;
async function run(build: (doc: PDFDocument) => void) {
  const doc = await PDFDocument.create();
  build(doc);
  const res = await redact(nodeRenderer(), await doc.save({ useObjectStreams: false }), new Map([[0, [{ x: 95, y: 87, w: 110, h: 110 }]]]), false, []);
  return { ...res, left: left(await PDFDocument.load(res.out)) };
}
/** A page drawing the picture under the mark, and a comment (or field box) away from it drawing the same picture. */
const withAnnot = (sub: string, F: number) => (doc: PDFDocument) => {
  const p = doc.addPage([612, 792]), im = img(doc);
  p.node.set(PDFName.of('Resources'), doc.context.obj({ XObject: { Im1: im } }));
  p.node.set(PDFName.of('Contents'), C(doc, 'q 100 0 0 100 100 600 cm /Im1 Do Q'));
  const ap = C(doc, 'q 50 0 0 50 0 0 cm /I Do Q', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 50, 50], Resources: { XObject: { I: im } } });
  p.node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: sub, Rect: [400, 100, 450, 150], F, AP: { N: ap } }))]));
};

describe('originals of a blacked-out picture', () => {
  it('a hidden comment drawing it does not keep it', async () => {
    const r = await run(withAnnot('Stamp', 2));
    expect(r.left).toBe(0);
    expect(r.passed).toBe(true);
  }, 120000);

  it('a comment kept off the screen and not printed does not keep it', async () => {
    expect((await run(withAnnot('Stamp', 32))).left).toBe(0);
  }, 120000);

  it('a comment off the screen but printed keeps it', async () => {
    expect((await run(withAnnot('Stamp', 32 | 4))).left).toBe(1);
  }, 120000);

  it('a hidden form field box keeps it (a script may show it)', async () => {
    expect((await run(withAnnot('Widget', 2))).left).toBe(1);
  }, 120000);

  it('a second copy stored another way, drawn by no page, in the list the page inherits', async () => {
    const r = await run(doc => {
      const p = doc.addPage([612, 792]), im = img(doc);
      const im2 = doc.context.register(doc.context.stream(PIX, { Type: 'XObject', Subtype: 'Image', Width: W, Height: H, ColorSpace: 'DeviceRGB', BitsPerComponent: 8 } as never));
      doc.catalog.lookup(PDFName.of('Pages'), PDFDict).set(PDFName.of('Resources'), doc.context.obj({ XObject: { Im1: im, Im2: im2 } }));
      p.node.delete(PDFName.of('Resources'));
      p.node.set(PDFName.of('Contents'), C(doc, 'q 100 0 0 100 100 600 cm /Im1 Do Q'));
    });
    expect(r.left).toBe(0);
    expect(r.passed).toBe(true);
  }, 120000);

  it('a second picture another page draws stays', async () => {
    const r = await run(doc => {
      const p = doc.addPage([612, 792]), p2 = doc.addPage([612, 792]), im = img(doc);
      const im2 = doc.context.register(doc.context.stream(PIX, { Type: 'XObject', Subtype: 'Image', Width: W, Height: H, ColorSpace: 'DeviceRGB', BitsPerComponent: 8 } as never));
      doc.catalog.lookup(PDFName.of('Pages'), PDFDict).set(PDFName.of('Resources'), doc.context.obj({ XObject: { Im1: im, Im2: im2 } }));
      p.node.delete(PDFName.of('Resources')); p2.node.delete(PDFName.of('Resources'));
      p.node.set(PDFName.of('Contents'), C(doc, 'q 100 0 0 100 100 600 cm /Im1 Do Q'));
      p2.node.set(PDFName.of('Contents'), C(doc, 'q 100 0 0 100 100 600 cm /Im2 Do Q'));
    });
    expect(r.left).toBe(1);
  }, 120000);
});
