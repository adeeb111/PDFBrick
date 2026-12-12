// Redacted words outside the page text (bookmark titles, alternate text), and what Secure Export now also removes:
// bookmarks and alternate text, layers hidden by their usage or named with escapes, and sounds and movies.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFString, PDFHexString, PDFRawStream, decodePDFRawStream, type PDFRef } from 'pdf-lib';
import { blankElsewhere, leftElsewhere } from '../src/secure/find-elsewhere';
import { secureClean, CLEAN_DEFAULTS, withoutInlineAlt } from '../src/secure/clean';
import { redact } from '../src/secure/redact';
import type { Renderer } from '../src/engine/pdfium';

const latin = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
/** Every object's text: dictionaries with their strings decoded, streams decoded. */
async function everything(b: Uint8Array) {
  const d = await PDFDocument.load(b, { updateMetadata: false });
  const out: string[] = [];
  for (const [, o] of d.context.enumerateIndirectObjects()) {
    if (o instanceof PDFRawStream) { try { out.push(latin(decodePDFRawStream(o).decode())); } catch { /* not readable */ } }
    if (o instanceof PDFDict) for (const [, v] of o.entries()) if (v instanceof PDFString || v instanceof PDFHexString) out.push(v.decodeText());
    out.push(o.toString());
  }
  return out.join('\n');
}

/** A page with a bookmark and a picture's alternate text that both hold the words. */
async function withWords() {
  const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([600, 800]);
  const outlines = ctx.register(ctx.obj({ Type: 'Outlines' }));
  const item = ctx.register(ctx.obj({ Title: PDFHexString.fromText('Chapter about Jane Roe and more'), Parent: outlines, Dest: [p.ref, PDFName.of('Fit')] }));
  const other = ctx.register(ctx.obj({ Title: PDFHexString.fromText('Contact jane@example.org'), Parent: outlines, Dest: [p.ref, PDFName.of('Fit')] }));
  ctx.lookup(item, PDFDict).set(PDFName.of('Next'), other);
  ctx.lookup(outlines, PDFDict).set(PDFName.of('First'), item);
  doc.catalog.set(PDFName.of('Outlines'), outlines);
  ctx.register(ctx.obj({ Type: 'StructElem', S: 'Figure', Alt: PDFString.of('Photo of JANE  ROE at work'), ActualText: PDFString.of('jane roe') }));
  return doc;
}

describe('Redact takes the words out of bookmark titles and alternate text', () => {
  it('blanks the words (any case or spacing) and patterns, and the check sees nothing left', async () => {
    const doc = await withWords();
    const wanted = ['Jane Roe', /[\w.+-]+@[\w-]+(\.[\w-]+)+/g];
    expect(leftElsewhere(doc, wanted)).toBe(true);
    expect(blankElsewhere(doc, wanted)).toBe(4);
    expect(leftElsewhere(doc, wanted)).toBe(false);
    const all = await everything(await doc.save());
    expect(all).not.toMatch(/jane/i);
    expect(all).toContain('Chapter about ███ and more');
    expect(all).toContain('Photo of ███ at work');
  });

  it('redact() does it as part of redacting, and reports it in the check', async () => {
    const fake = { withDoc: async (b: Uint8Array, fn: (e: unknown, d: unknown) => Promise<unknown>) => fn({
      getPageTextRuns: () => ({ toPromise: async () => ({ runs: [] }) }),
      redactTextInRects: () => ({ toPromise: async () => true }),
      saveAsCopy: () => ({ toPromise: async () => b.slice().buffer }),
    }, { pages: [{ index: 0 }] }) } as unknown as Renderer;
    const res = await redact(fake, await (await withWords()).save(), new Map([[0, [{ x: 10, y: 10, w: 20, h: 20 }]]]), false, ['jane roe']);
    expect(res.passed).toBe(true);
    expect(await everything(res.out)).not.toMatch(/jane roe/i);
    expect(res.checks.some(r => r[0] === 'Outside the page text (bookmarks, comments, form fields, properties)' && /Gone/.test(r[2]))).toBe(true);
  });
});

