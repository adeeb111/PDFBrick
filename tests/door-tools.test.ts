// PDFBrick's own agent tools that run in the page (src/ai/door-tools.ts): pages asked by range, two files' text
// compared by page, a run's JSON handed on as data, and the facts Ask tells of a PDF.
import { describe, it, expect } from 'vitest';
import { pagesOf, diffPages, factsSaid } from '../src/ai/door-tools';
import { jsonOf } from '../src/ai/door';

describe('door tools', () => {
  it('reads pages by range, within the file', () => {
    expect(pagesOf('2-5', 4)).toEqual([2, 3, 4]);
    expect(pagesOf('1,3, 7-', 8)).toEqual([1, 3, 7, 8]);
    expect(pagesOf(undefined, 2)).toEqual([1, 2]);
    expect(() => pagesOf('two', 3)).toThrow(/not a page/);
  });
  it('compares two texts page by page', () => {
    expect(diffPages(['Welcome\nLeave: 20 days'], ['Leave: 25 days'])).toEqual([{ page: 1, gone: ['Welcome', 'Leave: 20 days'], added: ['Leave: 25 days'] }]);
    expect(diffPages(['a'], ['a'])).toEqual([]);
  });
  it("hands a run's JSON on as data, one object or one a line", () => {
    expect(jsonOf('{"ok":true,"wrote":["a.pdf"]}')).toEqual({ ok: true, wrote: ['a.pdf'] });
    expect(jsonOf('{"a":1}\n{"a":2}')).toEqual([{ a: 1 }, { a: 2 }]);
    expect(jsonOf('Wrote a.pdf')).toBeUndefined();
  });
  it('tells the facts of a PDF, each asked by its own words', () => {
    const f = factsSaid({ file: 'x.pdf', bytes: 2048, pages: 12, sizes: ['8.5 × 11 in'], encrypted: false, signed: false, fields: [], links: 0, attachments: 0, words: 460, scans: [] });
    const said = (q: string) => f.find(x => x.asked.test(q))?.said;
    expect(said('how many pages is it')).toBe('12 pages.');
    expect(said('is it signed?')).toBe('Not signed.');
    expect(said('what paper size is it')).toBe('8.5 × 11 in.');
    expect(said('how many words')).toMatch(/^460 words/);
  });
});
