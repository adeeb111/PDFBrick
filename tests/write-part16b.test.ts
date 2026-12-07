// @vitest-environment happy-dom
// Write Part 16b: sections with their own margins, headers and page numbers (written to Word and read back), page
// numbers as roman numerals or letters, and the fixes from the second Part 16 tester (heading rows across pages,
// Word's heading rows and row heights, the spelling setting kept).
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8, zipSync, strToU8 } from 'fflate';
import { paginate, pageLabel, sections } from '../src/office/flow';
import { htmlToDocx, docxToHtml } from '../src/office/docx-io';
import { sanitizePage } from '../src/draw/model';
import { sanitizeHtml } from '../src/text/sanitize';
import type { Prim } from '../src/draw/display';

const page = { w: 595.28, h: 841.89, margin: 72 };
const run = (y: number, s: string, x = 10): Prim => ({ t: 'run', id: 'F', x, y, s, size: 10, color: '#000', font: 'F' } as Prim);
const marker = (y: number, h: number, head = 20): Prim => ({ t: 'rect', id: `__rep:${head}`, x: 0, y, w: 300, h, r: 0, stroke: '#FFFFFF', fill: null, sw: 0 } as Prim);

describe('page numbers', () => {
  it('as numbers, roman numerals and letters', () => {
    expect(pageLabel(4)).toBe('4');
    expect(pageLabel(4, 'lowerRoman')).toBe('iv');
    expect(pageLabel(1994, 'upperRoman')).toBe('MCMXCIV');
    expect(pageLabel(3, 'upperLetter')).toBe('C');
    expect(pageLabel(28, 'lowerLetter')).toBe('bb');
  });
});

describe('sections', () => {
  const html = '<p>Cover</p><p data-break="1" data-sect="a4" data-sid="s1"><br></p><p>Body</p><p data-break="1" data-sect="a4-land" data-sid="s2"><br></p><p>Wide</p>';
  it('are cut with their ids', () => {
    const sc = sections(html, [595.28, 841.89]);
    expect(sc.map(s => s.sid)).toEqual([undefined, 's1', 's2']);
    expect(sc[2].size[0]).toBeGreaterThan(sc[2].size[1]);
  });
  it('keep their own margins, headers and page numbers in a Word file', () => {
    const sects = { s1: { margins: [90, 80, 90, 80] as [number, number, number, number], hf: { header: { html: '<p>Chapter one</p>' } }, start: 1, fmt: 'lowerRoman' as const } };
    const bytes = htmlToDocx(html, { ...page, hf: { header: { html: '<p>Cover head</p>' } }, pageStart: 0, sects }, 'T');
    const files = unzipSync(bytes), doc = strFromU8(files['word/document.xml']);
    expect(doc.match(/<w:sectPr>/g)?.length).toBe(3);
    expect(doc).toContain('<w:pgNumType w:fmt="lowerRoman" w:start="1"/>');
    expect(doc).toContain('<w:pgNumType w:start="0"/>');
    expect(doc).toContain('w:left="1800"');
    expect(Object.keys(files).filter(f => /word\/header[^/]*\.xml$/.test(f)).length).toBe(2);
    const back = docxToHtml(bytes);
    expect(back.page.pageStart).toBe(0);
    expect(back.page.hf?.header?.html).toContain('Cover head');
    const s1 = back.page.sects?.s1;
    expect(s1?.start).toBe(1); expect(s1?.fmt).toBe('lowerRoman');
    expect(s1?.margins).toEqual([90, 80, 90, 80]);
    expect(s1?.hf?.header?.html).toContain('Chapter one');
    expect(back.html).toContain('data-sid="s1"');
    /* the third section goes on with the second's margins and headers: nothing of its own */
    expect(back.page.sects?.s2).toBeUndefined();
  });
  it('are kept with the document when it is saved and opened again', () => {
    const pg = sanitizePage({ boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [], frames: [{ id: 'TF:1', x: 72, y: 72, w: 400, h: 20, html: '<p>x</p>', flow: { margin: 72, spell: false, lang: 'fr', pageStart: 3, pageFmt: 'upperRoman', sects: { s1: { start: 1, margins: [10, 10, 10, 10] }, 'bad id!': { start: 2 } } } }] });
    const fl = pg.frames[0].flow!;
    expect(fl.spell).toBe(false); expect(fl.lang).toBe('fr');
    expect(fl.pageStart).toBe(3); expect(fl.pageFmt).toBe('upperRoman');
    expect(Object.keys(fl.sects ?? {})).toEqual(['s1']);
  });
});

