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
    expect(res.checks.some(r => r[0] === 'Bookmarks and alternate text' && /Gone/.test(r[2]))).toBe(true);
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
