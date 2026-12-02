// 0.7.1 production test fixes in reading, search, compare and inspect.
import { describe, it, expect } from 'vitest';
import { joinSplitWords, joinedWithMap } from '../src/search/split-words';
import { pieces, isPageNumber, withoutFurniture } from '../src/app/aloud-text';
import { words, alignPages } from '../src/inspect/diff';

describe('words split by a line-end hyphen (PT-248)', () => {
  it('joins the marker PDFium puts in place of the hyphen and line end', () => {
    expect(joinSplitWords('an exam￾ple of a split word')).toBe('an example of a split word');
    expect(joinSplitWords('an exam￾\r\nple')).toBe('an example');
    expect(joinSplitWords('a net-\nwork')).toBe('a network');
    expect(joinSplitWords('well-\nKnown')).toBe('well-\nKnown');
  });
  it('maps the joined text back to the page text, with lines ending in a plain line feed', () => {
    const raw = 'one exam￾ple\r\ntwo';
    const j = joinedWithMap(raw);
    expect(j.text).toBe('one example\ntwo');
    expect(raw[j.at[j.text.indexOf('ple')]]).toBe('p');
    expect(raw[j.at[j.text.indexOf('two')]]).toBe('t');
    expect(/^two/m.test(j.text)).toBe(true);
  });
  it('read aloud and compare see the word whole', () => {
    expect(pieces('an exam￾ple of a word.')).toEqual(['an example of a word.']);
    expect(words('an exam￾ple')).toEqual(['an', 'example']);
  });
});

describe('read aloud text (PT-250, PT-251, PT-252)', () => {
  it('a full stop between digits is not a sentence end', () => {
    expect(pieces('The value is 3.14 and the next is 2.71 in total.')).toEqual(['The value is 3.14 and the next is 2.71 in total.']);
    expect(pieces('See example.com/a.b for more.')).toEqual(['See example.com/a.b for more.']);
  });
  it('sees the sentence ends of other scripts and cuts long pieces at spaces', () => {
    const ar = 'هذه هي الجملة الأولى؟ وهذه هي الجملة الثانية؟ '.repeat(10);
    const out = pieces(ar);
    expect(out.join(' ')).toBe(ar.trim());
    expect(out.every(p => p.endsWith('؟'))).toBe(true);
    const zh = '这是第一句话。这是第二句话。'.repeat(20);
    expect(pieces(zh).join('')).toBe(zh);
    const long = 'word '.repeat(120).trim();
    const cut = pieces(long);
    expect(cut.every(p => p.length <= 300 && /^word( word)*$/.test(p))).toBe(true);
    expect(cut.join(' ')).toBe(long);
  });
  it('roman page numbers are page numbers', () => {
    for (const l of ['xii', 'iv', 'Page ix', '- xl -', '12', 'XIV']) expect(isPageNumber(l)).toBe(true);
    for (const l of ['mix', 'civil', 'Index', 'vivid', '']) expect(isPageNumber(l)).toBe(false);
    expect(withoutFurniture('Body text here.\r\nxii', new Set())).toBe('Body text here.');
  });
});

describe('study cards (PT-259)', () => {
  it('fill the gap hides whole words only', async () => {
    const { hideWords } = await import('../src/reader/study');
    expect(hideWords('The art of the start is an art.', ['art'])).toBe('The _____ of the start is an _____.');
    expect(hideWords('Cats are a kind of animal.', ['a'])).toBe('Cats are _____ kind of animal.');
    expect(hideWords('C++ and AT&T', ['C++', 'at&t'])).toBe('_____ and _____');
  });
});

describe('Smart compare page pairing (PT-340)', () => {
  it('pairs long documents quickly and still finds inserted and removed pages', () => {
    const page = (i: number) => Array.from({ length: 300 }, (_, k) => `p${i}w${k % 50}`);
    const A = Array.from({ length: 600 }, (_, i) => page(i));
    const B = [...A.slice(0, 100), page(9999), ...A.slice(100, 300), ...A.slice(301)].map(w => [...w.slice(0, 299), 'changed']);
    const t = Date.now();
    const pairs = alignPages(A, B);
    expect(Date.now() - t).toBeLessThan(5000);
    expect(pairs.filter(([a, b]) => a >= 0 && b >= 0).every(([a, b]) => A[a][0] === B[b][0])).toBe(true);
    expect(pairs).toContainEqual([-1, 100]);
    expect(pairs).toContainEqual([300, -1]);
    expect(pairs.filter(([a, b]) => a >= 0 && b >= 0).length).toBe(599);
  });
});
