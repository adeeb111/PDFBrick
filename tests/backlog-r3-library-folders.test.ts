// Round 3: the folder index keeps a PDF's later pages after OCR, never finds its own note, marks a name hit, and
// Search folders' Read all again goes through the one update at a time.
import { describe, it, expect, vi } from 'vitest';

const rows = new Map<string, { path: string }>();
const later = (r: Record<string, unknown>, result?: unknown) => { setTimeout(() => { r.result = result; (r.onsuccess as (() => void) | undefined)?.(); }, 0); return r; };
const store = { put: (e: { path: string }) => { rows.set(e.path, e); }, delete: (k: string) => { rows.delete(k); }, getAll: () => later({}, [...rows.values()]) };
vi.stubGlobal('indexedDB', { open: () => later({}, { transaction: () => ({ objectStore: () => store }), close: () => {} }) });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const io = vi.hoisted(() => ({ reads: [] as string[] }));
vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {} }));
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: () => {} }));
vi.mock('../src/app/native', () => ({ isTauri: () => true, readPaths: async () => [] }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string, a: { path: string }) => {
  if (cmd === 'search_folders') return ['E:\\work'];
  if (cmd === 'list_search_files') return [{ path: 'E:\\work\\a.txt', size: 5, modified: 1 }];
  io.reads.push(a.path); return new TextEncoder().encode('words').buffer;
} }));
const { withOcr, findIn, refreshIndex } = await import('../src/search/folders');

describe('round 3: the folder index', () => {
  it('keeps the words of later pages when the first two are read from their pictures (H9-4)', () => {
    const units = [{ where: 'Page 1', page: 1, text: 'x' }, { where: 'Page 3', page: 3, text: 'the real words' }];
    const got = withOcr(units, [{ where: 'Page 1', page: 1, text: 'scanned cover' }, { where: 'Page 2', page: 2, text: 'scanned two' }]);
    expect(got.map(u => u.text)).toEqual(['scanned cover', 'scanned two', 'the real words']);
  });
  it('never finds the index note on a long PDF (T1-6)', () => {
    const res = findIn([{ name: 'big.pdf', units: [{ where: 'Note', text: 'Only the first 1,000 of 1200 pages are in the index.' }] }], 'index', false, false);
    expect(res.length).toBe(0);
  });
  it('marks the matched part of a file name (T93-3)', () => {
    const res = findIn([{ name: 'tax return 2025.pdf', units: [] }], 'return', false, false);
    expect(res[0].hits[0]).toMatchObject({ at: 4, len: 6 });
  });
  it('one update at a time, and Read all again reads unchanged files (H9-5)', async () => {
    await refreshIndex(); io.reads.length = 0;
    await refreshIndex(); expect(io.reads.length).toBe(0);
    const a = refreshIndex(undefined, undefined, false, true), b = refreshIndex(undefined, undefined, false, true);
    expect(a).toBe(b); await a;
    expect(io.reads).toEqual(['E:\\work\\a.txt']);
  });
});
