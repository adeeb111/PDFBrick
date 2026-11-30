import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { overlay } from '../src/core/pages-more';

const streams = async (bytes: Uint8Array) => {
  const d = await PDFDocument.load(bytes); const c = d.getPage(0).node.get(PDFName.of('Contents'));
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
});
