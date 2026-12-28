// A file whose last save was cut short (Linux): the person is asked once per opening, and what they choose is done
// before the file is read.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const said: unknown[][] = []; let answer: Record<string, unknown> | null = null, cut: string | null = 'mine', fails = ''; const toasts: string[] = [];
const calls: [string, Record<string, unknown>][] = [];
vi.mock('../src/app/form', () => ({ askForm: async (...a: unknown[]) => { said.push(a); return answer; } }));
vi.mock('../src/app/dom', () => ({ toast: (m: string) => void toasts.push(m), saving: {} }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: Record<string, unknown>) => {
  calls.push([c, a]);
  if (c === fails) throw new Error('This file is already being saved. Try again in a moment.');
  if (c === 'cut_save') return a.path === '/s/Plan.pdf' ? cut : null;
  if (c === 'cut_save_end') return a.beside ? '/s/Plan (kept version).pdf' : a.path;
  return c === 'read_file' ? new ArrayBuffer(1) : null;
} }));
const G = globalThis as Record<string, unknown>;
const open = async () => (await (await import('../src/app/native')).readPaths(['/s/Plan.pdf'])).map(f => f.path);
const did = () => calls.map(c => c[0]).filter(c => /cut|read_file/.test(c));

describe('a save cut short', () => {
  beforeEach(() => { said.length = calls.length = toasts.length = 0; answer = null; cut = 'mine'; fails = ''; G.window = { __TAURI_INTERNALS__: {} }; G.localStorage = { getItem: () => null, setItem: () => undefined }; G.__PDFBRICK_LINUX__ = true; });
  afterEach(() => { for (const k of ['window', 'localStorage', '__PDFBRICK_LINUX__']) delete G[k]; });
  it('put back: then the file is read', async () => {
    answer = {}; expect(await open()).toEqual(['/s/Plan.pdf']);
    expect(did()).toEqual(['cut_save', 'cut_save_end', 'read_file']); expect(said[0][0]).toContain('cut short');
  });
  it('beside: both open', async () => { answer = { also: true }; expect(await open()).toEqual(['/s/Plan (kept version).pdf', '/s/Plan.pdf']); });
  it('closed: the file opens as it is, and nothing is touched', async () => { expect(await open()).toEqual(['/s/Plan.pdf']); expect(did()).not.toContain('cut_save_end'); });
  it('nothing kept: nothing is asked', async () => { cut = null; await open(); expect(said).toEqual([]); });
  it('a save still going on, or putting back that failed: the damaged file is not opened as if it were whole', async () => {
    for (fails of ['cut_save', 'cut_save_end']) { calls.length = toasts.length = 0; answer = {}; expect(await open()).toEqual([]); expect(did()).not.toContain('read_file'); expect(toasts.join()).toContain('already being saved'); }
  });
  it('another person\'s: it opens, and that is said', async () => { cut = 'theirs'; expect(await open()).toEqual(['/s/Plan.pdf']); expect(said).toEqual([]); expect(toasts.join()).toContain('Another person'); });
  it('read for the library: nothing is asked, and it is left out', async () => { expect(await (await import('../src/app/native')).readPaths(['/s/Plan.pdf', '/s/b.pdf'], 'look').then(f => f.map(x => x.path))).toEqual(['/s/b.pdf']); expect(said).toEqual([]); });
  it('never asked on Windows', async () => { delete G.__PDFBRICK_LINUX__; await open(); expect(did()).toEqual(['read_file']); });
});
