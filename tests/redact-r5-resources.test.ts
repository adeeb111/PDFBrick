// Round 5 (R5A-01, R5A-02): a picture blacked out, or a font only the removed words used, must not stay in the file
// through resources the page inherits from the page tree, shares with another page, or lists under a second name.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFName, PDFRawStream, PDFDict, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { installCanvas } from './helpers/offscreen-canvas';
import { redact } from '../src/secure/redact';
installCanvas();

const W = 40, H = 40;
function secretImg(doc: PDFDocument, extra: Record<string, unknown> = {}) {
  const raw = new Uint8Array(W * H * 3);
  for (let i = 0; i < W * H; i++) { raw[i * 3] = 0x5a; raw[i * 3 + 1] = 0xe1; raw[i * 3 + 2] = 0x7c; }
  return doc.context.register(doc.context.flateStream(raw, { Type: 'XObject', Subtype: 'Image', Width: W, Height: H, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, ...extra } as never));
}
/* streams still holding the picture's own pixels */
function secretLeft(doc: PDFDocument) {
  let n = 0;
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    if (!(o instanceof PDFRawStream)) continue;
    let b: Uint8Array; try { b = decodePDFRawStream(o).decode(); } catch { continue; }
    if (Buffer.from(b).toString('hex').includes('5ae17c'.repeat(30))) n++;
  }
  return n;
}
const MARK = new Map([[0, [{ x: 95, y: 87, w: 110, h: 110 }]]]);
const content = (doc: PDFDocument, s: string) => doc.context.register(doc.context.flateStream(s));
async function run(build: (doc: PDFDocument) => void) {
  const doc = await PDFDocument.create();
  build(doc);
  const res = await redact(nodeRenderer(), await doc.save({ useObjectStreams: false }), MARK, false, []);
  return { ...res, left: secretLeft(await PDFDocument.load(res.out)) };
}

