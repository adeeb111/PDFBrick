// @vitest-environment happy-dom
// Reading: minutes on quick page turns, Continue reading, Research Board layout, notes and long passages (backlog
// round 3).
import { describe, it, expect, vi } from 'vitest';
import type { Book, Clip } from '../src/reader/store';

const S = vi.hoisted(() => ({ books: new Map<string, unknown>(), clips: [] as unknown[], toasts: [] as string[], placed: [] as { page: unknown }[] }));
vi.mock('../src/reader/store', () => ({
  all: async (store: string) => (store === 'books' ? [...S.books.values()] : S.clips),
  put: async (store: string, x: { fid?: string }) => { if (store === 'books') S.books.set(x.fid!, x); else S.clips.push(x); return true; },
  change: async (_: string, key: string, f: (c: unknown) => unknown) => { const x = f(S.books.get(key)); S.books.set(key, x); return x; },
  remove: async () => true, clear: async () => true,
  keysFor: async () => ['fx:abc'], findBook: async () => null, placeFrom: () => null, fitPages: (b: unknown) => b,
}));
vi.mock('../src/app/state', () => ({
  controller: { list: () => [{ id: 'd', name: 'Book.pdf', revisions: [{ bytes: new Uint8Array(4), pageCount: 100 }] }], current: () => null },
  renderer: { get: () => null },
}));
vi.mock('../src/app/actions', () => ({ pathOf: () => undefined }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<object>()), toast: (s: string) => { S.toasts.push(s); } }));
vi.mock('../src/workspaces/draw', () => ({ newBlankDrawing: async () => {}, placeClip: async (c: { page: unknown }) => { S.placed.push(c); } }));

describe('reading minutes (H9-8)', () => {
  it('page turns closer than the save delay still count their time', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(0);
    const L = await import('../src/reader/library');
    await L.session('d');
    for (let i = 1; i <= 20; i++) { vi.setSystemTime(i * 30_000); L.remember('d', i); await vi.advanceTimersByTimeAsync(100); }
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    expect((S.books.get('fx:abc') as Book).minutes).toBeCloseTo(10, 5);
  });
});

describe('Continue reading (T9-4)', () => {
  it('a book opened and left at its first page is not listed', async () => {
    S.books.clear();
    const b = (fid: string, furthest: number, minutes: number) => ({ fid, keys: [fid], name: `${fid}.pdf`, pages: 10, page: furthest, furthest, opened: 0, updated: 0, minutes, collections: [] });
    S.books.set('a', b('a', 0, 0)); S.books.set('b', b('b', 3, 2));
    const { continueRow } = await import('../src/reader/shelf');
    const host = document.createElement('div');
    await continueRow(host);
    expect([...host.querySelectorAll<HTMLElement>('[data-fid]')].map(x => x.dataset.fid)).toEqual(['b']);
  });
});

describe('Research Board', () => {
  const clip = (id: string, name: string, note?: string): Clip => ({ id, text: 'A passage of text.', source: { name, page: 0 }, created: 0, ...(note ? { note } : {}) } as Clip);
  it('the board is laid out round the middle of the page it is put on (T128-2)', async () => {
    const { toBoard } = await import('../src/reader/board');
    await toBoard([clip('1', 'One.pdf'), clip('2', 'Two.pdf'), clip('3', 'Three.pdf')]);
    const page = S.placed.at(-1)!.page as { boxes: { x: number; y: number; w: number; h: number }[] };
    /* placeClip adds half the new A4-across drawing (842 x 595) to every item */
    for (const b of page.boxes) {
      expect(b.x - b.w / 2 + 421).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w / 2 + 421).toBeLessThanOrEqual(842);
      expect(b.y + b.h / 2 + 297.5).toBeLessThanOrEqual(595);
    }
  });
  it('a long note is broken into lines and the card grows for it (T1-7)', async () => {
    const { toBoard } = await import('../src/reader/board');
    await toBoard([clip('1', 'One.pdf', 'word '.repeat(40).trim())]);
    const box = (S.placed.at(-1)!.page as { boxes: { text: string; h: number }[] }).boxes[0];
    const lines = box.text.split('\n');
    expect(Math.max(...lines.map(l => l.length))).toBeLessThanOrEqual(43);
    expect(box.h).toBeGreaterThanOrEqual(24 + (lines.length - 1) * 13 + 14);
  });
  it('collecting a passage over 2,000 characters says it was cut (T9-5)', async () => {
    const { collect } = await import('../src/reader/board');
    await collect('x '.repeat(1500), { name: 'One.pdf', page: 0 } as Clip['source']);
    expect(S.toasts.at(-1)).toMatch(/first 2,000 characters/);
  });
});
