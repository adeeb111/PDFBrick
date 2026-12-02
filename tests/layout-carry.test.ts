import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, degrees } from 'pdf-lib';
import { booklet, scaleTo } from '../src/core/pages-more';
import { readOutline, writeOutline } from '../src/core/carry';

const rect = (d: PDFDict) => (d.lookup(PDFName.of('Rect')) as PDFArray).asArray().map(n => (n as PDFNumber).asNumber());

describe('Booklet and Fit to paper keep what hangs off the pages', () => {
  it('Fit to paper keeps the form live: the field, its answer, its box moved and sized with the page', async () => {
    const d = await PDFDocument.create(), pg = d.addPage([612, 792]);
    const f = d.getForm().createTextField('name');
    f.addToPage(pg, { x: 100, y: 600, width: 200, height: 20 });
    f.setText('Ada');
    const out = await PDFDocument.load(await scaleTo(await d.save(), 'a4'));
    const fields = out.getForm().getFields();
    expect(fields.map(x => x.getName())).toEqual(['name']);
    expect(out.getForm().getTextField('name').getText()).toBe('Ada');
    const w = fields[0].acroField.getWidgets()[0];
    const was = rect(f.acroField.getWidgets()[0].dict);
    const r = rect(w.dict), sc = Math.min(595.28 / 612, 841.89 / 792), x = (595.28 - 612 * sc) / 2, y = (841.89 - 792 * sc) / 2;
    expect(r[0]).toBeCloseTo(x + was[0] * sc, 1);
    expect(r[1]).toBeCloseTo(y + was[1] * sc, 1);
    expect(r[2] - r[0]).toBeCloseTo((was[2] - was[0]) * sc, 1);
    // the box is on the new page, and the old page did not come along
    expect(out.getPage(0).node.lookup(PDFName.of('Annots'))).toBeInstanceOf(PDFArray);
    expect(w.dict.get(PDFName.of('P'))?.toString()).toBe(out.getPage(0).ref.toString());
    expect(out.getPageCount()).toBe(1);
  });

  it('Fit to paper turns the sheet as the page was turned, so a turned page looks the same and keeps its fields', async () => {
    const d = await PDFDocument.create(), pg = d.addPage([612, 792]);
    pg.setRotation(degrees(90));
    d.getForm().createCheckBox('ok').addToPage(pg, { x: 50, y: 50, width: 20, height: 20 });
    d.getForm().getCheckBox('ok').check();
    const out = await PDFDocument.load(await scaleTo(await d.save(), 'a4'));
    const p = out.getPage(0);
    expect(p.getRotation().angle).toBe(90);
    // shown landscape: stored portrait A4 turned a quarter
    expect([Math.round(p.getWidth()), Math.round(p.getHeight())]).toEqual([595, 842]);
    expect(out.getForm().getCheckBox('ok').isChecked()).toBe(true);
  });

  it('Booklet: bookmarks open the sheet side each page went to', async () => {
    const d = await PDFDocument.create();
    for (let i = 0; i < 4; i++) d.addPage([300, 400]).drawText(`p${i + 1}`, { x: 20, y: 20 });
    writeOutline(d, [{ title: 'Start', page: 0, view: [], open: false, kids: [] }, { title: 'Last', page: 3, view: [], open: false, kids: [] }]);
    const out = await PDFDocument.load(await booklet(await d.save()));
    expect(out.getPageCount()).toBe(2);
    /* folding order for 4 pages: side 0 holds pages 4 and 1, side 1 holds 2 and 3 */
    expect(readOutline(out).map(m => [m.title, m.page])).toEqual([['Start', 0], ['Last', 0]]);
  });

  it('Booklet: a form is printed in (its answer shows), not kept as fields', async () => {
    const d = await PDFDocument.create(), pg = d.addPage([300, 400]);
    d.getForm().createTextField('name').addToPage(pg, { x: 20, y: 300 });
    d.getForm().getTextField('name').setText('Ada');
    const out = await PDFDocument.load(await booklet(await d.save()));
    expect(out.catalog.lookup(PDFName.of('AcroForm'))).toBeUndefined();
  });
});
