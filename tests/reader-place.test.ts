import { describe, expect, it } from 'vitest';
import { placeFrom, fitPages, type Book } from '../src/reader/store';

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

describe('a book whose file got shorter', () => {
  it('keeps its place on the last page, never past the end (was "Page 5 of 1")', () => {
    const b = fitPages({ ...book(4), sentence: 3 }, 1);
    expect(b).toMatchObject({ pages: 1, page: 0, furthest: 0 });
    expect(b.sentence).toBeUndefined();
  });
  it('a place still inside the file is kept as it was', () => {
    expect(fitPages({ ...book(4), sentence: 3 }, 8)).toMatchObject({ pages: 8, page: 4, furthest: 4, sentence: 3 });
  });
});
