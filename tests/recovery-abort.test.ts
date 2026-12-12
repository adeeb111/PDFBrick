// Crash copies on a full disk: IndexedDB aborts the write (QuotaExceededError) with an abort event and no error
// event. The copy then never finished: recovery.put waited forever (no "could not be kept" was ever said) and the
// database connection stayed open. Now an aborted write is a failed one, and the connection is closed.
import { describe, it, expect, beforeEach } from 'vitest';
import { recovery } from '../src/core/recovery';

let opened = 0, closed = 0;
beforeEach(() => {
  opened = closed = 0;
  const later = (f: () => void) => setTimeout(f, 0);
  (globalThis as { indexedDB?: unknown }).indexedDB = {
    open() {
      const r: Record<string, any> = {};
      later(() => {
        opened++;
        r.result = {
          objectStoreNames: { contains: () => true },
          close() { closed++; },
          transaction() {
            const tx: Record<string, any> = { error: null };
            tx.objectStore = () => ({ put: () => ({}), delete: () => ({}), getAll: () => ({ result: [] }), getAllKeys: () => ({ result: [] }), get: () => ({}) });
            /* the disk is full: the transaction aborts when it commits */
            later(() => { tx.error = Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' }); tx.onabort?.({}); });
            return tx;
          },
        };
        r.onsuccess?.({});
      });
      return r;
    },
  };
});

const within = <T>(p: Promise<T>, ms = 2000) => Promise.race([p, new Promise<'hung'>(r => setTimeout(() => r('hung'), ms))]);

describe('crash copies when the disk is full', () => {
  it('put says the copy could not be kept, and closes the connection', async () => {
    const got = await within(recovery.put({ key: 'k', name: 'a.pdf', at: 1, bytes: new Uint8Array(10) }));
    expect(got).toBe(false);
    expect(closed).toBe(opened);
  });
  it('remove and clear finish too', async () => {
    expect(await within(recovery.remove('k'))).toBeUndefined();
    expect(await within(recovery.clear())).toBeUndefined();
    expect(closed).toBe(opened);
  });
});
