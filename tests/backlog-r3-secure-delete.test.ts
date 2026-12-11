import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef } from 'pdf-lib';
import { deletePages } from '../src/core/ops';

/** Three pages, a thread with a bead on each, and a tagged structure: a paragraph per page (page 2's through an MCR
 *  and its own /Pg), plus one part spanning pages 1 and 2. */
async function tagged() {
  const doc = await PDFDocument.create(), ctx = doc.context;
  const pages = [doc.addPage([200, 200]), doc.addPage([200, 200]), doc.addPage([200, 200])];
  pages.forEach((p, i) => p.node.set(PDFName.of('StructParents'), ctx.obj(i)));
  const beads = pages.map(p => ctx.register(ctx.obj({ Type: 'Bead', P: p.ref, R: [0, 0, 100, 100] })));
  const thread = ctx.register(ctx.obj({ Type: 'Thread', F: beads[0], I: {} }));
  beads.forEach((b, i) => { const d = ctx.lookup(b, PDFDict); d.set(PDFName.of('N'), beads[(i + 1) % 3]); d.set(PDFName.of('V'), beads[(i + 2) % 3]); if (!i) d.set(PDFName.of('T'), thread); });
  doc.catalog.set(PDFName.of('Threads'), ctx.obj([thread]));
  const root = ctx.register(ctx.obj({ Type: 'StructTreeRoot' }));
  const p1 = ctx.register(ctx.obj({ S: 'P', P: root, Pg: pages[0].ref, K: [0] }));
  const p2 = ctx.register(ctx.obj({ S: 'P', P: root, K: [ctx.obj({ Type: 'MCR', Pg: pages[1].ref, MCID: 0 })] }));
  const p3 = ctx.register(ctx.obj({ S: 'P', P: root, Pg: pages[2].ref, K: 0 }));
  const span = ctx.register(ctx.obj({ S: 'Div', P: root, Pg: pages[1].ref, K: [1, ctx.obj({ Type: 'MCR', Pg: pages[0].ref, MCID: 1 })] }));
  ctx.lookup(root, PDFDict).set(PDFName.of('K'), ctx.obj([p1, p2, p3, span]));
  ctx.lookup(root, PDFDict).set(PDFName.of('ParentTree'), ctx.obj({ Nums: [0, [p1, span], 1, [p2, span], 2, [p3]] }));
  ctx.lookup(root, PDFDict).set(PDFName.of('IDTree'), ctx.obj({ Names: [ctx.obj('a'), p1, ctx.obj('b'), p2] }));
  doc.catalog.set(PDFName.of('StructTreeRoot'), root);
  return doc.save();
}
const pageObjects = (doc: PDFDocument) => doc.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type'))?.toString() === '/Page').length;

describe('deleting pages leaves no thread or tag pointing at them (T19-6)', () => {
  it('the deleted page is gone from the file, the thread and the structure', async () => {
    const out = await PDFDocument.load(await deletePages([1]).run(await tagged()));
    expect(out.getPageCount()).toBe(2);
    /* nothing keeps the deleted page's object in the file */
    expect(pageObjects(out)).toBe(2);
    const live = new Set(out.getPages().map(p => p.ref.toString()));
    const thread = out.catalog.lookup(PDFName.of('Threads'), PDFArray).lookup(0, PDFDict);
    const first = thread.get(PDFName.of('F')) as PDFRef, b1 = out.context.lookup(first, PDFDict), b2 = out.context.lookup(b1.get(PDFName.of('N')) as PDFRef, PDFDict);
    expect(live.has(String(b1.get(PDFName.of('P'))))).toBe(true);
    expect(live.has(String(b2.get(PDFName.of('P'))))).toBe(true);
    expect(String(b2.get(PDFName.of('N')))).toBe(String(first));
    expect(String(b1.get(PDFName.of('V')))).toBe(String(b1.get(PDFName.of('N'))));
    const root = out.catalog.lookup(PDFName.of('StructTreeRoot'), PDFDict), kids = root.lookup(PDFName.of('K'), PDFArray);
    /* page 2's paragraph went; the spanning part keeps only its page-1 content and names no page of its own */
    expect(kids.size()).toBe(3);
    const span = out.context.lookup(kids.get(2) as PDFRef, PDFDict);
    expect(span.has(PDFName.of('Pg'))).toBe(false);
    expect(span.lookup(PDFName.of('K'), PDFArray).size()).toBe(1);
    const nums = root.lookup(PDFName.of('ParentTree'), PDFDict).lookup(PDFName.of('Nums'), PDFArray);
    expect(nums.asArray().filter((_, i) => i % 2 === 0).map(String)).toEqual(['0', '2']);
    expect(root.lookup(PDFName.of('IDTree'), PDFDict).lookup(PDFName.of('Names'), PDFArray).size()).toBe(2);
  });
  it('a thread left with one bead is a ring of one', async () => {
    const doc = await PDFDocument.load(await tagged());
    const out = await PDFDocument.load(await deletePages([0, 1]).run(await tagged()));
    expect(doc.catalog.lookup(PDFName.of('Threads'), PDFArray).size()).toBe(1);
    const left = out.catalog.lookup(PDFName.of('Threads'), PDFArray).lookup(0, PDFDict), f = out.context.lookup(left.get(PDFName.of('F')) as PDFRef, PDFDict);
    expect(String(f.get(PDFName.of('N')))).toBe(String(left.get(PDFName.of('F'))));
    expect(pageObjects(out)).toBe(1);
  });
});