describe('redaction and shared or inherited resources', () => {
  it('blacks out a picture listed in resources inherited from the page tree', async () => {
    const r = await run(doc => {
      const p = doc.addPage([612, 792]);
      doc.catalog.lookup(PDFName.of('Pages'), PDFDict).set(PDFName.of('Resources'), doc.context.obj({ XObject: { Im1: secretImg(doc) } }));
      p.node.delete(PDFName.of('Resources'));
      p.node.set(PDFName.of('Contents'), content(doc, 'q 100 0 0 100 100 600 cm /Im1 Do Q'));
    });
    expect(r.passed).toBe(true);
    expect(r.left).toBe(0);
  }, 120000);

  it('keeps another page\'s picture but not the original of the one blacked out, in one shared resources list', async () => {
    const r = await run(doc => {
      const p = doc.addPage([612, 792]), p2 = doc.addPage([612, 792]);
      const res = doc.context.register(doc.context.obj({ XObject: { Im1: secretImg(doc), Im2: secretImg(doc) } }));
      p.node.set(PDFName.of('Resources'), res); p2.node.set(PDFName.of('Resources'), res);
      p.node.set(PDFName.of('Contents'), content(doc, 'q 100 0 0 100 100 600 cm /Im1 Do Q'));
      p2.node.set(PDFName.of('Contents'), content(doc, 'q 10 0 0 10 10 10 cm /Im2 Do Q'));
    });
    expect(r.passed).toBe(true);
    /* (page 2's own picture, shown away from any mark) */
    expect(r.left).toBe(1);
  }, 120000);

  it('keeps the picture on a page that shows it when another page has it blacked out', async () => {
    const r = await run(doc => {
      const p = doc.addPage([612, 792]), p2 = doc.addPage([612, 792]);
      const res = doc.context.register(doc.context.obj({ XObject: { Im1: secretImg(doc) } }));
      p.node.set(PDFName.of('Resources'), res); p2.node.set(PDFName.of('Resources'), res);
      p.node.set(PDFName.of('Contents'), content(doc, 'q 100 0 0 100 100 600 cm /Im1 Do Q'));
      p2.node.set(PDFName.of('Contents'), content(doc, 'q 10 0 0 10 10 10 cm /Im1 Do Q'));
    });
    expect(r.passed).toBe(true);
    expect(r.left).toBe(1);
    const out = await PDFDocument.load(r.out), xo = (i: number) => out.getPage(i).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict).get(PDFName.of('Im1'));
    expect(xo(0)).not.toBe(xo(1));
  }, 120000);

  it('gives every name the page lists the picture by the blacked-out copy', async () => {
    const r = await run(doc => {
      const p = doc.addPage([612, 792]), im = secretImg(doc);
      p.node.set(PDFName.of('Resources'), doc.context.obj({ XObject: { Im1: im, ImX: im } }));
      p.node.set(PDFName.of('Contents'), content(doc, 'q 100 0 0 100 100 600 cm /Im1 Do Q'));
    });
    expect(r.passed).toBe(true);
    expect(r.left).toBe(0);
  }, 120000);

  it('drops an inherited picture a page made a picture drew', async () => {
    /* (a picture with a decode list is not blacked out in its pixels: the page is made a picture) */
    const r = await run(doc => {
      const p = doc.addPage([612, 792]);
      doc.catalog.lookup(PDFName.of('Pages'), PDFDict).set(PDFName.of('Resources'), doc.context.obj({ XObject: { Im1: secretImg(doc, { Decode: [1, 0, 1, 0, 1, 0] }) } }));
      p.node.delete(PDFName.of('Resources'));
      p.node.set(PDFName.of('Contents'), content(doc, 'q 100 0 0 100 100 600 cm /Im1 Do Q'));
    });
    expect(r.checks.some(c => c[0] === 'Pages turned into pictures')).toBe(true);
    expect(r.left).toBe(0);
  }, 120000);

  it('the check fails when the original picture is still kept in the file', async () => {
    /* (kept as the other version of a picture shown away from the mark, which Redact does not follow) */
    const r = await run(doc => {
      const p = doc.addPage([612, 792]), im = secretImg(doc), raw = new Uint8Array(W * H * 3).fill(0x20);
      const other = doc.context.register(doc.context.flateStream(raw, { Type: 'XObject', Subtype: 'Image', Width: W, Height: H, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Alternates: [{ Image: im }] } as never));
      p.node.set(PDFName.of('Resources'), doc.context.obj({ XObject: { Im1: im, Im2: other } }));
      p.node.set(PDFName.of('Contents'), content(doc, 'q 100 0 0 100 100 600 cm /Im1 Do Q q 50 0 0 50 400 100 cm /Im2 Do Q'));
    });
    expect(r.left).toBe(1);
    expect(r.passed).toBe(false);
    expect(r.checks.some(c => c[0] === 'Pictures under the marks')).toBe(true);
  }, 120000);

  it('drops a font only the removed words used, inherited from the page tree', async () => {
    const doc = await PDFDocument.create(); doc.registerFontkit(fontkit);
    const page = doc.addPage([612, 792]), hel = await doc.embedFont(StandardFonts.Helvetica);
    const secret = await doc.embedFont(readFileSync('public/fonts/NotoSans_400Regular.ttf'), { subset: true });
    page.drawText('Keep ', { x: 40, y: 700, size: 12, font: hel });
    const x0 = 40 + hel.widthOfTextAtSize('Keep ', 12);
    page.drawText('Zeltrax', { x: x0, y: 700, size: 12, font: secret });
    const d2 = await PDFDocument.load(await doc.save());
    const pg = d2.getPage(0), res = pg.node.get(PDFName.of('Resources'))!;
    d2.catalog.lookup(PDFName.of('Pages'), PDFDict).set(PDFName.of('Resources'), res); pg.node.delete(PDFName.of('Resources'));
    const r = await redact(nodeRenderer(), await d2.save(), new Map([[0, [{ x: x0 - 0.5, y: 792 - 700 - 11, w: secret.widthOfTextAtSize('Zeltrax', 12) + 1, h: 16 }]]]), false, []);
    const out = await PDFDocument.load(r.out);
    expect(r.passed).toBe(true);
    expect([...out.context.enumerateIndirectObjects()].filter(([, o]) => o instanceof PDFDict && o.has(PDFName.of('FontFile2'))).length).toBe(0);
  }, 120000);
});