describe('heading rows across pages', () => {
  it('a table starting near the bottom of a page moves to the next with its heading', () => {
    const prims: Prim[] = [run(75, 'text'), marker(80, 200)];
    for (let k = 0; k < 10; k++) prims.push(run(80 + k * 20 + 15, k ? `row${k}` : 'HEAD'));
    const pages = paginate(prims, 0, 100);
    const p1 = (pages[0].filter(p => p.t === 'run') as { s: string }[]).map(r => r.s);
    expect(p1).toEqual(['text']);
    expect((pages[1].filter(p => p.t === 'run') as { s: string }[])[0].s).toBe('HEAD');
  });
  it('copies only the table heading, without note marks or outlines', () => {
    const prims: Prim[] = [marker(0, 400), { t: 'rect', id: '__fn:n1', x: 20, y: 10, w: 0, h: 0, r: 0, stroke: '#FFFFFF', fill: null, sw: 0 } as Prim, { ...run(15, 'HEAD', 20), outline: { level: 1, title: 'H' } } as Prim, run(15, 'beside', 400)];
    for (let k = 1; k < 20; k++) prims.push(run(k * 20 + 15, `row${k}`, 20));
    const pages = paginate(prims, 0, 100);
    const count = (f: (p: Prim) => boolean) => pages.reduce((n, pg) => n + pg.filter(f).length, 0);
    expect(count(p => p.id === '__fn:n1')).toBe(1);
    expect(count(p => p.t === 'run' && !!p.outline)).toBe(1);
    expect(count(p => p.t === 'run' && (p as { s: string }).s === 'beside')).toBe(1);
    expect(count(p => p.t === 'run' && (p as { s: string }).s === 'HEAD')).toBe(pages.length);
  });
  it('a row far too tall does not make a million pages', () => {
    expect(paginate([run(10, 'a'), { t: 'rect', id: 'x', x: 0, y: 0, w: 10, h: 1e9, r: 0, stroke: '#000', fill: '#000', sw: 1 } as Prim], 0, 700).length).toBeLessThanOrEqual(5002);
    expect(sanitizeHtml('<table><tbody><tr style="height:1000000000px"><td>a</td></tr></tbody></table>')).not.toContain('1000000000');
  });
});

describe("Word's tables", () => {
  const docx = (tbl: string) => {
    const base = unzipSync(htmlToDocx('<p>x</p>', page, 'T'));
    const doc = strFromU8(base['word/document.xml']).replace('<w:body>', `<w:body>${tbl}`);
    base['word/document.xml'] = strToU8(doc);
    return docxToHtml(zipSync(base)).html;
  };
  const row = (pr: string, s: string) => `<w:tr><w:trPr>${pr}</w:trPr><w:tc><w:p><w:r><w:t>${s}</w:t></w:r></w:p></w:tc></w:tr>`;
  it('a heading row switched off is not repeated; two heading rows are kept as two', () => {
    expect(docx(`<w:tbl>${row('<w:tblHeader w:val="0"/>', 'a')}${row('', 'b')}</w:tbl>`)).not.toContain('data-repeat');
    const two = docx(`<w:tbl>${row('<w:tblHeader/>', 'a')}${row('<w:tblHeader/>', 'b')}${row('', 'c')}</w:tbl>`);
    expect(two).toContain('data-repeat="2"');
    const xml = strFromU8(unzipSync(htmlToDocx(two, page, 'T'))['word/document.xml']);
    expect(xml.match(/<w:tblHeader\/>/g)?.length).toBe(2);
  });
  it('AutoFit and exact row heights come back', () => {
    const h = docx(`<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblLayout w:type="autofit"/></w:tblPr>${row('<w:trHeight w:val="600" w:hRule="exact"/>', 'a')}${row('<w:trHeight w:val="600" w:hRule="auto"/>', 'b')}</w:tbl>`);
    expect(h).toContain('data-fit="contents"');
    expect(h).toContain('data-hrule="exact"');
    expect(h.match(/height:40px/g)?.length).toBe(1);
    expect(strFromU8(unzipSync(htmlToDocx(h, page, 'T'))['word/document.xml'])).toContain('w:hRule="exact"');
  });
});

