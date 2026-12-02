import { describe, it, expect, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';

const drawn: string[] = [];
vi.mock('../src/tools/_text', () => ({
  Stamper: class {
    static size() { return { w: 600, h: 800 }; }
    async draw(_p: unknown, items: { s: string }[]) { drawn.push(...items.map(x => x.s)); }
    async finish() {}
  },
}));
const { applyPageNumbers } = await import('../src/tools/edit/page-numbers');

async function numbers(pages: number[] | null, start: number) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < 10; i++) doc.addPage();
  drawn.length = 0;
  await applyPageNumbers(await doc.save(), { start, size: 10, color: '#000000', pos: 'bc', margin: 28 }, pages, '{n} of {total}');
  return [...drawn];
}

describe('page numbers: {total}', () => {
  it('is the page count when every page is numbered', async () => {
    expect((await numbers(null, 1)).slice(-1)).toEqual(['10 of 10']);
  });
  it('counts to the end of the document when only some pages are numbered', async () => {
    expect(await numbers([1, 2, 3, 4], 2)).toEqual(['2 of 10', '3 of 10', '4 of 10', '5 of 10']);
  });
  it('leaves out a cover that is not numbered', async () => {
    expect((await numbers([1, 2, 3, 4, 5, 6, 7, 8, 9], 1)).slice(0, 2)).toEqual(['1 of 9', '2 of 9']);
  });
});
