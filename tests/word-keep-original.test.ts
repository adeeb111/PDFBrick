// @vitest-environment happy-dom
/* A Word file saved back keeps its own paragraphs, tables and lists, as Word wrote them, wherever they were not changed
   here (text boxes stay floating, tables keep their borders, links and bookmarks stay, no extra formatting is added). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { mergeDocx } from '../src/office/package';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { docx, p, png1, rel, SECT_A4 } from './office-make';

const doc = (b: Uint8Array) => strFromU8(safeUnzip(b)['word/document.xml']);
const count = (s: string, r: RegExp) => (s.match(r) ?? []).length;
const save = (o: Uint8Array, change = (h: string) => h) => { const d = docxToHtml(o); return mergeDocx(o, htmlToDocx(change(d.html), d.page, 'x', { keep: true, bases: d.bases })); };
const corpus = (f: string) => new Uint8Array(readFileSync(`tests/fixtures/office-corpus/${f}.docx`));

const TBL = '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="double" w:sz="12" w:space="0" w:color="C00000"/><w:insideH w:val="dotted" w:sz="4" w:space="0" w:color="0070C0"/></w:tblBorders><w:tblCellMar><w:left w:w="200" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid>'
  + '<w:tr><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>' + p('A1') + '</w:tc><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>' + p('B1') + '</w:tc></w:tr></w:tbl>';
const NUM = '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1)"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="567" w:hanging="283"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="8"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>';
const item = (t: string, num = 7) => p(t, `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${num}"/></w:numPr>`);
const BODY = p('Intro', '', '<w:u w:val="double"/>')
  + '<w:p><w:bookmarkStart w:id="5" w:name="Here"/><w:r><w:t>Target</w:t></w:r><w:bookmarkEnd w:id="5"/></w:p>'
  + '<w:p><w:hyperlink w:anchor="Here" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr><w:t>Go there</w:t></w:r></w:hyperlink><w:r><w:t xml:space="preserve"> and </w:t></w:r><w:hyperlink r:id="rId9"><w:r><w:t>out</w:t></w:r></w:hyperlink></w:p>'
  + TBL + item('One') + item('Two') + p('Middle') + item('Three', 8) + p('Last') + SECT_A4;
const file = () => docx(BODY, { numbering: NUM, extraRels: rel('rId9', 'hyperlink', 'https://example.org/', true) });

describe('Word blocks not changed are saved as Word wrote them', () => {
  it('an unchanged save gives back every paragraph, table and list verbatim', () => {
    const o = file(), x = doc(save(o)), ox = doc(o);
    const body = (s: string) => /<w:body>([\s\S]*)<w:sectPr/.exec(s)![1];
    expect(body(x)).toBe(body(ox));
    parseSafeXml(x);
  });
  it('editing one paragraph rewrites only that one', () => {
    const o = file(), x = doc(save(o, h => h.replace('Middle', 'Middle changed')));
    expect(x).toContain('Middle changed');
    for (const keep of ['<w:u w:val="double"/>', '<w:bookmarkStart w:id="5" w:name="Here"/>', 'w:anchor="Here"', '<w:top w:val="double" w:sz="12" w:space="0" w:color="C00000"/>', '<w:insideH w:val="dotted"', '<w:left w:w="200" w:type="dxa"/>', '<w:numId w:val="7"/>']) expect(x).toContain(keep);
    /* (the outside link's relationship is still there) */
    const r = strFromU8(safeUnzip(save(o, h => h.replace('Middle', 'M2')))['word/_rels/document.xml.rels']);
    expect(r).toMatch(/Id="rId9"[^>]*example\.org/);
  });
  it('a changed list item writes that list new, the other list stays', () => {
    const o = file(), x = doc(save(o, h => h.replace('Two', 'Two!')));
    expect(x).toContain('Two!');
    /* "Three" (its own list after "Middle") is still Word's paragraph */
    expect(x).toContain(item('Three', 8));
    expect(x).not.toContain(item('One'));
  });
  it('a block copied here is written new the second time (the original goes back once)', () => {
    const o = file(), x = doc(save(o, h => h.replace(/(<p[^>]*>Last<\/p>)/, '$1$1')));
    expect(count(x, /<w:t[^>]*>Last<\/w:t>/g)).toBe(2);
  });
  it('a deleted block is not brought back', () => {
    const o = file(), x = doc(save(o, h => h.replace(/<p[^>]*>Middle<\/p>/, '')));
    expect(x).not.toContain('Middle');
  });
  it('floating text boxes and heading bookmarks of the sample files stay', () => {
    for (const f of ['text-box', 'two-boxes', 'toc']) {
      const o = corpus(f), x = doc(save(o)), ox = doc(o);
      expect(count(x, /<wp:anchor/g)).toBe(count(ox, /<wp:anchor/g));
      expect(count(x, /<w:bookmarkStart/g)).toBe(count(ox, /<w:bookmarkStart/g));
      expect(x).not.toContain('PBK');
      parseSafeXml(x);
      /* drawing ids stay unique */
      const ids = [...x.matchAll(/<wp:docPr\b[^>]*\bid="(\d+)"/g)].map(m => m[1]);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it('a file saved twice reads the same as saved once', () => {
    const o = file(), once = save(o, h => h.replace('Middle', 'M1')), twice = save(once);
    expect(docxToHtml(twice).html.replace(/ data-ox="[^"]*"/g, '')).toBe(docxToHtml(once).html.replace(/ data-ox="[^"]*"/g, ''));
  });
  it('an edited paragraph gets no formatting that only repeats its style', () => {
    const o = file(), x = doc(save(o, h => h.replace('Middle', 'Middle changed')));
    const para = /<w:p>(?:(?!<w:p>).)*Middle changed.*?<\/w:p>/.exec(x)![0];
    expect(para).not.toMatch(/<w:color|<w:sz|<w:spacing/);
    /* a new paragraph typed here follows the file's style too */
    const y = doc(save(o, h => h.replace(/(<p[^>]*>)Last<\/p>/, '$1Last</p>$1New one</p>')));
    expect(/<w:p>(?:(?!<w:p>).)*New one.*?<\/w:p>/.exec(y)![0]).not.toMatch(/<w:color|<w:sz/);
    /* formatting of its own stays */
    const z = doc(save(o, h => h.replace(/style="([^"]*)"( data-ox="[^"]*")>Middle/, 'style="text-align:center;$1"$2>Middle!')));
    expect(z).toMatch(/<w:jc w:val="center"\/>(?:(?!<w:p>).)*Middle!/);
  });
  it('a content control around paragraphs goes back whole while not changed', () => {
    const sdt = '<w:sdt><w:sdtPr><w:alias w:val="Terms"/><w:tag w:val="terms"/><w:lock w:val="sdtLocked"/></w:sdtPr><w:sdtContent>' + p('Clause one') + p('Clause two') + '</w:sdtContent></w:sdt>';
    const o = docx(p('Before') + sdt + p('After') + SECT_A4);
    expect(doc(save(o, h => h.replace('After', 'After!')))).toContain(sdt);
    const x = doc(save(o, h => h.replace('Clause two', 'Clause 2')));
    /* changed inside: the control stays around it, with its settings */
    expect(x).toMatch(/<w:sdt><w:sdtPr><w:alias w:val="Terms"\/><w:tag w:val="terms"\/><w:lock w:val="sdtLocked"\/><\/w:sdtPr><w:sdtContent>(?:(?!<\/w:sdt>).)*Clause 2(?:(?!<\/w:sdt>).)*<\/w:sdtContent><\/w:sdt>/);
    expect(count(x, /<w:sdt>/g)).toBe(1); parseSafeXml(x);
  });
  it('an edited paragraph keeps a double or wavy underline', () => {
    const o = docx(p('Dbl', '', '<w:u w:val="double"/>') + p('Wavy', '', '<w:u w:val="wave"/>') + SECT_A4), d = docxToHtml(o);
    const x = doc(mergeDocx(o, htmlToDocx(d.html.replace('Dbl', 'Dbl!').replace('Wavy', 'Wavy!'), d.page, 'x', { keep: true, bases: d.bases })));
    expect(x).toMatch(/<w:u w:val="double"\/>(?:(?!<\/w:p>).)*Dbl!/);
    expect(x).toMatch(/<w:u w:val="wave"\/>(?:(?!<\/w:p>).)*Wavy!/);
  });
  it('an edited paragraph keeps its bookmark, and an edited link to it stays a link', () => {
    const o = file(), x = doc(save(o, h => h.replace('Target', 'Target!').replace('Go there', 'Go there!')));
    expect(x).toMatch(/<w:bookmarkStart w:id="\d+" w:name="Here"\/>(?:(?!<\/w:p>).)*Target!/);
    expect(x).toMatch(/<w:hyperlink w:anchor="Here">(?:(?!<\/w:hyperlink>).)*Go there!/);
    expect(count(x, /w:name="Here"/g)).toBe(1);
  });
  it('a list that goes on numbering from one before it is written new', () => {
    const o = docx(item('One') + p('Between') + item('Two') + SECT_A4, { numbering: NUM }), x = doc(save(o));
    expect(x).toContain(item('One'));
    expect(x).not.toContain(item('Two'));
    expect(x).toContain('Two');
  });
  it('the testers\' cases: blocks tied to others are written new, and the file stays whole', () => {
    const fld = (t: string, k: string) => `<w:p><w:r><w:fldChar w:fldCharType="${k}"/></w:r><w:r><w:t>${t}</w:t></w:r></w:p>`;
    /* a field running over three paragraphs: begin and end stay paired */
    let x = doc(save(docx('<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>QUOTE "a"</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Line A</w:t></w:r></w:p>' + p('Line B') + fld('Line C', 'end') + SECT_A4), h => h.replace('Line C', 'Line C!')));
    expect(count(x, /fldCharType="begin"/g)).toBe(count(x, /fldCharType="end"/g));
    /* a bookmark over two paragraphs */
    x = doc(save(docx('<w:p><w:bookmarkStart w:id="3" w:name="Span"/><w:r><w:t>A</w:t></w:r></w:p><w:p><w:r><w:t>B</w:t></w:r><w:bookmarkEnd w:id="3"/></w:p>' + SECT_A4), h => h.replace('>B<', '>B!<')));
    expect(count(x, /<w:bookmarkStart/g)).toBe(count(x, /<w:bookmarkEnd/g));
    /* an XML comment between blocks does not shift them */
    x = doc(save(docx(p('A') + '<!-- <w:p> -->' + p('B') + p('C') + SECT_A4), h => h.replace('>A<', '>A!<')));
    parseSafeXml(x); expect(count(x, />C</g)).toBe(1); expect(x).toContain('>B<');
    /* two tables brought together, a table last */
    x = doc(save(docx(TBL + p('Sep') + TBL + p('Last') + SECT_A4), h => h.replace(/<p[^>]*>(Sep|Last)<\/p>/g, '')));
    expect(x).not.toMatch(/<\/w:tbl>\s*<w:tbl/); expect(x).not.toMatch(/<\/w:tbl>\s*<w:sectPr/);
  });
  it('a comment over a whole table stays', () => {
    const c = '<?xml version="1.0"?><w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="0" w:author="A"><w:p><w:r><w:t>Note</w:t></w:r></w:p></w:comment></w:comments>';
    const o = docx(p('before') + '<w:commentRangeStart w:id="0"/>' + TBL + '<w:p><w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r></w:p>' + p('after') + SECT_A4, { extraRels: rel('rIdC', 'comments', 'comments.xml'), extraParts: { 'word/comments.xml': c } });
    const x = doc(save(o));
    expect(x).toContain('commentRangeStart'); expect(x).toContain('commentRangeEnd'); expect(x).toContain('commentReference');
  });
  it('a picture drawn the old way (VML) in a kept paragraph keeps its file', () => {
    const o = docx('<w:p><w:r><w:pict><v:shape style="width:10pt;height:10pt"><v:imagedata r:id="rId7" o:relid="rId7"/></v:shape></w:pict></w:r></w:p>' + p('Other') + SECT_A4, { extraRels: rel('rId7', 'image', 'media/image1.png'), media: { 'image1.png': png1() } });
    const m = save(o, h => h.replace('Other', 'Other!')), z = safeUnzip(m);
    expect(strFromU8(z['word/_rels/document.xml.rels'])).toContain('Id="rId7"');
  });
  it('a heading in a style of the file\'s own keeps its spacing when edited', () => {
    const st = '<w:style w:type="paragraph" w:styleId="ChapterHead"><w:name w:val="Chapter Head"/><w:basedOn w:val="Heading1"/><w:pPr><w:spacing w:before="600" w:after="300"/></w:pPr></w:style>';
    const o = docx(p('Chapter', '<w:pStyle w:val="ChapterHead"/>') + SECT_A4, { styles: st });
    const x = doc(save(o, h => h.replace('Chapter', 'Chapter!')));
    if (/<w:pStyle w:val="Heading1"\/>/.test(x)) expect(x).toMatch(/w:before="600"/);
  });
  it('Enter after or before a paragraph keeps that paragraph as read (the new one carries the same mark)', () => {
    const o = file();
    const after = doc(save(o, h => h.replace(/(<p[^>]*)>Middle<\/p>/, '$1>Middle</p>$1>Typed</p>')));
    expect(after).toContain(p('Middle')); expect(after).toContain('Typed');
    const before = doc(save(o, h => h.replace(/(<p[^>]*)>Target<\/p>/, '$1><br></p>$1>Target</p>')));
    expect(before).toContain('<w:bookmarkStart w:id="5" w:name="Here"/>'); expect(count(before, /w:name="Here"/g)).toBe(1);
  });
  it('bookmark names in other scripts are kept on edited paragraphs, with links to them', () => {
    const o = docx('<w:p><w:bookmarkStart w:id="1" w:name="সূচি"/><w:r><w:t>Mark</w:t></w:r><w:bookmarkEnd w:id="1"/></w:p><w:p><w:hyperlink w:anchor="সূচি"><w:r><w:t>Link</w:t></w:r></w:hyperlink></w:p>' + SECT_A4);
    const x = doc(save(o, h => h.replace('Mark', 'Mark!').replace('Link', 'Link!')));
    expect(x).toMatch(/w:name="সূচি"\/>(?:(?!<\/w:p>).)*Mark!/); expect(x).toMatch(/w:anchor="সূচি">(?:(?!<\/w:hyperlink>).)*Link!/);
  });
  it('a table changed here keeps its own borders, margins and cell look', () => {
    const cell = (t: string, extra = '') => `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/><w:tcBorders><w:top w:val="double" w:sz="12" w:space="0" w:color="C00000"/></w:tcBorders><w:shd w:val="clear" w:color="auto" w:fill="DDEEFF"/><w:tcMar><w:top w:w="120" w:type="dxa"/></w:tcMar><w:vAlign w:val="center"/>${extra}</w:tcPr>${p(t)}</w:tc>`;
    const t = '<w:tbl><w:tblPr><w:tblW w:w="2500" w:type="pct"/><w:jc w:val="center"/><w:tblInd w:w="300" w:type="dxa"/><w:tblBorders><w:insideH w:val="dotted" w:sz="4" w:space="0" w:color="0070C0"/></w:tblBorders><w:tblCellMar><w:left w:w="200" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid>'
      + `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cell('A1')}${cell('B1')}</w:tr><w:tr>${cell('A2')}${cell('B2')}</w:tr></w:tbl>`;
    const o = docx(p('x') + t + p('y') + SECT_A4);
    const x = doc(save(o, h => h.replace('B2', 'B2 changed')));
    expect(x).toContain('B2 changed');
    for (const keep of ['<w:tblW w:w="2500" w:type="pct"/>', '<w:jc w:val="center"/>', '<w:tblInd w:w="300" w:type="dxa"/>', '<w:insideH w:val="dotted"', '<w:left w:w="200" w:type="dxa"/>', '<w:cantSplit/>']) expect(x).toContain(keep);
    expect(count(x, /<w:top w:val="double" w:sz="12"/g)).toBe(4);
    expect(count(x, /<w:tcMar>/g)).toBe(4); expect(count(x, /<w:vAlign w:val="center"\/>/g)).toBe(4);
    parseSafeXml(x); expect(x).not.toContain('PBC');
    /* a row added: the rows still matching keep their look, the new one is as written */
    const y = doc(save(o, h => h.replace(/(<tr[^>]*>(?:(?!<\/tr>)[\s\S])*B2(?:(?!<\/tr>)[\s\S])*<\/tr>)/, '$1<tr><td>A3</td><td>B3</td></tr>')));
    expect(y).toContain('A3'); expect(count(y, /<w:tcMar>/g)).toBe(4); parseSafeXml(y);
    /* a cell's fill changed here stays changed */
    const z = doc(save(o, h => h.replace(/(<td[^>]*style="[^"]*)background-color:[^;"]*/, '$1background-color:#ffff00').replace('A1', 'A1!')));
    expect(z).toMatch(/w:fill="FFFF00"/);
  });
  it('Enter in the first paragraph of a section does not start the section twice', () => {
    const o = corpus('sections-landscape'), d = docxToHtml(o);
    const m = /<p[^>]*data-sect="[^"]*"[^>]*>/.exec(d.html)!;
    const x = doc(mergeDocx(o, htmlToDocx(d.html.replace(m[0], `${m[0]}split</p>${m[0]}`), d.page, 'x', { keep: true, bases: d.bases })));
    expect(count(x, /<w:sectPr\b/g)).toBe(count(doc(o), /<w:sectPr\b/g));
  });
  it('a changed table: settings stay with their own rows, edits to borders win, the light grid is left to the table', () => {
    const tc = (t: string, pr = '') => `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/>${pr}</w:tcPr>${p(t)}</w:tc>`;
    const tbl = (rows: string) => `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid>${rows}</w:tbl>`;
    const R1 = `<w:tr><w:trPr><w:cantSplit/></w:trPr>${tc('R1a', '<w:textDirection w:val="btLr"/>')}${tc('R1b')}</w:tr>`;
    const R2 = `<w:tr><w:trPr><w:del w:id="9" w:author="X" w:date="2024-01-01T00:00:00Z"/></w:trPr>${tc('R2a')}${tc('R2b')}</w:tr>`;
    const R3 = `<w:tr>${tc('R3a', '<w:tcBorders><w:top w:val="double" w:sz="12" w:space="0" w:color="C00000"/></w:tcBorders>')}${tc('R3b')}</w:tr>`;
    const o = docx(p('x') + tbl(R1 + R2 + R3) + p('y') + SECT_A4);
    /* a row added at the top: R1's settings stay on R1 */
    let x = doc(save(o, h => h.replace(/<tr/, '<tr><td>New</td><td>row</td></tr><tr')));
    const rowOf = (xml: string, t: string) => /<w:tr>(?:(?!<w:tr>).)*<\/w:tr>/g[Symbol.match](xml)!.find(r => r.includes(`>${t}<`))!;
    expect(rowOf(x, 'R1a')).toContain('<w:cantSplit/>'); expect(rowOf(x, 'R1a')).toContain('btLr');
    expect(rowOf(x, 'New')).not.toMatch(/cantSplit|btLr|w:del/);
    /* R1 deleted: the tracked deletion stays on R2 */
    x = doc(save(o, h => h.replace(/<tr[^>]*>(?:(?!<\/tr>)[\s\S])*R1a(?:(?!<\/tr>)[\s\S])*<\/tr>/, '')));
    expect(rowOf(x, 'R2a')).toContain('<w:del '); expect(rowOf(x, 'R3a')).not.toContain('<w:del ');
    /* no grey grid from the editor on any cell */
    expect(x).not.toMatch(/8E95A1/i);
    /* the double border taken off here goes; the one left stays */
    x = doc(save(o, h => h.replace(/(<td[^>]*style="[^"]*)border-top:[^;"]*/, '$1border-top:none').replace('R1b', 'R1b!')));
    expect(rowOf(x, 'R3a')).toContain('w:val="double"');
  });
  it('rows inside a content control in a table still pair with their own', () => {
    const tc = (t: string, pr = '') => `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/>${pr}</w:tcPr>${p(t)}</w:tc>`;
    const o = docx(`<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr>${tc('A')}</w:tr><w:sdt><w:sdtPr/><w:sdtContent><w:tr>${tc('B')}</w:tr></w:sdtContent></w:sdt><w:tr>${tc('C', '<w:vAlign w:val="center"/>')}</w:tr></w:tbl>` + p('z') + SECT_A4);
    const x = doc(save(o, h => h.replace('>A<', '>A!<')));
    expect(/<w:tr>(?:(?!<w:tr>).)*<\/w:tr>/g[Symbol.match](x)!.find(r => r.includes('>C<'))).toContain('vAlign');
    expect(/<w:tr>(?:(?!<w:tr>).)*<\/w:tr>/g[Symbol.match](x)!.find(r => r.includes('>B<'))).not.toContain('vAlign');
  });
  it('a paragraph typed inside a content control stays in it; a plain-text control is not given two paragraphs', () => {
    const rich = '<w:sdt><w:sdtPr><w:alias w:val="R"/></w:sdtPr><w:sdtContent>' + p('One') + p('Two') + p('Three') + '</w:sdtContent></w:sdt>';
    let x = doc(save(docx(p('a') + rich + p('b') + SECT_A4), h => h.replace(/(<p[^>]*>)Two/, '$1New</p>$1Two')));
    expect(x).toMatch(/<w:sdtContent>(?:(?!<\/w:sdtContent>).)*One(?:(?!<\/w:sdtContent>).)*New(?:(?!<\/w:sdtContent>).)*Three(?:(?!<\/w:sdtContent>).)*<\/w:sdtContent>/);
    const plain = '<w:sdt><w:sdtPr><w:alias w:val="P"/><w:text/></w:sdtPr><w:sdtContent>' + p('Only') + '</w:sdtContent></w:sdt>';
    x = doc(save(docx(p('a') + plain + p('b') + SECT_A4), h => h.replace(/(<p[^>]*>)Only<\/p>/, '$1Only</p>$1More</p>')));
    expect(x).toContain('More'); parseSafeXml(x);
    for (const c of x.match(/<w:sdt>(?:(?!<\/w:sdt>).)*<\/w:sdt>/g) ?? []) if (c.includes('<w:text/>')) expect(count(c, /<w:p\b/g)).toBe(1);
    /* the control's own paragraph changed and another added: written as its contents, without the control */
    x = doc(save(docx(p('a') + plain + p('b') + SECT_A4), h => h.replace(/(<p[^>]*>)Only<\/p>/, '$1Only!</p>$1More</p>')));
    expect(x).not.toContain('<w:text/>'); expect(x).toContain('Only!');
  });
  it('a paragraph added at the end of a kept content control goes inside it', () => {
    const rich = '<w:sdt><w:sdtPr><w:alias w:val="R"/></w:sdtPr><w:sdtContent>' + p('One') + p('Two') + '</w:sdtContent></w:sdt>';
    const x = doc(save(docx(p('a') + rich + p('b') + SECT_A4), h => h.replace(/(<p[^>]*>)Two<\/p>/, '$1Two</p>$1Added</p>')));
    expect(x).toMatch(/<w:sdtContent>(?:(?!<\/w:sdtContent>).)*Two(?:(?!<\/w:sdtContent>).)*Added(?:(?!<\/w:sdtContent>).)*<\/w:sdtContent>/);
    expect(x).not.toContain('PBA'); parseSafeXml(x);
  });
  it('a Word table keeps its fills and light grid through table tools; column widths kept through rounding', () => {
    const tc = (t: string, pr = '') => `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/>${pr}</w:tcPr>${p(t)}</w:tc>`;
    const o = docx(`<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid><w:tr>${tc('A', '<w:shd w:val="clear" w:color="auto" w:fill="FFEE00"/>')}${tc('B')}</w:tr></w:tbl>` + p('z') + SECT_A4);
    const d = docxToHtml(o);
    expect(d.html).toContain('data-shade="#FFEE00"'); expect(d.html).toContain('data-grid="#8E95A1"');
    const x = doc(mergeDocx(o, htmlToDocx(d.html.replace('>B<', '>B!<'), d.page, 'x', { keep: true, bases: d.bases })));
    expect(x).toContain('<w:gridCol w:w="3000"/><w:gridCol w:w="3000"/>');
  });
  it('an edited paragraph keeps its floating text boxes floating, with their text as edited', () => {
    for (const f of ['text-box', 'two-boxes']) {
      const o = corpus(f), d = docxToHtml(o);
      /* the box's text and the paragraph it hangs on both changed */
      const box = /<div data-txbx="1"[^>]*>\s*<p[^>]*>(?:<span[^>]*>)*([^<]+)/.exec(d.html)!;
      let h = d.html.replace(box[0], box[0].replace(box[1], `${box[1]} EDITED`));
      const host = /(<p[^>]*data-ox="(\d+):[^"]*"[^>]*>)([^<]*)/.exec(h.slice(0, h.indexOf('data-txbx')).split('<p').map((x, i) => (i ? `<p${x}` : x)).filter(x => x.startsWith('<p')).pop() ?? '');
      if (host && host[3]) h = h.replace(host[0], `${host[1]}${host[3]} HOST`);
      const x = doc(mergeDocx(o, htmlToDocx(h, d.page, 'x', { keep: true, bases: d.bases })));
      expect(count(x, /<wp:anchor/g)).toBe(count(doc(o), /<wp:anchor/g));
      expect(x).toContain('EDITED'); parseSafeXml(x);
      const ids = [...x.matchAll(/<wp:docPr\b[^>]*\bid="(\d+)"/g)].map(m => m[1]);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it('an edited paragraph keeps its floating picture where Word had it; a resized one gets its new size', () => {
    const anchor = (cx: number) => `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="5" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>1234567</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>765432</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cx}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="7" name="Picture 7"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="7" name="p.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId7"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cx}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
    const o = docx('<w:p>' + anchor(952500) + '<w:r><w:t>Caption text</w:t></w:r></w:p>' + p('z') + SECT_A4, { extraRels: rel('rId7', 'image', 'media/image1.png'), media: { 'image1.png': png1() } });
    let x = doc(save(o, h => h.replace('Caption text', 'Caption edited')));
    expect(x).toContain('Caption edited'); expect(x).toContain('<wp:posOffset>1234567</wp:posOffset>'); expect(x).toContain('behindDoc="1"');
    const r = strFromU8(safeUnzip(save(o, h => h.replace('Caption text', 'Caption edited')))['word/_rels/document.xml.rels']);
    expect(r).toMatch(/Id="rId7"/);
    expect(Object.keys(safeUnzip(save(o, h => h.replace('Caption text', 'Caption edited')))).filter(k => k.startsWith('word/media/'))).toHaveLength(1);
    /* resized to half here */
    x = doc(save(o, h => h.replace(/(<img[^>]*style="[^"]*?)width:\s*[\d.]+px/, '$1width:37.5px').replace('Caption text', 'Caption edited')));
    if (/<wp:posOffset>1234567/.test(x)) expect(x).not.toContain('cx="952500"');
  });
  it('floating boxes and pictures: the testers\' cases', () => {
    /* a picture taken away from a changed paragraph leaves the file */
    let o = corpus('pictures'), d = docxToHtml(o);
    let z = safeUnzip(mergeDocx(o, htmlToDocx(d.html.replace(/<img[^>]*>/, 'typed instead'), d.page, 'x', { keep: true, bases: d.bases })));
    expect(Object.keys(z).filter(k => k.startsWith('word/media/')).length).toBeLessThan(Object.keys(safeUnzip(o)).filter(k => k.startsWith('word/media/')).length);
    /* one of two boxes taken away: the other stays floating */
    o = corpus('two-boxes'); d = docxToHtml(o);
    const boxes = d.html.match(/<div data-txbx="1"[\s\S]*?<\/div>/g)!;
    if (boxes.length >= 2) {
      const x = doc(mergeDocx(o, htmlToDocx(d.html.replace(boxes[0], ''), d.page, 'x', { keep: true, bases: d.bases })));
      expect(count(x, /<wp:anchor/g)).toBeGreaterThan(0); expect(x).not.toMatch(/<wp:inline[^>]*>(?:(?!<\/wp:inline>).)*txbx/); parseSafeXml(x);
    }
    /* a box holding a picture, its text changed: ids stay unique (the older copy holds text only) */
    o = corpus('text-boxes-group'); d = docxToHtml(o);
    const x = doc(mergeDocx(o, htmlToDocx(d.html.replace('BOX_WITH_PIC', 'BOX_WITH_PIC edited').replace('BOX_IN_CELL', 'BOX_IN_CELL edited'), d.page, 'x', { keep: true, bases: d.bases })));
    const ids = [...x.matchAll(/<wp:docPr\b[^>]*\bid="(\d+)"/g)].map(m => m[1]);
    expect(new Set(ids).size).toBe(ids.length); parseSafeXml(x);
    /* the box in a table cell stays floating too */
    expect(count(x, /<wp:anchor/g)).toBe(count(doc(o), /<wp:anchor/g));
  });
  it('a floating picture given another wrapping here is not put back as it was; one not resized keeps its shape', () => {
    const anchor = `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="5" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>1234567</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>765432</wp:posOffset></wp:positionV><wp:extent cx="1371600" cy="914400"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="7" name="Picture 7"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="7" name="p.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId7"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1371600" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
    const o = docx('<w:p>' + anchor + '<w:r><w:t>Text</w:t></w:r></w:p>' + p('z') + SECT_A4, { extraRels: rel('rId7', 'image', 'media/image1.png'), media: { 'image1.png': png1() } });
    let x = doc(save(o, h => h.replace('>Text<', '>Text!<')));
    expect(x).toContain('<wp:extent cx="1371600" cy="914400"/>');
    /* made in line here (the wrap menu clears the mark) */
    x = doc(save(o, h => h.replace(/ data-fl="[^"]*"/, '').replace('>Text<', '>Text!<')));
    expect(x).not.toContain('1234567');
    /* another picture put in the paragraph: the floating one stays */
    x = doc(save(o, h => h.replace('>Text<', `>Text <img src="${/src="([^"]+)"/.exec(h)![1]}" style="width:20px"><`)));
    expect(x).toContain('1234567'); expect(count(x, /<w:drawing>/g)).toBe(2);
  });
  it('shapes, charts and SmartArt Write does not show stay in an edited paragraph, where they were', () => {
    const shape = '<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="3" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>900000</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>900000</wp:posOffset></wp:positionV><wp:extent cx="500000" cy="500000"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="21" name="Oval 21"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:cNvSpPr/><wps:spPr><a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom></wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict><v:oval style="width:40pt;height:40pt"/></w:pict></mc:Fallback></mc:AlternateContent></w:r>';
    const chart = '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="3000000" cy="2000000"/><wp:docPr id="22" name="Chart 22"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rIdCh"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
    const o = docx('<w:p><w:r><w:t xml:space="preserve">Before </w:t></w:r>' + shape + '<w:r><w:t xml:space="preserve">middle </w:t></w:r>' + chart + '<w:r><w:t>end</w:t></w:r></w:p>' + p('z') + SECT_A4,
      { extraRels: rel('rIdCh', 'chart', 'charts/chart1.xml'), extraParts: { 'word/charts/chart1.xml': '<?xml version="1.0"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"/>' } });
    const m = save(o, h => h.replace('end', 'end edited')), x = doc(m);
    expect(x).toContain('end edited'); expect(x).toContain('<wp:docPr id="21" name="Oval 21"/>'); expect(x).toContain('r:id="rIdCh"');
    /* in their places: the shape after "Before", the chart after "middle" */
    expect(x.indexOf('Oval 21')).toBeGreaterThan(x.indexOf('Before')); expect(x.indexOf('Oval 21')).toBeLessThan(x.indexOf('middle'));
    expect(x.indexOf('Chart 22')).toBeGreaterThan(x.indexOf('middle')); expect(x.indexOf('Chart 22')).toBeLessThan(x.indexOf('end edited'));
    expect(strFromU8(safeUnzip(m)['word/_rels/document.xml.rels'])).toContain('Id="rIdCh"'); expect(safeUnzip(m)['word/charts/chart1.xml']).toBeTruthy();
    parseSafeXml(x);
    const ids = [...x.matchAll(/<wp:docPr\b[^>]*\bid="(\d+)"/g)].map(q => q[1]); expect(new Set(ids).size).toBe(ids.length);
  });
  it('hidden drawings: in links, joined paragraphs, cells with several, beside text in one run, two at one place', () => {
    const NSW = 'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';
    const sh = (id: number) => `<w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${id}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="100" cy="100"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="Shape ${id}"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp ${NSW}><wps:cNvSpPr/><wps:spPr/><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing>`;
    const run = (id: number) => `<w:r>${sh(id)}</w:r>`, t = (x: string) => `<w:r><w:t xml:space="preserve">${x}</w:t></w:r>`;
    const has = (x: string, id: number) => count(x, new RegExp(`name="Shape ${id}"`, 'g'));
    /* in a link */
    let x = doc(save(docx(`<w:p>${t('ab ')}<w:hyperlink w:anchor="q">${t('lnk')}${run(30)}</w:hyperlink>${t(' end')}</w:p>` + p('z') + SECT_A4), h => h.replace(' end', ' END')));
    expect(has(x, 30)).toBe(1);
    /* the paragraph holding it joined into the one before */
    x = doc(save(docx(p('prev') + `<w:p>${t('aaa ')}${run(31)}${t(' tail')}</w:p>` + p('z') + SECT_A4), h => h.replace(/prev<\/p><p[^>]*>/, 'prev')));
    expect(has(x, 31)).toBe(1); expect(x).toMatch(/prev(?:(?!<\/w:p>).)*Shape 31/);
    /* text and the drawing in one run (as LibreOffice writes): the text is not doubled */
    x = doc(save(docx(`<w:p>${t('ab ')}<w:r>${sh(32)}<w:t xml:space="preserve">between </w:t></w:r>${t('end')}</w:p>` + p('z') + SECT_A4), h => h.replace('end', 'END')));
    expect(count(x, /between/g)).toBe(1); expect(has(x, 32)).toBe(1);
    /* two at one place keep their order; placed by the words before them */
    x = doc(save(docx(`<w:p>${t('alpha beta ')}${run(33)}${run(34)}${t('gamma')}</w:p>` + p('z') + SECT_A4), h => h.replace('alpha', 'NEW WORDS alpha')));
    expect(x.indexOf('Shape 33')).toBeLessThan(x.indexOf('Shape 34'));
    expect(x.indexOf('Shape 33')).toBeGreaterThan(x.indexOf('beta')); expect(x.indexOf('Shape 34')).toBeLessThan(x.indexOf('gamma'));
    /* a cell with two paragraphs holding one each */
    const tc = `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr><w:p>${t('one ')}${run(35)}</w:p><w:p>${t('two ')}${run(36)}${t(' end')}</w:p></w:tc>`;
    x = doc(save(docx(`<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr>${tc}</w:tr></w:tbl>` + p('z') + SECT_A4), h => h.replace(' end', ' END')));
    expect(has(x, 35)).toBe(1); expect(has(x, 36)).toBe(1); parseSafeXml(x);
  });
  it('without the keep flag nothing is marked', () => {
    const o = file(), d = docxToHtml(o);
    expect(doc(htmlToDocx(d.html, d.page, 'x'))).not.toContain('PBK');
  });
});
