// Backlog round 3 (secure group): the crash-copy listing compares keys, not counts (T94-1).
import { describe, it, expect, afterEach } from 'vitest';
import { recovery } from '../src/core/recovery';

/** A small IndexedDB in memory: just what recovery.ts asks of it. */
function fakeIdb(stores: Record<string, Map<string, unknown>>) {
  const req = <T>(fn: () => T) => { const r: { result?: T; onsuccess?: () => void } = {}; queueMicrotask(() => { r.result = fn(); r.onsuccess?.(); }); return r; };
  const db = {
    objectStoreNames: { contains: (n: string) => n in stores },
    createObjectStore: (n: string) => { stores[n] = new Map(); },
    close: () => undefined,
    transaction: () => {
      const t: Record<string, unknown> = {
        objectStore: (n: string) => ({
          getAll: () => req(() => [...stores[n].values()]),
          getAllKeys: () => req(() => [...stores[n].keys()]),
          get: (k: string) => req(() => stores[n].get(k)),
          getKey: (k: string) => req(() => (stores[n].has(k) ? k : undefined)),
          put: (v: { key: string }) => req(() => { stores[n].set(v.key, v); return v.key; }),
          delete: (k: string) => req(() => stores[n].delete(k)),
        }),
      };
      setTimeout(() => (t.oncomplete as () => void)?.(), 5);
      return t;
    },
  };
  return { open: () => { const r: Record<string, unknown> = { result: db }; queueMicrotask(() => (r.onsuccess as () => void)?.()); return r; } };
}

const g = globalThis as { indexedDB?: unknown };
const was = g.indexedDB;
afterEach(() => { g.indexedDB = was; });

describe('crash copies are listed by their keys (T94-1)', () => {
  it('a listing whose copy is gone, beside a copy with no listing, shows the real copy, not the gone one', async () => {
    const docs = new Map<string, unknown>([['b', { key: 'b', name: 'real.pdf', at: 2, bytes: new Uint8Array(3) }]]);
    const meta = new Map<string, unknown>([['a', { key: 'a', name: 'gone.pdf', at: 1, size: 9 }]]);
    g.indexedDB = fakeIdb({ docs, meta });
    const list = await recovery.list();
    expect(list.map(m => m.name)).toEqual(['real.pdf']);
  });
});
