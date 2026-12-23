// @vitest-environment happy-dom
// 0.7.1 PT fixes in Office files: opening Word and PowerPoint files, saving .docx and .pptx, and what the opening
// note names.
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { officeLosses } from '../src/office/losses';
import { docx, p, SECT_A4, png1, rel } from './office-make';

/* (without the marks of where each block was in the file, which saving back uses) */
/* (and the mark that says which of the file's lists a list is) */
const noOx = (h: string) => h.replace(/ data-ox="[^"]*"| data-rs="\d+-\w+\|[^"]*"/g, '');
const read = (body: string, o?: Parameters<typeof docx>[1]) => { const d = docxToHtml(docx(body + (body.includes('<w:sectPr><w:pgSz w:w="16838"') ? '' : SECT_A4), o)); return { ...d, html: noOx(d.html) }; };
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const PAGE = { w: 595, h: 842, margin: 72 };
const docXml = (html: string) => strFromU8(unzipSync(htmlToDocx(html, PAGE, 'T'))['word/document.xml']);
const numXml = (html: string) => strFromU8(unzipSync(htmlToDocx(html, PAGE, 'T'))['word/numbering.xml']);
const roundTrip = (html: string) => noOx(docxToHtml(htmlToDocx(html, PAGE, 'T')).html);

const decimalAbs = '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>'
  + '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>'
  + '<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%2."/></w:lvl></w:abstractNum>';
const NUMBERING = decimalAbs + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>';
const li = (t: string, lvl = 0, num = 1) => p(t, `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${num}"/></w:numPr>`);

describe('Word files open with all their text', () => {
  it('PT-001 text in content controls, simple fields, right-to-left groups and moved text is kept', () => {
    const h = read('<w:p><w:r><w:t xml:space="preserve">Date: </w:t></w:r><w:sdt><w:sdtPr/><w:sdtContent><w:r><w:t>12 March 2024</w:t></w:r></w:sdtContent></w:sdt></w:p>'
      + '<w:p><w:r><w:t xml:space="preserve">See section </w:t></w:r><w:fldSimple w:instr=" REF _Ref1 \\h "><w:r><w:t>4.2</w:t></w:r></w:fldSimple></w:p>'
      + '<w:p><w:dir w:val="rtl"><w:r><w:t>rtl run</w:t></w:r></w:dir></w:p>'
      + '<w:p><w:moveTo w:id="1" w:author="a"><w:r><w:t>moved here</w:t></w:r></w:moveTo><w:moveFrom w:id="2" w:author="a"><w:r><w:t>moved away</w:t></w:r></w:moveFrom></w:p>').html;
    /* 1.1: moved-away text is kept as a tracked deletion (shown struck through until accepted) */
    expect(text(h)).toBe('Date: 12 March 2024 See section 4.2 rtl run moved here moved away');
    expect(h).toMatch(/<del data-rev="1"[^>]*>moved away<\/del>/);
  });
  it('PT-009 a VML picture (w:pict) opens as a picture', () => {
    const h = read('<w:p><w:r><w:pict><v:shape id="s1" style="width:100pt;height:50pt"><v:imagedata r:id="rIdImg" o:title=""/></v:shape></w:pict></w:r></w:p>',
      { media: { 'image1.png': png1() }, extraRels: rel('rIdImg', 'image', 'media/image1.png') }).html;
    expect(h).toMatch(/<img src="data:image\/png;base64,[^"]+" style="width:\s*100px;?"/);
  });
  it('PT-010 table rows inside a content control are read', () => {
    const h = read('<w:tbl><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid><w:tr><w:tc>' + p('Item') + '</w:tc><w:tc>' + p('Qty') + '</w:tc></w:tr>'
      + '<w:sdt><w:sdtPr/><w:sdtContent><w:tr><w:tc>' + p('Bolts') + '</w:tc><w:tc>' + p('12') + '</w:tc></w:tr><w:tr><w:tc>' + p('Nuts') + '</w:tc><w:tc>' + p('30') + '</w:tc></w:tr></w:sdtContent></w:sdt></w:tbl>').html;
    expect((h.match(/<tr>/g) ?? []).length).toBe(3);
    expect(text(h)).toBe('Item Qty Bolts 12 Nuts 30');
  });
  it('PT-202 a row starting after the first column keeps its cells under their columns', () => {
    const h = read('<w:tbl><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid><w:tr><w:tc>' + p('A1') + '</w:tc><w:tc>' + p('B1') + '</w:tc><w:tc>' + p('C1') + '</w:tc></w:tr>'
      + '<w:tr><w:trPr><w:gridBefore w:val="1"/></w:trPr><w:tc>' + p('B2') + '</w:tc><w:tc>' + p('C2') + '</w:tc></w:tr></w:tbl>').html;
    const row2 = h.split('<tr>')[2];
    expect(row2.split('<td').length - 1).toBe(3);
    expect(text(row2.split('</td>')[0])).toBe('');
  });
});