describe('Secure Export', () => {
  it('can remove bookmarks and alternate text, also alternate text written in the page content', async () => {
    const doc = await withWords(), ctx = doc.context, p = doc.getPage(0);
    p.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream('/Span << /ActualText (JANE \\(ROE\\)) /Lang (en) >> BDC BT /F1 9 Tf (x) Tj ET EMC /P <</Alt <4A414E45>>> BDC EMC')));
    const bytes = await doc.save();
    const kept = await secureClean(bytes, { ...CLEAN_DEFAULTS });
    expect(await everything(kept.out)).toMatch(/Jane Roe/);
    const { out, removed } = await secureClean(bytes, { ...CLEAN_DEFAULTS, bookmarks: true });
    const all = await everything(out);
    expect(all).not.toMatch(/jane/i);
    expect(all).not.toContain('4A414E45');
    expect(all).toContain('/Lang (en)');
    expect((await PDFDocument.load(out)).catalog.get(PDFName.of('Outlines'))).toBeUndefined();
    expect(removed).toContain('Bookmarks');
  });

  it('inline alternate text: only the text entries go, the rest of the content stays', () => {
    expect(withoutInlineAlt('/Span <</ActualText (a\\)b (c)) /MCID 3>> BDC (keep) Tj EMC')).toMatch(/^\/Span << \s*\/MCID 3>> BDC \(keep\) Tj EMC$/);
    expect(withoutInlineAlt('/Alt (not in a dict) Tj')).toBe('/Alt (not in a dict) Tj');
  });

  /** A page whose content has one part on a layer, named in the page's properties as `name`. */
  async function layered(ocg: Record<string, unknown>, ocprops: (ref: PDFRef) => Record<string, unknown>, contentName = 'L1', propName = 'L1') {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([600, 800]);
    const g = ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of('Layer'), ...ocg } as never));
    doc.catalog.set(PDFName.of('OCProperties'), ctx.obj(ocprops(g) as never));
    const res = p.node.Resources()!;
    res.set(PDFName.of('Properties'), ctx.obj({ [propName]: g }));
    p.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(`BT (SHOWN) Tj ET /OC /${contentName} BDC BT (LAYERSECRET) Tj ET EMC`)));
    return doc.save();
  }

  it('removes a layer that starts hidden by its own usage (no default view, or one that applies usage on viewing)', async () => {
    const usage = { Usage: { View: { ViewState: PDFName.of('OFF') } } };
    const noD = await layered(usage, g => ({ OCGs: [g] }));
    const withAs = await layered(usage, g => ({ OCGs: [g], D: { AS: [{ Event: PDFName.of('View'), OCGs: [g], Category: [PDFName.of('View')] }] } }));
    const plainD = await layered(usage, g => ({ OCGs: [g], D: {} }));
    for (const b of [noD, withAs]) {
      const all = await everything((await secureClean(b, { ...CLEAN_DEFAULTS })).out);
      expect(all).not.toContain('LAYERSECRET');
      expect(all).toContain('SHOWN');
    }
    /* a default view that does not apply usage shows the layer: it stays */
    expect(await everything((await secureClean(plainD, { ...CLEAN_DEFAULTS })).out)).toContain('LAYERSECRET');
  });

  it('removes a hidden layer whose name is written with #xx escapes in the page content', async () => {
    const b = await layered({}, g => ({ OCGs: [g], D: { OFF: [g] } }), 'L#31', 'L1');
    const all = await everything((await secureClean(b, { ...CLEAN_DEFAULTS })).out);
    expect(all).not.toContain('LAYERSECRET');
    expect(all).toContain('SHOWN');
  });

  it('Remove attached files also removes sounds, movies and other media, with what plays them', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([600, 800]);
    const clip = ctx.register(ctx.flateStream('MEDIASECRET'));
    const screen = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Screen', Rect: [0, 0, 10, 10], A: { S: 'Rendition', R: { S: 'MR', C: { S: 'MCD', D: { Type: 'Filespec', EF: { F: clip } } } } } } as never));
    const sound = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Sound', Rect: [0, 0, 10, 10], Sound: clip }));
    const link = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [20, 20, 30, 30], A: { S: 'Rendition', AN: screen, OP: 0 } } as never));
    p.node.set(PDFName.of('Annots'), ctx.obj([screen, sound, link]));
    const bytes = await doc.save();
    const { out, removed } = await secureClean(bytes, { ...CLEAN_DEFAULTS, scripts: false });
    expect(await everything(out)).not.toContain('MEDIASECRET');
    expect(removed.join(' ')).toMatch(/2 sounds, movies or other media/);
    /* the link stays, without the action that played the media */
    expect((await PDFDocument.load(out)).getPage(0).node.lookup(PDFName.of('Annots'))?.toString()).toBeDefined();
  });
});

