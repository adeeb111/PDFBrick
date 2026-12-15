// Settings ▸ Privacy ▸ Clear the folder search index while the folders are being read: the reading stops and puts
// nothing back.
import { it, expect, vi } from 'vitest';
import './fake-idb';
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {} }));
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: () => {} }));
vi.mock('../src/app/native', () => ({ isTauri: () => true, readPaths: async () => [] }));
const files = Array.from({ length: 40 }, (_, i) => ({ path: `E:\\work\\f${i}.txt`, size: 5, modified: 1 }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string) => {
  if (cmd === 'search_folders') return ['E:\\work'];
  if (cmd === 'list_search_files') return files;
  await new Promise(r => setTimeout(r, 5));
  return new TextEncoder().encode('private words').buffer;
} }));
const F = await import('../src/search/folders');

it('the index forgotten while an update reads the folders stays empty', async () => {
  const run = F.refreshIndex();
  await new Promise(r => setTimeout(r, 60));
  await F.forgetIndex();
  await run;
  expect(await F.indexed()).toEqual([]);
  /* (nor are its words left in the word list) */
  expect(await F.filesWith([await F.wordsFrom('private')])).toHaveLength(0);
  /* a later update reads them again, as asked */
  await F.refreshIndex();
  expect((await F.indexed()).length).toBe(40);
});
