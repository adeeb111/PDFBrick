// Backlog round 3 (secure group): a page whose /Contents is a list kept as an object of its own (T127-1, T127-2).
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFRef, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { setPageColor } from '../src/core/page-color';
import { darkCopy } from '../src/core/pages-tools';

async function indirectArrayPage() {
  const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([200, 200]);
  const a = ctx.register(ctx.stream('0 0 m 10 10 l S')), b = ctx.register(ctx.stream('BT ET'));
  p.node.set(PDFName.of('Contents'), ctx.register(ctx.obj([a, b])));
  return doc;
}
/** Each part of each page's content is a stream that can be read (no list inside the list, nothing missing). */
function flat(doc: PDFDocument) {
  return doc.getPages().every(p => {
    const c = p.node.lookup(PDFName.of('Contents'));
    const parts = c instanceof PDFArray ? c.asArray() : [p.node.get(PDFName.of('Contents'))];
    return parts.every(r => r instanceof PDFRef && doc.context.lookup(r) instanceof PDFRawStream);
  });
}

describe('content kept as a list of its own', () => {
  it('a page colour is put in the list, and taken out again, without nesting it or leaving a missing part (T127-1)', async () => {
    const doc = await indirectArrayPage();
    setPageColor(doc, '#FBF6EC');
    expect(flat(doc)).toBe(true);
    setPageColor(doc, '#EEF3FA');
    expect(flat(doc)).toBe(true);
    const again = await PDFDocument.load(await doc.save());
    expect(flat(again)).toBe(true);
    setPageColor(again, null);
    expect(flat(again)).toBe(true);
    const c = again.getPage(0).node.lookup(PDFName.of('Contents')) as PDFArray;
    expect(c.size()).toBe(2);
  });
  it('the dark copy keeps the page content in one list (T127-2)', async () => {
    const doc = await indirectArrayPage(), ctx = doc.context;
    const look = ctx.register(ctx.stream('0 0 m 5 5 l S', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 10, 10] }));
    doc.getPage(0).node.set(PDFName.of('Annots'), ctx.obj([ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Square', Rect: [0, 0, 10, 10], AP: { N: look } }))]));
    const out = await PDFDocument.load(await darkCopy(await doc.save()));
    expect(flat(out)).toBe(true);
    const all = (out.getPage(0).node.lookup(PDFName.of('Contents')) as PDFArray).asArray().map(r => new TextDecoder('latin1').decode(decodePDFRawStream(out.context.lookup(r) as PDFRawStream).decode())).join('\n');
    expect(all).toContain('10 10 l S');
  });
});
