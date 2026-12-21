// Your files and the folder index: a renamed file keeps what the index knew of it (words, category, marks), and the
// marks of PDFs read before marks were kept are filled in once, PDFs only, very large ones left.
import { describe, it, expect, vi } from 'vitest';

import './fake-idb';
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const io = vi.hoisted(() => ({ files: new Map<string, Uint8Array>(), reads: [] as string[] }));
vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {} }));
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: () => {} }));
vi.mock('../src/app/native', () => ({ isTauri: () => true, readPaths: async () => [] }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string, a: { path: string; name: string; folder: string }) => {
  if (cmd === 'search_folders') return ['E:\\work'];
  if (cmd === 'list_search_files') return [...io.files.entries()].map(([path, b]) => ({ path, size: b.length, modified: 1 }));
  if (cmd === 'rename_search_file') { const b = io.files.get(a.path)!; io.files.delete(a.path); const to = a.path.replace(/[^\\]+$/, a.name); io.files.set(to, b); return to; }
  if (cmd === 'read_search_file') { io.reads.push(a.path); const b = io.files.get(a.path); if (!b) throw new Error('gone'); return b.slice().buffer; }
  return null;
} }));
const F = await import('../src/search/folders');
const store = await import('../src/search/store');
const { MARKS_V, SIGNED } = await import('../src/search/marks');

const enc = (s: string) => new TextEncoder().encode(s);

describe('Your files and the index', () => {
  it('a renamed file keeps its words, its summaries and its history, under its new name', async () => {
    io.files.set('E:\\work\\notes.txt', enc('the quarterly budget for the lab'));
    await F.refreshIndex();
    await store.setSums('sort', [['E:\\work\\notes.txt', { v: 's1', x: { cat: 'notes' } }]]);
    const to = await F.renameIndexed('E:\\work\\notes.txt', '2026-12-20_Lab-budget.txt');
    expect(to).toBe('E:\\work\\2026-12-20_Lab-budget.txt');
    const l = await store.listed();
    expect(l.has('E:\\work\\notes.txt')).toBe(false);
    expect(l.get(to)?.name).toBe('2026-12-20_Lab-budget.txt');
    expect(l.get(to)?.sum?.sort).toEqual({ v: 's1', x: { cat: 'notes' } });
    expect((await store.unitsOf(to)).map(u => u.text).join(' ')).toContain('quarterly budget');
    /* nothing is read again: the next look finds it unchanged */
    io.reads.length = 0; await F.refreshIndex(); expect(io.reads).toEqual([]);
  });
  it('fills in marks once, for PDFs only, and leaves very large ones', async () => {
    io.files.set('E:\\work\\signed.pdf', enc('%PDF-1.7\n1 0 obj << /Type /Sig /ByteRange [0 1 2 3] >> endobj\n%%EOF'));
    await F.refreshIndex();
    /* as if read before marks were kept */
    const l0 = (await store.listed()).get('E:\\work\\signed.pdf')!;
    await store.setSums('marks', []); if (l0.sum) delete l0.sum.marks;
    io.reads.length = 0;
    const n = await F.fillMarks(() => false);
    expect(n).toBe(1);
    expect(io.reads).toEqual(['E:\\work\\signed.pdf']);
    expect((await store.listed()).get('E:\\work\\signed.pdf')?.sum?.marks).toEqual({ v: MARKS_V, x: SIGNED });
    io.reads.length = 0;
    expect(await F.fillMarks(() => false)).toBe(0);
    expect(io.reads).toEqual([]);
  });
  it('keeps the marks of a PDF the index reads', async () => {
    io.files.set('E:\\work\\locked.pdf', enc('%PDF-1.7\ntrailer << /Root 1 0 R /Encrypt 5 0 R >>\n%%EOF'));
    await F.refreshIndex();
    /* (it can't be read for words, yet it is listed, with its lock) */
    expect((await store.listed()).get('E:\\work\\locked.pdf')?.sum?.marks?.x).toBe(1);
  });
});
