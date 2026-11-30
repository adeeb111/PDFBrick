import { describe, expect, it } from 'vitest';
import { placeFrom, type Book } from '../src/reader/store';

const book = (page: number): Book => ({ fid: 'id:1', keys: ['id:1'], name: 'A.pdf', pages: 10, page, furthest: page, opened: 0, updated: 0, minutes: 0, collections: [] });

describe('where a book opens', () => {
  it('a known book back on page 1 opens on page 1, not at an older place saved before the library', () => {
    expect(placeFrom(book(0), true)).toEqual({ page: 0, sentence: undefined });
  });
  it('a book the library has never seen leaves the old saved place to answer', () => {
    expect(placeFrom(book(0), false)).toBeNull();
  });
  it('a saved place further in is used either way', () => {
    expect(placeFrom(book(4), false)?.page).toBe(4);
    expect(placeFrom(book(4), true)?.page).toBe(4);
  });
  it('no book, no place', () => expect(placeFrom(null, true)).toBeNull());
});
