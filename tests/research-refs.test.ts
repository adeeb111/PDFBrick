import { describe, it, expect } from 'vitest';
import { readBib, writeBib, untex, bibNames } from '../src/research/bibtex';
import { readRis, readCsl, findDois, validIsbn, findIsbns, findArxiv, readRefs, sniffRefs } from '../src/research/formats';
import { flipName, initials, normDoi, refTag, cleanRef, type Ref } from '../src/research/ref';
import { styleCtx, cite, bibliography, entry } from '../src/research/styles';

const BIB = String.raw`
@string{ieeecom = "IEEE Communications Magazine"}
% a comment that is not an entry
@article{rost2016,
  author  = {Rost, Peter and Mannweiler, Christian and Michalopoulos, Diomidis S. and Sartori, Cinzia},
  title   = {{Network Slicing to Enable Scalability and Flexibility in 5G Mobile Networks}},
  journal = ieeecom,
  volume  = {55}, number = {5}, pages = {72--79},
  year    = 2017, month = may,
  doi     = {10.1109/MCOM.2017.1600920}
}
@book{tanenbaum,
  author = "Andrew S. Tanenbaum and David J. Wetherall",
  title = "Computer Networks", edition = {5}, publisher = {Pearson}, address = {Boston}, year = {2011}
}
@techreport{ts23501,
  author = {{3GPP}}, title = {System architecture for the 5{G} System}, institution = {3GPP},
  number = {TS 23.501}, year = {2023}
}
@inproceedings{m\"uller,
  author = {M{\"u}ller, J{\"o}rg and Garc\'{\i}a, Jos\'e and others},
  title = {Low latency \& reliability}, booktitle = {Proc. IEEE ICC}, pages = {1-6}, year = {2019}
}`;

describe('BibTeX', () => {
  it('reads entries: macros, months, nested braces, organisations, accents, et al. dropped', () => {
    const rs = readBib(BIB);
    expect(rs.map(r => r.tag)).toEqual(['rost2016', 'tanenbaum', 'ts23501', 'Mul19']);
    const [a, b, c, d] = rs;
    expect(a).toMatchObject({ kind: 'article', container: 'IEEE Communications Magazine', volume: '55', issue: '5', pages: '72–79', year: '2017', date: '2017-05', doi: '10.1109/MCOM.2017.1600920' });
    expect(a.title).toBe('Network Slicing to Enable Scalability and Flexibility in 5G Mobile Networks');
    expect(a.author).toBe('Rost, Peter; Mannweiler, Christian; Michalopoulos, Diomidis S.; Sartori, Cinzia');
    expect(b).toMatchObject({ kind: 'book', author: 'Tanenbaum, Andrew S.; Wetherall, David J.', edition: '5', place: 'Boston' });
    expect(c).toMatchObject({ kind: 'report', author: '3GPP', number: 'TS 23.501', title: 'System architecture for the 5G System' });
    expect(d.author).toBe('Müller, Jörg; García, José');
    expect(d.title).toBe('Low latency & reliability');
  });
  it('turns LaTeX into text', () => {
    expect(untex(String.raw`{\'E}cole Normale -- Sup\'{e}rieure \& Stra\ss e, \c{c}a`)).toBe('École Normale – Supérieure & Straße, ça');
    expect(bibNames('van der Berg, Jan and Ludwig van Beethoven and {World Health Organization}')).toBe('van der Berg, Jan; van Beethoven, Ludwig; World Health Organization');
  });
  it('writes what it reads', () => {
    const rs = readBib(BIB), back = readBib(writeBib(rs));
    expect(back.map(r => [r.tag, r.author, r.title, r.year, r.pages, r.doi])).toEqual(rs.map(r => [r.tag, r.author, r.title, r.year, r.pages, r.doi]));
    expect(writeBib(rs)).toContain('author = {{3GPP}}');
  });
  it('a backslash, tilde or caret in a title comes back as written', () => {
    const r = { tag: 'Bs99', author: 'Back\\slash, Al', title: 'C:\\temp ~ approx 2^10', year: '1999', kind: 'other' as const };
    const bib = writeBib([r]);
    expect(bib).toContain('\\textasciitilde{}');
    const [back] = readBib(bib);
    expect([back.author, back.title]).toEqual([r.author, r.title]);
    expect(untex('a~b \\~n')).toBe('a b ñ');
  });
  it('survives junk', () => {
    expect(readBib('@article{x, title = {unclosed')).toHaveLength(1);
    expect(readBib('no entries here @ at all')).toEqual([]);
  });
});

