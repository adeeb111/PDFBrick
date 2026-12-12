/* The accessibility check reads each tag once: a damaged file whose tags list themselves (an element whose kids are
   itself, three times) used to be followed 3^60 times and hung the app. */
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFString } from 'pdf-lib';
import { accessibility } from '../src/inspect/a11y';

describe('accessibility check on looping tags', () => {
  it('finishes, counting a looping figure once', async () => {
    const doc = await PDFDocument.create(); doc.addPage();
    const ctx = doc.context, node = ctx.obj({ Type: 'StructElem', S: 'Figure' }) as PDFDict, ref = ctx.register(node);
    node.set(PDFName.of('K'), ctx.obj([ref, ref, ref]));
    node.set(PDFName.of('Alt'), PDFString.of('A chart'));
    doc.catalog.set(PDFName.of('StructTreeRoot'), ctx.register(ctx.obj({ Type: 'StructTreeRoot', K: ref })));
    doc.catalog.set(PDFName.of('MarkInfo'), ctx.obj({ Marked: true }));
    const items = await accessibility(await doc.save(), [5]);
    expect(items.find(i => i.check === 'Pictures')?.found).toBe('All 1 pictures have alternate text.');
  }, 10000);
});
