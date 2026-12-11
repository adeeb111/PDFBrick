import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFString, StandardFonts } from 'pdf-lib';
import { projectPdf } from '../src/project/manifest';
import { overlay, scaleTo, combineToOne } from '../src/core/pages-more';
import { checkFile } from '../src/bricks/dryrun';
import { renameTables } from '../src/bricks/workbook';
import { newSheet, key } from '../src/office/sheet-io';

async function pages(n: number) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < n; i++) doc.addPage([200, 300]).drawText(`page ${i + 1}`, { x: 20, y: 100, size: 12, font });
  return doc;
}
const firstLink = (doc: PDFDocument) => (doc.getPages().map(p => p.node.lookup(PDFName.of('Annots'))).find(x => x instanceof PDFArray && x.size() > 0) as PDFArray | undefined)?.lookup(0) as PDFDict | undefined;
const opens = (doc: PDFDocument, a?: PDFDict) => { const d = a?.lookup(PDFName.of('Dest')); return d instanceof PDFArray ? doc.getPages().findIndex(p => p.ref.toString() === d.get(0).toString()) : -1; };

describe('project PDF', () => {
  it('re-points a link whose GoTo is in /AA (T21-4) and one with a dictionary destination (T22-3)', async () => {
    for (const extra of [(d: PDFDocument) => ({ AA: d.context.obj({ U: { S: 'GoTo', D: [d.getPage(1).ref, PDFName.of('Fit')] } }) }), (d: PDFDocument) => ({ Dest: d.context.obj({ D: [d.getPage(1).ref, PDFName.of('Fit')] }) })]) {
      const b = await pages(2);
      const l = b.context.register(b.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 50, 30], ...extra(b) } as never));
      b.getPage(0).node.set(PDFName.of('Annots'), b.context.obj([l]));
      const out = await PDFDocument.load(await projectPdf('P', new Uint8Array([1]), [await b.save()], ''));
      expect(opens(out, firstLink(out))).toBe(1);
      expect(out.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type'))?.toString() === '/Page')).toHaveLength(2);
    }
  });

  it('drops a bookmark that opens another file, and counts every level of a closed one (T22-4, T21-5)', async () => {
    const b = await pages(1), ctx = b.context;
    const root = ctx.nextRef(), a = ctx.nextRef(), kid = ctx.nextRef(), grand = ctx.nextRef(), other = ctx.nextRef();
    ctx.assign(grand, ctx.obj({ Title: PDFString.of('C'), Parent: kid, Dest: [b.getPage(0).ref, PDFName.of('Fit')] }));
    ctx.assign(kid, ctx.obj({ Title: PDFString.of('B'), Parent: a, First: grand, Last: grand, Count: -1, Dest: [b.getPage(0).ref, PDFName.of('Fit')] }));
    ctx.assign(a, ctx.obj({ Title: PDFString.of('A'), Parent: root, First: kid, Last: kid, Count: -2, Next: other, Dest: [b.getPage(0).ref, PDFName.of('Fit')] }));
    ctx.assign(other, ctx.obj({ Title: PDFString.of('Elsewhere'), Parent: root, Prev: a, A: { S: 'GoToR', F: PDFString.of('x.pdf'), D: [0, PDFName.of('Fit')] } }));
    ctx.assign(root, ctx.obj({ Type: 'Outlines', First: a, Last: other, Count: 2 }));
    b.catalog.set(PDFName.of('Outlines'), root);
    const out = await PDFDocument.load(await projectPdf('P', new Uint8Array([1]), [await b.save()], '', undefined, ['Doc.pdf']));
    const file = (out.catalog.lookup(PDFName.of('Outlines')) as PDFDict).lookup(PDFName.of('First')) as PDFDict;
    /* under the file's own bookmark: A (with B and C below it), and not Elsewhere */
    expect((file.lookup(PDFName.of('Count')) as PDFNumber).asNumber()).toBe(-3);
    const first = file.lookup(PDFName.of('First')) as PDFDict;
    expect(first.has(PDFName.of('Next'))).toBe(false);
    expect((first.lookup(PDFName.of('Count')) as PDFNumber).asNumber()).toBe(-2);
  });
});