const RIS = `TY  - JOUR
AU  - Shannon, Claude E.
TI  - A mathematical theory of communication
JO  - Bell System Technical Journal
VL  - 27
IS  - 3
SP  - 379
EP  - 423
PY  - 1948
DO  - https://doi.org/10.1002/j.1538-7305.1948.tb01338.x
ER  -

TY  - ELEC
AU  - Internet Engineering Task Force
TI  - Transmission Control Protocol
UR  - https://www.rfc-editor.org/rfc/rfc9293
PY  - 2022
ER  - `;

describe('RIS and CSL-JSON', () => {
  it('reads RIS', () => {
    const [a, b] = readRis(RIS);
    expect(a).toMatchObject({ kind: 'article', author: 'Shannon, Claude E.', pages: '379–423', doi: '10.1002/j.1538-7305.1948.tb01338.x', year: '1948' });
    expect(b).toMatchObject({ kind: 'web', url: 'https://www.rfc-editor.org/rfc/rfc9293' });
  });
  it('reads a Crossref answer', () => {
    const cr = { message: { type: 'journal-article', title: ['Deep learning'], author: [{ given: 'Yann', family: 'LeCun' }, { given: 'Yoshua', family: 'Bengio' }], 'container-title': ['Nature'], volume: '521', issue: '7553', page: '436-444', DOI: '10.1038/nature14539', issued: { 'date-parts': [[2015, 5, 27]] } } };
    expect(readCsl(JSON.stringify(cr))[0]).toMatchObject({ kind: 'article', author: 'LeCun, Yann; Bengio, Yoshua', container: 'Nature', pages: '436–444', date: '2015-05-27', year: '2015' });
  });
  it('knows each format by its content', () => {
    expect(sniffRefs(BIB)).toBe('bib'); expect(sniffRefs(RIS)).toBe('ris'); expect(sniffRefs('[{"title":"x"}]')).toBe('csl'); expect(sniffRefs('hello')).toBeNull();
    expect(readRefs(RIS)).toHaveLength(2);
  });
});

describe('identifiers', () => {
  it('finds DOIs, ISBNs and arXiv ids in text', () => {
    expect(findDois('See https://doi.org/10.1109/MCOM.2017.1600920, and doi:10.1038/nature14539.')).toEqual(['10.1109/MCOM.2017.1600920', '10.1038/nature14539']);
    expect(normDoi('not a doi')).toBe('');
    expect(validIsbn('978-0-13-212695-3')).toBe(true); expect(validIsbn('978-0-13-212695-4')).toBe(false); expect(validIsbn('0-306-40615-2')).toBe(true);
    expect(findIsbns('ISBN 978-0-13-212695-3 and ISBN: 978-0-13-212695-4')).toEqual(['9780132126953']);
    expect(findArxiv('arXiv:1706.03762v5 and arXiv: hep-th/9901001')).toEqual(['1706.03762v5', 'hep-th/9901001']);
  });
  it('names', () => {
    expect(flipName('Ann Marie Smith')).toBe('Smith, Ann Marie');
    expect(flipName('Jan van der Berg')).toBe('van der Berg, Jan');
    expect(initials('Jean-Luc Ann')).toBe('J.-L. A.');
    expect(refTag({ author: 'Smith, A', title: '', year: '2020' }, ['Smi20'])).toBe('Smi20a');
    expect(cleanRef({ tag: 'bad tag', title: 'x' })).toBeNull();
    expect(cleanRef({ tag: 'a', title: 'x', doi: 'https://doi.org/10.1000/abc', url: 'javascript:alert(1)' })).toEqual({ tag: 'a', title: 'x', author: '', year: '', doi: '10.1000/abc' });
  });
});