describe('table tools (tester G)', () => {
  let box: HTMLElement;
  const caret = (el: Node) => { const r = document.createRange(); r.selectNodeContents(el); r.collapse(true); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); };
  const across = (a: Node, b: Node) => { const r = document.createRange(); r.setStart(a, 0); r.setEndAfter(b); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); };
  const setUp = (html: string) => { document.body.innerHTML = `<div class="ork-frame" contenteditable="true">${html}</div>`; box = document.querySelector('.ork-frame')!; box.focus(); };
  it('text to a table keeps bold words and pictures, and a line break starts a row', async () => {
    const W = await import('../src/text/word');
    setUp('<p><b>bo</b>ld,<img src="data:image/png;base64,AA=="></p><p>a,b<br>c,d</p>');
    across(box.querySelectorAll('p')[0], box.querySelectorAll('p')[1]);
    expect(W.textToTable(',')).toBe(true);
    const rows = [...box.querySelectorAll('tr')].map(tr => [...tr.cells].map(c => c.innerHTML));
    expect(rows[0][0]).toBe('<b>bo</b>ld'); expect(rows[0][1]).toContain('<img');
    expect(rows.slice(1).map(r => r.join('|'))).toEqual(['a|b', 'c|d']);
  });
  it('a bold run holding the separator keeps its bold on each side', async () => {
    const W = await import('../src/text/word');
    setUp('<p><b>x,y</b></p>');
    across(box.querySelector('p')!, box.querySelector('p')!);
    W.textToTable(',');
    expect([...box.querySelectorAll('td')].map(c => c.innerHTML)).toEqual(['<b>x</b>', '<b>y</b>']);
  });
  it('list items become a table where their list was', async () => {
    const W = await import('../src/text/word');
    setUp('<p>before</p><ul><li>a,b</li><li>c,d</li></ul><p>after</p>');
    across(box.querySelectorAll('li')[0], box.querySelectorAll('li')[1]);
    W.textToTable(',');
    expect(box.querySelector('ul')).toBeNull();
    expect([...box.children].map(e => e.tagName)).toEqual(['P', 'TABLE', 'P']);
  });
  it('table to text keeps paragraphs apart and pictures', async () => {
    const W = await import('../src/text/word');
    setUp('<table><tbody><tr><td><p>one</p><p>two</p></td><td>a<br>b<img src="data:image/png;base64,AA=="></td></tr></tbody></table>');
    caret(box.querySelector('td')!);
    W.tableToText('\t');
    const p = box.querySelector('p')!;
    expect(p.innerHTML).toBe('one<br>two\ta<br>b<img src="data:image/png;base64,AA==">');
  });
  it('splitting a table ends cells merged across the cut, and the new table has no heading', async () => {
    const W = await import('../src/text/word');
    setUp('<table data-header="1" data-repeat="1"><tbody><tr><td>h</td><td>h2</td></tr><tr><td rowspan="2">A</td><td>1</td></tr><tr><td>2</td></tr></tbody></table>');
    caret([...box.querySelectorAll('td')].find(c => c.textContent === '2')!);
    W.splitTable();
    const [t1, t2] = box.querySelectorAll('table');
    expect((t1.querySelector('td[rowspan]') as HTMLTableCellElement | null)?.rowSpan ?? 1).toBe(1);
    expect(t2.rows[0].cells.length).toBe(2);
    expect(t2.rows[0].cells[1].textContent).toBe('2');
    expect(t2.dataset.repeat).toBeUndefined(); expect(t2.dataset.header).toBe('0');
  });
  it('sorting reads accents and other digits', async () => {
    const W = await import('../src/text/word');
    setUp('<table data-header="0" lang="fr"><tbody><tr><td>zèbre</td></tr><tr><td>école</td></tr><tr><td>abri</td></tr><tr><td>Éclair</td></tr></tbody></table>');
    caret(box.querySelector('td')!); W.sortTable(false);
    expect([...box.querySelectorAll('td')].map(c => c.textContent)).toEqual(['abri', 'Éclair', 'école', 'zèbre']);
    setUp('<table data-header="0"><tbody><tr><td>১০</td></tr><tr><td>৯</td></tr><tr><td>২</td></tr></tbody></table>');
    caret(box.querySelector('td')!); W.sortTable(false);
    expect([...box.querySelectorAll('td')].map(c => c.textContent)).toEqual(['২', '৯', '১০']);
  });
});

describe('find (tester G)', () => {
  it('wildcards never take long, never match nothing, and whole words see vowel marks', async () => {
    const { findPattern, replaceInHtml, wordCount } = await import('../src/text/replace');
    const long = 'the quick brown fox jumps over the lazy dog '.repeat(45);
    const t0 = performance.now();
    expect(long.match(findPattern('*o*o*o*#', { wild: true })!)).toBeNull();
    expect(performance.now() - t0).toBeLessThan(1500);
    expect(findPattern('*', { wild: true })).toBeNull();
    expect(replaceInHtml('<p>abc</p>', findPattern('a*', { wild: true })!, 'X').html).toBe('<p>Xbc</p>');
    expect('কমা'.match(findPattern('কম', { whole: true })!)).toBeNull();
    expect('café'.match(findPattern('cafe', { whole: true })!)).toBeNull();
    const d = document.createElement('div'); d.innerHTML = '<div>one line</div><table><tbody><tr><td>cell</td></tr></tbody></table><ul><li><p>x</p></li></ul>';
    expect(wordCount(d).paras).toBe(3);
  });
});

