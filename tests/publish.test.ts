// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { unzipSync, strFromU8 } from 'fflate';
import { newBook, withLayout, cleanBook, LAYOUTS, type Chapter } from '../src/publish/book';
import { mergeSources, prepareChapter, assemble, type Words } from '../src/publish/assemble';
vi.mock('../src/app/state', () => ({ state: { prefs: {} }, controller: {}, renderer: {} }));
const { ranges, indexEntries, printMarks } = await import('../src/publish/build');
const { bookParts, epub, latex, webPage } = await import('../src/publish/exports');

const W: Words = { contents: 'Contents', references: 'References', index: 'Index', appendix: 'Appendix', by: 'by' };
const smith = { tag: 'Smi22', author: 'Smith, Ann', title: 'Latency in factories', year: '2022', kind: 'article', container: 'Networks', doi: '10.1/abc' };
const other = { tag: 'Smi22', author: 'Smith, Bob', title: 'Something else', year: '2022', kind: 'book', publisher: 'Pub' };
const ch = (id: string, html: string, sources: Chapter['sources'] = []): Chapter => ({ id, title: id, html, sources, updated: 1 });

const one = ch('a', '<h1>Floor needs</h1><p>Latency matters <span data-cite="CITATION Smi22 \\p 3 \\l 1033">(Smith)</span>.</p>'
  + '<p data-caption="1">Table 1: Latency by class</p><table><tr><td>Motion</td><td>1 ms</td></tr></table>'
  + '<p data-eqn="1">EQ <span data-eqno="1">(0)</span></p><h1>More</h1><p data-bib="1">Old list</p>', [smith]);
const two = ch('b', '<h1>Slicing</h1><p>Same work <span data-cite="CITATION Smi22 \\l 1033">(Smith)</span> and another <span data-cite="CITATION Smi22 \\l 1033">(x)</span>.</p>', [{ ...smith }, other].slice(0, 1));
const three = ch('c', '<h1>Other</h1><p>A clash <span data-cite="CITATION Smi22 \\l 1033">(Smith)</span>.</p>', [other]);

describe('book', () => {
  it('a layout sets the page, columns and type', () => {
    const b = withLayout(newBook('T'), 'paper');
    expect(b.cols).toBe(LAYOUTS.paper.cols);
    expect(b.paper.w).toBe(LAYOUTS.paper.paper.w);
  });
  it('a saved book comes back the same; junk does not', () => {
    const b = newBook('Kept', 'thesis');
    expect(cleanBook(JSON.parse(JSON.stringify(b)))?.title).toBe('Kept');
    expect(cleanBook({ nope: 1 })).toBeNull();
  });
});

describe('sources across chapters', () => {
  it('one work cited in two chapters is one entry; a different work with the same tag gets a new tag', () => {
    const { sources, rename } = mergeSources([one, two, three]);
    expect(sources.length).toBe(2);
    const newTag = rename.get('c')?.get('Smi22');
    expect(newTag).toBeTruthy();
    expect(newTag).not.toBe('Smi22');
    expect(rename.get('b')).toBeUndefined();
  });
});

describe('a chapter made ready', () => {
  const p = prepareChapter(one, '2', new Map([['Smi22', 'Smi22a']]), document);
  it('takes its first heading as the title and moves other main headings down', () => {
    expect(p.title).toBe('Floor needs');
    expect(p.html).not.toContain('<h1');
    expect(p.html).toContain('<h2');
  });
  it('numbers captions and equations by chapter, renames tags and drops its own reference list', () => {
    expect(p.html).toContain('Table 2.1: Latency by class');
    expect(p.html).toContain('(2.1)');
    expect(p.html).toContain('Smi22a');
    expect(p.html).not.toContain('Old list');
  });
});

describe('index', () => {
  it('ranges', () => {
    expect(ranges([9, 3, 4, 5])).toBe('3–5, 9');
    expect(ranges([3, 4])).toBe('3, 4');
    expect(ranges([])).toBe('');
  });
  it('finds whole words on numbered pages only, before the index', () => {
    const texts = ['latency', 'Latency here', 'lat-\n ency split', 'nolatency', 'latency', 'latency'];
    const labels = ['i', '1', '2', '3', '4', '5'];
    const { found, html } = indexEntries(['latency', 'Zebra'], texts, labels, 5);
    expect(found.latency).toBe('1, 2, 4');
    expect(found.Zebra).toBe('');
    expect(html.indexOf('>L<')).toBeLessThan(html.indexOf('>Z<'));
  });
});