describe('citation styles', () => {
  const refs: Ref[] = [...readBib(BIB), ...readRis(RIS)];
  const plain = (h: string) => h.replace(/<\/?i>/g, '*').replace(/&amp;/g, '&');
  it('APA 7', () => {
    const c = styleCtx('apa', refs);
    expect(cite(c, [{ tag: 'rost2016', at: '74' }])).toBe('(Rost et al., 2017, p. 74)');
    expect(cite(c, [{ tag: 'tanenbaum' }, { tag: 'Sha48' }])).toBe('(Shannon, 1948; Tanenbaum & Wetherall, 2011)');
    expect(cite(c, [{ tag: 'tanenbaum' }], { narrative: true })).toBe('Tanenbaum and Wetherall (2011)');
    expect(plain(entry(c, refs[0]))).toBe('Rost, P., Mannweiler, C., Michalopoulos, D. S., & Sartori, C. (2017). Network Slicing to Enable Scalability and Flexibility in 5G Mobile Networks. *IEEE Communications Magazine*, *55*(5), 72–79. https://doi.org/10.1109/MCOM.2017.1600920');
    expect(plain(entry(c, refs[1]))).toBe('Tanenbaum, A. S., & Wetherall, D. J. (2011). *Computer Networks* (5th ed.). Pearson.');
    expect(plain(entry(c, refs[2]))).toBe('3GPP. (2023). *System architecture for the 5G System* (TS 23.501).');
  });
  it('IEEE numbers in citation order and folds runs', () => {
    const c = styleCtx('ieee', refs, ['Sha48', 'rost2016', 'tanenbaum', 'ts23501']);
    expect(cite(c, [{ tag: 'rost2016' }])).toBe('[2]');
    expect(cite(c, [{ tag: 'ts23501' }, { tag: 'Sha48' }, { tag: 'rost2016' }, { tag: 'tanenbaum' }])).toBe('[1]–[4]');
    expect(cite(c, [{ tag: 'Sha48', at: '380' }])).toBe('[1, p. 380]');
    expect(plain(entry(c, refs[0]))).toBe('[2] P. Rost, C. Mannweiler, D. S. Michalopoulos, and C. Sartori, “Network Slicing to Enable Scalability and Flexibility in 5G Mobile Networks,” *IEEE Communications Magazine*, vol. 55, no. 5, pp. 72–79, May 2017, doi: 10.1109/MCOM.2017.1600920.');
    expect(plain(entry(c, refs[1]))).toBe('[3] A. S. Tanenbaum and D. J. Wetherall, *Computer Networks*, 5th ed. Boston: Pearson, 2011.');
    expect(bibliography(c).map(e => e.tag)).toEqual(['Sha48', 'rost2016', 'tanenbaum', 'ts23501', 'Mul19', 'Int22']);
  });
  it('MLA 9', () => {
    const c = styleCtx('mla', refs);
    expect(cite(c, [{ tag: 'tanenbaum', at: '12' }])).toBe('(Tanenbaum and Wetherall 12)');
    expect(plain(entry(c, refs[0]))).toBe('Rost, Peter, et al. “Network Slicing to Enable Scalability and Flexibility in 5G Mobile Networks.” *IEEE Communications Magazine*, vol. 55, no. 5, May 2017, pp. 72–79, https://doi.org/10.1109/MCOM.2017.1600920.');
    expect(plain(entry(c, refs[1]))).toBe('Tanenbaum, Andrew S., and David J. Wetherall. *Computer Networks*. 5th ed., Pearson, 2011.');
  });
  it('Chicago author-date', () => {
    const c = styleCtx('chicago', refs);
    expect(cite(c, [{ tag: 'rost2016', at: '74' }])).toBe('(Rost et al. 2017, 74)');
    expect(cite(c, [{ tag: 'Mul19' }])).toBe('(Müller and García 2019)');
    expect(plain(entry(c, refs[0]))).toBe('Rost, Peter, Christian Mannweiler, Diomidis S. Michalopoulos, and Cinzia Sartori. 2017. “Network Slicing to Enable Scalability and Flexibility in 5G Mobile Networks.” *IEEE Communications Magazine* 55 (5): 72–79. https://doi.org/10.1109/MCOM.2017.1600920.');
    expect(plain(entry(c, refs[1]))).toBe('Tanenbaum, Andrew S., and David J. Wetherall. 2011. *Computer Networks*. 5th ed. Boston: Pearson.');
  });
  it('Harvard', () => {
    const c = styleCtx('harvard', refs);
    expect(cite(c, [{ tag: 'Sha48', at: '379-380' }])).toBe('(Shannon, 1948, pp. 379–380)');
    expect(plain(entry(c, refs[0]))).toBe('Rost, P. *et al.* (2017) ‘Network Slicing to Enable Scalability and Flexibility in 5G Mobile Networks’, *IEEE Communications Magazine*, 55(5), pp. 72–79. Available at: https://doi.org/10.1109/MCOM.2017.1600920.');
    expect(plain(entry(c, refs[1]))).toBe('Tanenbaum, A. S. and Wetherall, D. J. (2011) *Computer Networks*. 5th edn. Boston: Pearson.');
  });
  it('tells two works by the same names in one year apart (2020a, 2020b)', () => {
    const two: Ref[] = [{ tag: 'a', author: 'Kim, Ji', title: 'Beta', year: '2020' }, { tag: 'b', author: 'Kim, Ji', title: 'Alpha', year: '2020' }];
    const c = styleCtx('apa', two);
    expect(cite(c, [{ tag: 'a' }, { tag: 'b' }])).toBe('(Kim, 2020a; Kim, 2020b)');
    expect(bibliography(c).map(e => e.tag)).toEqual(['b', 'a']);
  });
  it('escapes HTML in every field', () => {
    const c = styleCtx('apa', [{ tag: 'x', author: '<b>Evil</b>, A', title: '<img src=x onerror=alert(1)>', year: '2020', kind: 'book' }]);
    expect(entry(c, c.refs.get('x')!)).not.toMatch(/<(b|img)/);
  });
});

