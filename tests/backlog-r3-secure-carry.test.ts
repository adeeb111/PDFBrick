import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFRef, PDFString, StandardFonts, degrees } from 'pdf-lib';
import { extractFrom, deletePages } from '../src/core/ops';
import { overlay, divide, collate, combineToOne, poster } from '../src/core/pages-more';
import { readOutline, writeOutline } from '../src/core/carry';
import { projectPdf } from '../src/project/manifest';

async function pages(n: number) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < n; i++) doc.addPage([200, 300]).drawText(`page ${i + 1}`, { x: 20, y: 100, size: 12, font });
  return doc;
}

describe('bookmarks', () => {
  it('a closed bookmark counts every level below it (T15-4)', async () => {
    const doc = await pages(1);
    writeOutline(doc, [{ title: 'A', page: 0, view: [], open: false, kids: [{ title: 'B', page: 0, view: [], open: false, kids: [{ title: 'C', page: 0, view: [], open: false, kids: [] }, { title: 'D', page: 0, view: [], open: false, kids: [] }] }] }]);
    const a = (doc.catalog.lookup(PDFName.of('Outlines')) as PDFDict).lookup(PDFName.of('First')) as PDFDict;
    expect((a.lookup(PDFName.of('Count')) as PDFNumber).asNumber()).toBe(-3);
  });

  it('a bookmark with another kind of action stays when a page is deleted (T17-3)', async () => {
    const doc = await pages(2);
    const ctx = doc.context;
    const item = ctx.register(ctx.obj({ Title: PDFString.of('Next page'), A: { S: 'Named', N: 'NextPage' } }));
    const root = ctx.register(ctx.obj({ Type: 'Outlines', First: item, Last: item, Count: 1 }));
    (ctx.lookup(item) as PDFDict).set(PDFName.of('Parent'), root);
    doc.catalog.set(PDFName.of('Outlines'), root);
    const out = await PDFDocument.load(await deletePages([1]).run(await doc.save()));
    const marks = readOutline(out);
    expect(marks.map(m => m.title)).toEqual(['Next page']);
    const first = (out.catalog.lookup(PDFName.of('Outlines')) as PDFDict).lookup(PDFName.of('First')) as PDFDict;
    expect((first.lookup(PDFName.of('A')) as PDFDict).get(PDFName.of('N'))?.toString()).toBe('/NextPage');
  });
});

describe('extract', () => {
  it('a signed field loses its signature value in the copy (T16-5)', async () => {
    const doc = await pages(1);
    const ctx = doc.context;
    const sig = ctx.register(ctx.obj({ Type: 'Sig', ByteRange: [0, 10, 20, 30] }));
    const w = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('Sign'), V: sig, Rect: [10, 10, 100, 40], P: doc.getPage(0).ref }));
    doc.getPage(0).node.set(PDFName.of('Annots'), ctx.obj([w]));
    doc.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [w], SigFlags: 3 }));
    const out = await PDFDocument.load(await extractFrom(doc, [0]));
    const f = ((out.catalog.lookup(PDFName.of('AcroForm')) as PDFDict).lookup(PDFName.of('Fields')) as PDFArray).lookup(0) as PDFDict;
    expect(f.get(PDFName.of('T'))).toBeDefined();
    expect(f.has(PDFName.of('V'))).toBe(false);
  });

  /* T14-4 asked for the document's attached files to come along; release check round 3 (GPT, 2026-12-14) found that a
     single page split out then carried the whole attached file, so a part made from a document does not (merge does) */
  it('the document\'s attached files do not come along into a part of it (T14-4, release check round 3)', async () => {
    const doc = await pages(2);
    await doc.attach(new TextEncoder().encode('a,b'), 'data.csv', { mimeType: 'text/csv' });
    const src = await PDFDocument.load(await doc.save());
    const out = await PDFDocument.load(await extractFrom(src, [1]));
    const tree = (out.catalog.lookup(PDFName.of('Names')) as PDFDict | undefined)?.lookup(PDFName.of('EmbeddedFiles')) as PDFDict | undefined;
    expect(tree).toBeUndefined();
  });
});