describe('pictures text flows round', () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR42mP8z8DwnwEIGAEAGAQCAJQJ2NgAAAAASUVORK5CYII=';
  it('go to Word anchored with square wrapping, and come back on their side', async () => {
    const P = await import('../src/text/picture');
    document.body.innerHTML = `<p><img src="${png}" style="width:100px">Text</p>`;
    const img = document.querySelector('img')!;
    P.setWrap(img, 'right');
    expect(img.style.float).toBe('right');
    const xml = strFromU8(unzipSync(htmlToDocx(document.body.innerHTML, page, 'T'))['word/document.xml']);
    expect(xml).toMatch(/<wp:anchor\b[^>]*>.*<wp:align>right<\/wp:align>.*<wp:wrapSquare wrapText="bothSides"\/><wp:docPr/);
    const back = docxToHtml(htmlToDocx(document.body.innerHTML, page, 'T')).html;
    expect(back).toContain('data-wrap="right"');
    expect(back).toContain('float:right');
    P.setWrap(img, 'inline');
    expect(img.dataset.wrap).toBeUndefined(); expect(img.style.float).toBe('');
  });
  it('a float other than left or right is not kept', () => {
    expect(sanitizeHtml('<p><img src="data:image/png;base64,AA==" style="float:inherit"></p>')).not.toContain('float');
  });
});

describe('formatting changes tracked in Word', () => {
  const withRun = (run: string) => {
    const base = unzipSync(htmlToDocx('<p>x</p>', page, 'T'));
    base['word/document.xml'] = strToU8(strFromU8(base['word/document.xml']).replace(/<w:body>[\s\S]*?(<w:sectPr)/, `<w:body><w:p>${run}</w:p>$1`));
    return zipSync(base);
  };
  const run = '<w:r><w:rPr><w:i/><w:rPrChange w:id="5" w:author="Ana" w:date="2026-01-02T03:04:05Z"><w:rPr><w:b/></w:rPr></w:rPrChange></w:rPr><w:t>word</w:t></w:r>';
  it('are read with who made them and what the words were, and written back', () => {
    const h = docxToHtml(withRun(run)).html;
    expect(h).toMatch(/<span data-rev="fmt" data-was="\*,b" data-author="Ana" data-date="2026-01-02T03:04:05Z">/);
    const xml = strFromU8(unzipSync(htmlToDocx(h, page, 'T'))['word/document.xml']);
    expect(xml).toMatch(/<w:i\/><w:iCs\/>[\s\S]*<w:rPrChange w:id="\d+" w:author="Ana" w:date="2026-01-02T03:04:05Z"><w:rPr><w:b\/><\/w:rPr><\/w:rPrChange><\/w:rPr>/);
  });
  it('Reject gives the words back their formatting; Accept keeps the new', async () => {
    const T = await import('../src/office/track');
    const h = docxToHtml(withRun(run)).html;
    const d = document.createElement('div'); d.innerHTML = h; document.body.append(d);
    expect(T.count(d)).toBe(1);
    T.decide(d, false, true);
    expect(d.querySelector('[data-rev]')).toBeNull();
    expect(d.innerHTML).toContain('font-weight: 700'); expect(d.innerHTML).not.toContain('italic');
    d.innerHTML = h; T.decide(d, true, true);
    expect(d.innerHTML).toContain('italic'); expect(d.querySelector('[data-rev]')).toBeNull();
  });
});

describe("styles of the document's own", () => {
  it('go to Word as real styles and come back with their look', () => {
    const styles = [{ id: 'Callout', name: 'Callout <x>', css: 'font-size:14px;color:#A6321F;font-weight:700;text-align:center' }];
    const bytes = htmlToDocx('<p data-style="normal" data-pstyle="Callout" style="font-size:14px;color:#A6321F;font-weight:700;text-align:center">Hi</p>', { ...page, styles }, 'T');
    const st = strFromU8(unzipSync(bytes)['word/styles.xml']);
    expect(st).toContain('w:styleId="Callout"><w:name w:val="Callout &lt;x&gt;"/>');
    expect(strFromU8(unzipSync(bytes)['word/document.xml'])).toContain('<w:pStyle w:val="Callout"/>');
    const back = docxToHtml(bytes).page.styles!;
    expect(back[0].id).toBe('Callout');
    expect(back[0].css).toContain('font-weight:700'); expect(back[0].css).toContain('color:#A6321F'); expect(back[0].css).toContain('text-align:center');
  });
  it('a style read from a project is kept to plain text properties', async () => {
    const { styleCss } = await import('../src/draw/model');
    expect(styleCss('color:red;background:url(x);font-size:12px;position:fixed')).toBe('color:red;font-size:12px');
  });
});

