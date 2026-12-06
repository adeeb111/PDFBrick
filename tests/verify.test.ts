/* Checked saving (src/core/verify.ts): a file about to be kept must open, keep its pages, and look as it did where
   nothing was done. */
import { describe, it, expect } from 'vitest';
import { checkCandidate } from '../src/core/verify';

/* a drawing engine that "opens" a file as its first byte's count of pages, each page drawn all one shade (its byte) */
const px = (v: number) => ({ data: new Uint8ClampedArray(16).fill(v), width: 2, height: 2 });
const fake = {
  async withDoc<T>(b: Uint8Array, fn: (e: never, d: { pages: unknown[] }) => Promise<T>): Promise<T> { if (!b.length) throw new Error('bad'); return fn(b as never, { pages: Array(b[0]).fill(0) }); },
  async pixels(e: never, _d: never, i: number) { return px((e as unknown as Uint8Array)[1 + i] ?? 255); },
};

describe('checked saving', () => {
  it('keeps a file that opens with its pages, unchanged where nothing was done', async () => {
    expect(await checkCandidate(fake as never, new Uint8Array([2, 9, 9]), new Uint8Array([2, 9, 50]), 2, [0])).toBeNull();
  });
  it('refuses a file that does not open, lost a page, or changed a page nothing was done to', async () => {
    expect(await checkCandidate(fake as never, new Uint8Array([2, 9, 9]), new Uint8Array([]), 2, [0])).toMatch(/did not open/);
    expect(await checkCandidate(fake as never, new Uint8Array([2, 9, 9]), new Uint8Array([1, 9]), 2, [0])).toMatch(/1 pages/);
    expect(await checkCandidate(fake as never, new Uint8Array([2, 9, 9]), new Uint8Array([2, 200, 9]), 2, [0])).toMatch(/page 1 changed/);
  });
});

describe('changes that should keep the look', () => {
  it('a change the check refuses is not kept; others are', async () => {
    const { DocumentController } = await import('../src/core/controller');
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.create(); doc.addPage(); doc.addPage();
    const c = new DocumentController(), id = await c.open('a.pdf', await doc.save());
    const seen: [number, number][][] = [];
    let refuse = true;
    c.useChangeCheck(async (_b, _a, _n, pairs) => { seen.push(pairs); return refuse ? 'page 1 came out looking different' : null; });
    const retitle = { kind: 'metadata', label: 'Properties', run: async (b: Uint8Array) => { const d = await PDFDocument.load(b); d.setTitle('New'); return d.save(); } };
    await expect(c.apply(id, retitle)).rejects.toThrow(/left as it was/);
    expect(c.get(id).revisions.length).toBe(1);
    expect(seen[0]).toEqual([[0, 0], [1, 1]]);
    refuse = false;
    await c.apply(id, retitle);
    expect(c.get(id).revisions.length).toBe(2);
    /* a change that removes the first page: the second is compared with where it is now */
    await c.apply(id, { kind: 'delete-pages', label: 'Removed page 1', pageMap: () => [-1, 0], run: async (b: Uint8Array) => { const d = await PDFDocument.load(b); d.removePage(0); return d.save(); } });
    expect(seen[seen.length - 1]).toEqual([[1, 0]]);
  });
});

describe('reordering pages that take their turn and size from a page group', () => {
  it('keeps each page as it looked', async () => {
    const { reorder } = await import('../src/core/ops');
    const { PDFDocument } = await import('pdf-lib');
    const bytes = new Uint8Array((await import('fs')).readFileSync('tests/fixtures/inspect/inherit.pdf'));
    const before = await PDFDocument.load(bytes), was = before.getPages().map(p => [p.getRotation().angle, Math.round(p.getWidth())]);
    const after = await PDFDocument.load(await reorder([3, 2, 1, 0]).run(bytes));
    expect(after.getPages().map(p => [p.getRotation().angle, Math.round(p.getWidth())])).toEqual([...was].reverse());
  });
});
