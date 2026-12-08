// Round 2 of the 1.1 hunt, the app itself: page ranges, carried page labels, duplicate files, cancelled readers.
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';

const bill = (name: string, total: string) => ({ path: `C:/b/${name}`, name, size: 5000, modified: 1, units: [{ page: 1, text: `${'The same opening page of every bill. '.repeat(20)} Total ${total}` }] });
vi.mock('../src/search/folders', () => ({ indexed: async () => [bill('a.pdf', '10.00'), bill('b.pdf', '99.00'), bill('a copy.pdf', '10.00')], onIndexChange: () => () => {} }));

describe('the app, round 2', () => {
  it('a range typed backwards keeps its order where order counts', async () => {
    const { parsePages } = await import('../src/app/form');
    expect(parsePages('3-1, 5', 6, true)).toEqual([2, 1, 0, 4]);
    expect(parsePages('3-1, 5', 6)).toEqual([0, 1, 2, 4]);
  });
  it('pages before the first label range have plain numbers', async () => {
    const { readLabels } = await import('../src/core/carry');
    const d = await PDFDocument.create(); for (let i = 0; i < 4; i++) d.addPage();
    d.catalog.set(PDFName.of('PageLabels'), d.context.obj({ Nums: [2, { S: 'r', P: PDFName.of('B') }] as never }));
    expect(readLabels(d)!.map(l => `${l.style}${l.prefix}${l.n}`)).toEqual(['D1', 'D2', 'rB1', 'rB2']);
  });
  it('two bills from one template are not duplicates; a copy is', async () => {
    const { sortedFiles } = await import('../src/library/files');
    const by = Object.fromEntries((await sortedFiles()).map(f => [f.e.name, f.dup]));
    expect(by['a.pdf']).toBeTruthy(); expect(by['a copy.pdf']).toBe(by['a.pdf']); expect(by['b.pdf']).toBeUndefined();
  });
  it('labels to skip: as many as the sheet has', async () => {
    const { perLabelSheet } = await import('../src/app/print-layout');
    expect(perLabelSheet('avery-5160')).toBe(30);
  });
});
