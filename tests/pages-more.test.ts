import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { PDFDocument, StandardFonts, PDFName } from 'pdf-lib';
import { bookletOrder, booklet, scaleTo, overlay, flattenForms, removeAnnotations, addPicture, splitBySize, splitAt, addBlank, collate, divide, combineToOne, poster, attach, pageLabels, pageSizes } from '../src/core/pages-more';
import { toMarkdown } from '../src/rebuild/markdown';
import { accessibility } from '../src/inspect/a11y';

async function doc(n: number, size: [number, number] = [612, 792]) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < n; i++) d.addPage(size).drawText(`Page ${i + 1} `.repeat(40), { x: 30, y: 400, size: 10, font: f, maxWidth: 500 });
  return d.save();
}
const pages = async (b: Uint8Array) => (await PDFDocument.load(b)).getPages();

describe('More page tools', () => {
  it('booklet: folding order, padded to four', async () => {
    expect(bookletOrder(4)).toEqual([[3, 0], [1, 2]]);
    expect(bookletOrder(6)).toEqual([[null, 0], [1, null], [5, 2], [3, 4]]);
    const p = await pages(await booklet(await doc(5)));
    expect(p.length).toBe(4);
    expect(p[0].getWidth()).toBeGreaterThan(p[0].getHeight()); /* landscape sheet */
  });
  it('fits every page to A4, turning landscape pages', async () => {
    const d = await PDFDocument.load(await doc(1)); d.addPage([842, 400]);
    const p = await pages(await scaleTo(await d.save(), 'a4'));
    expect(p.map(x => [Math.round(x.getWidth()), Math.round(x.getHeight())])).toEqual([[595, 842], [842, 595]]);
  });
  it('overlays behind: the overlay is drawn first', async () => {
    const out = await overlay(await doc(2), await doc(1), { behind: true, matchPages: false, opacity: 1 });
    const p = (await pages(out))[0], c = p.node.lookup(PDFName.of('Contents'));
    expect(c?.toString()).toContain('R');
    expect((await pages(out)).length).toBe(2);
  });
  it('flattens form fields and removes comments but not fields or links', async () => {
    const d = await PDFDocument.create(), pg = d.addPage();
    d.getForm().createTextField('name').addToPage(pg, { x: 50, y: 700 });
    d.getForm().getTextField('name').setText('Adeeb');
    pg.node.set(PDFName.of('Annots'), d.context.obj([...(pg.node.lookup(PDFName.of('Annots')) as never as { asArray(): [] }).asArray(),
      d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 10, 10], Contents: 'a note' })),
      d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10] }))]));
    const b = await d.save();
    const r = await removeAnnotations(b, true);
    expect(r.removed).toBe(1);
    expect((await removeAnnotations(b, false)).removed).toBe(2);
    const f = await flattenForms(b);
    expect(f.fields).toBe(1);
    expect((await PDFDocument.load(f.bytes)).getForm().getFields().length).toBe(0);
  });
  it('adds a picture to the chosen pages', async () => {
    const png = new Uint8Array(fs.readFileSync('public/icon-192.png'));
    const out = await addPicture(await doc(3), png, 'png', { pages: [0, 2], spot: 'top-right', widthShare: 0.2, opacity: 1, margin: 20 });
    expect((await pages(out)).length).toBe(3);
  });
  it('splits under a size and at separator pages', async () => {
    const big = await doc(12);
    const parts = await splitBySize(big, Math.ceil(big.length / 3));
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(Math.ceil(big.length / 3));
    expect((await Promise.all(parts.map(pages))).reduce((n, p) => n + p.length, 0)).toBe(12);
    const at = await splitAt(big, new Set([3, 7]));
    expect((await Promise.all(at.map(pages))).map(p => p.length)).toEqual([3, 3, 4]);
  });
});