import { guessMeta, namesFrom } from '../src/research/meta';
describe('a paper\'s details from its first page', () => {
  const L = (text: string, size: number, y: number) => ({ text, size, y });
  const page = [
    L('IEEE TRANSACTIONS ON WIRELESS COMMUNICATIONS, VOL. 21, NO. 4, APRIL 2022', 8, 0.03),
    L('Latency-Aware Resource Allocation for', 24, 0.1),
    L('Industrial 5G Networks', 24, 0.13),
    L('Ann Smith¹, Bo Lee*² and Ji-Woo Kim³', 11, 0.18),
    L('¹University of Ottawa  ²Example Company', 9, 0.21),
    L('Abstract—Industrial control needs bounded latency. We show a scheduler that meets it for most', 9, 0.3),
    L('traffic classes in measured factories.', 9, 0.32),
    L('Index Terms—5G, URLLC, scheduling', 9, 0.35),
    L('I. INTRODUCTION', 10, 0.4),
    L('Digital Object Identifier 10.1109/TWC.2022.1234567', 7, 0.95),
  ];
  it('finds title, authors, year, DOI, abstract and keywords', () => {
    const g = guessMeta(page, { Title: 'paper_final_v3.docx', Author: 'asmith' });
    expect(g.ref).toMatchObject({ title: 'Latency-Aware Resource Allocation for Industrial 5G Networks', author: 'Smith, Ann; Lee, Bo; Kim, Ji-Woo', year: '2022', doi: '10.1109/TWC.2022.1234567', keywords: ['5G', 'URLLC', 'scheduling'] });
    expect(g.ref.abstract).toBe('Industrial control needs bounded latency. We show a scheduler that meets it for most traffic classes in measured factories.');
    expect(g.how).toMatchObject({ title: 'page', author: 'page', doi: 'page' });
    expect(g.ref).toMatchObject({ container: 'IEEE Transactions on Wireless Communications', volume: '21', issue: '4', kind: 'article' });
  });
  it('prefers real file properties and marks a creation date as a guess', () => {
    const g = guessMeta([L('Some body text with no year', 10, 0.5)], { Title: 'A Study of Things in Networks', Author: 'Ann Smith; Bo Lee', CreationDate: 'D:20190312' });
    expect(g.ref).toMatchObject({ title: 'A Study of Things in Networks', author: 'Smith, Ann; Lee, Bo', year: '2019' });
    expect(g.how).toMatchObject({ title: 'file', author: 'file', year: 'guess' });
  });
  it('reads author lines', () => {
    expect(namesFrom('A. Smith, B. J. Lee, and C. Kim')).toBe('Smith, A.; Lee, B. J.; Kim, C.');
    expect(namesFrom('Department of Electrical Engineering')).toBe('');
  });
});

