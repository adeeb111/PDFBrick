// The word list in blocks (index version 3): a batch is a few writes however many words it has, batches are merged as
// they pile up and stay few, every word is found, counted and listed through merges, a redaction takes words out of
// every block, and a version 2 index (a record a word, too slow to write on a busy PC: PC test 2026-12-14) is made
// again in blocks from the words kept with each file.
import { describe, it, expect } from 'vitest';
import { idbSeed, idbRows } from './fake-idb';

const entry = (path: string, text: string) => ({ path, name: path.split('/').pop()!, folder: 'F', modified: 1, size: text.length, units: [{ where: 'Page 1', page: 1, text }] });
/* a version 2 index on disk, before the app opens it: two files, their words in the old word list */
const old = [entry('F/rent.txt', 'The monthly rent is due'), entry('F/garden.txt', 'Tomatoes and basil')];
old.forEach((e, i) => {
  idbSeed('pdfbrick-index', 'files', e.path, e, 'path', 2);
  idbSeed('pdfbrick-index', 'list', e.path, { path: e.path, name: e.name, folder: 'F', modified: 1, size: 9, id: i + 1, pages: 1, words: 4, fp: 'x' }, 'path', 2);
});
idbSeed('pdfbrick-index', 'words', ['rent', 1], Uint32Array.from([1]), undefined, 2);
idbSeed('pdfbrick-index', 'vocab', 'rent', 1, undefined, 2);
idbSeed('pdfbrick-index', 'meta', 'm', { next: 3, seg: 1, dead: 0, below: 3 }, undefined, 2);
const S = await import('../src/search/store');
const { terms } = await import('../src/search/terms');
/* (the word list keeps words in the search's own form: "shared" as its stem) */
const t = (w: string) => terms(w)[0];
const paths = async (w: string) => (await S.filesWith([[t(w)]])).map(h => h.l.path).sort();
const segs = () => (idbRows('pdfbrick-index', 'meta').get('m') as { segs: unknown[] }).segs.length;

describe('the word list in blocks', () => {
  it('makes a version 2 index again in blocks, from the words kept with each file', async () => {
    expect(await paths('rent')).toEqual(['F/rent.txt']);
    expect(await paths('basil')).toEqual(['F/garden.txt']);
    expect(idbRows('pdfbrick-index', 'words').size + idbRows('pdfbrick-index', 'vocab').size).toBe(0);
  });
  it('merges batches as they pile up: few batches, every word found and counted', async () => {
    for (let i = 0; i < 40; i++) { await S.save(entry(`F/n${i}.txt`, `shared word${i} lease`)); await S.flushWords(); }
    await S.flushWords();
    expect(segs()).toBeLessThanOrEqual(12);
    expect((await paths('shared')).length).toBe(40);
    expect(await paths('word17')).toEqual(['F/n17.txt']);
    expect((await S.counts([t('shared'), 'word3'])).get(t('shared'))).toBe(40);
    expect(await S.wordsFrom('word3')).toEqual(['word3', ...Array.from({ length: 10 }, (_, i) => `word3${i}`)]);
  });
  it('a batch of thousands of words is a few blocks, and a beginning finds words across them', async () => {
    const words = Array.from({ length: 3000 }, (_, i) => `zq${String(i).padStart(4, '0')}`);
    const before = idbRows('pdfbrick-index', 'blocks').size;
    await S.save(entry('F/big.txt', words.join(' '))); await S.flushWords(); await S.flushWords();
    expect(idbRows('pdfbrick-index', 'blocks').size - before).toBeLessThan(40);
    expect(await paths('zq2999')).toEqual(['F/big.txt']);
    expect((await S.wordsFrom('zq1')).length).toBe(1000);
    expect((await S.wordsFrom('zq', 50)).length).toBe(50);
  });
  it('a file read again counts once after merging, and a redaction takes its words out of every block', async () => {
    await S.save(entry('F/n5.txt', 'shared word5 lease secretcode')); await S.flushWords();
    for (let i = 0; i < 6; i++) { await S.save(entry(`F/m${i}.txt`, 'filler')); await S.flushWords(); }
    await S.flushWords();
    expect(await paths('secretcode')).toEqual(['F/n5.txt']);
    await S.purge(['F/n5.txt']);
    expect(await paths('secretcode')).toEqual([]);
    expect(await S.wordsFrom('secretc')).toEqual([]);
    expect((await paths('shared')).length).toBe(39);
  });
});