describe('Second wave of page tools', () => {
  const sizes = async (b: Uint8Array) => (await pages(b)).map(p => [Math.round(p.getWidth()), Math.round(p.getHeight())]);
  it('adds blank pages and mixes fronts with reversed backs', async () => {
    expect((await pages(await addBlank(await doc(3), 'each'))).length).toBe(6);
    expect((await pages(await addBlank(await doc(3), 'start'))).length).toBe(4);
    const f = await doc(3), b = await doc(3, [600, 800]);
    const mixed = await sizes(await collate(f, b, true));
    expect(mixed.map(x => x[0])).toEqual([612, 600, 612, 600, 612, 600]);
  });
  it('divides spreads, stacks pages and tiles a poster', async () => {
    expect(await sizes(await divide(await doc(2, [842, 595]), 2, 1))).toEqual([[421, 595], [421, 595], [421, 595], [421, 595]]);
    expect(await sizes(await combineToOne(await doc(3)))).toEqual([[612, 792 * 3 + 24]]);
    /* 30 pages are shrunk to fit the 508 cm a page can be; 200 would be too small to read */
    let k = 1;
    expect((await sizes(await combineToOne(await doc(30), 12, s => { k = s; })))[0][1]).toBeLessThanOrEqual(14400);
    expect(k).toBeLessThan(1);
    await expect(combineToOne(await doc(200))).rejects.toThrow(/at most 508 cm/);
    const p = await sizes(await poster(await doc(1), 0, 'a4', 2));
    expect(p.length).toBe(4); /* 2 across, 2 down for a Letter page on A4 */
  });
  it('attaches files, sets page labels and reports page sizes', async () => {
    const a = await attach(await doc(1), [{ name: 'costs.csv', bytes: new TextEncoder().encode('a,b'), type: 'text/csv' }]);
    const { PDFDict, PDFString, PDFHexString } = await import('pdf-lib');
    const names = (await PDFDocument.load(a)).context.enumerateIndirectObjects().map(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type'))?.toString() === '/Filespec' ? (o.lookup(PDFName.of('UF')) as typeof PDFString.prototype | typeof PDFHexString.prototype).decodeText() : '').filter(Boolean);
    expect(names).toEqual(['costs.csv']);
    const l = await PDFDocument.load(await pageLabels(await doc(5), [{ from: 0, style: 'r', prefix: '', first: 1 }, { from: 2, style: 'D', prefix: 'A-', first: 1 }]));
    expect(l.catalog.lookup(PDFName.of('PageLabels'))?.toString()).toMatch(/\/Nums \[ 0 <<\s*\/S \/r\s*>> 2/);
    const s = await pageSizes(await doc(1, [595.28, 841.89]));
    expect(s[0]).toMatchObject({ paper: 'A4', mm: '210 × 297 mm', orientation: 'Portrait' });
  });
});

describe('PDF to Markdown', () => {
  it('headings, paragraphs, lists and tables', () => {
    const sp = (text: string, bold = false) => ({ text, size: 11, bold, italic: false, color: '#000', font: 'x' });
    const para = (spans: ReturnType<typeof sp>[], heading = 0, list = false) => ({ kind: 'para' as const, x: 0, y: 0, w: 0, h: 0, spans, size: 11, align: 'left' as const, heading, list });
    const md = toMarkdown({ bodySize: 11, pages: [{ w: 1, h: 1, blocks: [
      para([sp('Site survey')], 1), para([sp('Tower 4 needs a '), sp('new radio', true), sp('.')]), para([sp('• Check power')], 0, true),
      { kind: 'table', x: 0, y: 0, w: 0, h: 0, cols: [], size: 11, rows: [['Item', 'Cost'], ['Radio', '1,200']] },
    ] }] });
    expect(md).toBe('# Site survey\n\nTower 4 needs a **new radio**.\n\n- Check power\n\n| Item | Cost |\n| --- | --- |\n| Radio | 1,200 |\n');
  });
});

describe('Accessibility check', () => {
  it('names what is missing in an untagged file and what passes', async () => {
    const items = await accessibility(await doc(2), [500, 0]);
    const by = Object.fromEntries(items.map(i => [i.check, i.level]));
    expect(by).toMatchObject({ 'Tagged structure': 'fail', Language: 'fail', Title: 'fail', 'Real text': 'manual', 'Reading order and meaning': 'manual' });
    expect(items.find(i => i.check === 'Real text')?.found).toMatch(/Page 2/);
    const d = await PDFDocument.load(await doc(1)); d.setTitle('Survey'); d.setLanguage('en-CA');
    d.catalog.set(PDFName.of('ViewerPreferences'), d.context.obj({ DisplayDocTitle: true }));
    const ok = Object.fromEntries((await accessibility(await d.save(), [500])).map(i => [i.check, i.level]));
    expect(ok).toMatchObject({ Language: 'ok', Title: 'ok', 'Real text': 'ok' });
  });
});
