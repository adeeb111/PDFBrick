import { describe, it, expect } from 'vitest';
import { coverageOf, coverageLine, complete } from '../src/search/coverage';
import type { Listed } from '../src/search/store';

const e = (name: string, o: Partial<Listed> = {}): Listed => ({ path: `C:/d/${name}`, name, folder: 'C:/d', modified: 0, size: 1, id: 1, pages: 1, words: 10, fp: '', ...o });

describe('search coverage', () => {
  it('counts why files were not searched', () => {
    const c = coverageOf([
      e('a.pdf'), e('b.pdf'), e('scan.pdf', { words: 0 }), e('photo.jpg', { words: 0 }),
      e('locked.pdf', { unread: true, sum: { marks: { v: 'm1', x: 1 } } }),
      e('readable-locked.pdf', { sum: { marks: { v: 'm1', x: 1 } } }),
      e('no-copying.pdf', { words: 0, sum: { marks: { v: 'm2', x: 33 } } }),
      e('new.pdf', { unread: true }), e('cloud.pdf', { cloud: true, unread: true }), e('big.pdf', { slow: true }),
      e('other.pdf', { folder: 'C:/off' }),
    ], new Set(['C:/off']));
    expect(c).toEqual({ all: 10, searched: 3, locked: 1, notRead: 1, cloud: 1, slow: 1, noCopy: 1, named: 1, partly: 0, noText: 1, off: 1 });
    expect(complete(c)).toBe(false);
    const line = coverageLine(c);
    expect(line).toMatch(/Searched 3 of 10 files\./);
    expect(line).toMatch(/1 locked with a password, 1 not read yet, 1 only in the cloud, 1 too slow to read, 1 whose author does not allow copying, 1 picture, book or very large file \(by name only\)/);
    expect(line).toMatch(/1 scan has no words/);
    expect(line).toMatch(/1 file is in folders Ask leaves out/);
  });
  it('a library of scans with no words is not complete (PB-10)', () => {
    const c = coverageOf([e('a.pdf'), e('s1.pdf', { words: 0 }), e('s2.pdf', { words: 0 })]);
    expect(complete(c)).toBe(false);
    expect(coverageLine(c)).toMatch(/^Searched 1 of 3 files\. 2 scans have no words/);
  });
  it('all searched', () => {
    const c = coverageOf([e('a.pdf'), e('b.pdf')]);
    expect(complete(c)).toBe(true);
    expect(coverageLine(c)).toBe('Searched all 2 files in your folders.');
    expect(coverageLine(coverageOf([]))).toBe('No files in the folders searched.');
  });
});
