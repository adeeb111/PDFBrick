// T20-18: a duplicated slide or page keeps its links opening the file's own pages.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, StandardFonts } from 'pdf-lib';
import { duplicatePages } from '../src/core/carry';

async function make(n: number) {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < n; i++) doc.addPage([200, 200]).drawText(`page ${i + 1}`, { x: 20, y: 100, size: 12, font });
  const ctx = doc.context, link = (to: number) => ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 60, 30], Dest: [doc.getPage(to).ref, PDFName.of('Fit')] } as never));
  const action = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 40, 60, 60], A: { S: 'GoTo', D: [doc.getPage(1).ref, PDFName.of('Fit')] } } as never));
  doc.getPage(0).node.set(PDFName.of('Annots'), ctx.obj([link(2), action]));
  return doc;
}
const annots = (doc: PDFDocument, i: number) => (doc.getPage(i).node.lookup(PDFName.of('Annots')) as PDFArray).asArray().map(r => doc.context.lookup(r) as PDFDict);
const opens = (doc: PDFDocument, a: PDFDict) => {
  const d = (a.lookup(PDFName.of('Dest')) ?? (a.lookup(PDFName.of('A')) as PDFDict).lookup(PDFName.of('D'))) as PDFArray, r = d.get(0) as PDFRef;
  return doc.getPages().findIndex(p => p.ref.toString() === r.toString());
};
const pageObjects = (doc: PDFDocument) => doc.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type'))?.toString() === '/Page').length;

describe('a duplicated page', () => {
  it('keeps its links opening the pages of the file, and leaves no stray copies', async () => {
    const doc = await make(3);
    await duplicatePages(doc, [0], 1);
    const out = await PDFDocument.load(await doc.save());
    expect(out.getPageCount()).toBe(4);
    /* the original's and the copy's: page 3 of the three is now page 4, page 2 is page 3 */
    for (const i of [0, 1]) expect(annots(out, i).map(a => opens(out, a))).toEqual([3, 2]);
    expect(pageObjects(out)).toBe(4);
  });
});
