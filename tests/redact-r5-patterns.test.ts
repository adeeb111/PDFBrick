// Round 5 (R5A-03): a picture or words painted through a tiling pattern or a soft mask under a mark cannot be cut out
// there, so the page is made a picture; a page whose pattern or soft mask stays away from the marks is not.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { installCanvas } from './helpers/offscreen-canvas';
import { recover } from './helpers/recover-secret';
import { redact } from '../src/secure/redact';
installCanvas();

const C = (doc: PDFDocument, s: string, dict: Record<string, unknown> = {}) => doc.context.register(doc.context.flateStream(s, dict as never));
const font = (doc: PDFDocument) => doc.context.register(doc.context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica', Encoding: 'WinAnsiEncoding' }));
/* a mark over "Zeltrax" drawn at 100,700 size 12 */
const MARK = new Map([[0, [{ x: 98, y: 792 - 700 - 12, w: 50, h: 17 }]]]);
const asPicture = (checks: string[][]) => checks.some(c => c[0] === 'Pages turned into pictures');
async function go(doc: PDFDocument, marks = MARK) {
  const res = await redact(nodeRenderer(), await doc.save({ useObjectStreams: false }), marks, false, []);
  return { ...res, left: await recover(res.out, 'Zeltrax') };
}

describe('redaction through patterns and soft masks', () => {
  it('words inside a tiling pattern filling the page', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]);
    const pat = C(doc, 'BT /F1 12 Tf 100 700 Td (Zeltrax) Tj ET', { Type: 'Pattern', PatternType: 1, PaintType: 1, TilingType: 1, BBox: [0, 0, 612, 792], XStep: 612, YStep: 792, Resources: { Font: { F1: font(doc) } } });
    page.node.set(PDFName.of('Resources'), doc.context.obj({ Pattern: { P1: pat } }));
    page.node.set(PDFName.of('Contents'), C(doc, '/Pattern cs /P1 scn 0 0 612 792 re f'));
    const r = await go(doc);
    expect(r.left).toEqual([]);
    expect(asPicture(r.checks)).toBe(true);
  }, 120000);

  it('words inside a soft mask', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]);
    const g = C(doc, '0 g 0 0 612 792 re f 1 g BT /F1 12 Tf 100 700 Td (Zeltrax) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 612, 792], Group: { S: 'Transparency', CS: 'DeviceGray' }, Resources: { Font: { F1: font(doc) } } });
    page.node.set(PDFName.of('Resources'), doc.context.obj({ ExtGState: { G1: { Type: 'ExtGState', SMask: { Type: 'Mask', S: 'Luminosity', G: g } } } }));
    page.node.set(PDFName.of('Contents'), C(doc, '/G1 gs 0 g 0 0 612 792 re f'));
    const r = await go(doc);
    expect(r.left).toEqual([]);
    expect(asPicture(r.checks)).toBe(true);
  }, 120000);

  it('a picture inside a tiling pattern', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]);
    const raw = new Uint8Array(40 * 40 * 3);
    for (let i = 0; i < 1600; i++) { raw[i * 3] = 0x5a; raw[i * 3 + 1] = 0xe1; raw[i * 3 + 2] = 0x7c; }
    const im = doc.context.register(doc.context.flateStream(raw, { Type: 'XObject', Subtype: 'Image', Width: 40, Height: 40, ColorSpace: 'DeviceRGB', BitsPerComponent: 8 }));
    const pat = C(doc, 'q 100 0 0 100 100 600 cm /Im1 Do Q', { Type: 'Pattern', PatternType: 1, PaintType: 1, TilingType: 1, BBox: [0, 0, 612, 792], XStep: 612, YStep: 792, Resources: { XObject: { Im1: im } } });
    page.node.set(PDFName.of('Resources'), doc.context.obj({ Pattern: { P1: pat } }));
    page.node.set(PDFName.of('Contents'), C(doc, '/Pattern cs /P1 scn 0 0 612 792 re f'));
    const res = await redact(nodeRenderer(), await doc.save({ useObjectStreams: false }), new Map([[0, [{ x: 95, y: 87, w: 110, h: 110 }]]]), false, []);
    const out = await PDFDocument.load(res.out);
    const left = [...out.context.enumerateIndirectObjects()].filter(([, o]) => { if (!(o instanceof PDFRawStream)) return false; try { return Buffer.from(decodePDFRawStream(o).decode()).toString('hex').includes('5ae17c'.repeat(30)); } catch { return false; } });
    expect(left.length).toBe(0);
  }, 120000);

  it('a page whose pattern and soft mask stay away from the marks is not made a picture', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), f = font(doc);
    const pat = C(doc, '0 0 10 10 re f', { Type: 'Pattern', PatternType: 1, PaintType: 1, TilingType: 1, BBox: [0, 0, 20, 20], XStep: 20, YStep: 20 });
    const g = C(doc, '1 g 0 0 612 792 re f', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 612, 792], Group: { S: 'Transparency', CS: 'DeviceGray' } });
    page.node.set(PDFName.of('Resources'), doc.context.obj({ Font: { F1: f }, Pattern: { P1: pat }, ExtGState: { G1: { Type: 'ExtGState', SMask: { Type: 'Mask', S: 'Luminosity', G: g } }, G0: { Type: 'ExtGState', SMask: 'None' } } }));
    page.node.set(PDFName.of('Contents'), C(doc, 'q /Pattern cs /P1 scn 0 0 200 200 re f Q q /G1 gs 0 g 300 0 200 200 re f Q /G0 gs 0 g 0 0 612 792 re f 1 g BT /F1 12 Tf 100 700 Td (Zeltrax) Tj ET BT /F1 12 Tf 100 500 Td (Keep me) Tj ET'));
    const r = await go(doc);
    expect(r.passed).toBe(true);
    expect(r.left).toEqual([]);
    expect(asPicture(r.checks)).toBe(false);
  }, 120000);
});
