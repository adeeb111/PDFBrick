// Backlog round 3, decided (secsan group): a page Redact makes a picture keeps its links; comments and form fields
// on it are counted for the result note (T17-2).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFNumber, PDFString } from 'pdf-lib';
import { pageToPicture } from '../src/secure/redact';
import { collectGarbage } from '../src/core/gc';

const jpg = new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'photo.jpg')));

describe('Redact: a page made a picture keeps its links (T17-2)', () => {
  it('a link stays where it is shown on the turned, cropped page; a comment and a field box are counted', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    const p = doc.addPage([300, 400]);
    p.setCropBox(5, 7, 300, 400);
    p.setRotation({ type: 'degrees', angle: 90 } as never);
    const link = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [15, 27, 35, 67], QuadPoints: [15, 27, 35, 27, 35, 67, 15, 67], A: { S: 'URI', URI: PDFString.of('https://example.org/') } }));
    const note = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [100, 100, 120, 120], Contents: PDFString.of('a comment') }));
    const box = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', T: PDFString.of('name'), Rect: [100, 200, 200, 220] }));
    p.node.set(PDFName.of('Annots'), ctx.obj([link, note, box]));
    const d = await PDFDocument.load(await doc.save());
    const { flattened } = await pageToPicture(d, 0, jpg);
    expect(flattened).toBe(2);
    collectGarbage(d);
    const back = await PDFDocument.load(await d.save());
    const annots = back.getPage(0).node.lookup(PDFName.of('Annots'));
    expect(annots instanceof PDFArray && annots.size()).toBe(1);
    const a = (annots as PDFArray).lookup(0) as PDFDict;
    expect(a.get(PDFName.of('Subtype'))?.toString()).toBe('/Link');
    expect(a.get(PDFName.of('QuadPoints'))).toBeUndefined();
    /* turned 90: shown x = y - 7 (20..60), shown y = x - 5 (10..30); the crop box reaches 5 and 7 past the
       paper, so the picture page is 393 x 295 and puts y up from 295 */
    const rect = (a.lookup(PDFName.of('Rect')) as PDFArray).asArray().map(n => Math.round((n as PDFNumber).asNumber()));
    expect(rect).toEqual([20, 265, 60, 285]);
    expect(Object.values(back.getPage(0).getSize()).map(Math.round)).toEqual([393, 295]);
  });

  it('a page with only links counts nothing flattened', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    const p = doc.addPage([300, 400]);
    p.node.set(PDFName.of('Annots'), ctx.obj([ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 50, 30] }))]));
    const d = await PDFDocument.load(await doc.save());
    expect((await pageToPicture(d, 0, jpg)).flattened).toBe(0);
    const rect = ((d.getPage(0).node.lookup(PDFName.of('Annots')) as PDFArray).lookup(0) as PDFDict).lookup(PDFName.of('Rect')) as PDFArray;
    expect(rect.asArray().map(n => Math.round((n as PDFNumber).asNumber()))).toEqual([10, 10, 50, 30]);
  });
});
