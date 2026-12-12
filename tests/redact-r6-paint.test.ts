// Round 6 (R5R-02, R5R-03): words painted through a tiling pattern or under a soft mask, and a reused part filled with
// a pattern set before it is drawn, keep the pattern's or mask's own drawing in the file when only the words go. Such
// a page is made a picture. Words painted that way elsewhere on the page do not make it one.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { installCanvas } from './helpers/offscreen-canvas';
import { recover } from './helpers/recover-secret';
import { redact } from '../src/secure/redact';
installCanvas();

const C = (doc: PDFDocument, s: string, dict: Record<string, unknown> = {}) => doc.context.register(doc.context.flateStream(s, dict as never));
const font = (doc: PDFDocument) => doc.context.register(doc.context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica', Encoding: 'WinAnsiEncoding' }));
/* a mark over the word drawn at 100,700 size 12 */
const MARK = new Map([[0, [{ x: 98, y: 792 - 700 - 12, w: 50, h: 17 }]]]);
const asPicture = (checks: string[][]) => checks.some(c => c[0] === 'Pages turned into pictures');
const mask = (doc: PDFDocument, f: unknown) => C(doc, '0 g 0 0 612 792 re f 1 g BT /F1 12 Tf 100 700 Td (Zeltrax) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 612, 792], Group: { S: 'Transparency', CS: 'DeviceGray' }, Resources: { Font: { F1: f } } });
const pattern = (doc: PDFDocument, f: unknown) => C(doc, 'BT /F1 12 Tf 100 700 Td (Zeltrax) Tj ET', { Type: 'Pattern', PatternType: 1, PaintType: 1, TilingType: 1, BBox: [0, 0, 612, 792], XStep: 612, YStep: 792, Resources: { Font: { F1: f } } });
async function go(doc: PDFDocument) {
  const res = await redact(nodeRenderer(), await doc.save({ useObjectStreams: false }), MARK, false, []);
  return { ...res, left: await recover(res.out, 'Zeltrax') };
}

describe('what paints the words under a mark', () => {
  it('words painted under a soft mask whose drawing holds the secret', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), f = font(doc);
    page.node.set(PDFName.of('Resources'), doc.context.obj({ Font: { F1: f }, ExtGState: { G1: { Type: 'ExtGState', SMask: { Type: 'Mask', S: 'Luminosity', G: mask(doc, f) } } } }));
    page.node.set(PDFName.of('Contents'), C(doc, '/G1 gs BT /F1 12 Tf 100 700 Td (XXXXXXX) Tj ET'));
    const r = await go(doc);
    expect(r.left).toEqual([]);
    expect(asPicture(r.checks)).toBe(true);
  }, 120000);

  it('words filled with a tiling pattern holding the secret', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), f = font(doc);
    page.node.set(PDFName.of('Resources'), doc.context.obj({ Font: { F1: f }, Pattern: { P1: pattern(doc, f) } }));
    page.node.set(PDFName.of('Contents'), C(doc, '/Pattern cs /P1 scn BT /F1 12 Tf 100 700 Td [(WWW) -20 (WWWW)] TJ ET'));
    const r = await go(doc);
    expect(r.left).toEqual([]);
    expect(asPicture(r.checks)).toBe(true);
  }, 120000);

  it('words outlined with a tiling pattern (stroke only)', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), f = font(doc);
    page.node.set(PDFName.of('Resources'), doc.context.obj({ Font: { F1: f }, Pattern: { P1: pattern(doc, f) } }));
    page.node.set(PDFName.of('Contents'), C(doc, '/Pattern CS /P1 SCN BT 1 Tr /F1 12 Tf 100 700 Td (WWWWWWW) Tj ET'));
    const r = await go(doc);
    expect(r.left).toEqual([]);
  }, 120000);

  it('a reused part filling the page with a pattern set before it is drawn', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), f = font(doc);
    const form = C(doc, '0 0 612 792 re f', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 612, 792] });
    page.node.set(PDFName.of('Resources'), doc.context.obj({ Pattern: { P1: pattern(doc, f) }, XObject: { X1: form } }));
    page.node.set(PDFName.of('Contents'), C(doc, '/Pattern cs /P1 scn /X1 Do'));
    const r = await go(doc);
    expect(r.left).toEqual([]);
    expect(asPicture(r.checks)).toBe(true);
  }, 120000);

  it('plain words under the mark, pattern-filled words on another line: the page stays text', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]), f = font(doc);
    const pat = C(doc, '0 0 10 10 re f', { Type: 'Pattern', PatternType: 1, PaintType: 1, TilingType: 1, BBox: [0, 0, 20, 20], XStep: 20, YStep: 20 });
    page.node.set(PDFName.of('Resources'), doc.context.obj({ Font: { F1: f }, Pattern: { P1: pat } }));
    page.node.set(PDFName.of('Contents'), C(doc, 'BT /F1 12 Tf 100 700 Td (Zeltrax) Tj ET q /Pattern cs /P1 scn BT /F1 12 Tf 100 680 Td (Banner words) Tj 0 -20 Td (More) Tj ET Q BT /F1 12 Tf 160 700 Td (Keep) Tj ET'));
    const r = await go(doc);
    expect(r.left).toEqual([]);
    expect(r.passed).toBe(true);
    expect(asPicture(r.checks)).toBe(false);
  }, 120000);
});
