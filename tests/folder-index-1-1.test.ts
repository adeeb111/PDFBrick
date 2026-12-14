// Your files' index: a folder that cannot be reached keeps what is known of it, and files are read a few ahead.
import { describe, it, expect, vi, beforeEach } from 'vitest';

/* just enough of a database for the index: one store, by path */
import './fake-idb';
const ls = vi.hoisted(() => new Map<string, string>());
vi.stubGlobal('localStorage', { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => { ls.set(k, v); }, removeItem: (k: string) => { ls.delete(k); } });

const io = vi.hoisted(() => ({ files: null as { path: string; size: number; modified: number; cloud?: boolean }[] | null, reads: [] as string[], freed: [] as string[], pause: '' }));
vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {} }));
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: () => {} }));
vi.mock('../src/app/native', () => ({ isTauri: () => true, readPaths: async () => [] }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string, a: { path: string }) => {
  if (cmd === 'search_folders') return ['E:\\work'];
  if (cmd === 'list_search_files') { if (!io.files) throw new Error('not there'); return io.files; }
  const b = a as { path: string; cloud?: boolean; free?: boolean };
  if (b.free && io.pause) throw new Error(`PAUSE:${io.pause}`);
  io.reads.push(a.path); if (b.free) io.freed.push(a.path); return new TextEncoder().encode(`words of ${a.path}`).buffer;
} }));
const { refreshIndex, indexed, readAhead } = await import('../src/search/folders');

beforeEach(() => { io.reads.length = 0; });

describe('the index of Your files', () => {
  it('keeps a folder that is away, and drops what is really gone', async () => {
    io.files = [1, 2, 3].map(i => ({ path: `E:\\work\\${i}.txt`, size: 5, modified: 1 }));
    await refreshIndex(); expect((await indexed()).length).toBe(3); expect(io.reads.length).toBe(3);
    let said = ''; io.files = null; await refreshIndex(s => { said = s; });
    expect((await indexed()).length).toBe(3); expect(said).toContain('work');
    io.files = [{ path: 'E:\\work\\1.txt', size: 5, modified: 1 }, { path: 'E:\\work\\2.txt', size: 6, modified: 2 }]; io.reads.length = 0;
    await refreshIndex();
    expect((await indexed()).map(e => e.path).sort()).toEqual(['E:\\work\\1.txt', 'E:\\work\\2.txt']);
    expect(io.reads).toEqual(['E:\\work\\2.txt']);
  });
  it('reads each file once, at most eight at a time, large ones alone', async () => {
    const files = Array.from({ length: 40 }, (_, i) => ({ path: String(i), size: i % 10 === 5 ? 9_000_000 : 10 })), log: string[] = [];
    let now = 0, most = 0;
    const get = readAhead(files, async f => { log.push(f.path); most = Math.max(most, ++now); await new Promise(r => setTimeout(r, 1)); now--; if (f.path === '7') throw new Error('locked'); return new Uint8Array([Number(f.path)]); });
    for (const [i, f] of files.entries()) { const p = get(f, i); if (i === 7) await expect(p).rejects.toThrow('locked'); else expect((await p)[0]).toBe(i); }
    expect(log.map(Number).sort((a, b) => a - b)).toEqual(files.map((_, i) => i));
    expect(most).toBeGreaterThan(3); expect(most).toBeLessThanOrEqual(8);
  });
  it('makes Ask\'s summaries and MindBot\'s facts as each file is read, before Ask is ever opened', async () => {
    /* (PC test 2026-12-14: made only when Ask first listed its files, the first question made them for every file read
       before, and on a small PC it ran past MindBot's 30 s) */
    io.files = [4, 5].map(i => ({ path: `E:\\work\\note-${i}.txt`, size: 9, modified: 1 }));
    await refreshIndex();
    const [{ ASK_V }, { FACTS_V }] = await Promise.all([import('../src/agent/ask-docs'), import('../src/mindbot/facts')]);
    const read = (await indexed()).filter(e => /note-/.test(e.path));
    expect(read).toHaveLength(2);
    expect(read.every(e => e.sum?.ask?.v === ASK_V && e.sum?.mb?.v === FACTS_V)).toBe(true);
  });
  it('never reads a file kept only in the cloud: listed by name, read once it is on the PC, words kept when freed up', async () => {
    /* (an app reading every file of a cloud folder made the sync app download them all and the PC fell over) */
    io.files = [{ path: 'E:\\work\\cloud.txt', size: 900, modified: 3, cloud: true }, { path: 'E:\\work\\here.txt', size: 9, modified: 3 }];
    await refreshIndex();
    expect(io.reads).toEqual(['E:\\work\\here.txt']);
    expect((await indexed()).find(e => e.path.endsWith('cloud.txt'))?.name).toBe('cloud.txt');
    /* (downloaded by the person: now read) */
    expect((await indexed()).find(e => e.path.endsWith('cloud.txt'))!.words).toBe(0);
    io.files[0].cloud = false; io.reads.length = 0;
    await refreshIndex();
    expect(io.reads).toEqual(['E:\\work\\cloud.txt']);
    /* (freed up to the cloud again: its words stay, nothing is read) */
    io.files[0].cloud = true; io.files[1].cloud = true; io.reads.length = 0;
    await refreshIndex();
    expect(io.reads).toEqual([]);
    const kept = (await indexed()).find(e => e.path.endsWith('cloud.txt'))!;
    expect(kept.words).toBeGreaterThan(0);
    expect(kept.cloud).toBeFalsy();
  });
  it('reads files kept in the cloud only when chosen: one at a time, freed up after, at most 25 MB, waiting when told', async () => {
    const { setCloud } = await import('../src/search/folders');
    io.files = [{ path: 'E:\\work\\c1.txt', size: 9, modified: 5, cloud: true }, { path: 'E:\\work\\huge.txt', size: 30 * 1024 * 1024, modified: 5, cloud: true }];
    io.reads.length = 0; io.freed.length = 0;
    await refreshIndex();
    expect(io.reads).toEqual([]);
    setCloud(true);
    await refreshIndex();
    /* (the small one downloaded, read and freed up; the huge one stays by its name) */
    expect(io.freed).toEqual(['E:\\work\\c1.txt']);
    expect((await indexed()).find(e => e.path.endsWith('c1.txt'))!.words).toBeGreaterThan(0);
    expect((await indexed()).find(e => e.path.endsWith('huge.txt'))!.words).toBe(0);
    /* (on battery: nothing is downloaded; a new one is listed by its name, the one read keeps its words) */
    io.pause = 'battery'; io.freed.length = 0;
    io.files.push({ path: 'E:\\work\\c2.txt', size: 9, modified: 6, cloud: true });
    let said = '';
    await refreshIndex(st => { said = st; });
    expect(io.freed).toEqual([]);
    expect(said).toContain('plugged in');
    expect((await indexed()).find(e => e.path.endsWith('c2.txt'))!.name).toBe('c2.txt');
    expect((await indexed()).find(e => e.path.endsWith('c1.txt'))!.words).toBeGreaterThan(0);
    io.pause = ''; setCloud(false);
  });
});