describe('Word formatting and styles', () => {
  it('PT-147 a run with its own font keeps its bold, colour and size', () => {
    const h = read('<w:p><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:color w:val="FF0000"/><w:sz w:val="32"/></w:rPr><w:t>styled</w:t></w:r></w:p>').html;
    const span = new DOMParser().parseFromString(h, 'text/html').querySelector('span')!;
    expect(span.style.fontFamily).toMatch(/Georgia/);
    expect(span.style.fontWeight).toBe('700');
    expect(span.style.fontSize).toBe('16px');
    expect(span.getAttribute('style')).toMatch(/color:\s*(#FF0000|rgb\(255, 0, 0\))/i);
  });
  it('PT-195 styles: based on a heading, a style\'s own formatting, character styles', () => {
    const h1 = read(p('Chapter one', '<w:pStyle w:val="ChapterHead"/>'), { styles: '<w:style w:type="paragraph" w:customStyle="1" w:styleId="ChapterHead"><w:name w:val="Chapter Head"/><w:basedOn w:val="Heading1"/></w:style>' }).html;
    expect(h1).toMatch(/^<h1 data-style="h1"/);
    const h2 = read(p('Do not unplug the unit.', '<w:pStyle w:val="Warning"/>'), { styles: '<w:style w:type="paragraph" w:customStyle="1" w:styleId="Warning"><w:name w:val="Warning"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:color w:val="FF0000"/><w:sz w:val="28"/></w:rPr></w:style>' }).html;
    expect(h2).toMatch(/font-size:\s*14px/); expect(h2).toMatch(/font-weight:\s*700/);
    const h3 = read('<w:p><w:r><w:t xml:space="preserve">Total due: </w:t></w:r><w:r><w:rPr><w:rStyle w:val="Strong"/></w:rPr><w:t>500</w:t></w:r></w:p>',
      { styles: '<w:style w:type="character" w:styleId="Strong"><w:name w:val="Strong"/><w:basedOn w:val="DefaultParagraphFont"/><w:rPr><w:b/></w:rPr></w:style>' }).html;
    expect(h3).toMatch(/<span data-rs="Strong" style="font-weight:\s*700;?">500<\/span>/);
  });
  it('PT-200 hidden text stays hidden and the opening note names it', () => {
    const b = docx('<w:p><w:r><w:t xml:space="preserve">Price: 100. </w:t></w:r><w:r><w:rPr><w:vanish/></w:rPr><w:t>INTERNAL: our cost is 40</w:t></w:r></w:p>' + SECT_A4);
    expect(text(docxToHtml(b).html)).toBe('Price: 100.');
    expect(officeLosses('a.docx', b)).toContain('hidden text');
  });
  it('PT-153 right-to-left paragraphs: written with w:bidi and read back as right to left', () => {
    const x = docXml('<p data-style="normal" dir="rtl" style="text-align:right">rtl text</p>');
    expect(x).toMatch(/<w:pPr><w:bidi\/><\/w:pPr>/);
    expect(read('<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>rtl text</w:t></w:r></w:p>').html).toMatch(/dir="rtl"[^>]*text-align:\s*right/);
  });
  it('PT-169 the Code style comes back as code, and Word gets a real font name', () => {
    const x = docXml('<p data-style="code" style="font-family:monospace">let x = 1;</p>');
    expect(x).not.toMatch(/monospace/);
    expect(x).toMatch(/w:ascii="Noto Sans Mono"/);
    expect(roundTrip('<p data-style="code">let x = 1;</p>')).toMatch(/data-style="code"/);
  });
});

describe('Word lists', () => {
  it('PT-162 a list numbered from 5 opens numbered from 5', () => {
    expect(roundTrip('<ol start="5"><li>five</li><li>six</li></ol>')).toMatch(/<ol start="5"/);
  });
  it('PT-196 numbering goes on after a paragraph between items of one list', () => {
    const h = read(li('first step') + li('second step') + p('A note between the steps.') + li('third step'), { numbering: NUMBERING }).html;
    expect(h).toMatch(/<ol start="3"><li>third step/);
  });
  it('PT-197 numId 0 is a plain paragraph', () => {
    const h = read(li('numbered item') + p('not a list item', '<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr>'), { numbering: NUMBERING }).html;
    expect(h).toMatch(/<\/ol><p[^>]*>not a list item<\/p>$/);
  });
  it('PT-198 numbering given by the paragraph style', () => {
    const h = read(p('Unpack the box', '<w:pStyle w:val="Steps"/>') + p('Plug it in', '<w:pStyle w:val="Steps"/>'),
      { numbering: NUMBERING, styles: '<w:style w:type="paragraph" w:customStyle="1" w:styleId="Steps"><w:name w:val="Steps"/><w:basedOn w:val="ListParagraph"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>' }).html;
    /* (the file's own style stays on the items, so it goes back to Word) */
    expect(h).toBe('<ol><li data-pstyle="Steps">Unpack the box</li><li data-pstyle="Steps">Plug it in</li></ol>');
  });
  it('PT-199 numbered headings stay headings', () => {
    const h = read(p('Introduction', '<w:pStyle w:val="Heading1"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>') + p('Scope', '<w:pStyle w:val="Heading1"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'), { numbering: NUMBERING }).html;
    expect(h).toMatch(/^<ol><li><h1 data-style="h1"[^>]*>Introduction<\/h1><\/li><li><h1 data-style="h1"[^>]*>Scope<\/h1><\/li><\/ol>$/);
    // and saved back: one style (the heading), then the numbering
    const x = docXml(h);
    expect(x).toMatch(/<w:pPr><w:pStyle w:val="Heading1"\/><w:numPr>/);
    expect(x).not.toMatch(/ListParagraph/);
  });
  it('PT-201 a next-page section break starts a new page; the first section gives the page size', () => {
    const b = docx(p('Portrait page text') + '<w:p><w:pPr><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:pPr></w:p>' + p('Landscape text')
      + '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>');
    const r = docxToHtml(b);
    expect(r.page.w).toBeLessThan(r.page.h);
    expect(r.html).toMatch(/<p data-style="normal" data-break="1" data-sect="a4-land"[^>]*>Landscape text/);
    /* 1.1: a section on other paper is laid out on its own paper and written back, so nothing is said lost */
    expect(officeLosses('a.docx', b)).not.toContain('sections with another page size or orientation');
  });
});

describe('Saving to Word', () => {
  it('PT-011 paragraphs in list items, quotes and nested tables are written', () => {
    const x = docXml('<ul><li><p>pasted item text</p></li></ul><blockquote><p>First quoted paragraph.</p><p>Second quoted paragraph.</p></blockquote><table><tr><td>outer<table><tr><td>inner A</td><td>inner B</td></tr></table></td></tr></table>');
    for (const t of ['pasted item text', 'First quoted paragraph.', 'Second quoted paragraph.', 'outer', 'inner A', 'inner B']) expect(x).toContain(t);
    expect(x).toMatch(/<w:pStyle w:val="Quote"\/><\/w:pPr><w:r><w:rPr><\/w:rPr><w:t xml:space="preserve">First/);
    expect(text(roundTrip('<ul><li><p>pasted item text</p></li></ul>'))).toBe('pasted item text');
  });
  it('PT-207 a list item with a page break or a heading style: one pStyle first, in schema order', () => {
    const x = docXml('<ul><li data-break="1">broken</li><li data-style="h1">head</li></ul>');
    expect(x).toMatch(/<w:pPr><w:pStyle w:val="ListParagraph"\/><w:pageBreakBefore\/><w:numPr>/);
    expect(x).toMatch(/<w:pPr><w:pStyle w:val="Heading1"\/><w:numPr>/);
    expect(x).not.toMatch(/<w:pStyle[^>]*\/><w:pStyle/);
  });
  it('PT-208 a numbered list inside a bulleted one counts 1. 2. and starts again in each item', () => {
    const html = '<ul><li>Fruit<ol><li>Apple</li><li>Pear</li></ol></li><li>Veg<ol><li>Leek</li></ol></li></ul>';
    const x = docXml(html), n = numXml(html);
    const ids = [...x.matchAll(/<w:ilvl w:val="1"\/><w:numId w:val="(\d+)"\/>/g)].map(m => m[1]);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[0]);
    const num = new RegExp(`<w:num w:numId="${ids[0]}"><w:abstractNumId w:val="(\\d+)"/><w:lvlOverride w:ilvl="1">`).exec(n);
    expect(num).toBeTruthy();
    const abs = new RegExp(`<w:abstractNum w:abstractNumId="${num![1]}">.*?</w:abstractNum>`).exec(n)![0];
    expect(abs).toMatch(/<w:lvl w:ilvl="1"><w:start w:val="1"\/><w:numFmt w:val="decimal"\/>/);
    expect(roundTrip(html)).toMatch(/<ul><li>Fruit<ol><li>Apple/);
  });
});