describe('form fields (content controls)', () => {
  it('go to Word as content controls and come back as the same fields', () => {
    const html = '<p>Name <span data-cc="text" data-cc-title="Name" data-cc-tag="nm">Ana</span> pick <span data-cc="drop" data-cc-items="Red|Green &amp; blue">Red</span> on <span data-cc="date" data-cc-on="2026-03-31" data-cc-fmt="yyyy-MM-dd">2026-03-31</span> ok <span data-cc="check" data-cc-on="1">☒</span></p>';
    const bytes = htmlToDocx(html, page, 'T'), xml = strFromU8(unzipSync(bytes)['word/document.xml']);
    expect(xml).toContain('<w:alias w:val="Name"/><w:tag w:val="nm"/>');
    expect(xml).toContain('<w:listItem w:displayText="Green &amp; blue" w:value="Green &amp; blue"/>');
    expect(xml).toContain('w:fullDate="2026-03-31T00:00:00Z"');
    expect(xml).toContain('<w14:checked w14:val="1"/>');
    expect(xml).toContain('mc:Ignorable="w14"');
    const back = docxToHtml(bytes).html;
    expect(back).toMatch(/data-cc="text"[^>]*data-cc-title="Name" data-cc-tag="nm"/);
    expect(back).toContain('data-cc-items="Red|Green &amp; blue"');
    expect(back).toContain('data-cc-on="2026-03-31"');
    expect(back).toMatch(/data-cc="check" data-cc-on="1"/);
    expect(sanitizeHtml(back)).toContain('data-cc-items');
  });
});

describe('equations', () => {
  const omml = '<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup><m:r><m:t>+</m:t></m:r><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b+1</m:t></m:r></m:den></m:f></m:oMath>';
  const withP = (inner: string) => {
    const base = unzipSync(htmlToDocx('<p>x</p>', page, 'T'));
    base['word/document.xml'] = strToU8(strFromU8(base['word/document.xml']).replace(/<w:body>[\s\S]*?(<w:sectPr)/, `<w:body><w:p>${inner}</w:p>$1`));
    return zipSync(base);
  };
  it('are shown with their raised parts and fractions, and go back as Word wrote them', () => {
    const h = docxToHtml(withP(omml)).html;
    expect(h).toMatch(/<span data-eq="[^"]+"[^>]*>x<sup>2<\/sup>\+a\/\(b\+1\)<\/span>/);
    const xml = strFromU8(unzipSync(htmlToDocx(h, page, 'T'))['word/document.xml']);
    expect(xml).toContain('<m:f><m:num><m:r><m:t>a</m:t></m:r></m:num>');
  });
  it('one changed or typed here is written from what is shown', async () => {
    const { linearHtml } = await import('../src/office/omml');
    expect(linearHtml('x^2+y_1=z^{10}')).toBe('x<sup>2</sup>+y<sub>1</sub>=z<sup>10</sup>');
    const xml = strFromU8(unzipSync(htmlToDocx(`<p><span data-eq="">${linearHtml('E=mc^2')}</span></p>`, page, 'T'))['word/document.xml']);
    expect(xml).toContain('<m:oMath><m:r><m:t xml:space="preserve">E=m</m:t></m:r><m:sSup><m:e><m:r><m:t xml:space="preserve">c</m:t></m:r></m:e><m:sup><m:r><m:t xml:space="preserve">2</m:t></m:r></m:sup></m:sSup></m:oMath>');
    const h = docxToHtml(withP(omml)).html.replace('<sup>2</sup>', '<sup>3</sup>');
    const xml2 = strFromU8(unzipSync(htmlToDocx(h, page, 'T'))['word/document.xml']);
    expect(xml2).toContain('<m:sup><m:r><m:t>3</m:t></m:r></m:sup>');
    expect(xml2).toContain('<m:f><m:num><m:r><m:t>a</m:t></m:r></m:num>');
  });
});

describe('citations and sources', () => {
  const src = { tag: 'Smi20', author: 'Smith, Ann; Lee, Bo', title: 'Networks & Things', year: '2020', publisher: 'Acme' };
  it('words and bibliography lines as APA writes them', async () => {
    const S = await import('../src/office/sources');
    expect(S.citeText(src)).toBe('(Smith & Lee, 2020)');
    expect(S.bibHtml(src)).toBe('Smith, A., &amp; Lee, B. (2020). <i>Networks &amp; Things</i>. Acme.');
    expect(S.newTag({ author: 'Smith, A', title: '', year: '2020' }, ['Smi20'])).toBe('Smi20a');
  });
  it('go to Word as citation fields and sources, and come back', () => {
    const bytes = htmlToDocx('<p>As said <span data-cite="CITATION Smi20 \\l 1033">(Smith &amp; Lee, 2020)</span>.</p>', { ...page, sources: [src] }, 'T');
    const files = unzipSync(bytes), xml = strFromU8(files['word/document.xml']);
    expect(xml).toContain('<w:instrText xml:space="preserve"> CITATION Smi20 \\l 1033 </w:instrText>');
    expect(strFromU8(files['customXml/item1.xml'])).toContain('<b:Tag>Smi20</b:Tag>');
    expect(strFromU8(files['word/_rels/document.xml.rels'])).toContain('Target="../customXml/item1.xml"');
    const back = docxToHtml(bytes);
    expect(back.html).toContain('<span data-cite="CITATION Smi20 \\l 1033">(Smith &amp; Lee, 2020)</span>');
    expect(back.page.sources).toEqual([{ ...src, kind: 'book' }]);
  });
});

