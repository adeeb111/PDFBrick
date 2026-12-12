import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString, PDFHexString } from 'pdf-lib';
import { looseCount, foundElsewhere } from '../src/secure/find-elsewhere';

describe('Mark all says what it cannot mark', () => {
  it('words split over lines, hyphenated or with joined letters are counted (PT-480)', () => {
    expect(looseCount('The SE￾\r\nCRET plan', 'secret')).toBe(1);
    expect(looseCount('The SE-\r\nCRET plan', 'secret')).toBe(1);
    expect(looseCount('A con´fidential plan', 'confidential')).toBe(1);
    expect(looseCount('A conﬁdential plan', 'confidential')).toBe(1);
    expect(looseCount('Account 1234\r\n5678 closed', '12345678')).toBe(1);
    expect(looseCount('Nothing here', 'secret')).toBe(0);
  });

  it('names the other places the words are in: bookmarks, alternate text, comments, form answers, properties (PT-481)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    const p = doc.addPage();
    doc.setTitle('Plain title');
    const outlines = ctx.register(ctx.obj({ Type: 'Outlines' }));
    const item = ctx.register(ctx.obj({ Title: PDFHexString.fromText('Chapter REVSECRET'), Parent: outlines, Dest: [p.ref, PDFName.of('Fit')] }));
    ctx.lookup(outlines, (await import('pdf-lib')).PDFDict).set(PDFName.of('First'), item);
    doc.catalog.set(PDFName.of('Outlines'), outlines);
    ctx.register(ctx.obj({ Type: 'StructElem', S: 'Figure', Alt: PDFString.of('Photo of REVSECRET') }));
    p.node.set(PDFName.of('Annots'), ctx.obj([ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 9, 9], Contents: PDFString.of('see revsecret') }))]));
    const bytes = await doc.save();
    expect((await foundElsewhere(bytes, 'REVSECRET')).sort()).toEqual(['alternate text of pictures or parts', 'bookmarks', 'comments']);
    expect(await foundElsewhere(bytes, 'nowhere')).toEqual([]);
    const f = await PDFDocument.create(); f.addPage();
    f.getForm().createTextField('who').setText('REVSECRET');
    f.setAuthor('REVSECRET');
    expect((await foundElsewhere(await f.save(), 'revsecret')).sort()).toEqual(['document properties', 'form answers']);
  });

  it('Mark all with a pattern names the other places its matches are in too (T8-4)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage();
    p.node.set(PDFName.of('Annots'), ctx.obj([ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 9, 9], Contents: PDFString.of('write to jane.roe@example.org') }))]));
    doc.getForm().createTextField('phone').setText('nothing to see');
    const bytes = await doc.save(), email = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
    expect(await foundElsewhere(bytes, [email])).toEqual(['comments']);
    /* the pattern and words typed beside it: each looked for */
    expect((await foundElsewhere(bytes, [email, 'nothing to see'])).sort()).toEqual(['comments', 'form answers']);
    expect(await foundElsewhere(bytes, [/\d{3}-\d{4}/g])).toEqual([]);
  });
});
