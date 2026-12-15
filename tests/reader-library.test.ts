// @vitest-environment happy-dom
// Reading library: two different files with the same name and page count are two books (PT-257), and a one-page book
// read counts as read (PT-258).
import { describe, it, expect, vi } from 'vitest';
import './fake-idb';
vi.mock('../src/app/state', () => ({ controller: {}, renderer: {} }));
import { put, findBook, mergeKeys, MOST_KEYS, type Book } from '../src/reader/store';
import { progress } from '../src/reader/library';

const book = (fid: string, keys: string[], extra: Partial<Book> = {}): Book => ({ fid, keys, name: 'Notes.pdf', pages: 12, page: 7, furthest: 7, opened: 0, updated: 0, minutes: 0, collections: [], ...extra });

describe('reading library', () => {
  it('the name and page count never join a file whose fingerprint differs', async () => {
    await put('books', book('fp:aaa', ['fp:aaa', 'nm:Notes.pdf|12']));
    expect(await findBook(['fp:bbb', 'nm:Notes.pdf|12'])).toBeNull();
    expect((await findBook(['fp:aaa', 'nm:Notes.pdf|12']))?.fid).toBe('fp:aaa');
  });
  it('a book kept with only its name and page count is still found by them', async () => {
    await put('books', book('nm:Old.pdf|3', ['nm:Old.pdf|3'], { name: 'Old.pdf', pages: 3 }));
    expect((await findBook(['fp:ccc', 'nm:Old.pdf|3']))?.fid).toBe('nm:Old.pdf|3');
  });
  it('a one-page book read is 100 %', () => {
    expect(progress(book('fp:x', [], { pages: 1, furthest: 0 }))).toBe(1);
    expect(progress(book('fp:x', [], { pages: 4, furthest: 1 }))).toBe(0.5);
  });
  it('a book edited and opened many times keeps a bounded list of keys, its own ID and newest fingerprint in it', async () => {
    let keys = ['id:abc', 'fx:0', 'fp:0', 'nm:Notes.pdf|12'];
    for (let v = 1; v <= 200; v++) keys = mergeKeys(keys, ['id:abc', `fx:${v}`, `fp:${v}`, `nm:Notes ${v % 3}.pdf|12`]);
    expect(keys.length).toBeLessThanOrEqual(MOST_KEYS);
    expect(keys).toContain('id:abc');
    expect(keys.slice(0, 3)).toEqual(['id:abc', 'fx:200', 'fp:200']);
    await put('books', book('id:abc', keys));
    expect((await findBook(['fx:200', 'fp:200', 'nm:Notes 2.pdf|12']))?.fid).toBe('id:abc');
  });
});