describe('Part 16b tester J fixes', () => {
  it('a section starting with a paragraph made a heading stays a section', async () => {
    const W = await import('../src/text/word');
    document.body.innerHTML = '<div class="ork-frame" contenteditable="true"><p>a</p><p data-style="normal" data-break="1" data-sect="a4" data-sid="s1">Chapter</p></div>';
    const box = document.querySelector<HTMLElement>('.ork-frame')!; box.focus();
    const p = box.querySelectorAll('p')[1], r = document.createRange(); r.selectNodeContents(p); r.collapse(true); getSelection()!.removeAllRanges(); getSelection()!.addRange(r);
    W.setStyle('h1');
    const h = box.querySelector('h1')!;
    expect(h.dataset.sid).toBe('s1'); expect(h.dataset.sect).toBe('a4'); expect(h.dataset.break).toBe('1');
    expect(sections(box.innerHTML, [595, 842]).length).toBe(2);
  });
  it('an unclosed brace keeps its last character; citation tags stay plain', async () => {
    const { linearHtml } = await import('../src/office/omml');
    expect(linearHtml('x^{abc')).toBe('x<sup>abc</sup>');
    const S = await import('../src/office/sources');
    const taken = ['Smi20', ...'abcdefghijklmnopqrstuvwxyz'.split('').map(c => `Smi20${c}`)];
    expect(S.newTag({ author: 'Smith, A', title: '', year: '2020' }, taken)).toBe('Smi20_27');
    expect(S.bibHtml({ tag: 'x', author: 'Smith,', title: 'T', year: '2020' })).toBe('Smith (2020). <i>T</i>.');
  });
  it('a date that does not exist is not written as one', async () => {
    const { realDate } = await import('../src/office/docx-io');
    expect(realDate('2026-02-28')).toBe(true); expect(realDate('2026-02-30')).toBe(false);
    const xml = strFromU8(unzipSync(htmlToDocx('<p><span data-cc="date" data-cc-on="2026-02-30">x</span></p>', page, 'T'))['word/document.xml']);
    expect(xml).not.toContain('fullDate');
  });
  it('rejecting a formatting change keeps a deletion inside it looking deleted', async () => {
    const T = await import('../src/office/track');
    const d = document.createElement('div'); d.innerHTML = '<span data-rev="fmt" data-was=""><b>xx<del data-rev="1" style="color:#B42318;text-decoration-line:line-through">gone</del></b></span>'; document.body.append(d);
    const r = document.createRange(); r.setStart(d.querySelector('b')!.firstChild!, 1); r.collapse(true); getSelection()!.removeAllRanges(); getSelection()!.addRange(r);
    T.decide(d, false, false);
    expect(d.querySelector('span[data-rev]')).toBeNull();
    expect(d.querySelector('del')!.getAttribute('style')).toContain('line-through');
  });
});

describe('slides: arranging and sections', () => {
  it('aligns to each other or to the slide, spaces evenly, and orders', async () => {
    const S = await import('../src/office/slide-tools');
    const a = { x: 10, y: 0, w: 50, h: 10 }, b = { x: 100, y: 20, w: 30, h: 10 };
    S.alignItems([a, b], 'right', { w: 960, h: 540 }); expect(a.x + a.w).toBe(130); expect(b.x + b.w).toBe(130);
    const c = { x: 0, y: 0, w: 100, h: 10 }; S.alignItems([c], 'center', { w: 960, h: 540 }); expect(c.x).toBe(430);
    const r = [{ x: 0, y: 0, w: 10, h: 1 }, { x: 15, y: 0, w: 10, h: 1 }, { x: 90, y: 0, w: 10, h: 1 }];
    expect(S.distribute(r, true)).toBe(true); expect(r[1].x).toBe(45);
    const fr = ['a', 'b', 'c'].map(id => ({ id }) as never);
    expect(S.reorder(fr, new Set(['a']), 'front').map((f: { id: string }) => f.id)).toEqual(['b', 'c', 'a']);
    expect(S.reorder(fr, new Set(['c']), 'backward').map((f: { id: string }) => f.id)).toEqual(['a', 'c', 'b']);
  });
  it('scales a slide to another size, fonts too', async () => {
    const S = await import('../src/office/slide-tools');
    const p = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [{ id: 'CV:bg1', x: 0, y: 0, w: 960, h: 540, fill: '#000000' }], frames: [{ id: 'TF:1', x: 100, y: 100, w: 200, h: 50, html: '<p style="font-size:24px">a</p>' }] };
    S.scalePage(p as never, 0.75, 0, 67.5, { w: 720, h: 540 });
    expect(p.frames[0].x).toBe(75); expect(p.frames[0].html).toContain('font-size:18px');
    expect(p.covers[0]).toMatchObject({ x: 0, y: 0, w: 720, h: 540 });
  });
  it('backgrounds, hidden slides and sections go to PowerPoint and back', async () => {
    const { slidesToPptx, pptxToSlides } = await import('../src/office/pptx-io');
    const blank = (extra: object) => ({ boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [], ...extra });
    const bytes = slidesToPptx([blank({ section: 'Intro', covers: [{ id: 'CV:bgx', x: 0, y: 0, w: 960, h: 540, fill: '#1F3A5F' }] }), blank({ hidden: true }), blank({ section: 'End' })] as never, { w: 960, h: 540 }, 'T');
    const files = unzipSync(bytes);
    expect(strFromU8(files['ppt/slides/slide1.xml'])).toContain('<p:bg><p:bgPr><a:solidFill><a:srgbClr val="1F3A5F"/>');
    expect(strFromU8(files['ppt/slides/slide2.xml'])).toContain('show="0"');
    expect(strFromU8(files['ppt/presentation.xml'])).toMatch(/<p14:section name="Intro"[^>]*><p14:sldIdLst><p14:sldId id="256"\/><p14:sldId id="257"\/>/);
    const back = pptxToSlides(bytes);
    expect(back.slides[0].section).toBe('Intro'); expect(back.slides[2].section).toBe('End');
    expect(back.slides[1].hidden).toBe(true);
    expect(back.slides[0].covers.some(c => c.fill.toUpperCase() === '#1F3A5F')).toBe(true);
  });
});

