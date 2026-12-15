// The page layout tools (all on one page, booklet, poster, fit to paper, overlay) place a page that sets /UserUnit
// at the size it shows, not at its boxes' own numbers.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFNumber, PDFDict, PDFArray, PDFRawStream, decodePDFRawStream, PDFRef, PDFString } from 'pdf-lib';
import { combineToOne, booklet, poster, overlay, scaleTo } from '../src/core/pages-more';

/** One 306 x 396 page with /UserUnit 2 (shown 612 x 792 points) and a link over its left half. */
async function unitFile(n = 1) {
  const d = await PDFDocument.create();
  for (let i = 0; i < n; i++) {
    const p = d.addPage([306, 396]);
    p.node.set(PDFName.of('UserUnit'), PDFNumber.of(2));
    p.drawRectangle({ x: 0, y: 0, width: 153, height: 396 });
    const link = d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 153, 396], A: { S: 'URI', URI: PDFString.of("https://example.com") } } as never));
    p.node.set(PDFName.of('Annots'), d.context.obj([link]));
  }
  return d.save();
}

/** The scale each placed page is drawn at (the "a 0 0 d" of the cm before its Do). */
function drawScales(d: PDFDocument, page = 0): number[] {
  const c = d.getPage(page).node.lookup(PDFName.of('Contents'));
  const streams = c instanceof PDFArray ? c.asArray().map(r => d.context.lookup(r as PDFRef)) : [c];
  const text = streams.map(s => (s instanceof PDFRawStream ? Buffer.from(decodePDFRawStream(s).decode()).toString('latin1') : '')).join('\n');
  /* pdf-lib writes the move, turn and scale as separate cm's between q and Do: their scales multiply */
  return text.split(/\/\S+ Do/).slice(0, -1).map(part => {
    const block = part.slice(part.lastIndexOf('q'));
    return [...block.matchAll(/([-\d.e]+) ([-\d.e]+) [-\d.e]+ [-\d.e]+ [-\d.e]+ [-\d.e]+ cm/g)].reduce((s, m) => s * Math.hypot(+m[1], +m[2]), 1);
  });
}
const linkRect = (d: PDFDocument, page = 0) => {
  const list = d.getPage(page).node.lookup(PDFName.of("Annots"), PDFArray);
  const a = list.lookup(0, PDFDict);
  return a.lookup(PDFName.of('Rect'), PDFArray).asArray().map(n => (n as PDFNumber).asNumber());
};

describe('page layout tools and /UserUnit', () => {
  it('all on one page: the page keeps its shown size and its link covers its shown left half', async () => {
    const out = await PDFDocument.load(await combineToOne(await unitFile()));
    const { width, height } = out.getPage(0).getSize();
    expect([width, height]).toEqual([612, 792]);
    expect(drawScales(out)[0]).toBeCloseTo(2);
    const r = linkRect(out);
    expect(r[2] - r[0]).toBeCloseTo(306);
    expect(r[3] - r[1]).toBeCloseTo(792);
  });
  it('all on one page: a plain Letter page and a half-size page with /UserUnit 2 come out the same width', async () => {
    const d = await PDFDocument.load(await unitFile());
    d.insertPage(0, [612, 792]);
    const out = await PDFDocument.load(await combineToOne(await d.save(), 0));
    expect(out.getPage(0).getSize()).toEqual({ width: 612, height: 1584 });
    const s = drawScales(out);
    expect(s[0]).toBeCloseTo(1);
    expect(s[1]).toBeCloseTo(2);
  });
  it('booklet: a Letter page with /UserUnit 2 fills its half like a plain Letter page', async () => {
    const plain = await PDFDocument.create(); plain.addPage([612, 792]);
    const a = drawScales(await PDFDocument.load(await booklet(await plain.save(), 'letter')))[0];
    const b = drawScales(await PDFDocument.load(await booklet(await unitFile(), 'letter')))[0];
    expect(b).toBeCloseTo(a * 2);
  });
  it('poster: two sheets across take the shown width', async () => {
    const out = await PDFDocument.load(await poster(await unitFile(), 0, 'letter', 2, 18));
    const plain = await PDFDocument.create(); plain.addPage([612, 792]);
    const ref = await PDFDocument.load(await poster(await plain.save(), 0, 'letter', 2, 18));
    expect(out.getPageCount()).toBe(ref.getPageCount());
    expect(drawScales(out)[0]).toBeCloseTo(drawScales(ref)[0] * 2);
  });
  it('fit to paper: the shown Letter page fills Letter', async () => {
    const out = await PDFDocument.load(await scaleTo(await unitFile(), 'letter'));
    expect(drawScales(out)[0]).toBeCloseTo(2);
  });
  it('overlay: an overlay page with /UserUnit 2 is fitted by its shown size', async () => {
    const base = await PDFDocument.create(); base.addPage([1224, 1584]);
    const out = await PDFDocument.load(await overlay(await base.save(), await unitFile(), { behind: false, matchPages: false, opacity: 1 }));
    /* 612 x 792 shown, fitted to 1224 x 1584: twice its shown size, four times its boxes' numbers */
    expect(drawScales(out)[0]).toBeCloseTo(4);
  });
});
