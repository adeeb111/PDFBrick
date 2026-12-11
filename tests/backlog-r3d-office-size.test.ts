// @vitest-environment happy-dom
// T39-4: Size's signed-file warning finds a signature added in an earlier save, with more than 8 MB saved after it.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ state: { prefs: {} }, controller: { list: () => [] }, renderer: {}, refresh: () => {}, unsavedElsewhere: new Set() }));
const { looksSigned } = await import('../src/workspaces/size');

const file = (n: number, at: number[]) => {
  const b = new Uint8Array(n).fill(0x20), mark = new TextEncoder().encode('/ByteRange [0 10 20 30]');
  for (const a of at) b.set(mark, a);
  return b;
};

describe('a signed file', () => {
  it('is found with 12 MB saved after the signature', () => {
    expect(looksSigned(file(12 << 20, [100]))).toBe(true);
    expect(looksSigned(file(12 << 20, []))).toBe(false);
  });
  it('over 64 MB, is found in the first or last 8 MB only', () => {
    const n = 66 << 20;
    expect(looksSigned(file(n, [100]))).toBe(true);
    expect(looksSigned(file(n, [n - 200]))).toBe(true);
    expect(looksSigned(file(n, [30 << 20]))).toBe(false);
  });
});
