// @vitest-environment happy-dom
/* A Word file saved back keeps its own paragraphs, tables and lists, as Word wrote them, wherever they were not changed
   here (text boxes stay floating, tables keep their borders, links and bookmarks stay, no extra formatting is added). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { mergeDocx } from '../src/office/package';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { docx, p, rel, SECT_A4 } from './office-make';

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
    expect(doc(save(o, h => h.replace('Clause two', 'Clause 2')))).toContain('Clause 2');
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
  it('without the keep flag nothing is marked', () => {
    const o = file(), d = docxToHtml(o);
    expect(doc(htmlToDocx(d.html, d.page, 'x'))).not.toContain('PBK');
  });
});
