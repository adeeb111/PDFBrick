import { describe, it, expect, vi } from 'vitest';
import { readBib, writeBib, bibNames } from '../src/research/bibtex';
import { readRis, readCsl, readRefs } from '../src/research/formats';
import { people, flipName, cleanRef, type Ref } from '../src/research/ref';
import { styleCtx, entry } from '../src/research/styles';

/* H9-33: a book's series */
describe('a book series', () => {
  const BIB = String.raw`@book{lncs,
  author = {Doe, Jane}, title = {Model Checking}, series = {Lecture Notes in Computer Science}, volume = {1234},
  publisher = {Springer}, address = {Berlin}, year = {2020}
}
@inproceedings{conf, author = {Lee, Bo}, title = {A paper}, booktitle = {Proc. TACAS}, series = {LNCS}, year = {2019}}`;
  it('is read from BibTeX, written back, and kept by cleanRef', () => {
    const [b, c] = readBib(BIB);
    expect(b.series).toBe('Lecture Notes in Computer Science');
    expect(b.container).toBeUndefined();
    expect(c).toMatchObject({ container: 'Proc. TACAS', series: 'LNCS' });
    const back = readBib(writeBib([b, c]));
    expect(back.map(r => r.series)).toEqual(['Lecture Notes in Computer Science', 'LNCS']);
    expect(cleanRef(b)?.series).toBe('Lecture Notes in Computer Science');
  });
  it('is read from RIS (T3, or a book\'s T2) and CSL-JSON (collection-title)', () => {
    const [r] = readRis('TY  - BOOK\nAU  - Doe, Jane\nTI  - Model Checking\nT2  - Lecture Notes in Computer Science\nPY  - 2020\nER  - \n');
    expect(r.series).toBe('Lecture Notes in Computer Science');
    const [j] = readCsl(JSON.stringify([{ id: 'x', type: 'book', title: 'T', author: [{ family: 'Doe', given: 'J' }], 'collection-title': 'Studies' }]));
    expect(j.series).toBe('Studies');
  });
  it('shows in the styles that list it', () => {
    const [b] = readBib(BIB);
    for (const st of ['ieee', 'mla', 'chicago', 'harvard'] as const) expect(entry(styleCtx(st, [b]), b)).toContain('Lecture Notes in Computer Science');
  });
});

/* H9-35: name suffixes */
describe('name suffixes', () => {
  it('BibTeX keeps Jr and III in either name order, and writes them back in BibTeX order', () => {
    expect(bibNames('King, Jr., Martin Luther and Ford, III, Henry')).toBe('King, Martin Luther, Jr.; Ford, Henry, III');
    expect(bibNames('Martin Luther King Jr. and Henry Ford III')).toBe('King, Martin Luther, Jr.; Ford, Henry, III');
    const [r] = readBib('@book{k, author = {King, Jr., Martin Luther}, title = {Why We Can\'t Wait}, year = {1964}}');
    expect(writeBib([r])).toContain('author = {King, Jr., Martin Luther}');
    expect(readBib(writeBib([r]))[0].author).toBe(r.author);
  });
  it('people() reads the suffix apart from the given names', () => {
    expect(people('King, Martin Luther, Jr.; Smith, Ann')).toEqual([{ family: 'King', given: 'Martin Luther', org: false, suffix: 'Jr.' }, { family: 'Smith', given: 'Ann', org: false }]);
    expect(flipName('Ann Smith')).toBe('Smith, Ann');
    expect(flipName('Henry Ford II')).toBe('Ford, Henry, II');
  });
  it('every style writes the suffix', () => {
    const r: Ref = { tag: 'Kin64', author: 'King, Martin Luther, Jr', title: 'Why We Can\'t Wait', year: '1964', kind: 'book', publisher: 'Harper' };
    const out = (st: 'apa' | 'ieee' | 'mla' | 'chicago' | 'harvard') => entry(styleCtx(st, [r]), r);
    expect(out('apa')).toContain('King, M. L., Jr.');
    expect(out('ieee')).toContain('M. L. King Jr.');
    expect(out('mla')).toContain('King, Martin Luther, Jr.');
    expect(out('chicago')).toContain('King, Martin Luther, Jr.');
    expect(out('harvard')).toContain('King, M. L., Jr.');
    const csl = readCsl(JSON.stringify([{ id: 'k', type: 'book', title: 'T', author: [{ family: 'King', given: 'Martin Luther', suffix: 'Jr.' }] }]));
    expect(csl[0].author).toBe('King, Martin Luther, Jr.');
  });
});

