// @vitest-environment happy-dom
// After a redaction, the app's own stores are cleared before the check is shown, and one that could not be is said in
// it (owner's source review, December 2026): forgetRedacted gives the stores that still have the words (the search index
// of your folders, Ask's notes) instead of passing over a failure, and the check shows a row for them.
import { it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {} }));
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: () => {} }));
vi.mock('../src/app/native', () => ({ isTauri: () => false, readPaths: async () => [] }));

/* an IndexedDB kept in memory whose writes can be made to fail (a full disk, a locked profile) or never answer */
const H = { fail: false, hang: false };
const stores = new Map<string, Map<unknown, unknown>>();
const later = (f: () => void) => setTimeout(f, 0);
function request<T>(result: T) { const r = { result, onsuccess: null as null | (() => void), onerror: null }; later(() => r.onsuccess?.()); return r; }
(globalThis as { indexedDB?: unknown }).indexedDB = {
  open(name: string) {
    const r: Record<string, unknown> & { onupgradeneeded?: () => void; onsuccess?: () => void } = {};
    const db = {
      objectStoreNames: { contains: (s: string) => stores.has(`${name}/${s}`) },
      createObjectStore(s: string) { if (!stores.has(`${name}/${s}`)) stores.set(`${name}/${s}`, new Map()); },
      transaction() {
        const tx: Record<string, unknown> & { oncomplete?: () => void; onerror?: () => void; onabort?: () => void } = {};
        tx.objectStore = (s: string) => {
          const m = stores.get(`${name}/${s}`)!;
          const done = <T>(v: T) => { later(() => tx.oncomplete?.()); return request(v); };
          const write = (f: () => void) => { if (H.hang) return request(undefined); if (H.fail) { later(() => { tx.onerror?.(); tx.onabort?.(); }); return request(undefined); } f(); return done(undefined); };
          return { getAll: () => done([...m.values()]), get: (k: unknown) => done(m.get(k)), put: (v: Record<string, unknown>, k?: unknown) => write(() => m.set(name === 'pdfbrick-index' ? v.path : k, v)), delete: (k: unknown) => write(() => m.delete(k)) };
        };
        return tx;
      },
      close() {},
    };
    r.result = db;
    later(() => { r.onsuccess?.(); });
    return r;
  },
};
const fill = () => {
  stores.set('pdfbrick-index/files', new Map([['C:\\Docs\\a.pdf', { path: 'C:\\Docs\\a.pdf', name: 'a.pdf', folder: 'C:\\Docs', modified: 1, size: 1, units: [{ where: 'Page 1', page: 1, text: 'Account Zeltrax-4471' }] }]]));
  stores.set('pdfbrick-ask/kv', new Map<unknown, unknown>([['pdfbrick.ask.know', { at: 1, facts: [{ path: 'C:\\Docs\\a.pdf', name: 'a', where: 'p', s: 'Zeltrax', p: 'Account', o: '4471' }], defs: {}, names: {}, near: {}, quotes: [], books: [] }]]));
};
const factsLeft = () => (stores.get('pdfbrick-ask/kv')!.get('pdfbrick.ask.know') as { facts: unknown[] }).facts.length;
beforeEach(() => { H.fail = false; H.hang = false; vi.resetModules(); });

it('says which stores could not be cleared, and does not throw', async () => {
  fill(); H.fail = true;
  const { forgetRedacted } = await import('../src/secure/redact-forget');
  expect(await forgetRedacted('C:\\Docs\\a.pdf', ['Zeltrax-4471'])).toEqual(['index', 'ask']);
  /* (the words are still there: the report is true) */
  expect(stores.get('pdfbrick-index/files')!.size).toBe(1);
  expect(factsLeft()).toBe(1);
});

it('gives none when both were cleared', async () => {
  fill();
  const { forgetRedacted } = await import('../src/secure/redact-forget');
  expect(await forgetRedacted('c:/docs/A.pdf', ['Zeltrax-4471'])).toEqual([]);
  expect(stores.get('pdfbrick-index/files')!.size).toBe(0);
  expect(factsLeft()).toBe(0);
});

it('a store that never answers counts as not cleared, after its time', async () => {
  fill(); H.hang = true;
  const { forgetRedacted } = await import('../src/secure/redact-forget');
  const t0 = Date.now();
  expect(await forgetRedacted('C:\\Docs\\a.pdf', ['Zeltrax-4471'], 50)).toEqual(['index', 'ask']);
  expect(Date.now() - t0).toBeLessThan(2000);
});

it('the check shows a row for the stores that still have the words, and none when all were cleared', async () => {
  const { showChecks, notClearedRow } = await import('../src/workspaces/redact');
  expect(notClearedRow([])).toEqual([]);
  showChecks([['Page 1', 'No text under the marks', 'Gone: cannot be searched, selected or copied']], true, false, ['index', 'ask']);
  const rows = [...document.querySelectorAll('.dialog.report tbody tr')].map(r => r.textContent);
  expect(rows).toHaveLength(2);
  expect(rows[1]).toContain('Folder search index, Ask notes');
  expect(rows[1]).toContain('NOT CLEARED');
  document.querySelector<HTMLButtonElement>('.dialog.report [data-x]')!.click();
  showChecks([['Page 1', 'x', 'y']], true);
  expect(document.querySelectorAll('.dialog.report tbody tr')).toHaveLength(1);
});

it('Redact waits for the cleaning before it shows the check, and passes what was left to it', () => {
  const src = readFileSync('src/workspaces/redact.ts', 'utf8');
  expect(src).not.toMatch(/void Promise\.all\(\[import\('\.\.\/app\/actions'\), import\('\.\.\/secure\/redact-forget'\)\]\)/);
  const wait = src.indexOf("const left = await Promise.all([import('../app/actions'), import('../secure/redact-forget')])");
  expect(wait).toBeGreaterThan(0);
  expect(src.indexOf('showChecks(res.checks, true, !!res.attached, left)')).toBeGreaterThan(wait);
});
