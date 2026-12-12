/* Extract, split and merge keep the tagged structure of the pages they take, with its parent tree numbered again, and
   the XMP metadata (T18-2). */
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFRef, PDFString, PDFOperator, StandardFonts, PDFRawStream, decodePDFRawStream, type PDFPage } from 'pdf-lib';
import { extractFrom, merge, splitEvery } from '../src/core/ops';

const N = PDFName.of;

/* a tagged file: a heading on page 1, a paragraph and a link on page 2, a figure with alternate text on page 3 */
async function tagged(word = 'One') {
  const doc = await PDFDocument.create(), ctx = doc.context, f = await doc.embedFont(StandardFonts.Helvetica);
  const pages = [doc.addPage([300, 400]), doc.addPage([300, 400]), doc.addPage([300, 400])];
  const mark = (p: PDFPage, tag: string, text: string) => {
    p.pushOperators(PDFOperator.of('BDC' as never, [N(tag), ctx.obj({ MCID: 0 })] as never));
    p.drawText(text, { x: 40, y: 300, size: 12, font: f });
    p.pushOperators(PDFOperator.of('EMC' as never));
  };
  mark(pages[0], 'H1', `${word} heading`); mark(pages[1], 'P', `${word} paragraph`); mark(pages[2], 'Figure', `${word} figure`);
  const link = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [40, 290, 200, 320], Border: [0, 0, 0], A: { S: 'URI', URI: PDFString.of('https://example.com/') }, StructParent: 3 }));
  pages[1].node.set(N('Annots'), ctx.obj([link]));
  const rootRef = ctx.nextRef(), docEl = ctx.nextRef();
  const el = (s: string, page: PDFPage, k: unknown, more: Record<string, unknown> = {}) => ctx.register(ctx.obj({ Type: 'StructElem', S: s, P: docEl, Pg: page.ref, K: k, ...more } as never));
  const h1 = el('H1', pages[0], 0, { ID: PDFString.of(`${word}-h1`) }), p = el('P', pages[1], 0), fig = el('Figure', pages[2], 0, { Alt: PDFString.of(`${word} chart of sales`) });
  const lk = el('Link', pages[1], ctx.obj({ Type: 'OBJR', Obj: link }));
  ctx.assign(docEl, ctx.obj({ Type: 'StructElem', S: 'Document', P: rootRef, K: [h1, p, lk, fig] }));
  ctx.assign(rootRef, ctx.obj({ Type: 'StructTreeRoot', K: docEl, ParentTree: { Nums: [0, [h1], 1, [p], 2, [fig], 3, lk] }, ParentTreeNextKey: 4, IDTree: { Names: [PDFString.of(`${word}-h1`), h1] }, RoleMap: { Heading: 'H1' } }));
  pages.forEach((pg, i) => pg.node.set(N('StructParents'), PDFNumber.of(i)));
  doc.catalog.set(N('StructTreeRoot'), rootRef);
  doc.catalog.set(N('MarkInfo'), ctx.obj({ Marked: true }));
  const xmp = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/"><pdfuaid:part>1</pdfuaid:part><pdfaid:part>2</pdfaid:part><pdfaid:conformance>A</pdfaid:conformance><xmp:ModifyDate>2020-01-01T00:00:00Z</xmp:ModifyDate><dc:title><rdf:Alt><rdf:li xml:lang="x-default">Report</rdf:li></rdf:Alt></dc:title></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  doc.catalog.set(N('Metadata'), ctx.register(ctx.stream(xmp, { Type: 'Metadata', Subtype: 'XML' })));
  return doc;
}

/** What a reader sees: for each page, the elements its marked content is tied to (by the parent tree), with their
 *  type and alternate text, each checked to name that page; and each annotation's element. */
