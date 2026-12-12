// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { quantities, disagreements, byYear, screening } from '../src/research/analyze';
import { checkCitations } from '../src/research/check-cites';
import { fromOpenAlex, merge } from '../src/research/search';
import { bibliographyHtml } from '../src/research/write-cite';
import { citeField } from '../src/research/cite-field';

const F = (ev: object[], settled = false) => ({ id: 'f', text: 'x', ev, topics: [], created: 0, updated: 0, settled }) as never;
describe('numbers across sources', () => {
  it('reads quantities with units', () => {
    expect(quantities('latency below 1 ms with 99.9999 % reliability, 10 Gbps and $1,200').map(q => [q.value, q.unit])).toEqual([[1, 'ms'], [99.9999, '%'], [10, 'Gbps'], [1200, 'USD']]);
    expect(quantities('Table 3 and 2022')).toEqual([]);
  });
  it('flags two sources giving different values in one unit, not rounding or a settled finding', () => {
    expect(disagreements(F([{ ref: 'a', quote: 'below 1 ms' }, { ref: 'b', quote: 'about 2 ms was enough' }]))[0]).toMatchObject({ unit: 'ms' });
    expect(disagreements(F([{ ref: 'a', quote: '100 ms' }, { ref: 'b', quote: '102 ms' }]))).toEqual([]);
    expect(disagreements(F([{ ref: 'a', quote: '1 ms' }, { ref: 'a', quote: '5 ms' }]))).toEqual([]);
    expect(disagreements(F([{ ref: 'a', quote: '1 ms' }, { ref: 'b', quote: '2 ms' }], true))).toEqual([]);
    expect(disagreements(F([{ ref: 'a', quote: '1 ms' }, { ref: 'b', quote: '2 ms', against: true }]))).toEqual([]);
  });
  it('counts sources by year, filling the gaps', () => {
    expect(byYear([{ tag: 'a', year: '2019' }, { tag: 'b', year: '2021' }, { tag: 'c', year: '' }])).toEqual({ years: [{ year: 2019, tags: ['a'] }, { year: 2020, tags: [] }, { year: 2021, tags: ['b'] }], undated: 1 });
  });
  it('counts a screening', () => {
    expect(screening([{ screen: 'in' }, { screen: 'out', why: 'Too old' }, { screen: 'out', why: 'Too old' }, {}])).toMatchObject({ found: 4, screened: 3, kept: 1, left: 2, todo: 1, reasons: [['Too old', 2]] });
  });
});

describe('citations checked', () => {
  const srcs = [{ tag: 'a', author: 'Smith, A', title: 'Alpha', year: '2020' }, { tag: 'b', author: 'Lee, B', title: 'Beta', year: '' }];
  const span = (tag: string) => `<span data-cite="${citeField([{ tag }])}">x</span>`;
  it('finds a missing work, a mark, a missing list and no year', () => {
    const r = checkCitations(`<p>One ${span('a')} two ${span('zz')} three ${span('b')} [needs a source].</p>`, srcs, 'apa', '[needs a source]');
    expect(r.issues.map(i => i.id)).toEqual(['broken', 'needs', 'nolist', 'noyear']);
  });
  it('a list written by the style is fine; one out of order is stale; one missing a work says so', () => {
    const body = `<p>${span('b')} ${span('a')}</p>`;
    expect(checkCitations(body + bibliographyHtml(srcs, 'ieee', ['b', 'a']), srcs, 'ieee', '[x]').issues).toEqual([{ id: 'noyear', level: 'look', n: 1, tags: ['b'] }]);
    expect(checkCitations(body + bibliographyHtml(srcs, 'ieee', ['a', 'b']), srcs, 'ieee', '[x]').issues.map(i => i.id)).toContain('stale');
    expect(checkCitations(body + bibliographyHtml(srcs.slice(0, 1), 'apa', ['a']), srcs, 'apa', '[x]').issues.map(i => i.id)).toContain('unlisted');
  });
});

describe('found papers', () => {
  it('reads an OpenAlex work and merges it with Crossref by DOI', () => {
    const oa = fromOpenAlex({ display_name: 'Deep learning', authorships: [{ author: { display_name: 'Yann LeCun' } }], publication_year: 2015, type: 'article', doi: 'https://doi.org/10.1038/nature14539', primary_location: { source: { display_name: 'Nature' } }, biblio: { volume: '521', first_page: '436', last_page: '444' }, cited_by_count: 70000, open_access: { oa_url: 'https://example.org/x.pdf' } }, [])!;
    expect(oa.ref).toMatchObject({ author: 'LeCun, Yann', container: 'Nature', pages: '436–444', doi: '10.1038/nature14539', year: '2015' });
    const cr = { ref: { tag: 'LeC15', author: 'LeCun, Yann', title: 'Deep learning', year: '2015', doi: '10.1038/NATURE14539', issue: '7553' }, from: ['crossref'] as ('crossref' | 'openalex')[] };
    const m = merge([[cr], [oa]]);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ cited: 70000, oa: 'https://example.org/x.pdf', from: ['crossref', 'openalex'] });
    expect(m[0].ref).toMatchObject({ issue: '7553', volume: '521' });
  });
});

describe('timeline years as written', () => {
  it('2020a, 2020-05 and c. 1850 have years; years sort by number', async () => {
    const { byYear } = await import('../src/research/analyze');
    const r = byYear([{ year: '2020a', tag: 'a' }, { year: '2020-05', tag: 'b' }, { year: 'c. 1850', tag: 'c' }, { year: '', tag: 'd' }, { year: '999', tag: 'e' }] as never);
    expect(r.undated).toBe(1);
    expect(r.years.map(y => y.year)).toEqual([999, 1850, 2020]);
    expect(r.years.find(y => y.year === 2020)!.tags).toEqual(['a', 'b']);
  });
});
