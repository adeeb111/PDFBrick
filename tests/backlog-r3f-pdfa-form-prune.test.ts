// Round-3 follow-up T17-2b: a page Redaction makes a picture takes its form fields out of the form (AcroForm /Fields,
// parents' /Kids, /CO), not only off the page; the print copy and the reading copy leave no field without a box and no
// empty form behind either (src/core/form-prune.ts dropWidgets).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFString } from 'pdf-lib';
import { pageToPicture } from '../src/secure/redact';
import { collectGarbage } from '../src/core/gc';
import { flattenForPrint } from '../src/print/annots';
import { darkCopy } from '../src/core/pages-tools';

const jpg = new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'photo.jpg')));
const acro = (d: PDFDocument) => d.catalog.lookup(PDFName.of('AcroForm'));

/** two pages: fields only on the first, fields only on the second, a group split over both, a field with a box on each */
async function twoPageForm() {
  const d = await PDFDocument.create(), [p0, p1] = [d.addPage([300, 400]), d.addPage([300, 400])], f = d.getForm();
  const gone = f.createTextField('gone'); gone.setText('secret-answer-123'); gone.addToPage(p0, { x: 10, y: 10 });
  f.createTextField('grp.a').addToPage(p0, { x: 10, y: 60 });
  f.createTextField('grp.b').addToPage(p0, { x: 10, y: 110 });
  f.createTextField('mix.a').addToPage(p0, { x: 10, y: 160 });
  f.createTextField('mix.b').addToPage(p1, { x: 10, y: 160 });
  const kept = f.createTextField('kept'); kept.addToPage(p1, { x: 10, y: 10 });
  const both = f.createTextField('both'); both.addToPage(p0, { x: 10, y: 210 }); both.addToPage(p1, { x: 10, y: 210 });
  (acro(d) as PDFDict).set(PDFName.of('CO'), d.context.obj([gone.ref, kept.ref]));
  return PDFDocument.load(await d.save());
}

describe('Redact: the fields of a page made a picture leave the form (T17-2b)', () => {
  it('fields on the other page stay and still work; the picture page\'s fields are gone from the form', async () => {
    const d = await twoPageForm();
    await pageToPicture(d, 0, jpg);
    collectGarbage(d);
    const bytes = await d.save(), back = await PDFDocument.load(bytes), form = back.getForm();
    expect(form.getFields().map(x => x.getName()).sort()).toEqual(['both', 'kept', 'mix.b']);
    /* the group with both boxes on the picture page went from Fields; the split group keeps one kid */
    const fields = (acro(back) as PDFDict).lookup(PDFName.of('Fields'), PDFArray);
    const top = fields.asArray().map((_, i) => (fields.lookup(i, PDFDict).lookup(PDFName.of('T')) as PDFString).decodeText());
    expect(top.sort()).toEqual(['both', 'kept', 'mix']);
    expect(form.getTextField('both').acroField.getWidgets().length).toBe(1);
    /* the calculation order keeps only the field still there */
    const co = (acro(back) as PDFDict).lookup(PDFName.of('CO'), PDFArray);
    expect(co.size()).toBe(1);
    expect((co.lookup(0, PDFDict).lookup(PDFName.of('T')) as PDFString).decodeText()).toBe('kept');
    /* the answer of a field that was only on the picture page is not in the file any more */
    expect(new TextDecoder('latin1').decode(bytes)).not.toContain('secret-answer-123');
    form.getTextField('kept').setText('still works');
    const again = await PDFDocument.load(await back.save());
    expect(again.getForm().getTextField('kept').getText()).toBe('still works');
  });

  it('a form whose fields were all on the picture page is removed', async () => {
    const doc = await PDFDocument.create(), p = doc.addPage([300, 400]), f = doc.getForm();
    f.createTextField('only').addToPage(p, { x: 10, y: 10 });
    const d = await PDFDocument.load(await doc.save());
    await pageToPicture(d, 0, jpg);
    expect(acro(d)).toBeUndefined();
  });
});

describe('the print copy and the reading copy leave no field without a box (T17-2b)', () => {
  it('a field the form reader cannot flatten, drawn into the page for printing, leaves the form', async () => {
    const d = await PDFDocument.create(), p = d.addPage(), ctx = d.context;
    const w = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Xx', T: PDFString.of('odd'), Rect: [10, 10, 100, 30], F: 4, AP: { N: ctx.register(ctx.stream('', { BBox: [0, 0, 90, 20] })) } }));
    p.node.set(PDFName.of('Annots'), ctx.obj([w]));
    d.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [w] }));
    flattenForPrint(d, [0], true);
    expect(p.node.lookup(PDFName.of('Annots'))).toBeUndefined();
    expect(acro(d)).toBeUndefined();
  });
  it('the reading copy of a form leaves no empty form behind', async () => {
    const doc = await PDFDocument.create(), p = doc.addPage([300, 400]);
    doc.getForm().createTextField('name').addToPage(p, { x: 10, y: 10 });
    const back = await PDFDocument.load(await darkCopy(await doc.save()));
    expect(acro(back)).toBeUndefined();
  });
});
