// @vitest-environment happy-dom
// Ask's first run asks which folders it may read: nothing is added until the person ticks them (it once added
// Documents, Downloads and Desktop by itself), Cancel adds none, and it is asked once.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const added: string[][] = [];
let answer: Record<string, boolean> | null = null;
let asked = 0;
vi.mock('../src/search/folders', () => ({
  knownFolders: async () => [
    { key: 'documents', path: 'C:\\Users\\a\\Documents', added: false },
    { key: 'downloads', path: 'C:\\Users\\a\\Downloads', added: false },
    { key: 'drive:D', path: 'D:\\', added: false },
  ],
  addFolders: async (keys: string[]) => { added.push(keys); return keys; },
  indexFolders: async () => ({ folders: [], when: 0 }),
  indexed: async () => [],
}));
vi.mock('../src/app/form', () => ({ askForm: async (_t: string, fields: { id: string; value: boolean }[]) => { asked++; expect(fields.map(f => f.value)).toEqual([true, true, false]); return answer; } }));

describe('Ask asks which folders to read', () => {
  beforeEach(() => { added.length = 0; asked = 0; localStorage.clear(); });
  it('adds only the ticked folders', async () => {
    const { firstRun } = await import('../src/agent/learner');
    answer = { f0: true, f1: false, f2: true };
    await firstRun();
    expect(added).toEqual([['documents', 'drive:D']]);
  });
  it('adds nothing when cancelled, and does not ask again', async () => {
    const { firstRun } = await import('../src/agent/learner');
    answer = null;
    await firstRun();
    await firstRun();
    expect(added).toEqual([]);
    expect(asked).toBe(1);
  });
});