describe('Redact takes the words out of every place outside the page text', () => {
  it('comment text, author and appearance, form names and answers, properties, XMP, inline actual text, attached file names', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([600, 800]);
    p.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream('/Span << /ActualText <FEFF004A0061006E006500200052006F0065> /Lang (en) >> BDC EMC /Span <</Actual#54ext (Jane Roe)>> BDC EMC /Span <</ActualText (keep me)>> BDC EMC')));
    const ap = ctx.register(ctx.stream('BT (Jane Roe said) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 9, 9] }));
    p.node.set(PDFName.of('Annots'), ctx.obj([ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'FreeText', Rect: [0, 0, 9, 9], Contents: PDFString.of('Call Jane Roe'), T: PDFString.of('Jane Roe'), RC: PDFString.of('<body>Jane Roe</body>'), AP: { N: ap } }))]));
    const f = doc.getForm().createTextField('jane roe field'); f.setText('Jane Roe'); f.addToPage(p, { x: 10, y: 10, width: 100, height: 20 });
    doc.setAuthor('Jane Roe'); doc.setTitle('About jane  roe');
    doc.catalog.set(PDFName.of('Metadata'), ctx.register(ctx.flateStream('<x:xmpmeta><dc:creator>Jane Roe</dc:creator></x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' })));
    await doc.attach(new TextEncoder().encode('data'), 'jane roe.txt', { description: 'For Jane Roe' });
    const fake = { withDoc: async (b: Uint8Array, fn: (e: unknown, d: unknown) => Promise<unknown>) => fn({
      getPageTextRuns: () => ({ toPromise: async () => ({ runs: [] }) }),
      redactTextInRects: () => ({ toPromise: async () => true }),
      saveAsCopy: () => ({ toPromise: async () => b.slice().buffer }),
    }, { pages: [{ index: 0 }] }) } as unknown as Renderer;
    const bytes = await doc.save();
    const { foundElsewhere } = await import('../src/secure/find-elsewhere');
    expect((await foundElsewhere(bytes, 'jane roe')).sort()).toEqual(['alternate text of pictures or parts', 'comments', 'document properties', 'form answers', 'names of attached files']);
    const res = await redact(fake, bytes, new Map([[0, [{ x: 500, y: 10, w: 5, h: 5 }]]]), false, ['jane roe']);
    expect(res.passed).toBe(true);
    const all = await everything(res.out);
    expect(all).not.toMatch(/jane\s*roe/i);
    expect(all).not.toContain('004A0061006E0065');
    expect(all).toContain('keep me');
    expect(all).toContain('/Lang (en)');
    expect(await foundElsewhere(res.out, 'jane roe')).toEqual([]);
  });

  it('the check fails when the words are still in a comment', async () => {
    const { leftElsewhere } = await import('../src/secure/find-elsewhere');
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage();
    p.node.set(PDFName.of('Annots'), ctx.obj([ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 9, 9], T: PDFString.of('Jane Roe') }))]));
    expect(leftElsewhere(doc, ['jane roe'])).toBe(true);
  });

  it('a number pattern leaves the document dates alone (they are not words anyone wrote)', async () => {
    const doc = await PDFDocument.create();
    doc.setCreationDate(new Date(Date.UTC(2024, 0, 1, 12))); doc.setModificationDate(new Date(Date.UTC(2024, 0, 2, 12)));
    const info = doc.context.lookup(doc.context.trailerInfo.Info) as PDFDict, was = info.lookup(PDFName.of('CreationDate'))!.toString();
    const phone = /(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
    expect(blankElsewhere(doc, [phone])).toBe(0);
    expect(info.lookup(PDFName.of('CreationDate'))!.toString()).toBe(was);
  });
});

describe('Redact: a button\'s caption', () => {
  it('the words on a button go from its captions, not only from its drawing (which the reader makes again from them)', async () => {
    const doc = await PDFDocument.create(), p = doc.addPage([300, 300]);
    const b = doc.getForm().createButton('contact');
    b.addToPage('Call Jane Roe', p, { x: 10, y: 10, width: 120, height: 30 });
    const mk = b.acroField.getWidgets()[0].dict.lookup(PDFName.of('MK')) as PDFDict;
    mk.set(PDFName.of('RC'), PDFString.of('Jane Roe, rolled over')); mk.set(PDFName.of('AC'), PDFHexString.fromText('Jane Roe, pressed'));
    const d = await PDFDocument.load(await doc.save());
    expect(leftElsewhere(d, ['Jane Roe'])).toBe(true);
    expect(blankElsewhere(d, ['Jane Roe'])).toBeGreaterThan(0);
    expect(leftElsewhere(d, ['Jane Roe'])).toBe(false);
    const left = d.getForm().getButton('contact').acroField.getWidgets()[0].dict.lookup(PDFName.of('MK')) as PDFDict;
    for (const k of ['CA', 'RC', 'AC']) expect((left.lookup(PDFName.of(k)) as PDFHexString).decodeText()).not.toMatch(/Jane/);
  });
});

describe('Redact: a comment\'s rich text', () => {
  it('words styled in pieces or written with entities are found, blanked and checked', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([300, 300]);
    p.node.set(PDFName.of('Annots'), ctx.obj([ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'FreeText', Rect: [10, 10, 200, 40], Contents: PDFString.of('see the note'),
      RC: PDFString.of('<?xml version="1.0"?><body xmlns="http://www.w3.org/1999/xhtml"><p>Call <b>Jane</b> R&#111;e today</p></body>') }))]));
    const d = await PDFDocument.load(await doc.save());
    expect(leftElsewhere(d, ['Jane Roe'])).toBe(true);
    expect(blankElsewhere(d, ['Jane Roe'])).toBe(1);
    expect(leftElsewhere(d, ['Jane Roe'])).toBe(false);
    expect((await everything(await d.save()))).not.toMatch(/Jane/);
  });
});
