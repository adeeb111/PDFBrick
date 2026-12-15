// The word list on disk: words of files just read, not yet written (or being written), are found, counted and listed
// by a search without waiting for the writing (PC test 2026-12-14: on 2 busy cores one batch was minutes of writing,
// and every search and Ask question waited for all of it); a batch is written a piece at a time.
import { describe, it, expect } from 'vitest';
import './fake-idb';

const S = await import('../src/search/store');
const entry = (path: string, text: string) => ({ path, name: path.split('/').pop()!, folder: 'F', modified: 1, size: text.length, units: [{ where: 'Page 1', page: 1, text }] });

describe('the word list', () => {
  it('finds, counts and lists words not yet on disk, and the same once they are', async () => {
    await S.save(entry('F/lease.txt', 'Resignation letter, monthly rent'));
    await S.save(entry('F/notes.txt', 'Segment routing notes, rent review'));
    /* (two files: far below a batch, so nothing is on disk yet) */
    const before = { hits: (await S.filesWith([['rent']])).map(h => h.l.path).sort(), n: await S.counts(['rent', 'segment']), from: await S.wordsFrom('resign') };
    expect(before.hits).toEqual(['F/lease.txt', 'F/notes.txt']);
    expect(before.n.get('rent')).toBe(2);
    expect(before.n.get('segment')).toBe(1);
    expect(before.from.length).toBe(1);
    await S.flushWords();
    expect((await S.filesWith([['rent']])).map(h => h.l.path).sort()).toEqual(before.hits);
    expect((await S.counts(['rent'])).get('rent')).toBe(2);
    expect(await S.wordsFrom('resign')).toEqual(before.from);
  });
  it('writes a batch larger than one piece, and every word of it is found after', async () => {
    const words = Array.from({ length: 4500 }, (_, i) => `w${i.toString(36)}zq`);
    await S.save(entry('F/big.txt', words.join(' ')));
    await S.flushWords();
    for (const w of [words[0], words[2100], words[4499]]) expect((await S.filesWith([[w]])).map(h => h.l.path)).toContain('F/big.txt');
  });
});