describe('overlay', () => {
  it('refuses a protected overlay (T12-1)', async () => {
    const base = await pages(1), over = await pages(1);
    over.context.trailerInfo.Encrypt = over.context.register(over.context.obj({ Filter: 'Standard', V: 2, R: 3, O: PDFString.of('x'), U: PDFString.of('y'), P: -4 }));
    await expect(overlay(await base.save(), await over.save(), { behind: false, matchPages: false, opacity: 100 })).rejects.toThrow(/protected/);
  });

  it('a turned overlay page is drawn turned (T15-1)', async () => {
    const base = await pages(1), over = await pages(1);
    over.getPage(0).setRotation(degrees(90));
    const out = await PDFDocument.load(await overlay(await base.save(), await over.save(), { behind: false, matchPages: false, opacity: 100 }));
    const contents = out.getPage(0).node.lookup(PDFName.of('Contents')) as PDFArray;
    const last = out.context.lookup(contents.get(contents.size() - 1) as PDFRef) as unknown as { getContents(): Uint8Array };
    const { decodePDFRawStream } = await import('pdf-lib');
    const ops = new TextDecoder().decode(decodePDFRawStream(last as never).decode());
    /* a quarter turn in the placing matrix: cos 0, sin -1 */
    expect(ops).toMatch(/ -1 1 \S+ 0 0 cm/);
  });
});

describe('rebuilds keep the document info (T14-7) and divide keeps the form, bookmarks and labels (T14-2)', () => {
  it('poster, combine to one and collate carry the author', async () => {
    const doc = await pages(2); doc.setAuthor('Ana'); doc.setSubject('Plans');
    const bytes = await doc.save();
    for (const out of [await poster(bytes, 0, 'a4', 1), await combineToOne(bytes), await collate(bytes, bytes, true)]) {
      const d = await PDFDocument.load(out);
      expect(d.getAuthor()).toBe('Ana');
      expect(d.getSubject()).toBe('Plans');
    }
  });

  it('divide keeps a field with its answer, the bookmarks and the info', async () => {
    const doc = await pages(2); doc.setAuthor('Ana');
    const form = doc.getForm(), tf = form.createTextField('name');
    tf.setText('Zed'); tf.addToPage(doc.getPage(1), { x: 20, y: 250, width: 100, height: 20 });
    writeOutline(doc, [{ title: 'Two', page: 1, view: [], open: false, kids: [] }]);
    const out = await PDFDocument.load(await divide(await doc.save(), 1, 2));
    expect(out.getPageCount()).toBe(4);
    expect(out.getForm().getTextField('name').getText()).toBe('Zed');
    expect(readOutline(out).map(m => [m.title, m.page])).toEqual([['Two', 2]]);
    expect(out.getAuthor()).toBe('Ana');
  });
});

describe('project PDF (T14-6)', () => {
  it('a link by page number opens its page in the joined PDF', async () => {
    const a = await pages(1), b = await pages(2);
    const l = b.context.register(b.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 50, 30], Dest: [1, PDFName.of('Fit')] }));
    b.getPage(0).node.set(PDFName.of('Annots'), b.context.obj([l]));
    const out = await PDFDocument.load(await projectPdf('P', new Uint8Array([1, 2, 3]), [await a.save(), await b.save()], ''));
    const link = (out.getPages().map(p => p.node.lookup(PDFName.of('Annots'))).find(x => x instanceof PDFArray && x.size() > 0) as PDFArray).lookup(0) as PDFDict;
    const dest = link.lookup(PDFName.of('Dest')) as PDFArray;
    const target = out.getPages().findIndex(p => p.ref.toString() === dest.get(0).toString());
    expect(target).toBe(out.getPageCount() - 1);
  });
});
