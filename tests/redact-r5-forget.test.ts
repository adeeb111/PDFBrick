// @vitest-environment happy-dom
// Round 5 (R5A-08): after a redaction, the app's own stores let go of what was removed: the file's words in the search
// index of your folders, what Ask learned from the file, and the lines you typed to Ask that quote the removed words.
import { it, expect, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {} }));
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: () => {} }));
vi.mock('../src/app/native', () => ({ isTauri: () => false, readPaths: async () => [] }));

/* a small IndexedDB kept in memory: enough for the search index and Ask's store */
const stores = new Map<string, Map<unknown, unknown>>();
const later = (f: () => void) => setTimeout(f, 0);
function request<T>(result: T) { const r = { result, onsuccess: null as null | (() => void), onerror: null }; later(() => r.onsuccess?.()); return r; }
(globalThis as { indexedDB?: unknown }).indexedDB = {
  open(name: string) {
    const r: Record<string, unknown> & { onupgradeneeded?: () => void; onsuccess?: () => void } = {};
    const keyPaths = new Map<string, string | undefined>();
    const db = {
      objectStoreNames: { contains: (s: string) => stores.has(`${name}/${s}`) },
      createObjectStore(s: string, o?: { keyPath?: string }) { keyPaths.set(s, o?.keyPath); if (!stores.has(`${name}/${s}`)) stores.set(`${name}/${s}`, new Map()); },
      transaction() {
        const tx: Record<string, unknown> & { oncomplete?: () => void } = {};
        tx.objectStore = (s: string) => {
          const m = stores.get(`${name}/${s}`)!, kp = keyPaths.get(s) ?? (name === 'pdfbrick-index' ? 'path' : undefined);
          const done = <T>(v: T) => { later(() => tx.oncomplete?.()); return request(v); };
          return { getAll: () => done([...m.values()]), get: (k: unknown) => done(m.get(k)), put: (v: Record<string, unknown>, k?: unknown) => { m.set(kp ? v[kp] : k, v); return done(undefined); }, delete: (k: unknown) => { m.delete(k); return done(undefined); } };
        };
        return tx;
      },
      close() {},
    };
    r.result = db;
    later(() => { if (![...stores.keys()].some(k => k.startsWith(`${name}/`))) r.onupgradeneeded?.(); r.onsuccess?.(); });
    return r;
  },
};

const entry = (path: string) => ({ path, name: path.split(/[\\/]/).pop(), folder: 'C:\\Docs', modified: 1, size: 1, units: [{ where: 'Page 1', page: 1, text: 'Account Zeltrax-4471' }] });
stores.set('pdfbrick-index/files', new Map([['C:\\Docs\\a.pdf', entry('C:\\Docs\\a.pdf')], ['C:\\Docs\\b.pdf', entry('C:\\Docs\\b.pdf')]]));
const src = (path: string) => ({ path, name: 'x', where: 'Page 1' });
stores.set('pdfbrick-ask/kv', new Map<unknown, unknown>([['pdfbrick.ask.know', {
  at: 1, facts: [{ ...src('C:\\Docs\\a.pdf'), s: 'Zeltrax', p: 'Account', o: '4471' }, { ...src('C:\\Docs\\b.pdf'), s: 'Sam', p: 'Phone', o: '1' }],
  defs: { zeltrax: { ...src('C:\\Docs\\a.pdf'), term: 'Zeltrax', text: 'an account' } }, names: { zeltrax: { n: 3, files: ['C:\\Docs\\a.pdf'] }, sam: { n: 3, files: ['C:\\Docs\\a.pdf', 'C:\\Docs\\b.pdf'] } },
  near: { zeltrax: ['sam'], sam: ['zeltrax'] }, quotes: [], books: [],
}]]));

it('drops the file from the search index and from what Ask learned, and the lines quoting the words', async () => {
  const { heard } = await import('../src/agent/thread');
  heard('my account is Zeltrax-4471 at the bank');
  heard('what is on page two');
  const { forgetRedacted } = await import('../src/secure/redact-forget');
  await forgetRedacted('c:/docs/A.pdf', ['Zeltrax-4471', 'ab']);
  await new Promise(r => setTimeout(r, 20));
  const { indexed } = await import('../src/search/folders');
  expect((await indexed()).map(e => e.path)).toEqual(['C:\\Docs\\b.pdf']);
  const k = stores.get('pdfbrick-ask/kv')!.get('pdfbrick.ask.know') as { facts: { s: string }[]; defs: object; names: Record<string, unknown>; near: Record<string, string[]> };
  expect(k.facts.map(f => f.s)).toEqual(['Sam']);
  expect(k.defs).toEqual({});
  expect(Object.keys(k.names)).toEqual(['sam']);
  expect(k.near).toEqual({ sam: [] });
  const turns = (JSON.parse(localStorage.getItem('pdfbrick.ask.thread')!) as { turns: { text: string }[] }).turns.map(x => x.text);
  expect(turns).toEqual(['what is on page two']);
});
