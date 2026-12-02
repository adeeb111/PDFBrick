// Redact draws its black boxes before it takes the marked words out of a page's inline actual text: rewriting the
// page's content for that must keep what was just drawn (a stream pdf-lib made, not one read from the file).
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFRawStream, PDFRef, decodePDFRawStream, rgb } from 'pdf-lib';
import { blankElsewhere } from '../src/secure/find-elsewhere';

const latin = (b: Uint8Array) => new TextDecoder('latin1').decode(b);

describe('blanking inline actual text keeps the rest of the page content', () => {
  it('a rectangle drawn in this session is still on the page after the words go', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([600, 800]);
    p.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream('/Span <</ActualText (Jane Roe)>> BDC (x) Tj EMC')));
    p.drawRectangle({ x: 10, y: 10, width: 50, height: 20, color: rgb(0, 0, 0) });
    expect(blankElsewhere(doc, ['jane roe'])).toBe(1);
    const saved = await PDFDocument.load(await doc.save());
    const c = saved.getPage(0).node.lookup(PDFName.of('Contents'));
    const refs = c instanceof PDFArray ? c.asArray() : [c];
    const src = refs.map(r => saved.context.lookup(r as PDFRef)).map(s => (s instanceof PDFRawStream ? latin(decodePDFRawStream(s).decode()) : '')).join('\n');
    expect(src).not.toMatch(/jane roe/i);
    expect(src).toContain('(x) Tj');
    expect(src).toContain('0 0 0 rg');
  });
});