describe('assembled book', () => {
  it('has a title page, contents, a section per chapter and one reference list', () => {
    const b = newBook('My book'); b.author = 'Ann';
    const a = assemble(b, [one, two], W);
    expect(a.html).toContain('My book');
    expect(a.html).toContain('data-toc');
    expect(Object.keys(a.sects).length).toBeGreaterThanOrEqual(2);
    expect(a.sources.length).toBe(1);
    expect(a.html).toContain('data-bib');
    expect(a.titles).toEqual(['Floor needs', 'Slicing']);
  });
});

describe('print marks', () => {
  it('grows the page by the bleed and the marks, with trim and bleed boxes', async () => {
    const d = await PDFDocument.create(); d.addPage([432, 648]);
    const out = await PDFDocument.load(await printMarks(await d.save(), 9, true));
    const pg = out.getPage(0);
    expect(pg.getTrimBox()).toMatchObject({ x: 0, y: 0, width: 432, height: 648 });
    expect(pg.getBleedBox()).toMatchObject({ x: -9, y: -9, width: 450, height: 666 });
    expect(pg.getMediaBox().width).toBe(432 + 2 * 27);
  });
});

describe('reflowing outputs', () => {
  const b = newBook('Book <1>'); b.terms = ['latency'];
  const x = bookParts(b, [one, two], W);
  it('an EPUB stores mimetype first and is well formed', () => {
    const bytes = epub(b, x, W);
    const files = unzipSync(bytes);
    expect(Object.keys(files)[0]).toBe('mimetype');
    expect(strFromU8(files.mimetype)).toBe('application/epub+zip');
    for (const [name, data] of Object.entries(files)) if (/\.(xhtml|opf|xml)$/.test(name)) {
      const doc = new DOMParser().parseFromString(strFromU8(data).replace(/<link[^>]*>/g, ''), 'application/xml');
      expect(doc.querySelector('parsererror'), name).toBeNull();
    }
    expect(Object.keys(files).some(n => n.endsWith('nav.xhtml'))).toBe(true);
  });
  it('the web page has the chapters, the references and the index, with no scripts', () => {
    const html = webPage(b, x, W);
    expect(html).toContain('Book &lt;1&gt;');
    expect(html).toContain('id="refs"');
    expect(html).toContain('id="index"');
    expect(html).not.toMatch(/<script/i);
  });
  it('LaTeX cites with \\cite, puts the caption in the table and the equation in its own block', () => {
    const files = unzipSync(latex(b, x));
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['main.tex', 'ch1.tex', 'ch2.tex', 'refs.bib']));
    const c1 = strFromU8(files['ch1.tex']);
    expect(c1).toContain('\\cite[3]{Smi22}');
    expect(c1).toContain('\\caption{Latency by class}');
    expect(c1).not.toContain('% Table');
    expect(c1).toContain('\\begin{equation}');
    expect(strFromU8(files['main.tex'])).toContain('\\bibliography{refs}');
  });
});

describe('EPUB pictures in notes', () => {
  it('a picture in a footnote is written as a file in the EPUB, not left as data', () => {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const c: Chapter = { ...ch('n', `<h1>Notes</h1><p>Body<sup data-fn="f1">1</sup> <img src="data:image/png;base64,${png}"></p>`), notes: [{ id: 'f1', html: `<p>See <img src="data:image/png;base64,${png}"></p>` }] };
    const b = newBook('Pics');
    const files = unzipSync(epub(b, bookParts(b, [c], W), W));
    const chap = files['OEBPS/ch1.xhtml'];
    expect(strFromU8(chap)).toContain('See <img');
    expect(strFromU8(chap)).not.toContain('data:image');
    const pics = Object.keys(files).filter(k => k.startsWith('OEBPS/img/'));
    expect(pics.length).toBe(2);
    const opf = strFromU8(files['OEBPS/content.opf']);
    for (const p of pics) expect(opf).toContain(`href="${p.slice(6)}"`);
  });
});
