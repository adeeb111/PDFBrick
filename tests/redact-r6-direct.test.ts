// Round 6 (R5R-01): a font or soft mask written as a dictionary inside a resources list (not as an object of its own),
// in resources inherited from the page tree or shared with other pages, went with the redacted words only when it was
// an object of its own. A page made a picture saves its own copy of the resources it inherited, so the copy left in the
// page tree is matched by what it says.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFName, PDFDict, PDFRef, StandardFonts } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { installCanvas } from './helpers/offscreen-canvas';
import { recover } from './helpers/recover-secret';
import { redact } from '../src/secure/redact';
import type { Renderer } from '../src/engine/pdfium';
installCanvas();

const fontFiles = (d: PDFDocument) => [...d.context.enumerateIndirectObjects()].filter(([, o]) => o instanceof PDFDict && o.has(PDFName.of('FontFile2'))).length;

/** A page with "Keep " in Helvetica and "Zeltrax" in an embedded font, its fonts written into the list itself; with
 *  `second`, another page drawing "Zeltrax" in the same font. The resources go up to the page tree. */
async function make(second: boolean) {
  const doc = await PDFDocument.create(); doc.registerFontkit(fontkit);
  const page = doc.addPage([612, 792]), hel = await doc.embedFont(StandardFonts.Helvetica);
  const secret = await doc.embedFont(readFileSync('public/fonts/NotoSans_400Regular.ttf'), { subset: true });
  page.drawText('Keep ', { x: 40, y: 700, size: 12, font: hel });
  const x0 = 40 + hel.widthOfTextAtSize('Keep ', 12);
  page.drawText('Zeltrax', { x: x0, y: 700, size: 12, font: secret });
  if (second) doc.addPage([612, 792]).drawText('Zeltrax', { x: 40, y: 700, size: 12, font: secret });
  const d2 = await PDFDocument.load(await doc.save());
  const res = d2.getPage(0).node.lookup(PDFName.of('Resources'), PDFDict), fonts = res.lookup(PDFName.of('Font'), PDFDict);
  /* (the second page names the same font by a name of its own: both names go into the one list) */
  const own2 = second ? d2.getPage(1).node.lookup(PDFName.of('Resources'), PDFDict).lookup(PDFName.of('Font'), PDFDict) : undefined;
  for (const [k, v] of fonts.entries()) if (v instanceof PDFRef) {
    const d = d2.context.lookup(v) as PDFDict;
    fonts.set(k, d);
    for (const [k2, v2] of own2?.entries() ?? []) if (v2 === v) fonts.set(k2, d);
  }
  d2.catalog.lookup(PDFName.of('Pages'), PDFDict).set(PDFName.of('Resources'), res);
  for (const p of d2.getPages()) p.node.delete(PDFName.of('Resources'));
  return { bytes: await d2.save(), mark: { x: x0 - 0.5, y: 792 - 700 - 11, w: secret.widthOfTextAtSize('Zeltrax', 12) + 1, h: 16 } };
}

describe('dictionaries written in a resources list', () => {
  it('a font only the removed words used, written in the list the page inherits', async () => {
    const { bytes, mark } = await make(false);
    const r = await redact(nodeRenderer(), bytes, new Map([[0, [mark]]]), false, []);
    expect(r.passed).toBe(true);
    expect(fontFiles(await PDFDocument.load(r.out))).toBe(0);
  }, 120000);

  it('the same font stays when another page still draws it', async () => {
    const { bytes, mark } = await make(true);
    const r = await redact(nodeRenderer(), bytes, new Map([[0, [mark]]]), false, []);
    expect(r.passed).toBe(true);
    const out = await PDFDocument.load(r.out);
    expect(fontFiles(out)).toBe(1);
    const text = await (nodeRenderer() as unknown as Renderer).withDoc(r.out, async (e, d) => (await e.getPageTextRuns(d, d.pages[1]).toPromise()).runs.map(x => x.text).join(''));
    expect(text).toContain('Zeltrax');
  }, 120000);

  it('a soft mask written in the list the page inherits, when the page is made a picture', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]);
    const f = doc.context.register(doc.context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica', Encoding: 'WinAnsiEncoding' }));
    const g = doc.context.register(doc.context.flateStream('0 g 0 0 612 792 re f 1 g BT /F1 12 Tf 100 700 Td (Zeltrax) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 612, 792], Group: { S: 'Transparency', CS: 'DeviceGray' }, Resources: { Font: { F1: f } } } as never));
    doc.catalog.lookup(PDFName.of('Pages'), PDFDict).set(PDFName.of('Resources'), doc.context.obj({ ExtGState: { G1: { Type: 'ExtGState', SMask: { Type: 'Mask', S: 'Luminosity', G: g } } } }));
    page.node.delete(PDFName.of('Resources'));
    page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream('/G1 gs 0 g 0 0 612 792 re f')));
    const r = await redact(nodeRenderer(), await doc.save({ useObjectStreams: false }), new Map([[0, [{ x: 98, y: 80, w: 50, h: 17 }]]]), false, []);
    expect(r.passed).toBe(true);
    expect(await recover(r.out, 'Zeltrax')).toEqual([]);
  }, 120000);
});