describe('Part 16b tester I fixes', () => {
  it('an equation holding Word elements other than run properties is made again', async () => {
    const { keptOmml, storeOmml } = await import('../src/office/omml');
    const bad = '<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><m:r><m:t>x</m:t></m:r><w:p><w:r><w:t>y</w:t></w:r></w:p></m:oMath>';
    const el = document.createElement('span'); el.innerHTML = 'xy';
    expect(keptOmml(storeOmml(bad), el)).toBeNull();
    const ok = '<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><m:r><w:rPr><w:rFonts w:ascii="Cambria Math"/></w:rPr><m:t>x</m:t></m:r></m:oMath>';
    el.innerHTML = 'x'; expect(keptOmml(storeOmml(ok), el)).toContain('w:rFonts');
  });
  it("a later section's header parts keep their names; sources drop characters XML cannot hold", async () => {
    const { hfFileOf } = await import('../src/office/docx-io');
    const bytes = htmlToDocx('<p>a</p><p data-break="1" data-sect="a4" data-sid="s1"><br></p><p>b</p>', { ...page, sects: { s1: { hf: { header: { html: '<p>H</p>' } } } } }, 'T');
    expect(Object.keys(unzipSync(bytes))).toContain(`word/${hfFileOf('s1', 'header')}`);
    const S = await import('../src/office/sources');
    expect(S.sourcesXml([{ tag: 'a', author: 'X', title: 'T\u0001', year: '1' }])).toContain('<b:Title>T</b:Title>');
  });
});

describe('charts PowerPoint keeps as its own', () => {
  it('a picture of a chart with its numbers becomes a chart part', async () => {
    const { slidesToPptx } = await import('../src/office/pptx-io');
    const spec = { type: 'bar', title: 'Sales <Q1>', data: { labels: ['a', 'b'], series: [{ name: 'S', values: [1, 2] }] } };
    const html = `<p><img src="data:image/png;base64,AA==" data-chart="${JSON.stringify(spec).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}"></p>`;
    const pg = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [], frames: [{ id: 'TF:1', x: 10, y: 10, w: 300, h: 180, html }] };
    const files = unzipSync(slidesToPptx([pg] as never, { w: 960, h: 540 }, 'T'));
    const chart = strFromU8(files['ppt/charts/chart1.xml']);
    expect(chart).toContain('<c:barDir val="col"/>'); expect(chart).toContain('Sales &lt;Q1&gt;'); expect(chart).toContain('<c:pt idx="1"><c:v>2</c:v></c:pt>');
    expect(strFromU8(files['ppt/slides/slide1.xml'])).toContain('<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rIdC1"/>');
    expect(strFromU8(files['ppt/slides/_rels/slide1.xml.rels'])).toContain('Target="../charts/chart1.xml"');
    expect(strFromU8(files['[Content_Types].xml'])).toContain('/ppt/charts/chart1.xml');
  });
  it('a spec that does not read is a picture again', async () => {
    const { readSpec } = await import('../src/office/chart-part');
    expect(readSpec('{"type":"evil","data":{}}')).toBeNull();
    expect(readSpec('not json')).toBeNull();
  });
});

