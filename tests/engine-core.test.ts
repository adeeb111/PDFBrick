// Fixes from the 0.7.0 engine and page-tool audit: inputs checked, turned pages, labels kept with their pages, the
// text-free copy keeping what it cannot read.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFNumber, PDFRawStream, decodePDFRawStream, degrees } from 'pdf-lib';
import { overlay, poster, booklet, attachmentName, divide } from '../src/core/pages-more';
import { reorder, rotate } from '../src/core/ops';
import { setPageColor, hasPageColor } from '../src/core/page-color';
import { stripText, scanPage } from '../src/core/content';

const make = async (n = 1, size: [number, number] = [200, 100]) => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage(size); return d.save(); };
const text = (d: PDFDocument, r: unknown) => new TextDecoder('latin1').decode(decodePDFRawStream(d.context.lookup(r as never) as PDFRawStream).decode());

describe('page tools check their input', () => {
  it('an overlay with no pages is refused, not an empty change', async () => {
    const empty = await PDFDocument.create();
    await expect(overlay(await make(), await empty.save({ addDefaultPage: false }), { behind: false, matchPages: false, opacity: 1 })).rejects.toThrow(/no pages/);
  });
  it('a bad opacity draws fully shown instead of failing', async () => {
    await expect(overlay(await make(), await make(), { behind: false, matchPages: false, opacity: NaN })).resolves.toBeInstanceOf(Uint8Array);
  });
  it('a poster of thousands of sheets is refused', async () => {
    await expect(poster(await make(1, [100, 14000]), 0, 'a4', 20)).rejects.toThrow(/at most 400/);
  });
  it('an unknown paper name is an error, not A4', async () => {
    await expect(booklet(await make(), 'a44')).rejects.toThrow(/not a paper size/);
  });
  it('attached file names lose their folders and control characters', () => {
    expect(attachmentName('../../evil\\boot.ini')).toBe('boot.ini');
    expect(attachmentName('a\u0000b.txt')).toBe('ab.txt');
    expect(attachmentName('..')).toBe('attachment');
    expect(attachmentName('')).toBe('attachment');
  });
  it('a bad page colour is refused before anything changes', async () => {
    const d = await PDFDocument.load(await make());
    expect(() => setPageColor(d, '#GGGGGG')).toThrow(/not a colour/);
    expect(hasPageColor(d)).toBe(false);
  });
  it('the rotate label counts a page once', () => {
    expect(rotate([1, 1], 90).label).toBe('Rotated page 2');
  });
});

describe('turned pages', () => {
  it('divide cuts a turned page into its shown halves', async () => {
    const d = await PDFDocument.create(); d.addPage([200, 100]).setRotation(degrees(90));
    /* shown 100 wide and 200 tall: left and right halves are 50 wide on screen, so 50 tall in the page's own space */
    const out = await PDFDocument.load(await divide(await d.save(), 2, 1));
    const boxes = out.getPages().map(p => { const b = p.getMediaBox(); return [b.x, b.y, b.width, b.height]; });
    expect(boxes).toEqual([[0, 0, 200, 50], [0, 50, 200, 50]]);
  });
  it('divide on an unturned page is unchanged', async () => {
    const out = await PDFDocument.load(await divide(await make(1, [200, 100]), 2, 1));
    expect(out.getPages().map(p => p.getMediaBox().x)).toEqual([0, 100]);
  });
});

describe('page labels follow their pages', () => {
  it('reverse keeps each page its own label', async () => {
    const d = await PDFDocument.create();
    for (let i = 0; i < 4; i++) d.addPage([100, 100]);
    /* i, ii, then 1, 2 */
    d.catalog.set(PDFName.of('PageLabels'), d.context.obj({ Nums: [0, { S: PDFName.of('r') }, 2, { S: PDFName.of('D') }] }));
    const out = await PDFDocument.load(await reorder([3, 2, 1, 0]).run(await d.save()));
    const nums = (out.catalog.lookup(PDFName.of('PageLabels'), PDFDict)).lookup(PDFName.of('Nums'), PDFArray);
    const list: [number, string, number][] = [];
    for (let k = 0; k < nums.size(); k += 2) {
      const dict = nums.lookup(k + 1, PDFDict), st = dict.lookup(PDFName.of('St'));
      list.push([(nums.lookup(k) as PDFNumber).asNumber(), String(dict.get(PDFName.of('S'))), st instanceof PDFNumber ? st.asNumber() : 1]);
    }
    /* the new order is 2, 1, ii, i */
    expect(list).toEqual([[0, '/D', 2], [1, '/D', 1], [2, '/r', 2], [3, '/r', 1]]);
  });
});

describe('the text-free copy', () => {
  it('takes the words out and leaves no copy of them in the file', async () => {
    const d = await PDFDocument.create(); d.addPage([200, 200]).drawText('Secret words', { x: 10, y: 100 });
    const out = await stripText(await d.save());
    expect(new TextDecoder('latin1').decode(out)).not.toMatch(/Secret/);
    const back = await PDFDocument.load(out);
    for (const [, o] of back.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream) { try { expect(new TextDecoder('latin1').decode(decodePDFRawStream(o).decode())).not.toMatch(/BT/); } catch { /* fonts and other streams */ } }
  });
  it('leaves a stream it cannot decode as it was', async () => {
    const d = await PDFDocument.create(), p = d.addPage([200, 200]);
    const odd = d.context.register(d.context.stream('not decodable', { Filter: 'JBIG2Decode' }));
    p.node.set(PDFName.of('Contents'), odd);
    const back = await PDFDocument.load(await stripText(await d.save()));
    expect(String(back.getPage(0).node.get(PDFName.of('Contents')))).toBe(String(odd));
  });
  it('keeps the page colour as the catalog lists it', async () => {
    const d = await PDFDocument.create(); d.addPage([200, 200]).drawText('Hello', { x: 10, y: 100 });
    setPageColor(d, '#FBF6EC');
    const back = await PDFDocument.load(await stripText(await d.save()));
    const listed = back.catalog.lookup(PDFName.of('PDFBrickPageColor'), PDFArray).get(1);
    const contents = back.getPage(0).node.lookup(PDFName.of('Contents'), PDFArray);
    expect(String(contents.get(0))).toBe(String(listed));
    expect(text(back, contents.get(0))).toMatch(/rg/);
    setPageColor(back, null);
    expect(back.getPage(0).node.lookup(PDFName.of('Contents'), PDFArray).size()).toBe(1);
  });
});

describe('content scan', () => {
  it('a Do with no name does not count the last picture again', async () => {
    const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
    const d = await PDFDocument.create(), p = d.addPage([100, 100]), img = await d.embedPng(PNG);
    p.node.setXObject(PDFName.of('Im1'), img.ref);
    p.node.set(PDFName.of('Contents'), d.context.register(d.context.stream('q 10 0 0 10 0 0 cm /Im1 Do Q q 10 0 0 10 20 20 cm Do Q')));
    const back = await PDFDocument.load(await d.save());
    expect(scanPage(back, back.getPage(0)).images).toHaveLength(1);
  });
});
