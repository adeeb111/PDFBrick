// Round 5 (R5A-04): a form field marked by hand goes with its answer, from the form's XFA data too, as with Mark all.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { installCanvas } from './helpers/offscreen-canvas';
import { recover } from './helpers/recover-secret';
import { redact } from '../src/secure/redact';
installCanvas();

const C = (doc: PDFDocument, s: string, dict: Record<string, unknown> = {}) => doc.context.register(doc.context.flateStream(s, dict as never));
async function hybrid(value: string, xml: string) {
  const doc = await PDFDocument.create(), page = doc.addPage([612, 792]);
  const f = doc.context.register(doc.context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica', Encoding: 'WinAnsiEncoding' }));
  const ap = C(doc, `/Tx BMC BT /F1 12 Tf 2 4 Td (${value}) Tj ET EMC`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 120, 20], Resources: { Font: { F1: f } } });
  const w = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', T: PDFString.of('acct'), V: PDFString.of(value), Rect: [100, 695, 220, 715], AP: { N: ap }, P: page.ref, F: 4 }));
  const keep = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', T: PDFString.of('city'), V: PDFString.of('Ottawa'), Rect: [100, 295, 220, 315], P: page.ref, F: 4 }));
  page.node.set(PDFName.of('Annots'), doc.context.obj([w, keep]));
  page.node.set(PDFName.of('Resources'), doc.context.obj({ Font: { F1: f } }));
  page.node.set(PDFName.of('Contents'), C(doc, 'BT /F1 12 Tf 100 500 Td (Keep me) Tj ET'));
  const ds = C(doc, xml);
  doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [w, keep], XFA: [PDFString.of('datasets'), ds], DA: PDFString.of('/F1 12 Tf 0 g'), DR: { Font: { F1: f } } }));
  return doc.save({ useObjectStreams: false });
}
const XML = '<xfa:datasets xmlns:xfa="http://www.xfa.org/schema/xfa-data/1.0/"><xfa:data><form><acct>Zeltrax-4471</acct><city>Ottawa</city></form></xfa:data></xfa:datasets>';
const MARK = new Map([[0, [{ x: 95, y: 792 - 720, w: 130, h: 30 }]]]);

describe('a form field marked by hand, in a form with XFA data', () => {
  it('its answer goes from the XFA data, and other answers stay', async () => {
    const res = await redact(nodeRenderer(), await hybrid('Zeltrax-4471', XML), MARK, false, []);
    expect(await recover(res.out, 'Zeltrax-4471')).toEqual([]);
    expect(res.passed).toBe(true);
    const out = await PDFDocument.load(res.out);
    expect(out.getForm().getFields().map(f => f.getName())).toEqual(['city']);
    expect(await recover(res.out, '<city>Ottawa</city>')).not.toEqual([]);
  }, 120000);

  it('an answer written with XML escapes goes too', async () => {
    const res = await redact(nodeRenderer(), await hybrid('Lee & Co 4471', XML.replace('Zeltrax-4471', 'Lee &amp; Co 4471')), MARK, false, []);
    expect(await recover(res.out, 'Lee &amp; Co 4471')).toEqual([]);
    expect(res.passed).toBe(true);
  }, 120000);

  it('Mark all and a hand mark leave the XFA data alike', async () => {
    const hand = await redact(nodeRenderer(), await hybrid('Zeltrax-4471', XML), MARK, false, []);
    const all = await redact(nodeRenderer(), await hybrid('Zeltrax-4471', XML), MARK, false, ['Zeltrax-4471']);
    for (const r of [hand, all]) expect(await recover(r.out, '<acct>***</acct>')).not.toEqual([]);
  }, 120000);
});