describe('deck design and footer', () => {
  it('a design sets heading and body fonts and colours; the footer is made on each slide', async () => {
    const S = await import('../src/office/slide-tools');
    const th = S.THEMES.find(x => x.name === 'Paper')!;
    const h = S.themeHtml('<h1>T</h1><p>b <span style="color:#FF0000">r</span></p>', th);
    expect(h).toMatch(/<h1 style="font-family: (&quot;|')Noto Serif(&quot;|'); color: (rgb\(166, 50, 31\)|#A6321F)/i);
    expect(h).toMatch(/<span style="color: ?(#FF0000|rgb\(255, 0, 0\))">r<\/span>/i);
    const fr = S.footerFrames('Acme <b>', true, 3, { w: 960, h: 540 });
    expect(fr.map(f => f.id)).toEqual(['FT:t3', 'FT:n3']);
    expect(fr[0].html).toContain('Acme &lt;b&gt;'); expect(fr[1].html).toContain('>3<');
  });
  it("goes into PowerPoint's theme", async () => {
    const { slidesToPptx } = await import('../src/office/pptx-io');
    const pg = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [], frames: [], theme: { name: 'Paper', head: 'Noto Serif', body: 'Noto Sans', text: '#1F2933', accent: '#A6321F', bg: '#F5F3EE' } };
    const th = strFromU8(unzipSync(slidesToPptx([pg] as never, { w: 960, h: 540 }, 'T'))['ppt/theme/theme1.xml']);
    expect(th).toContain('<a:accent1><a:srgbClr val="A6321F"/>'); expect(th).toContain('<a:majorFont><a:latin typeface="Noto Serif"/>');
  });
});

describe('Part 17 tester fixes', () => {
  it('space evenly keeps the outer boxes; text with no size is scaled', async () => {
    const S = await import('../src/office/slide-tools');
    const r = [{ x: 0, y: 0, w: 200, h: 1 }, { x: 20, y: 0, w: 10, h: 1 }, { x: 300, y: 0, w: 10, h: 1 }];
    S.distribute(r, true); expect(r[0].x).toBe(0); expect(r[2].x).toBe(300); expect(r[1].x).toBe(245);
    const p = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [], frames: [{ id: 'TF:1', x: 0, y: 0, w: 100, h: 20, html: '<p>a</p><p style="margin-left:40px">b</p>' }] };
    S.scalePage(p as never, 0.5, 0, 0, { w: 480, h: 270 });
    expect(p.frames[0].html).toContain('font-size: 5.5px'); expect(p.frames[0].html).toMatch(/margin-left: ?20px/);
  });
  it('a chart spec with objects where text goes is a picture again; a scatter of one series has x values', async () => {
    const { readSpec, chartPart } = await import('../src/office/chart-part');
    expect(() => readSpec('{"type":"bar","title":{"toString":1},"data":{"labels":[{"toString":1}],"series":[{"name":{"a":1},"values":[1]}]}}')).not.toThrow();
    const xml = chartPart({ type: 'scatter', title: '', data: { labels: ['1', '2', '3'], series: [{ name: 'y', values: [4, 5, 6] }] } });
    expect(xml).toContain('<c:xVal>'); expect(xml).toContain('<c:pt idx="2"><c:v>3</c:v></c:pt>');
  });
  it('saving into an original deck keeps a new background, hidden slide, sections, size and chart', async () => {
    const { slidesToPptx } = await import('../src/office/pptx-io');
    const { mergePptx } = await import('../src/office/package');
    const blank = (extra: object) => ({ boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [], ...extra });
    const orig = slidesToPptx([blank({}), blank({})] as never, { w: 960, h: 540 }, 'O');
    const spec = { type: 'bar', title: 'T', data: { labels: ['a'], series: [{ name: 'S', values: [1] }] } };
    const chartFrame = { id: 'TF:1', x: 10, y: 10, w: 300, h: 180, html: `<p><img src="data:image/png;base64,AA==" data-chart="${JSON.stringify(spec).replace(/"/g, '&quot;')}"></p>` };
    const pages = [blank({ section: 'Intro', hidden: true, covers: [{ id: 'CV:bgx', x: 0, y: 0, w: 720, h: 540, fill: '#1F3A5F' }], frames: [chartFrame] }), blank({})];
    const fresh = slidesToPptx(pages as never, { w: 720, h: 540 }, 'O');
    const m = unzipSync(mergePptx(orig, fresh, [{ slide: 'ppt/slides/slide1.xml', changed: true, section: 'Intro' }, { slide: 'ppt/slides/slide2.xml', changed: false }]));
    const s1 = strFromU8(m['ppt/slides/slide1.xml']), pres = strFromU8(m['ppt/presentation.xml']);
    expect(s1).toMatch(/<p:sld [^>]*show="0"/); expect(s1).toContain('<a:srgbClr val="1F3A5F"/>');
    expect(pres).toContain('<p:sldSz cx="9144000" cy="6858000"'); expect(pres).toContain('<p14:section name="Intro"');
    const rel = strFromU8(m['ppt/slides/_rels/slide1.xml.rels']);
    const chartPartName = /Target="\.\.\/charts\/([^"]+)"/.exec(rel)?.[1];
    expect(chartPartName).toBeTruthy(); expect(m[`ppt/charts/${chartPartName}`]).toBeTruthy();
    expect(strFromU8(m['[Content_Types].xml'])).toContain(`/ppt/charts/${chartPartName}`);
  });
});
