import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString, PDFArray } from 'pdf-lib';
import { countScripts } from '../src/inspect/detective';

describe('Detective: JavaScript count', () => {
  it('counts each script once, inline or on its own, document-level or on a link', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const c = doc.context;
    /* two document-level scripts in the name tree, one an object of its own and one written inline */
    const own = c.register(c.obj({ S: 'JavaScript', JS: PDFString.of('app.alert(1)') }));
    const names = c.obj({ Names: [PDFString.of('a'), own, PDFString.of('b'), c.obj({ S: 'JavaScript', JS: PDFString.of('app.alert(2)') })] });
    doc.catalog.set(PDFName.of('Names'), c.obj({ JavaScript: names }));
    /* a link whose action is written inline */
    const link = c.register(c.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], A: c.obj({ S: 'JavaScript', JS: PDFString.of('x()') }) }));
    page.node.set(PDFName.of('Annots'), c.obj([link]) as PDFArray);
    /* the same script object reached twice (an open action too) */
    doc.catalog.set(PDFName.of('OpenAction'), own);
    expect(countScripts(doc)).toBe(3);
    const again = await PDFDocument.load(await doc.save());
    expect(countScripts(again)).toBe(3);
  });

  it('finds none in a plain file', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    expect(countScripts(doc)).toBe(0);
  });
});
