// @vitest-environment happy-dom
// Which folders Ask may read is asked only when the person chooses to add folders (Ask's "Add folders…"), never by
// itself: it once came up a few seconds after the app opened, over whatever the person was doing (tester 2026-12-14,
// pressing Ctrl+P on a PDF), with Documents, Downloads and Desktop ticked. No folder is ticked: only the ones the
// person ticks are added, and Cancel adds none.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const added: string[][] = [];
let answer: Record<string, boolean> | null = null;
let asked = 0;
let folders: string[] = [];
vi.mock('../src/search/folders', () => ({
  knownFolders: async () => [
    { key: 'documents', path: 'C:\\Users\\a\\Documents', added: false },
    { key: 'downloads', path: 'C:\\Users\\a\\Downloads', added: false },
    { key: 'drive:D', path: 'D:\\', added: false },
  ],
  addFolders: async (keys: string[]) => { added.push(keys); return keys; },
  indexFolders: async () => ({ folders, when: 0 }),
  indexed: async () => [],
  lastChecked: () => 0,
  recheckMs: () => 86_400_000,
  refreshIndex: async () => undefined,
}));
vi.mock('../src/app/form', () => ({ askForm: async (_t: string, fields: { id: string; value: boolean }[]) => { asked++; expect(fields.map(f => f.value)).toEqual([false, false, false]); return answer; } }));
vi.mock('../src/ai/switch', () => ({ askOn: () => true }));

describe('Ask asks which folders to read', () => {
  beforeEach(() => { added.length = 0; asked = 0; folders = []; localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });
  it('adds only the ticked folders, none ticked to begin with', async () => {
    const { chooseFolders } = await import('../src/agent/learner');
    answer = { f0: true, f1: false, f2: true };
    expect(await chooseFolders()).toBe('added');
    expect(added).toEqual([['documents', 'drive:D']]);
  });
  it('adds nothing when cancelled, or when nothing is ticked', async () => {
    const { chooseFolders } = await import('../src/agent/learner');
    answer = null;
    expect(await chooseFolders()).toBe('cancelled');
    answer = { f0: false, f1: false, f2: false };
    expect(await chooseFolders()).toBe('none');
    expect(added).toEqual([]);
  });
  it('is never asked by itself: the look at folders when the app opens asks nothing and adds nothing', async () => {
    vi.useFakeTimers();
    const { startLearner } = await import('../src/agent/learner');
    startLearner();
    await vi.advanceTimersByTimeAsync(31 * 60_000);
    dispatchEvent(new Event('pdfbrick:ai-switch'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(asked).toBe(0);
    expect(added).toEqual([]);
  });
});
