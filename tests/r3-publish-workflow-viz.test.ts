// @vitest-environment happy-dom
/* Round 3 tester findings in Publish, Story, Viz, Code, Video notes, Capture and the workflow engine. */
import { describe, it, expect, vi } from 'vitest';
import { newBook, type Chapter } from '../src/publish/book';
import type { Words } from '../src/publish/assemble';
vi.mock('../src/app/state', () => ({ state: { prefs: {} }, controller: {}, renderer: {} }));
const { indexEntries } = await import('../src/publish/build');
const { bookParts } = await import('../src/publish/exports');

const W: Words = { contents: 'Contents', references: 'References', index: 'Index', appendix: 'Appendix', by: 'by' };

describe('a book index in Bengali', () => {
  it('a term is not found inside a longer word that goes on with a vowel sign (print index)', () => {
    /* "কর" is in "করে" only as its start: the vowel sign after it is part of the word */
    const { found } = indexEntries(['কর', 'মা'], ['আমি করে দেখি কিমা', 'আজ কর দাও, মা'], ['1', '2'], 9);
    expect(found['কর']).toBe('2');
    expect(found['মা']).toBe('2');
  });
  it('the same in an eBook or web page index', () => {
    const chs: Chapter[] = [
      { id: 'a', title: 'a', html: '<h1>এক</h1><p>আমি করে দেখি</p>', sources: [], updated: 1 },
      { id: 'b', title: 'b', html: '<h1>দুই</h1><p>আজ কর দাও</p>', sources: [], updated: 1 },
    ];
    const x = bookParts({ ...newBook('B'), chapters: chs, terms: ['কর'] }, chs, W);
    expect(x.index.map(([t, ps]) => [t, ps.map(p => p.id)])).toEqual([['কর', ['ch2']]]);
  });
});
