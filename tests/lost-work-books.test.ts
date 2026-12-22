// @vitest-environment happy-dom
// Publish and Story: choices made while pages are laid out stay, and a store that cannot be written to is said.
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({ toasts: [] as string[], store: new Map<string, string>(), works: true, laid: null as null | (() => void) }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<object>()), toast: (m: string) => { H.toasts.push(m); } }));
vi.mock('../src/publish/book', async orig => ({ ...(await orig<object>()), books: async () => [...H.store.values()].map(s => JSON.parse(s)), saveBook: async (b: { id: string }) => { if (H.works) H.store.set(b.id, JSON.stringify(b)); return H.works; }, removeBook: async (id: string) => { H.store.delete(id); } }));
vi.mock('../src/publish/build', async orig => ({ ...(await orig<object>()), buildPdf: async () => { await new Promise<void>(r => { H.laid = r; }); return { bytes: new Uint8Array(), pages: 1, index: { turbine: [3] } }; } }));
vi.mock('../src/app/state', async orig => ({ ...(await orig<object>()), renderer: { sync: async () => undefined, page: async () => 'data:,', close: async () => undefined } }));
import { newBook, type Book } from '../src/publish/book';
import { mountPublish } from '../src/workspaces/publish';

const only = () => JSON.parse([...H.store.values()][0]) as Book, tick = () => new Promise(r => setTimeout(r, 10));
let root: HTMLElement;
beforeEach(async () => {
  H.toasts.length = 0; H.store.clear(); H.works = true; H.laid = null;
  const b = newBook('Turbines'); b.chapters = [{ id: 'c1', title: 'One', html: '<h1>One</h1><p>turbine</p>', sources: [], updated: 1 }]; b.terms = ['turbine']; b.back = { ...b.back, index: true }; b.outputs = ['print'];
  H.store.set(b.id, JSON.stringify(b));
  document.body.innerHTML = ''; root = document.createElement('div'); document.body.append(root); mountPublish(root);
  await vi.waitFor(() => expect(H.laid).toBeTruthy(), 5000);
});
const pick = (o: string) => { root.querySelector<HTMLElement>(`[data-out="${o}"]`)!.click(); return tick(); };

describe('Publish', () => {
  it('keeps what is picked while its pages are laid out', async () => {
    await pick('epub'); H.laid!(); await vi.waitFor(() => expect(only().index).toEqual({ turbine: [3] }));
    expect(only().outputs).toEqual(['print', 'epub']);
  });
  it('says once that a book cannot be kept, and keeps showing it as it is', async () => {
    H.works = false; await pick('epub'); await pick('word');
    expect(H.toasts.filter(m => m.includes('could not be saved'))).toHaveLength(1);
    H.works = true; await pick('web');
    expect(only().outputs).toEqual(['print', 'epub', 'web', 'word']);
  });
});

describe('Story', () => {
  it('says that it cannot be kept', async () => {
    const { keepStory, newStory } = await import('../src/story/model');
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('blocked'); } });
    await keepStory(newStory()); await keepStory(newStory());
    vi.unstubAllGlobals();
    expect(H.toasts.filter(m => m.includes('could not be saved'))).toHaveLength(1);
  });
});