/* T44-10, T44-11: a reference file cut short inside its last entry */
describe('a reference file cut short', () => {
  it('BibTeX: the last entry, cut inside a value or before its closing brace, is reported', () => {
    const cut: string[] = [];
    const rs = readBib('@article{a, title = {Whole}, author = {A, B}, year = {2020}}\n@article{b, title = {Cut}, author = {C, D}, journal = {Jour', [], cut);
    expect(rs.map(r => r.tag)).toEqual(['a', 'b']);
    expect(cut).toEqual(['b']);
    const cut2: string[] = [];
    readBib('@article{c, title = {Cut}, author = {C, D},\n', [], cut2);
    expect(cut2).toEqual(['c']);
    const none: string[] = [];
    readBib('@article{a, title = {Whole}, author = {A, B}}\n', [], none);
    expect(none).toEqual([]);
  });
  it('RIS: a last entry with no ER is reported; a whole file is not', () => {
    const cut: string[] = [];
    const rs = readRis('TY  - JOUR\nTI  - One\nAU  - A, B\nER  - \nTY  - JOUR\nTI  - Two\nAU  - C, D\n', [], cut);
    expect(rs).toHaveLength(2);
    expect(cut).toEqual([rs[1].tag]);
    const none: string[] = [];
    readRefs('TY  - JOUR\nTI  - One\nAU  - A, B\nER  - \n', [], none);
    expect(none).toEqual([]);
  });
  it('addText says how many added sources were cut short', async () => {
    vi.resetModules();
    const saved: unknown[] = [];
    vi.doMock('../src/research/library', () => ({ sources: async () => [], saveSource: async (s: unknown) => { saved.push(s); return true; }, keepFile: async () => true }));
    const A = await import('../src/research/add');
    const r = await A.addText('@article{a, title = {Whole}, author = {A, B}}\n@article{b, title = {Cut}, author = {C, D}, journal = {Jour');
    expect([r.added.length, r.cut]).toEqual([2, 1]);
    vi.doUnmock('../src/research/library');
  });
});

/* H9-29: a PDF too large to keep */
describe('a PDF over 150 MB', () => {
  it('is added with notKept set and its place kept, and its bytes are not stored', async () => {
    vi.resetModules();
    const saved: Record<string, unknown>[] = [], kept: unknown[] = [];
    vi.doMock('../src/research/library', () => ({ sources: async () => [], saveSource: async (s: Record<string, unknown>) => { saved.push(s); return true; }, keepFile: async (f: unknown) => { kept.push(f); return true; } }));
    vi.doMock('../src/reader/store', () => ({ keysFor: async () => ['fid-big'] }));
    vi.doMock('../src/engine/text-chars', () => ({ charRunsOf: async () => null, closeChars: () => {} }));
    const A = await import('../src/research/add');
    /* (a large file is a view with a large length: the bytes themselves are never read past the header) */
    const big = new Uint8Array(16);
    Object.defineProperty(big, 'length', { value: A.MAX_KEEP + 1 });
    const r = await A.addPdf({ name: 'huge.pdf', bytes: big, path: 'C:/papers/huge.pdf' });
    expect(r.source).toMatchObject({ notKept: true, path: 'C:/papers/huge.pdf' });
    expect(kept).toHaveLength(0);
    const small = await A.addPdf({ name: 'small.pdf', bytes: new Uint8Array(16) });
    expect(small.source.notKept).toBeUndefined();
    expect(kept).toHaveLength(1);
    const { cleanSource } = await vi.importActual<typeof import('../src/research/library')>('../src/research/library');
    expect(cleanSource({ ...r.source })?.notKept).toBe(true);
    vi.doUnmock('../src/research/library'); vi.doUnmock('../src/reader/store'); vi.doUnmock('../src/engine/text-chars');
  /* (loading pdf-lib and the add module afresh takes a while when many test files run at once) */
  }, 30_000);
});
