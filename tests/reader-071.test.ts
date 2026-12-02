// 0.7.1 production test fixes in reading, search, compare and inspect.
import { describe, it, expect } from 'vitest';
import { joinSplitWords, joinedWithMap } from '../src/search/split-words';
import { pieces, isPageNumber, withoutFurniture } from '../src/app/aloud-text';
import { words, alignPages } from '../src/inspect/diff';
import { textUnits } from '../src/search/extract';
import { zipSync, strToU8 } from 'fflate';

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

describe('folder search readers (PT-261 to PT-266, PT-370)', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const P = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const units = (name: string, bytes: Uint8Array) => textUnits(name, bytes).map(u => `${u.where}: ${u.text.trim()}`);
  it('Word: a tab is a space, and a line break stays inside its paragraph', () => {
    const docx = zipSync({ 'word/document.xml': strToU8(`<w:document ${W}><w:body><w:p><w:r><w:t>Invoice</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>Total</w:t></w:r></w:p><w:p><w:r><w:t>First line</w:t><w:br/><w:t>second line</w:t></w:r></w:p><w:p><w:r><w:t>Third paragraph</w:t></w:r></w:p></w:body></w:document>`) });
    expect(units('a.docx', docx)).toEqual(['Paragraph 1: Invoice Total', 'Paragraph 2: First line second line', 'Paragraph 3: Third paragraph']);
  });
  it('PowerPoint: slides numbered as the deck shows them', () => {
    const slide = (t: string) => strToU8(`<p:sld ${P}><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`);
    const pptx = zipSync({
      'ppt/presentation.xml': strToU8(`<p:presentation ${P}><p:sldIdLst><p:sldId id="256" r:id="rId3"/><p:sldId r:id="rId2" id="257"/></p:sldIdLst></p:presentation>`),
      'ppt/_rels/presentation.xml.rels': strToU8(`<Relationships><Relationship Id="rId2" Type="${REL}/slide" Target="slides/slide1.xml"/><Relationship Id="rId3" Type="${REL}/slide" Target="slides/slide2.xml"/></Relationships>`),
      'ppt/slides/slide1.xml': slide('closing words'), 'ppt/slides/slide2.xml': slide('title words'),
    });
    expect(units('b.pptx', pptx)).toEqual(['Slide 1: title words', 'Slide 2: closing words']);
  });
  it('Excel: sheet names through the relationships, cells whatever their attribute order', () => {
    const xlsx = zipSync({
      'xl/workbook.xml': strToU8(`<workbook xmlns:r="${REL}"><sheets><sheet name="Summary" sheetId="2" r:id="rId2"/><sheet name="Data &amp; more" sheetId="1" r:id="rId1"/></sheets></workbook>`),
      'xl/_rels/workbook.xml.rels': strToU8(`<Relationships><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/worksheet" Target="/xl/worksheets/sheet2.xml"/></Relationships>`),
      'xl/sharedStrings.xml': strToU8('<sst><si><t>apples</t></si><si><t>overview</t></si></sst>'),
      'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c s="1" r="B1" t="s"><v>1</v></c><c s="2" r="C1"><v>42</v></c></row></sheetData></worksheet>'),
      'xl/worksheets/sheet2.xml': strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>1</v></c></row></sheetData></worksheet>'),
    });
    expect(units('c.xlsx', xlsx)).toEqual(['Summary · A1: overview', 'Data & more · A1: apples', 'Data & more · B1: overview', 'Data & more · C1: 42']);
  });
  it('text in UTF-16, and XML without its tags', () => {
    const le = new Uint8Array([0xff, 0xfe, ...Array.from('hello there').flatMap(c => [c.charCodeAt(0), 0])]);
    expect(units('d.txt', le)).toEqual(['Line 1: hello there']);
    const xml = strToU8('<?xml version="1.0"?><notes><note kind="x">Fox &amp; friends &#233;t&#xE9;</note></notes>');
    expect(units('f.xml', xml)).toEqual(['Paragraph 1: Fox & friends été']);
  });
});

