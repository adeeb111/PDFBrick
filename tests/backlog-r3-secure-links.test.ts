import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFNumber, PDFString, StandardFonts } from 'pdf-lib';
import { extractFrom, deletePages } from '../src/core/ops';
import { collate, divide, combineToOne } from '../src/core/pages-more';

/** n pages, each drawn with its number (unless blank), and a link on page 0 built by `link`. */
async function make(n: number, link: (doc: PDFDocument) => Record<string, unknown>, blank: number[] = []) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < n; i++) {
    const p = doc.addPage([200, 200]);
    if (!blank.includes(i)) p.drawText(`page ${i + 1}`, { x: 20, y: 100, size: 12, font });
  }
  const a = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 60, 30], ...link(doc) } as never));
  doc.getPage(0).node.set(PDFName.of('Annots'), doc.context.obj([a]));
  return doc;
}

const firstLink = (doc: PDFDocument, page = 0) => {
  const annots = doc.getPage(page).node.lookup(PDFName.of('Annots'));
  return annots instanceof PDFArray ? (annots.lookup(0) as PDFDict) : undefined;
};
/** The page index a link opens in `doc`, or -1 when its target is not a page of the file. */
const opens = (doc: PDFDocument, d: unknown) => {
  const first = d instanceof PDFArray ? d.get(0) : undefined;
  return first instanceof PDFRef ? doc.getPages().findIndex(p => p.ref.toString() === first.toString()) : first instanceof PDFNumber ? first.asNumber() : -2;
};
const pageObjects = (doc: PDFDocument) => doc.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type'))?.toString() === '/Page').length;

describe('links keep the page they open when pages are copied', () => {
  it('a page number destination is moved with its page on extract (T13-4)', async () => {
    const src = await make(3, d => ({ Dest: d.context.obj([2, PDFName.of('Fit')]) }));
    const out = await PDFDocument.load(await extractFrom(src, [0, 2]));
    expect(opens(out, firstLink(out)?.lookup(PDFName.of('Dest')))).toBe(1);
  });

  it('a named destination opens its page after extract (T14-1)', async () => {
    const src = await make(3, () => ({ Dest: PDFString.of('chap') }));
    src.catalog.set(PDFName.of('Dests'), src.context.obj({ chap: [src.getPage(2).ref, PDFName.of('Fit')] }));
    const out = await PDFDocument.load(await extractFrom(src, [0, 2]));
    expect(opens(out, firstLink(out)?.lookup(PDFName.of('Dest')))).toBe(1);
  });

  it('a dictionary destination and an /AA GoTo are moved too, and no stray page is left (T20-2, T17-11)', async () => {
    const src = await make(3, d => ({
      Dest: d.context.obj({ D: [d.getPage(2).ref, PDFName.of('Fit')] }),
      AA: d.context.obj({ U: { S: 'GoTo', D: [d.getPage(2).ref, PDFName.of('Fit')] } }),
    }));
    const out = await PDFDocument.load(await extractFrom(src, [0, 2]));
    const a = firstLink(out)!;
    expect(opens(out, a.lookup(PDFName.of('Dest')))).toBe(1);
    expect(opens(out, (a.lookup(PDFName.of('AA')) as PDFDict).lookup(PDFName.of('U'), PDFDict).lookup(PDFName.of('D')))).toBe(1);
    expect(pageObjects(out)).toBe(2);
  });

  it('a link to a page with no content survives (T20-17)', async () => {
    const src = await make(2, d => ({ A: d.context.obj({ S: 'GoTo', D: [d.getPage(1).ref, PDFName.of('Fit')] }) }), [1]);
    const out = await PDFDocument.load(await extractFrom(src, [0, 1]));
    const a = firstLink(out);
    expect(a).toBeDefined();
    expect(opens(out, (a!.lookup(PDFName.of('A')) as PDFDict).lookup(PDFName.of('D')))).toBe(1);
  });

  it('collate keeps links inside each scan and leaves no stray pages (T20-14)', async () => {
    const f = await make(2, d => ({ Dest: d.context.obj([d.getPage(1).ref, PDFName.of('Fit')]) }));
    const b = await PDFDocument.create(); b.addPage([200, 200]); b.addPage([200, 200]);
    const out = await PDFDocument.load(await collate(await f.save(), await b.save(), false));
    /* fronts 0,1 land on 0 and 2 */
    expect(opens(out, firstLink(out)?.lookup(PDFName.of('Dest')))).toBe(2);
    expect(pageObjects(out)).toBe(4);
  });

  it('divide sends a link to the first piece of its page (T20-15)', async () => {
    const src = await make(2, d => ({ Dest: d.context.obj([d.getPage(1).ref, PDFName.of('Fit')]) }));
    const out = await PDFDocument.load(await divide(await src.save(), 1, 2));
    const a = [0, 1].map(i => firstLink(out, i)).find(Boolean);
    expect(opens(out, a?.lookup(PDFName.of('Dest')))).toBe(2);
  });

  it('a page number destination is kept on combine to one page (T13-4)', async () => {
    const src = await make(2, d => ({ Dest: d.context.obj([1, PDFName.of('Fit')]) }));
    const out = await PDFDocument.load(await combineToOne(await src.save()));
    expect(firstLink(out)).toBeDefined();
  });
});

describe('deleting pages', () => {
  it('drops links, named places, the opening view and the print range of deleted pages, and their objects (T16-2, T16-3, T20-12)', async () => {
    const src = await make(4, d => ({ Border: d.context.obj([0, 0, 0]) /* (a link with a frame keeps the frame: tests/pdf-1-3-tools) */, Dest: d.context.obj([d.getPage(1).ref, PDFName.of('Fit')]) }));
    const ctx = src.context;
    /* a second link on page 0, to page 3 by number: it must follow its page */
    const keep = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [70, 10, 90, 30], Dest: [3, PDFName.of('Fit')] } as never));
    (src.getPage(0).node.lookup(PDFName.of('Annots')) as PDFArray).push(keep);
    src.catalog.set(PDFName.of('OpenAction'), ctx.obj([src.getPage(1).ref, PDFName.of('Fit')]));
    src.catalog.set(PDFName.of('Names'), ctx.obj({ Dests: { Names: [PDFString.of('gone'), [src.getPage(1).ref, PDFName.of('Fit')], PDFString.of('kept'), [src.getPage(2).ref, PDFName.of('Fit')]] } }));
    src.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
    src.catalog.set(PDFName.of('ViewerPreferences'), ctx.obj({ PrintPageRange: [1, 4] }));
    const out = await PDFDocument.load(await deletePages([1]).run(await src.save()));
    const annots = out.getPage(0).node.lookup(PDFName.of('Annots')) as PDFArray;
    expect(annots.size()).toBe(1);
    expect(opens(out, (annots.lookup(0) as PDFDict).lookup(PDFName.of('Dest')))).toBe(2);
    expect(out.catalog.has(PDFName.of('OpenAction'))).toBe(false);
    const names = ((out.catalog.lookup(PDFName.of('Names')) as PDFDict).lookup(PDFName.of('Dests')) as PDFDict).lookup(PDFName.of('Names')) as PDFArray;
    expect(names.size()).toBe(2);
    expect(out.catalog.has(PDFName.of('PageMode'))).toBe(false);
    const range = (out.catalog.lookup(PDFName.of('ViewerPreferences')) as PDFDict).lookup(PDFName.of('PrintPageRange')) as PDFArray;
    expect(range.asArray().map(n => (n as PDFNumber).asNumber())).toEqual([1, 3]);
    expect(pageObjects(out)).toBe(3);
  });
});
