import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Clip } from '../src/draw/features';

/* A small stand-in for the browser's database: counts the connections opened. */
function fakeIdb() {
  const rows = new Map<string, unknown>();
  const stats = { opened: 0 };
  const req = <T>(v: () => T) => { const q: { result?: T; onsuccess?: () => void; onerror?: () => void } = {}; queueMicrotask(() => { q.result = v(); q.onsuccess?.(); }); return q; };
  const store = {
    getAll: () => req(() => [...rows.values()]),
    put: (b: { id: string }) => req(() => { rows.set(b.id, b); return b.id; }),
    delete: (id: string) => req(() => { rows.delete(id); }),
    clear: () => req(() => { rows.clear(); }),
  };
  const open = () => {
    stats.opened++;
    const db = { transaction: () => { const work: { objectStore: () => typeof store; oncomplete?: () => void } = { objectStore: () => store }; setTimeout(() => work.oncomplete?.()); return work; }, close: () => undefined, onversionchange: null as null | (() => void), onclose: null as null | (() => void) };
    const r: { result?: typeof db; onsuccess?: () => void; onerror?: () => void; onupgradeneeded?: () => void } = {};
    queueMicrotask(() => { r.result = db; r.onsuccess?.(); });
    return r;
  };
  return { api: { open }, stats };
}

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

const clip: Clip = { kind: 'pdfbrick-drawing', page: { boxes: [], texts: [], notes: [], ink: [], tables: [], pics: [], frames: [], covers: [] } } as unknown as Clip;

describe('the brick library', () => {
  it('opens its database once, however many times it is used', async () => {
    const f = fakeIdb();
    vi.stubGlobal('indexedDB', f.api);
    const lib = await import('../src/draw/bricks');
    const b = await lib.saveBrick('Logo', clip);
    await lib.listBricks();
    await lib.listBricks();
    await lib.deleteBrick(b.id);
    await lib.clearBricks();
    expect(await lib.listBricks()).toEqual([]);
    expect(f.stats.opened).toBe(1);
  });
});
