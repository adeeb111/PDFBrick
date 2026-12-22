import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString, PDFHexString, PDFDict, PDFArray, PDFRawStream, decodePDFRawStream, StandardFonts } from 'pdf-lib';
import { secureClean, CLEAN_DEFAULTS } from '../src/secure/clean';

/** Every place a word can hide in a PDF: decoded streams and every string, wherever it is. */
async function contains(bytes: Uint8Array, word: string) {
  const doc = await PDFDocument.load(bytes);
  const found: string[] = [];
  const walk = (o: unknown, where: string, depth = 0) => {
    if (depth > 30) return;
    if (o instanceof PDFString || o instanceof PDFHexString) { if (o.decodeText().includes(word)) found.push(where); return; }
    if (o instanceof PDFArray) { o.asArray().forEach((x, i) => walk(x, `${where}[${i}]`, depth + 1)); return; }
    if (o instanceof PDFDict) { for (const [k, v] of o.entries()) walk(v, `${where}${k}`, depth + 1); return; }
    if (o instanceof PDFRawStream) {
      walk(o.dict, where, depth + 1);
      try { if (new TextDecoder('latin1').decode(decodePDFRawStream(o).decode()).includes(word)) found.push(`${where} stream`); } catch { /* not decodable */ }
    }
  };
  for (const [ref, o] of doc.context.enumerateIndirectObjects()) walk(o, ref.toString());
  return found;
}

async function page(doc: PDFDocument, ops: string) {
  const p = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  p.node.setFontDictionary(PDFName.of('F1'), font.ref);
  p.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(ops)));
  return p;
}

describe('Secure Export removes what the person asked, everywhere it can be', () => {
  it('hidden layers: through a membership dictionary, off by BaseState, and pictures and comments on them (PT-040, PT-041)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    const L1 = ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of('Draft') }));
    const L2 = ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of('Kept') }));
    const MC = ctx.register(ctx.obj({ Type: 'OCMD', OCGs: [L1], P: 'AnyOn' }));
    const pic = ctx.register(ctx.stream('XOBJONLAYER', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 10, 10], OC: L1 }));
    const p = await page(doc, 'BT /F1 12 Tf 72 700 Td (Visible) Tj ET /OC /MC0 BDC BT /F1 12 Tf 72 660 Td (OCMDHIDDEN) Tj ET EMC /OC /K BDC BT (ONLAYER) Tj ET EMC q /Pic Do Q');
    p.node.Resources()!.set(PDFName.of('Properties'), ctx.obj({ MC0: MC, K: L2 }));
    p.node.Resources()!.set(PDFName.of('XObject'), ctx.obj({ Pic: pic }));
    p.node.set(PDFName.of('Annots'), ctx.obj([ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 10, 10], Contents: PDFString.of('NOTEONLAYER'), OC: L1 }))]));
    // L1 hidden because the default state is off and only L2 is listed as on
    doc.catalog.set(PDFName.of('OCProperties'), ctx.obj({ OCGs: [L1, L2], D: { BaseState: 'OFF', ON: [L2] } }));
    const { out, removed } = await secureClean(await doc.save(), { ...CLEAN_DEFAULTS });
    for (const w of ['OCMDHIDDEN', 'XOBJONLAYER', 'NOTEONLAYER']) expect(await contains(out, w), w).toEqual([]);
    expect((await contains(out, 'Visible')).length).toBeGreaterThan(0);
    expect((await contains(out, 'ONLAYER')).length).toBeGreaterThan(0);
    expect(removed.some(r => /1 hidden layer/.test(r))).toBe(true);
  });

  it('scripts later in a chain of actions, and javascript: links written in hex (PT-042)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    const p = await page(doc, 'BT /F1 12 Tf 72 700 Td (x) Tj ET');
    p.node.set(PDFName.of('Annots'), ctx.obj([
      ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], A: { S: 'GoTo', D: [p.ref, PDFName.of('Fit')], Next: { S: 'JavaScript', JS: PDFString.of('NEXTCHAINJS()') } } })),
      ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 20, 10, 30], A: { S: 'URI', URI: PDFHexString.fromText('javascript:HEXURIJS()') } })),
      ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 40, 10, 50], A: { S: 'URI', URI: PDFString.of('https://example.com/KEEPLINK') } })),
    ]));
    const { out } = await secureClean(await doc.save(), { ...CLEAN_DEFAULTS });
    expect(await contains(out, 'NEXTCHAINJS')).toEqual([]);
    expect(await contains(out, 'HEXURIJS')).toEqual([]);
    expect((await contains(out, 'KEEPLINK')).length).toBe(1);
  });

  it('a javascript: link with a tab inside, and a 3D model script', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    const p = await page(doc, 'BT /F1 12 Tf 72 700 Td (x) Tj ET');
    const d3 = ctx.register(ctx.stream('U3D', { Type: '3D', Subtype: 'U3D', OnInstantiate: ctx.register(ctx.stream('THREEDJS()')) }));
    p.node.set(PDFName.of('Annots'), ctx.obj([
      ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], A: { S: 'URI', URI: PDFString.of('java\tscript:TABJS()') } })),
      ctx.register(ctx.obj({ Type: 'Annot', Subtype: '3D', Rect: [0, 20, 10, 30], '3DD': d3 })),
    ]));
    const { out } = await secureClean(await doc.save(), { ...CLEAN_DEFAULTS });
    expect(await contains(out, 'TABJS')).toEqual([]);
    expect(await contains(out, 'THREEDJS')).toEqual([]);
  });

  it('files associated with a page, and page thumbnails (PT-044, PT-045)', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context;
    const p = await page(doc, 'BT /F1 12 Tf 72 700 Td (x) Tj ET');
    const ef = ctx.register(ctx.stream('PAGEAFATTACHMENT', { Type: 'EmbeddedFile' }));
    p.node.set(PDFName.of('AF'), ctx.obj([ctx.register(ctx.obj({ Type: 'Filespec', F: PDFString.of('a.txt'), EF: { F: ef } }))]));
    p.node.set(PDFName.of('Thumb'), ctx.register(ctx.stream('THUMBPIXELS', { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 8, ColorSpace: 'DeviceGray' })));
    const { out } = await secureClean(await doc.save(), { ...CLEAN_DEFAULTS });
    expect(await contains(out, 'PAGEAFATTACHMENT')).toEqual([]);
    expect(await contains(out, 'THUMBPIXELS')).toEqual([]);
    const back = await PDFDocument.load(out);
    expect(back.getPage(0).node.get(PDFName.of('AF'))).toBeUndefined();
    expect(back.getPage(0).node.get(PDFName.of('Thumb'))).toBeUndefined();
  });

  it('flattening forms leaves no form behind, hidden fields and their values included (PT-057)', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    const form = doc.getForm();
    const name = form.createTextField('name'); name.setText('Alice Example'); name.addToPage(doc.getPage(0), { x: 50, y: 700 });
    const hidden = form.createTextField('internal'); hidden.setText('SECRETVALUE42'); hidden.addToPage(doc.getPage(0), { x: 50, y: 600, hidden: true });
    const bytes = await doc.save();
    /* the flattening itself is PDFium's; here it changes nothing, as for a hidden field it draws nothing */
    const { out, removed } = await secureClean(bytes, { ...CLEAN_DEFAULTS, forms: true }, async b => b);
    expect(await contains(out, 'SECRETVALUE42')).toEqual([]);
    expect(await contains(out, 'Alice Example')).toEqual([]);
    expect((await PDFDocument.load(out)).catalog.get(PDFName.of('AcroForm'))).toBeUndefined();
    expect(removed.some(r => r.startsWith('The form and its answers'))).toBe(true);
  });
});

