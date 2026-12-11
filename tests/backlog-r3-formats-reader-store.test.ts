// The reading library's database is opened again after a failed open, not left dead for the session (H9-11).
import { describe, it, expect, vi } from 'vitest';

describe('reader store (H9-11)', () => {
  it('a failed open is tried again on the next call', async () => {
    let opens = 0;
    vi.stubGlobal('indexedDB', { open: () => { opens++; const r: { onerror?: () => void } = {}; queueMicrotask(() => r.onerror?.()); return r; } });
    const { all } = await import('../src/reader/store');
    await all('books');
    await all('books');
    expect(opens).toBe(2);
    vi.unstubAllGlobals();
  });
});