import { citeField, readCiteField } from '../src/research/cite-field';
import { stateOf, citeCounts, shortName, namesLine, cleanSource, cleanFinding, matchSources } from '../src/research/library';
describe('citations in Write and findings', () => {
  it('writes and reads Word citation fields with pages and several works', () => {
    const f = citeField([{ tag: 'Smi22', at: '3' }, { tag: '3GP23' }, { tag: 'Ros17', at: '72–79' }]);
    expect(f).toBe('CITATION Smi22 \\p 3 \\m 3GP23 \\m Ros17 \\p 72–79 \\l 1033');
    expect(readCiteField(f)).toEqual([{ tag: 'Smi22', at: '3' }, { tag: '3GP23' }, { tag: 'Ros17', at: '72–79' }]);
    expect(readCiteField('CITATION Lee19 \\l 1033 \\m Kim20')).toEqual([{ tag: 'Lee19' }, { tag: 'Kim20' }]);
    expect(readCiteField('PAGE')).toEqual([]);
  });
  it('reads back a place with spaces in it (p. 3, 12, 14), also from serialised HTML', () => {
    const f = citeField([{ tag: 'Smi22', at: 'p. 3' }, { tag: 'Ros17', at: '12, 14' }]);
    expect(readCiteField(f)).toEqual([{ tag: 'Smi22', at: 'p. 3' }, { tag: 'Ros17', at: '12, 14' }]);
    /* as innerHTML writes it in an attribute */
    expect(readCiteField(f.replace(/ /g, '&nbsp;'))).toEqual([{ tag: 'Smi22', at: 'p. 3' }, { tag: 'Ros17', at: '12, 14' }]);
  });
  it('counts citations in documents', () => {
    const c = citeCounts(['<span data-cite="CITATION Smi22 \\p 3 \\m Ros17 \\l 1033">x</span> <span data-cite="CITATION Smi22 \\l 1033">y</span>']);
    expect(Object.fromEntries(c)).toEqual({ Smi22: 2, Ros17: 1 });
  });
  it('says whether a finding is backed, disputed or needs a source', () => {
    const f = (ev: object[], settled = false) => ({ id: 'a', text: 'x', ev, topics: [], created: 0, updated: 0, settled }) as never;
    expect(stateOf(f([]))).toBe('needs');
    expect(stateOf(f([{ ref: 'a' }]))).toBe('backed');
    expect(stateOf(f([{ ref: 'a' }, { ref: 'b', against: true }]))).toBe('disagree');
    expect(stateOf(f([{ ref: 'a' }, { ref: 'b', against: true }], true))).toBe('backed');
    /* (H9-30: every source says otherwise: shown as disagreeing, not as needing a source; settled, it needs one) */
    expect(stateOf(f([{ ref: 'b', against: true }]))).toBe('disagree');
    expect(stateOf(f([{ ref: 'b', against: true }], true))).toBe('needs');
  });
  it('short names and checked records', () => {
    expect(shortName({ author: 'Smith, Ann; Lee, Bo', title: 'T', year: '2022' })).toBe('Smith 2022');
    expect(namesLine('A, a; B, b; C, c; D, d')).toBe('A, B, C et al.');
    expect(cleanSource({ tag: 'x', title: 'T', topics: ['a', 3, ''], read: 'odd', check: ['title', 'BAD!'] })).toMatchObject({ tag: 'x', topics: ['a'], check: ['title'] });
    expect(cleanFinding({ id: 'f1', text: ' hi ', ev: [{ ref: 'a', against: true, clip: 'bad id!' }, { ref: 'bad tag' }] })).toMatchObject({ text: 'hi', ev: [{ ref: 'a', against: true }] });
    const ss = [cleanSource({ tag: 'a', title: 'Network slicing', author: 'Rost, P', year: '2017' })!, cleanSource({ tag: 'b', title: 'Computer networks', author: 'Tanenbaum, A', year: '2011' })!];
    expect(matchSources(ss, 'rost 2017').map(s => s.tag)).toEqual(['a']);
  });
});
