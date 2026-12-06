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
