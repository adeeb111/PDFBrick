import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {} }));
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: () => {} }));
vi.mock('../src/app/native', () => ({ isTauri: () => false, readPaths: async () => [] }));
const { findIn, MORE_CAP } = await import('../src/search/folders');

const file = (name: string, ...pages: string[]) => ({ name, units: pages.map((text, i) => ({ where: `Page ${i + 1}`, page: i + 1, text })) });

describe('folder search', () => {
  it('shows up to 5 places per file and counts the rest', () => {
    const res = findIn([file('a.pdf', 'cat cat', 'no', 'cat', 'cat', 'cat', 'cat cat cat')], 'cat', false, false);
    expect(res).toHaveLength(1);
    expect(res[0].hits.map(h => h.u.page)).toEqual([1, 3, 4, 5, 6]);
    expect(res[0].hits[0]).toMatchObject({ at: 0, len: 3 });
    /* one more on page 1, two more on page 6 */
    expect(res.more).toBe(3);
  });

  it('matches case only when asked, and patterns', () => {
    expect(findIn([file('a.pdf', 'Cat')], 'cat', false, true)).toHaveLength(0);
    expect(findIn([file('a.pdf', 'Cat')], 'cat', false, false)).toHaveLength(1);
    const r = findIn([file('a.pdf', 'order 12345 here')], '\\d{5}', true, false);
    expect(r[0].hits[0]).toMatchObject({ at: 6, len: 5 });
    expect(() => findIn([], '(', true, false)).toThrow('That pattern is not valid.');
  });

  it('skips empty matches and finds the file name', () => {
    expect(findIn([file('a.pdf', 'abc')], 'x*', true, false)).toHaveLength(0);
    const r = findIn([file('invoice.pdf', 'nothing')], 'invoice', false, false);
    expect(r[0].hits[0].u.where).toBe('File name');
  });

  it('stops counting the places not shown past the cap', () => {
    const res = findIn([file('a.pdf', 'x '.repeat(5000))], 'x', false, false);
    expect(res[0].hits).toHaveLength(1);
    expect(res.more).toBe(MORE_CAP + 1);
  });
});
