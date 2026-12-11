// Backlog round 3 (secure group): Redact's sweep outside the page text also reaches what comments and stamps draw
// (H2-6) and links, scripts, named places, layer names, page labels, XFA data and article threads (H2-7).
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, PDFHexString } from 'pdf-lib';
import { blankElsewhere, leftElsewhere, foundElsewhere } from '../src/secure/find-elsewhere';

describe('Redact reaches what a stamp draws (H2-6)', () => {
  it('a stamp whose appearance draws the words, kerned in pieces, is found, loses its drawing and passes the check', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage();
    const look = ctx.register(ctx.stream('BT /F1 12 Tf 0 0 Td [(CONFIDENTIAL Pro) -20 (ject Fal) 10 (con)] TJ ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 200, 20] }));
    const stamp = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Stamp', Rect: [0, 0, 200, 20], AP: { N: look } }));
    p.node.set(PDFName.of('Annots'), ctx.obj([stamp]));
    expect(await foundElsewhere(await doc.save(), 'Project Falcon')).toContain('comments');
    expect(leftElsewhere(doc, ['Project Falcon'])).toBe(true);
    expect(blankElsewhere(doc, ['Project Falcon'])).toBeGreaterThan(0);
    expect(ctx.lookup(stamp, PDFDict).has(PDFName.of('AP'))).toBe(false);
    expect(leftElsewhere(doc, ['Project Falcon'])).toBe(false);
  });
});

describe('Redact reaches links, scripts and other names (H2-7)', () => {
  it('each place is found, blanked, and the check passes; links that open a renamed place follow it', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage();
    const W = 'John Smith';
    const ocg = ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of('Layer for John Smith') }));
    doc.catalog.set(PDFName.of('OCProperties'), ctx.obj({ OCGs: [ocg], D: { ON: [ocg] } }));
    doc.catalog.set(PDFName.of('OpenAction'), ctx.obj({ S: 'JavaScript', JS: PDFString.of('app.alert("John Smith")') }));
    const jsStream = ctx.register(ctx.stream('console.println("hello John Smith");'));
    doc.catalog.set(PDFName.of('Names'), ctx.obj({
      Dests: { Names: [PDFString.of('John Smith bio'), [p.ref, 'Fit']] },
      JavaScript: { Names: [PDFString.of('init'), ctx.obj({ S: 'JavaScript', JS: jsStream })] },
    }));
    doc.catalog.set(PDFName.of('PageLabels'), ctx.obj({ Nums: [0, { S: 'D', P: PDFString.of('John Smith-') }] }));
    doc.catalog.set(PDFName.of('Threads'), ctx.obj([ctx.register(ctx.obj({ I: { Title: PDFString.of('Story of John Smith') } }))]));
    const xfa = ctx.register(ctx.stream('<xdp><datasets><name>John Smith</name></datasets></xdp>'));
    doc.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [], XFA: [PDFString.of('datasets'), xfa] }));
    const link = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], A: { S: 'URI', URI: PDFString.of('https://x.example/?q=John+Smith') } }));
    const named = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [20, 0, 30, 10], Dest: PDFString.of('John Smith bio') }));
    p.node.set(PDFName.of('Annots'), ctx.obj([link, named]));
    const found = await foundElsewhere(await doc.save(), W);
    expect(found).toContain('links, scripts and other names');
    expect(leftElsewhere(doc, [W])).toBe(true);
    blankElsewhere(doc, [W, /John\+Smith/]);
    expect(leftElsewhere(doc, [W, /John\+Smith/])).toBe(false);
    const key = ((doc.catalog.lookup(PDFName.of('Names')) as PDFDict).lookup(PDFName.of('Dests')) as PDFDict).lookup(PDFName.of('Names')) as PDFArray;
    const newName = (key.lookup(0) as PDFHexString).decodeText();
    expect(newName).not.toMatch(/John/);
    expect((ctx.lookup(named, PDFDict).lookup(PDFName.of('Dest')) as PDFHexString).decodeText()).toBe(newName);
  });
});

describe('A PDF inside an attached Office file is said to be not checked (H2-8)', () => {
  it('the attachment is named as unread', async () => {
    const { zipSync, strToU8 } = await import('fflate');
    const { inAttached } = await import('../src/secure/find-elsewhere');
    const inner = await (await PDFDocument.create()).save();
    const docx = zipSync({ '[Content_Types].xml': strToU8('<Types/>'), 'word/document.xml': strToU8('<w:document>hello</w:document>'), 'word/embeddings/nested.pdf': inner });
    const doc = await PDFDocument.create();
    doc.addPage();
    await doc.attach(docx, 'report.docx', { mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const back = await PDFDocument.load(await doc.save());
    expect(inAttached(back, ['secret']).unread).toEqual(['report.docx']);
  });
});
