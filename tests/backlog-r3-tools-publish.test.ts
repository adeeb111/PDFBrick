// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { newBook, type Chapter } from '../src/publish/book';
import { assemble, type Words } from '../src/publish/assemble';

vi.mock('../src/app/state', () => ({ state: { prefs: {} }, controller: {}, renderer: {} }));
const { bookParts } = await import('../src/publish/exports');

const W: Words = { contents: 'Contents', references: 'References', index: 'Index', appendix: 'Appendix', by: 'by' };
const ann = { tag: 'Smi22', author: 'Smith, Ann', title: 'Latency in factories', year: '2022', kind: 'article', container: 'Networks' };
const bob = { tag: 'Doe19', author: 'Doe, Bob', title: 'Footnoted only', year: '2019', kind: 'book', publisher: 'Pub' };
const chapter: Chapter = {
  id: 'a', title: 'A', updated: 1, sources: [ann, bob],
  html: '<h1>One</h1><p>Main text<span data-fn="1"></span> and <span data-cite="CITATION Smi22 \\l 1033">(Smith)</span>.</p>',
  notes: [{ id: '1', html: '<p>See <span data-cite="CITATION Doe19 \\l 1033">[9]</span>.</p>' }],
} as Chapter;

describe('Book references', () => {
  it('a work cited only in a footnote is in the reference list and numbered where its mark is (T97-2)', () => {
    const b = { ...newBook('Book'), style: 'ieee' } as ReturnType<typeof newBook>;
    const x = bookParts(b, [chapter], W);
    expect(JSON.stringify(x.refs)).toContain('Footnoted only');
    expect(JSON.stringify(x.refs)).toContain('Latency in factories');
    expect(x.parts[0].notes[0].html).toContain('[1]');
    expect(x.parts[0].html).toContain('[2]');
    const a = assemble(b, [chapter], W);
    expect(a.html).toContain('Footnoted only');
    expect(a.notes[0].html).toContain('[1]');
  });
});
