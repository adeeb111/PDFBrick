// MindBot's facts of the indexed files are made in a worker: the page never makes them, and a file the worker cannot
// finish is left without facts while the others get theirs.
import { expect, it, vi } from 'vitest';

let make: ((e: never) => Promise<unknown>) | undefined;
vi.mock('../src/search/folders', () => ({ summarizeWith: (_k: string, m: never) => { make = m; } }));

it('a file that never ends is left, and the next ones are made in a new worker', async () => {
  let made = 0;
  class Fake {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: (() => void) | null = null;
    dead = false;
    constructor() { made++; }
    postMessage(m: { id: number; doc: { name: string } }) { if (m.doc.name !== 'stuck.log') setTimeout(() => { if (!this.dead) this.onmessage?.({ data: { id: m.id, x: { from: m.doc.name } } }); }, 1); }
    terminate() { this.dead = true; }
  }
  vi.stubGlobal('Worker', Fake);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { saveFacts, FACTS_V } = await import('../src/mindbot/facts');
  await saveFacts();
  const e = (name: string) => ({ path: `C:\\D\\${name}`, name, folder: 'C:\\D', modified: 1, size: 1, units: [{ where: 'Page 1', page: 1, text: 'x' }] }) as never;
  const got = Promise.allSettled(['a.txt', 'stuck.log', 'b.txt'].map(n => make!(e(n))));
  await vi.advanceTimersByTimeAsync(25_000);
  const r = await got;
  expect(r.map(x => x.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
  expect((r[2] as PromiseFulfilledResult<unknown>).value).toEqual({ v: FACTS_V, x: { from: 'b.txt' } });
  expect(made).toBe(2);
  vi.useRealTimers(); vi.unstubAllGlobals();
});
