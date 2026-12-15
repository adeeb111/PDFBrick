// @vitest-environment happy-dom
// H9-15: a book's state does not depend on the order of its datasets; a changed one wins (the book is made again from
// the data still there) and the one not found is named. H9-30: a finding every source contradicts shows as disagreeing.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ state: { prefs: {} }, controller: { list: () => [] }, renderer: {}, refresh: () => {}, unsavedElsewhere: new Set() }));
const { bookState, toRebuild } = await import('../src/research/compile');
const { stateOf } = await import('../src/research/library');

describe('a book with one dataset gone and one changed', () => {
  const gone = { set: 'wb1|S1', was: 'aa', now: null }, changed = { set: 'wb1|S2', was: 'bb', now: 'cc' }, same = { set: 'wb1|S3', was: 'dd', now: 'dd' };
  it('is changed whichever comes first, and names the one not found', () => {
    expect(bookState([gone, changed])).toEqual({ state: 'changed', gone: ['wb1|S1'] });
    expect(bookState([changed, gone])).toEqual({ state: 'changed', gone: ['wb1|S1'] });
  });
  it('is made again', () => {
    const { state } = bookState([gone, changed]);
    const plan = toRebuild({ project: 'P', sets: [], uses: [{ id: 'book:bk', kind: 'book', state, label: '', where: '', sets: ['wb1|S1', 'wb1|S2'], book: 'bk' }] });
    expect(plan.books).toEqual(['bk']);
  });
  it('is not found with nothing changed, and up to date with all the same', () => {
    expect(bookState([same, gone])).toEqual({ state: 'broken', gone: ['wb1|S1'] });
    expect(bookState([same])).toEqual({ state: 'fresh', gone: [] });
  });
});

describe('a finding every source contradicts', () => {
  const f = (settled?: boolean) => ({ id: 'f', text: 'x', ev: [{ ref: 'a', against: true }, { ref: 'b', against: true }], topics: [], created: 0, updated: 0, ...(settled ? { settled } : {}) });
  it('shows as disagreeing until settled', () => {
    expect(stateOf(f())).toBe('disagree');
    expect(stateOf(f(true))).toBe('needs');
  });
});
