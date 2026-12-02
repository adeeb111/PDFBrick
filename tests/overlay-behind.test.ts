import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { overlay } from '../src/core/pages-more';

const streams = async (bytes: Uint8Array) => {
  const d = await PDFDocument.load(bytes); const c = d.context.lookup(d.getPage(0).node.get(PDFName.of('Contents')));
  const refs = c instanceof PDFArray ? c.asArray() : [c];
  return refs.map(r => { const s = d.context.lookup(r as never) as PDFRawStream; return new TextDecoder().decode(decodePDFRawStream(s).decode()); });
};

describe('overlay behind', () => {
  it('puts the overlay first on a page with one content stream', async () => {
    const a = await PDFDocument.create(); a.addPage([200, 200]).drawRectangle({ x: 0, y: 0, width: 50, height: 50 });
    const b = await PDFDocument.create(); b.addPage([200, 200]).drawCircle({ x: 100, y: 100, size: 20 });
    // store Contents as one bare reference, the way most producers write it
    const pg = a.getPage(0).node, c = pg.get(PDFName.of('Contents'));
    if (c instanceof PDFArray) pg.set(PDFName.of('Contents'), c.get(0));
    const src = await a.save(), orig = (await streams(src))[0];
    const out = await overlay(src, await b.save(), { behind: true, matchPages: false, opacity: 1 });
    const s = await streams(out);
    const first = s.findIndex(t => /\/\S+ Do/.test(t)), rect = s.indexOf(orig);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(rect);
  });
  const twoStreams = async () => {
    const a = await PDFDocument.create(), pg = a.addPage([200, 200]);
    const one = a.context.register(a.context.flateStream('0 0 50 50 re f'));
    const two = a.context.register(a.context.flateStream('100 100 50 50 re f'));
    return { a, pg, one, two };
  };
  const circle = async () => { const b = await PDFDocument.create(); b.addPage([200, 200]).drawCircle({ x: 100, y: 100, size: 20 }); return b.save(); };
  const check = async (src: Uint8Array) => {
    const s = await streams(await overlay(src, await circle(), { behind: true, matchPages: false, opacity: 1 }));
    const first = s.findIndex(t => /\/\S+ Do/.test(t));
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(s.findIndex(t => t.includes('0 0 50 50 re')));
    expect(first).toBeLessThan(s.findIndex(t => t.includes('100 100 50 50 re')));
  };
  it('puts the overlay first on a page whose content is a list of streams', async () => {
    const { a, pg, one, two } = await twoStreams();
    pg.node.set(PDFName.of('Contents'), a.context.obj([one, two]));
    await check(await a.save());
  });
  it('puts the overlay first when the list of streams is itself stored as a separate object', async () => {
    const { a, pg, one, two } = await twoStreams();
    pg.node.set(PDFName.of('Contents'), a.context.register(a.context.obj([one, two])));
    await check(await a.save());
  });
});