describe('rebuilds and overlay keep hidden layers hidden and how the file opens (T21-2, T21-3, T20-7), overlay links (T20-10)', () => {
  const layered = async () => {
    const doc = await pages(2), ctx = doc.context;
    const g = ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of('Draft') }));
    doc.getPage(0).node.Resources()!.set(PDFName.of('Properties'), ctx.obj({ OC1: g }));
    doc.getPage(0).pushOperators();
    (doc.getPage(0).node.lookup(PDFName.of('Contents')) as PDFArray).push(ctx.register(ctx.flateStream('/OC /OC1 BDC 0 0 m 9 9 l S EMC')));
    doc.catalog.set(PDFName.of('OCProperties'), ctx.obj({ OCGs: [g], D: { Order: [g], OFF: [g] } }));
    return doc;
  };
  const offNames = (d: PDFDocument) => {
    const oc = d.catalog.lookup(PDFName.of('OCProperties')) as PDFDict | undefined, off = (oc?.lookup(PDFName.of('D')) as PDFDict | undefined)?.lookup(PDFName.of('OFF')) as PDFArray | undefined;
    return off?.asArray().map(r => ((d.context.lookup(r) as PDFDict).lookup(PDFName.of('Name')) as PDFString).decodeText()) ?? [];
  };
  it('scale to paper and combine to one', async () => {
    const doc = await layered();
    doc.catalog.set(PDFName.of('PageLayout'), PDFName.of('TwoColumnLeft'));
    doc.catalog.set(PDFName.of('OpenAction'), doc.context.obj([doc.getPage(1).ref, PDFName.of('Fit')]));
    const bytes = await doc.save();
    const s = await PDFDocument.load(await scaleTo(bytes, 'a4'));
    expect(offNames(s)).toEqual(['Draft']);
    expect(s.catalog.get(PDFName.of('PageLayout'))?.toString()).toBe('/TwoColumnLeft');
    expect((s.catalog.lookup(PDFName.of('OpenAction')) as PDFArray).get(0).toString()).toBe(s.getPage(1).ref.toString());
    expect(offNames(await PDFDocument.load(await combineToOne(bytes)))).toEqual(['Draft']);
  });
  it('overlay', async () => {
    const over = await layered();
    const l = over.context.register(over.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 50, 30], A: { S: 'URI', URI: PDFString.of('https://example.com/') } }));
    over.getPage(0).node.set(PDFName.of('Annots'), over.context.obj([l]));
    const out = await PDFDocument.load(await overlay(await (await pages(1)).save(), await over.save(), { behind: false, matchPages: false, opacity: 100 }));
    expect(offNames(out)).toEqual(['Draft']);
    const a = firstLink(out);
    expect(((a?.lookup(PDFName.of('A')) as PDFDict).lookup(PDFName.of('URI')) as PDFString).decodeText()).toBe('https://example.com/');
  });
});

describe('Bricks', () => {
  const item = (name: string, kind: 'word' | 'slides') => ({ id: name, name, kind, size: 3, read: async () => new Uint8Array([1, 2, 3]), sources: [], losses: [] });
  it('the dry run refuses an .odt to PDF on the web, as the run does (T26-3)', async () => {
    const r = await checkFile(item('a.odt', 'word') as never, {}, { brick: 'topdf', params: {} } as never);
    expect(r.mark).toBe('none');
  });
  it('an .odp is told to be saved as .pptx (T26-4)', async () => {
    const r = await checkFile(item('a.odp', 'slides') as never, {}, { brick: 'topdf', params: {} } as never);
    expect(r.why.join(' ')).toMatch(/save it as \.pptx first/);
  });
  it('renaming a table leaves a text cell that looks like a formula alone (T46-1)', () => {
    const mine = newSheet('Mine'), theirs = newSheet('Theirs');
    mine.tables = [{ name: 'Sales' } as never]; theirs.tables = [{ name: 'Sales' } as never];
    theirs.cells.set(key(0, 0), '=SUM(Sales[Amount])'); theirs.cells.set(key(1, 0), '=Sales[Amount] note'); theirs.styles.set(key(1, 0), { fmt: 'text' });
    renameTables([theirs], [mine]);
    expect(theirs.cells.get(key(0, 0))).toBe('=SUM(Sales_2[Amount])');
    expect(theirs.cells.get(key(1, 0))).toBe('=Sales[Amount] note');
  });
});
