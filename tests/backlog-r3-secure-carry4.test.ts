import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef } from 'pdf-lib';
import { extractFrom, merge } from '../src/core/ops';
import { collate } from '../src/core/pages-more';
import { readOutline, writeOutline } from '../src/core/carry';

/** A two-page form: fields a and b on page 1, c on page 2, worked out in the order c, b, a. */
async function calcForm() {
  const doc = await PDFDocument.create();
  const p1 = doc.addPage([300, 300]), p2 = doc.addPage([300, 300]), form = doc.getForm();
  for (const [n, p, y] of [['a', p1, 10], ['b', p1, 60], ['c', p2, 10]] as const) form.createTextField(n).addToPage(p, { x: 10, y, width: 100, height: 20 });
  const ref = (n: string) => form.getField(n).ref;
  doc.catalog.lookup(PDFName.of('AcroForm'), PDFDict).set(PDFName.of('CO'), doc.context.obj([ref('c'), ref('b'), ref('a')]));
  return doc;
}
const order = (doc: PDFDocument) => {
  const acro = doc.catalog.lookup(PDFName.of('AcroForm'), PDFDict), co = acro.lookup(PDFName.of('CO'));
  if (!(co instanceof PDFArray)) return null;
  const fields = (acro.lookup(PDFName.of('Fields'), PDFArray)).asArray().map(String);
  return co.asArray().map(r => {
    expect(fields).toContain(String(r));
    return (doc.context.lookup(r as PDFRef, PDFDict).lookup(PDFName.of("T")) as unknown as { decodeText(): string }).decodeText();
  });
};

describe('the form calculation order (T15-3)', () => {
  it('comes along on extract, with only the fields that came', async () => {
    const src = await calcForm();
    expect(order(await PDFDocument.load(await extractFrom(src, [0, 1])))).toEqual(['c', 'b', 'a']);
    expect(order(await PDFDocument.load(await extractFrom(await calcForm(), [0])))).toEqual(['b', 'a']);
  });
  it('a merged file adds its order after the base file', async () => {
    const base = await (await calcForm()).save(), other = await (await calcForm()).save();
    const out = await PDFDocument.load(await merge([{ name: 'x.pdf', bytes: other }]).run(base));
    expect(order(out)).toEqual(['c', 'b', 'a', 'c (2)', 'b (2)', 'a (2)']);
  });
});

describe('mix fronts and backs (T14-3)', () => {
  it('keeps both scans\' form fields and bookmarks, each bookmark on its page', async () => {
    const fronts = await calcForm();
    writeOutline(fronts, [{ title: 'Front 2', page: 1, view: [], open: false, kids: [] }]);
    const backs = await PDFDocument.create();
    backs.addPage([300, 300]); backs.addPage([300, 300]);
    backs.getForm().createTextField('back').addToPage(backs.getPage(0), { x: 10, y: 10, width: 100, height: 20 });
    writeOutline(backs, [{ title: 'Back 1', page: 0, view: [], open: false, kids: [] }]);
    const out = await PDFDocument.load(await collate(await fronts.save(), await backs.save(), true));
    expect(out.getForm().getFields().map(f => f.getName()).sort()).toEqual(['a', 'b', 'back', 'c']);
    /* reversed backs: front 1, back 2, front 2, back 1 */
    expect(readOutline(out).map(m => [m.title, m.page])).toEqual([['Front 2', 2], ['Back 1', 3]]);
    expect(order(out)).toEqual(['c', 'b', 'a']);
  });
});