describe('PDF Detective and accessibility check (PT-253 to PT-256)', () => {
  const noRenderer = { withDoc: async () => { throw new Error('no renderer in this test'); } } as never;
  const finding = (sections: { id: string; findings: { title: string }[] }[], id: string) => sections.find(s => s.id === id)!.findings.map(f => f.title);
  it('a linearized file saved once is not reported as changed', async () => {
    const { investigate } = await import('../src/inspect/detective');
    // a linearization dictionary first, the first-page section ending "startxref 0 %%EOF" as linearized files do,
    // then the main cross-reference at the end
    const pdf = ['%PDF-1.7', '1 0 obj\n<< /Linearized 1 /L 900 /H [ 0 0 ] /O 4 /E 0 /N 1 /T 0 >>\nendobj',
      'xref\n1 1\n0000000009 00000 n \ntrailer\n<< /Size 6 /Root 2 0 R /Prev 700 >>\nstartxref\n0\n%%EOF',
      '2 0 obj\n<< /Type /Catalog /Pages 3 0 R >>\nendobj', '3 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj',
      '4 0 obj\n<< /Type /Page /Parent 3 0 R /MediaBox [0 0 200 200] /Contents 5 0 R >>\nendobj',
      '5 0 obj\n<< /Length 0 >>\nstream\n\nendstream\nendobj',
      'xref\n0 1\n0000000000 65535 f \ntrailer\n<< /Size 6 /Root 2 0 R >>\nstartxref\n700\n%%EOF\n'].join('\n');
    const s = await investigate(new TextEncoder().encode(pdf), noRenderer);
    expect(finding(s, 'revisions')[0]).toBe('Saved once');
  }, 60_000);
  it('the catalog version counts when it is later than the header', async () => {
    const { investigate } = await import('../src/inspect/detective');
    const { PDFDocument, PDFName } = await import('pdf-lib');
    const d = await PDFDocument.create(); d.addPage([200, 200]);
    d.catalog.set(PDFName.of('Version'), PDFName.of('2.0'));
    expect(finding(await investigate(await d.save(), noRenderer), 'overview')[0]).toMatch(/PDF 2\.0$/);
  });
  it('inline pictures are counted with their size, filter and place', async () => {
    const { scanPage } = await import('../src/core/content');
    const { PDFDocument, PDFName } = await import('pdf-lib');
    const d = await PDFDocument.create(); const p = d.addPage([612, 792]);
    const px = 'x'.repeat(16 * 16);
    p.node.set(PDFName.of('Contents'), d.context.register(d.context.stream(`q 200 0 0 200 100 192 cm BI /W 16 /H 16 /CS /G /BPC 8 /F /Fl ID ${px} EI Q`)));
    const im = scanPage(d, p).images;
    expect(im).toHaveLength(1);
    expect(im[0]).toMatchObject({ ref: null, pxW: 16, pxH: 16, filter: 'FlateDecode', x: 100, y: 400, w: 200, h: 200 });
  });
  it('fonts used in form XObjects are checked', async () => {
    const { accessibility } = await import('../src/inspect/a11y');
    const { PDFDocument, StandardFonts } = await import('pdf-lib');
    const src = await PDFDocument.create(), f = await src.embedFont(StandardFonts.Helvetica);
    src.addPage([300, 300]).drawText('Words in a form XObject', { x: 20, y: 200, size: 12, font: f });
    const d = await PDFDocument.create(), [emb] = await d.embedPdf(await src.save(), [0]);
    d.addPage([300, 300]).drawPage(emb, { x: 0, y: 0 });
    const fonts = (await accessibility(await d.save(), [20])).find(x => x.check === 'Fonts')!;
    expect(fonts.level).toBe('warn');
  });
});

describe('bookmarks and page labels (PT-267, PT-268, PT-269)', () => {
  it('a bookmark still on its page keeps where on the page it opens; a moved one shows the page', async () => {
    const { nest, flatten } = await import('../src/tools/_bookmarks');
    const dest = { pageIndex: 3, zoom: { mode: 1, params: { x: 0, y: 400, zoom: 0 } }, view: [0, 400, 0] };
    const flat = flatten([{ title: 'Section', target: { type: 'destination', destination: dest } } as never]);
    expect((nest(flat)[0].target as { destination: unknown }).destination).toEqual(dest);
    flat[0].page = 5;
    expect((nest(flat)[0].target as { destination: { pageIndex: number; zoom: { mode: number } } }).destination).toMatchObject({ pageIndex: 5, zoom: { mode: 2 } });
  });
  it('Make from headings joins the pieces of one heading', async () => {
    const { headingsOn } = await import('../src/tools/_bookmarks');
    const run = (text: string, x: number, y: number, w: number, fontSize: number) => ({ text, fontSize, rect: { origin: { x, y }, size: { width: w, height: fontSize } } });
    const body = Array.from({ length: 6 }, (_, k) => run('Body text of the page goes here.', 50, 300 + k * 14, 300, 11));
    const marks = headingsOn([run('3.', 50, 100, 20, 24), run('Results', 80, 100, 90, 24), ...body.slice(0, 3),
      run('A long heading that runs over', 50, 200, 300, 24), run('onto a second line', 50, 228, 200, 24), ...body.slice(3)], 2);
    expect(marks.map(m => m.title)).toEqual(['3. Results', 'A long heading that runs over onto a second line']);
    expect(marks.every(m => m.page === 2)).toBe(true);
  });
  it('page labels follow their pages when pages are deleted or blank pages added', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const { deletePages } = await import('../src/core/ops');
    const { addBlank } = await import('../src/core/pages-more');
    const { readLabels, writeLabels } = await import('../src/core/carry');
    const d = await PDFDocument.create();
    for (let i = 0; i < 5; i++) d.addPage([200, 200]);
    writeLabels(d, [{ style: 'r', prefix: '', n: 1 }, { style: 'r', prefix: '', n: 2 }, { style: 'D', prefix: '', n: 1 }, { style: 'D', prefix: '', n: 2 }, { style: 'D', prefix: '', n: 3 }]);
    const bytes = await d.save();
    const show = async (b: Uint8Array) => (readLabels(await PDFDocument.load(b)) ?? []).map(l => (l.style ? `${l.style}${l.n}` : '-'));
    expect(await show(await deletePages([0]).run(bytes))).toEqual(['r2', 'D1', 'D2', 'D3']);
    expect(await show(await addBlank(bytes, 'start'))).toEqual(['-', 'r1', 'r2', 'D1', 'D2', 'D3']);
    expect(await show(await addBlank(bytes, 'each'))).toEqual(['r1', '-', 'r2', '-', 'D1', '-', 'D2', '-', 'D3', '-']);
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
