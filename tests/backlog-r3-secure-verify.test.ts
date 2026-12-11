// Backlog round 3 (secure group): checked saving does not let a page lose its words because they can no longer be
// read at all (H2-10).
import { describe, it, expect } from 'vitest';
import { checkCandidate, checkPairs } from '../src/core/verify';

/* an engine whose files are [pages, words-readable]: every page is drawn the same, and its words read "Hello" when the
   file says they can be read; otherwise reading them fails */
const px = () => ({ data: new Uint8ClampedArray(16).fill(9), width: 2, height: 2 });
const fake = {
  async withDoc<T>(b: Uint8Array, fn: (e: never, d: { pages: unknown[] }) => Promise<T>): Promise<T> {
    const e = { extractText: () => ({ toPromise: async () => { if (!b[1]) throw new Error('no words'); return 'Hello'; } }) };
    return fn(e as never, { pages: Array(b[0]).fill(0) });
  },
  async pixels() { return px(); },
};

describe('checked saving and words that can no longer be read (H2-10)', () => {
  it('a page whose words could be read and now cannot is refused', async () => {
    expect(await checkCandidate(fake as never, new Uint8Array([1, 1]), new Uint8Array([1, 0]), 1, [0])).toMatch(/page 1 changed/);
    expect(await checkPairs(fake as never, new Uint8Array([1, 1]), new Uint8Array([1, 0]), 1, [[0, 0]])).toMatch(/words of page 1/);
  });
  it('a page whose words could never be read is still not compared', async () => {
    expect(await checkCandidate(fake as never, new Uint8Array([1, 0]), new Uint8Array([1, 0]), 1, [0])).toBeNull();
    expect(await checkCandidate(fake as never, new Uint8Array([1, 1]), new Uint8Array([1, 1]), 1, [0])).toBeNull();
  });
});
