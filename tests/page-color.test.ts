import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFArray, PDFName } from 'pdf-lib';
import { withPageColor, hasPageColor } from '../src/core/page-color';

const contents = (d: PDFDocument, i = 0) => { const c = d.getPage(i).node.get(PDFName.of('Contents')); return c instanceof PDFArray ? c.size() : c ? 1 : 0; };

describe('page colour', () => {
  it('goes under the page, changes in place and comes off again', async () => {
    const d = await PDFDocument.create(); const p = d.addPage([200, 300]); p.drawText('hi'); d.addPage([300, 200]);
    let bytes = await d.save();
    bytes = await withPageColor(bytes, '#FBF6EC');
    let doc = await PDFDocument.load(bytes);
    expect(hasPageColor(doc)).toBe(true);
    expect(contents(doc)).toBe(2);
    const first = (doc.getPage(0).node.get(PDFName.of('Contents')) as PDFArray).get(0);
    expect(new TextDecoder().decode((doc.context.lookup(first) as unknown as { contents: Uint8Array }).contents)).toContain('0.984 0.965 0.925 rg 0 0 200 300 re f');
    bytes = await withPageColor(bytes, '#EEF3FA');
    doc = await PDFDocument.load(bytes);
    expect(contents(doc)).toBe(2);
    expect(contents(doc, 1)).toBe(1);
    bytes = await withPageColor(bytes, null);
    doc = await PDFDocument.load(bytes);
    expect(hasPageColor(doc)).toBe(false);
    expect(contents(doc)).toBe(1);
  });
});
