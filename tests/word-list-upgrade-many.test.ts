// An index of an older form with many files opens (PC test 2026-12-14: the owner's 1,280 files never showed in Your
// files). Opening it adds every file's words back in several batches; a merge between them waited for the opening,
// which waited for the next batch, so the index never opened.
import { describe, it, expect } from 'vitest';
import { idbSeed } from './fake-idb';

const N = 1000;
for (let i = 1; i <= N; i++) {
  const path = `F/f${i}.txt`, text = `shared letter number${i}`;
  idbSeed('pdfbrick-index', 'files', path, { path, name: `f${i}.txt`, folder: 'F', modified: 1, size: text.length, units: [{ where: 'Page 1', page: 1, text }] }, 'path', 2);
  idbSeed('pdfbrick-index', 'list', path, { path, name: `f${i}.txt`, folder: 'F', modified: 1, size: text.length, id: i, pages: 1, words: 3, fp: 'x' }, 'path', 2);
}
idbSeed('pdfbrick-index', 'meta', 'm', { next: N + 1, seg: 1, dead: 0, below: N + 1 }, undefined, 2);
const S = await import('../src/search/store');
const { terms } = await import('../src/search/terms');

describe('an older index with many files', () => {
  it('opens, with every file and its words', async () => {
    const opened = await Promise.race([S.listed().then(l => l.size), new Promise(r => setTimeout(() => r('never opened'), 20_000))]);
    expect(opened).toBe(N);
    const w = terms('shared')[0];
    expect((await S.counts([w])).get(w)).toBe(N);
    expect((await S.filesWith([[terms('number777')[0]]])).map(h => h.l.path)).toEqual(['F/f777.txt']);
  }, 60_000);
});