describe('Secure Export: properties outside the document properties', () => {
  it('an article thread\'s title and author, and a page\'s last-changed date, go with the metadata', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([300, 300]);
    p.node.set(PDFName.of('LastModified'), PDFString.of('D:20240102030405Z'));
    const bead = ctx.register(ctx.obj({ Type: 'Bead', P: p.ref, R: [0, 0, 100, 100] }));
    const thread = ctx.register(ctx.obj({ Type: 'Thread', F: bead, I: { Title: PDFString.of('Merger with Alice Example'), Author: PDFHexString.fromText('Alice Example') } }));
    doc.catalog.set(PDFName.of('Threads'), ctx.obj([thread]));
    const { out } = await secureClean(await doc.save(), { ...CLEAN_DEFAULTS });
    expect(await contains(out, 'Alice Example')).toEqual([]);
    const back = await PDFDocument.load(out);
    expect(back.getPage(0).node.get(PDFName.of('LastModified'))).toBeUndefined();
    /* the thread itself stays: only what it says about itself goes */
    expect((back.catalog.lookup(PDFName.of('Threads')) as PDFArray).size()).toBe(1);
  });
});

describe('what the page no longer draws', () => {
  it('invisible text of a reused part, a picture taken off the page and a hidden layer\'s name are not in the copy', async () => {
    const d = await PDFDocument.create(), c = d.context, p = await page(d, 'BT /F1 12 Tf (Shown) Tj ET BT 3 Tr ET /Part Do BT 0 Tr ET /Lo#67o Do /OC /L BDC BT (x) Tj ET EMC');
    const font = p.node.Resources()!.lookup(PDFName.of('Font'));
    const part = (t: string) => c.register(c.flateStream(`BT /F1 12 Tf (${t}) Tj ET`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 200, 30], Resources: { Font: font as never } }));
    const layer = c.register(c.obj({ Type: 'OCG', Name: PDFString.of('Secret margin') }));
    p.node.Resources()!.set(PDFName.of('XObject'), c.obj({ Part: part('Secret part'), Old: part('Secret picture'), Logo: part('Kept logo') }));
    p.node.Resources()!.set(PDFName.of('Properties'), c.obj({ L: layer }));
    d.catalog.set(PDFName.of('OCProperties'), c.obj({ OCGs: [layer], D: { OFF: [layer] } }));
    const { out } = await secureClean(await d.save(), CLEAN_DEFAULTS);
    expect(await contains(out, 'Secret')).toEqual([]);
    expect(await contains(out, 'Kept logo')).toHaveLength(1); expect(await contains(out, 'Shown')).toHaveLength(1);
  });
});
