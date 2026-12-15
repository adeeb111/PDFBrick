import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, StandardFonts } from 'pdf-lib';
import { extractFrom, merge } from '../src/core/ops';
import { combineToOne, booklet, scaleTo, poster } from '../src/core/pages-more';
import { readOutline } from '../src/core/carry';

async function pages(n: number) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < n; i++) doc.addPage([200, 300]).drawText(`page ${i + 1}`, { x: 20, y: 100, size: 12, font });
  return doc;
}
const link = (doc: PDFDocument, extra: Record<string, unknown>) => {
  const l = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 50, 30], ...extra } as never));
  doc.getPage(0).node.set(PDFName.of('Annots'), doc.context.obj([l]));
};
const hasLink = (doc: PDFDocument) => (doc.getPage(0).node.lookup(PDFName.of('Annots')) as PDFArray | undefined)?.size() === 1;

describe('dictionary destinations and extra actions', () => {
  it('a bookmark with a dictionary destination survives extract (T20-3)', async () => {
    const doc = await pages(2), ctx = doc.context;
    const item = ctx.register(ctx.obj({ Title: PDFString.of('Two'), Dest: { D: [doc.getPage(1).ref, PDFName.of('Fit')] } }));
    const root = ctx.register(ctx.obj({ Type: 'Outlines', First: item, Last: item, Count: 1 }));
    (ctx.lookup(item) as PDFDict).set(PDFName.of('Parent'), root);
    doc.catalog.set(PDFName.of('Outlines'), root);
    const out = await PDFDocument.load(await extractFrom(doc, [1]));
    expect(readOutline(out).map(m => [m.title, m.page])).toEqual([['Two', 0]]);
  });

  it('placed pages keep a link with a dictionary destination (T20-4) and one with an /AA GoTo (T20-5)', async () => {
    const a = await pages(2); link(a, { Dest: a.context.obj({ D: [a.getPage(1).ref, PDFName.of('Fit')] }) });
    expect(hasLink(await PDFDocument.load(await combineToOne(await a.save())))).toBe(true);
    const b = await pages(2); link(b, { AA: b.context.obj({ U: { S: 'GoTo', D: [b.getPage(1).ref, PDFName.of('Fit')] } }) });
    expect(hasLink(await PDFDocument.load(await combineToOne(await b.save())))).toBe(true);
  });
});

describe('extract keeps how the file opens (T19-7) and its hidden layers hidden (T20-1)', () => {
  it('layout, panel and opening page', async () => {
    const doc = await pages(3);
    doc.catalog.set(PDFName.of('PageLayout'), PDFName.of('TwoPageLeft'));
    doc.catalog.set(PDFName.of('PageMode'), PDFName.of('FullScreen'));
    doc.catalog.set(PDFName.of('OpenAction'), doc.context.obj([doc.getPage(2).ref, PDFName.of('Fit')]));
    const out = await PDFDocument.load(await extractFrom(doc, [1, 2]));
    expect(out.catalog.get(PDFName.of('PageLayout'))?.toString()).toBe('/TwoPageLeft');
    expect(out.catalog.get(PDFName.of('PageMode'))?.toString()).toBe('/FullScreen');
    const open = out.catalog.lookup(PDFName.of('OpenAction')) as PDFArray;
    expect(open.get(0).toString()).toBe(out.getPage(1).ref.toString());
  });

  it('a hidden layer stays hidden', async () => {
    const doc = await pages(1), ctx = doc.context;
    const draft = ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of('Draft') })), shown = ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of('Main') }));
    const page = doc.getPage(0);
    page.node.Resources()!.set(PDFName.of('Properties'), ctx.obj({ OC1: draft, OC2: shown }));
    page.pushOperators();
    const s = ctx.flateStream('/OC /OC1 BDC 0 0 m 10 10 l S EMC /OC /OC2 BDC 0 0 m 5 5 l S EMC');
    const ref = ctx.register(s);
    (page.node.lookup(PDFName.of('Contents')) as PDFArray).push(ref);
    doc.catalog.set(PDFName.of('OCProperties'), ctx.obj({ OCGs: [draft, shown], D: { Order: [draft, shown], OFF: [draft] } }));
    const out = await PDFDocument.load(await extractFrom(await PDFDocument.load(await doc.save()), [0]));
    const oc = out.catalog.lookup(PDFName.of('OCProperties')) as PDFDict;
    expect((oc.lookup(PDFName.of('OCGs')) as PDFArray).size()).toBe(2);
    const off = ((oc.lookup(PDFName.of('D')) as PDFDict).lookup(PDFName.of('OFF')) as PDFArray).asArray().map(r => ((out.context.lookup(r) as PDFDict).lookup(PDFName.of('Name')) as PDFString).decodeText());
    expect(off).toEqual(['Draft']);
  });
});

describe('form defaults on merge (T20-6)', () => {
  it('a merged-in field keeps the default look of its own form', async () => {
    const base = await pages(1); base.getForm().createTextField('a').addToPage(base.getPage(0), { x: 10, y: 10, width: 50, height: 20 });
    const add = await pages(1), ctx = add.context;
    const w = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', T: PDFString.of('b'), Rect: [10, 50, 80, 70], P: add.getPage(0).ref }));
    add.getPage(0).node.set(PDFName.of('Annots'), ctx.obj([w]));
    add.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [w], DA: PDFString.of('/Helv 9 Tf 0 g'), Q: 1 }));
    const op = merge([{ name: 'b.pdf', bytes: await add.save() }] as never);
    const out = await PDFDocument.load(await op.run(await base.save()));
    const f = ((out.catalog.lookup(PDFName.of('AcroForm')) as PDFDict).lookup(PDFName.of('Fields')) as PDFArray).asArray().map(r => out.context.lookup(r) as PDFDict).find(d => (d.lookup(PDFName.of('T')) as PDFString).decodeText() === 'b')!;
    expect((f.lookup(PDFName.of('DA')) as PDFString).decodeText()).toBe('/Helv 9 Tf 0 g');
    expect(f.lookup(PDFName.of('Q'))?.toString()).toBe('1');
  });
});

describe('rebuilds of the whole document keep attached files (T18-5)', () => {
  /* (a poster is made from one page: a part of the document, which does not carry its attached files; owner decision
     2026-12-14, as for Split and Extract) */
  it('booklet, scale to paper and combine to one keep them; a poster of one page does not', async () => {
    const doc = await pages(2);
    await doc.attach(new TextEncoder().encode('x'), 'notes.txt', { mimeType: 'text/plain' });
    const bytes = await doc.save();
    const files = async (out: Uint8Array) => {
      const d = await PDFDocument.load(out);
      return ((d.catalog.lookup(PDFName.of('Names')) as PDFDict | undefined)?.lookup(PDFName.of('EmbeddedFiles')) as PDFDict | undefined)?.lookup(PDFName.of('Names')) as PDFArray | undefined;
    };
    for (const out of [await booklet(bytes), await scaleTo(bytes, 'a4'), await combineToOne(bytes)]) expect((await files(out))?.size()).toBe(2);
    expect(await files(await poster(bytes, 0, 'a4', 1))).toBeUndefined();
  });
});