function tree(doc: PDFDocument) {
  const ctx = doc.context, root = doc.catalog.lookup(N('StructTreeRoot'), PDFDict);
  const look = (o: unknown) => (o instanceof PDFRef ? ctx.lookup(o) : o);
  const nums = root.lookup(N('ParentTree'), PDFDict).lookup(N('Nums'), PDFArray), at = new Map<number, unknown>();
  for (let k = 0; k < nums.size(); k += 2) at.set((nums.get(k) as PDFNumber).asNumber(), nums.get(k + 1));
  const name = (e: unknown) => { const d = look(e) as PDFDict, alt = d.lookup(N('Alt')); return `${String(d.get(N('S'))).slice(1)}${alt instanceof PDFString ? `(${alt.decodeText()})` : ''}`; };
  return doc.getPages().map(p => {
    const key = p.node.get(N('StructParents'));
    const els = key instanceof PDFNumber ? (look(at.get(key.asNumber())) as PDFArray).asArray() : [];
    for (const e of els) expect((look(e) as PDFDict).get(N('Pg'))).toBe(p.ref);
    const annots = (p.node.Annots()?.asArray() ?? []).map(a => { const s = (look(a) as PDFDict).get(N('StructParent')); return s instanceof PDFNumber ? `@${name(at.get(s.asNumber()))}` : '@-'; });
    return [...els.map(name), ...annots].join(' ');
  });
}
const tops = (doc: PDFDocument) => { const k = doc.catalog.lookup(N('StructTreeRoot'), PDFDict).lookup(N('K')); return (k instanceof PDFArray ? k.asArray() : [k]).map(e => { const d = doc.context.lookup(e as PDFRef) as PDFDict, kids = d.lookup(N('K')); return (kids instanceof PDFArray ? kids.asArray() : [kids]).map(x => String((doc.context.lookup(x as PDFRef) as PDFDict).get(N('S'))).slice(1)).join(','); }); };

describe('the tagged structure goes with the pages', () => {
  it('extract keeps the elements on the pages taken, tied to them, in reading order', async () => {
    const out = await PDFDocument.load(await extractFrom(await tagged(), [2, 1]));
    expect(tree(out)).toEqual(['Figure(One chart of sales)', 'P @Link']);
    expect(tops(out)).toEqual(['P,Link,Figure']);
    expect(String(out.catalog.lookup(N('MarkInfo'), PDFDict).get(N('Marked')))).toBe('true');
    expect(out.catalog.lookup(N('StructTreeRoot'), PDFDict).lookup(N('RoleMap'), PDFDict).get(N('Heading'))?.toString()).toBe('/H1');
    /* the heading, on a page not taken, is gone, and so is its identifier */
    expect(out.catalog.lookup(N('StructTreeRoot'), PDFDict).has(N('IDTree'))).toBe(false);
  });

  it('split keeps each part tagged', async () => {
    const parts = await Promise.all((await splitEvery(await (await tagged()).save(), 2)).map(b => PDFDocument.load(b)));
    expect(parts.map(tree)).toEqual([['H1', 'P @Link'], ['Figure(One chart of sales)']]);
    const ids = parts[0].catalog.lookup(N('StructTreeRoot'), PDFDict).lookup(N('IDTree'), PDFDict).lookup(N('Names'), PDFArray);
    expect((ids.lookup(0) as PDFString).decodeText()).toBe('One-h1');
  });

  it('merge keeps both files\' structure, their numbers apart', async () => {
    const op = merge([{ name: 'b.pdf', bytes: await (await tagged('Two')).save() }]);
    const out = await PDFDocument.load(await op.run(await (await tagged('One')).save()));
    expect(tree(out)).toEqual(['H1', 'P @Link', 'Figure(One chart of sales)', 'H1', 'P @Link', 'Figure(Two chart of sales)']);
    expect(tops(out)).toEqual(['H1,P,Link,Figure', 'H1,P,Link,Figure']);
    const keys = out.getPages().map(p => (p.node.get(N('StructParents')) as PDFNumber).asNumber());
    expect(new Set(keys).size).toBe(6);
  });

  it('an untagged file merged into a tagged one does not point into its tree', async () => {
    const plain = await PDFDocument.create(); plain.addPage([300, 400]).node.set(N('StructParents'), PDFNumber.of(0));
    const out = await PDFDocument.load(await merge([{ name: 'p.pdf', bytes: await plain.save() }]).run(await (await tagged()).save()));
    expect(out.getPage(3).node.has(N('StructParents'))).toBe(false);
    expect(tree(out).slice(0, 3)).toEqual(['H1', 'P @Link', 'Figure(One chart of sales)']);
  });

  it('the XMP metadata comes too, written as of now and with no claim to be PDF/A', async () => {
    const out = await PDFDocument.load(await extractFrom(await tagged(), [0]));
    const xml = new TextDecoder().decode(decodePDFRawStream(out.catalog.lookup(N('Metadata')) as PDFRawStream).decode());
    expect(xml).toContain('<pdfuaid:part>1</pdfuaid:part>');
    expect(xml).toContain('Report');
    expect(xml).not.toContain('pdfaid:part>');
    expect(xml).not.toContain('pdfaid:conformance');
    expect(xml).not.toContain('2020-01-01');
  });
});
