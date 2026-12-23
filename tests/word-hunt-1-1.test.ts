// @vitest-environment happy-dom
// Word files saved back: sections keep their settings, page numbers changed here are written, sources stay whole.
import { describe, it, expect } from 'vitest';
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { mergeDocx } from '../src/office/package';
import { docxToHtml, htmlToDocx, type ImportedDoc } from '../src/office/docx-io';
import { docx, p, png1, rel, SECT_A4 } from './office-make';

const part = (b: Uint8Array, n: string) => strFromU8(safeUnzip(b)[n]);
const save = (o: Uint8Array, change = (h: string) => h, page: (d: ImportedDoc['page']) => void = () => {}) => {
  const d = docxToHtml(o); page(d.page);
  const x = part(mergeDocx(o, htmlToDocx(change(d.html), d.page, 'x', { keep: true, bases: d.bases })), 'word/document.xml');
  parseSafeXml(x); expect(x).not.toContain('<!--PB'); return x;
};
const sects = (x: string) => [...x.matchAll(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g)].map(m => m[0]);
const MAR = '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>';

describe('sections', () => {
  const S1 = `<w:sectPr><w:pgSz w:w="8391" w:h="11906"/>${MAR}<w:pgBorders><w:top w:val="single" w:sz="4" w:space="24" w:color="auto"/></w:pgBorders><w:lnNumType w:countBy="5"/><w:pgNumType w:fmt="lowerRoman" w:start="3"/><w:cols w:num="2" w:space="708"/><w:docGrid w:linePitch="360"/></w:sectPr>`;
  const S2 = `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="5000" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/><w:pgNumType w:start="1" w:chapStyle="1"/><w:cols w:space="708"/></w:sectPr>`;
  const file = () => docx(`${p('One')}<w:p><w:pPr>${S1}</w:pPr><w:r><w:t>End one</w:t></w:r></w:p>${p('Two')}${S2}`);
  it('one in the middle keeps its paper, columns, borders and line numbers', () => {
    expect(sects(save(file(), h => h.replace('Two', 'Two!')))).toEqual([S1, S2]);
  });
  it('page numbers and a margin changed here are written; the rest stays', () => {
    const a = sects(save(file(), h => h, pg => { pg.pageStart = 7; pg.sects = { ...pg.sects, s1: { ...pg.sects?.s1, start: 5, fmt: 'upperRoman' } }; }));
    expect(a[0]).toBe(S1.replace('w:start="3"', 'w:start="7"'));
    expect(a[1]).toBe(S2.replace('<w:pgNumType w:start="1" w:chapStyle="1"/>', '<w:pgNumType w:fmt="upperRoman" w:start="5" w:chapStyle="1"/>'));
    const one = docx(p('Only') + SECT_A4), b = sects(save(one, h => h, pg => { pg.pageStart = 9; pg.sides = [100, 72, 72]; }))[0];
    expect(b).toMatch(/w:top="2000" w:right="1440"/); expect(b).toContain('<w:pgNumType w:start="9"/>');
  });
  it('even pages of a later section keep their headers on', () => {
    const d = docxToHtml(file()); d.page.sects = { ...d.page.sects, s1: { ...d.page.sects?.s1, hf: { evenOdd: true, evenHeader: { html: '<p>Even</p>' } } } } as never;
    expect(part(htmlToDocx(d.html, d.page, 'x'), 'word/settings.xml')).toContain('evenAndOddHeaders');
  });
});

describe('what Write does not show', () => {
  it('text brought in from another file stays in its place', () => {
    const alt = '<w:altChunk r:id="rId20"/>', o = docx(p('Before') + alt + p('After') + SECT_A4, { extraRels: rel('rId20', 'aFChunk', 'afchunk.htm'), extraParts: { 'word/afchunk.htm': '<p>x</p>' } });
    for (const f of [(h: string) => h, (h: string) => h.replace('Before', 'Before!')]) { const x = save(o, f); expect(x).toMatch(/Before!?<\/w:t><\/w:r><\/w:p><w:altChunk r:id="rId20"\/><w:p/); }
  });
  it('a picture floating beside a list item stays floating, with the list changed or not', () => {
    const num = '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/></w:lvl></w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="0"/></w:num>';
    const pr = '<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr></w:pPr>', it1 = (t: string, more = '') => `<w:p>${pr}<w:r><w:t>${t}</w:t></w:r>${more}</w:p>`;
    const pic = '<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="1" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>3000000</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="635000" cy="635000"/><wp:wrapSquare wrapText="bothSides"/><wp:docPr id="1" name="P"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="P"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId5"/></pic:blipFill><pic:spPr/></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>';
    const o = docx(it1('First') + it1('Second', pic) + it1('Third') + SECT_A4, { numbering: num, media: { 'i.png': png1() }, extraRels: rel('rId5', 'image', 'media/i.png') });
    for (const f of [(h: string) => h, (h: string) => h.replace('First', 'First!'), (h: string) => h.replace('Second', 'Second!')]) {
      const x = save(o, f); expect((x.match(/<wp:anchor\b/g) ?? []).length).toBe(1); expect((x.match(/<w:drawing\b/g) ?? []).length).toBe(1);
      expect(x).toContain('<wp:posOffset>3000000</wp:posOffset>'); expect(/<w:p>(?:(?!<\/w:p>)[\s\S])*Second(?:(?!<\/w:p>)[\s\S])*<wp:anchor/.test(x)).toBe(true);
    }
  });
});

describe('references', () => {
  it('a cross-reference to a deleted heading stays its words', () => {
    const x = part(htmlToDocx('<p>See <span data-xref="_Ref123">Plan</span>.</p>', { w: 595, h: 842, margin: 72 }, 'x'), 'word/document.xml');
    expect(x).not.toContain('REF _Ref123'); expect(x).toContain('Plan');
  });
  it('a journal article cited stays one, also with its title changed', () => {
    const B = 'http://schemas.openxmlformats.org/officeDocument/2006/bibliography';
    const src = '<b:Source><b:Tag>Smi20</b:Tag><b:SourceType>JournalArticle</b:SourceType><b:Author><b:Author><b:NameList><b:Person><b:Last>Smith</b:Last><b:First>Ann</b:First></b:Person></b:NameList></b:Author></b:Author><b:Title>On Bricks</b:Title><b:JournalName>Walls</b:JournalName><b:Year>2020</b:Year><b:Pages>1-9</b:Pages></b:Source>';
    const o = docx(p('Text') + SECT_A4, { extraRels: rel('rId30', 'customXml', '../customXml/item1.xml'), extraParts: { 'customXml/item1.xml': `<b:Sources xmlns:b="${B}" StyleName="APA">${src}</b:Sources>` } });
    const go = (title?: string) => { const d = docxToHtml(o); if (title) d.page.sources![0].title = title; return part(mergeDocx(o, htmlToDocx(d.html, d.page, 'x', { keep: true })), 'customXml/item1.xml'); };
    expect(go()).toContain(src); expect(go('$& Walls')).toContain(src.replace('On Bricks', () => '$&amp; Walls'));
  });
});

it('a list right before a table, or at the end, goes back as Word wrote it', () => {
  const num = '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1)"/><w:lvlJc w:val="left"/></w:lvl></w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="8"><w:abstractNumId w:val="0"/></w:num>';
  const li = (t: string, n: number) => p(t, `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${n}"/></w:numPr>`, '<w:u w:val="double"/>');
  const body = `${li('A', 7)}${li('B', 7)}<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${p('T')}</w:tc></w:tr></w:tbl>${p('Mid')}${li('C', 8)}`;
  const x = save(docx(body + SECT_A4, { numbering: num }));
  expect(x).toContain(body);
});

describe('a paragraph changed here', () => {
  it('keeps its borders, tab stops, exact line spacing and right indent', () => {
    const pr = '<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="FF0000"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="FFF2CC"/><w:tabs><w:tab w:val="left" w:pos="2000"/></w:tabs><w:spacing w:line="300" w:lineRule="exact"/><w:ind w:right="720"/>';
    const x = save(docx(p('Edit me', pr) + SECT_A4), h => h.replace('Edit me', 'Edited'));
    expect(x).toContain('Edited');
    for (const k of ['<w:keepNext/>', 'w:color="FF0000"', 'w:fill="FFF2CC"', 'w:pos="2000"', 'w:line="300" w:lineRule="exact"', 'w:right="720"']) expect(x).toContain(k);
    expect(x.indexOf('<w:keepNext/>')).toBeLessThan(x.indexOf('<w:pBdr>')); expect(x.indexOf('</w:tabs>')).toBeLessThan(x.indexOf('<w:spacing'));
  });
  it('a page break between its words stays between them, and nothing is written twice', () => {
    const o = docx(`${p('Zero')}<w:p><w:r><w:t xml:space="preserve">Before </w:t><w:br w:type="page"/><w:t>After</w:t></w:r></w:p>${p('Next')}${SECT_A4}`);
    for (const f of [(h: string) => h, (h: string) => h.replace('After', 'After!')]) {
      const x = save(o, f), words = [...x.matchAll(/<w:t\b[^>]*>([^<]*)</g)].map(m => m[1].trim().replace('!', ''));
      expect(words).toEqual(['Zero', 'Before', 'After', 'Next']);
      /* (as Word wrote it, or as a paragraph that starts on a new page) */
      expect(x).toMatch(/Before(?:(?!After)[\s\S])*(?:<w:br w:type="page"\/>|<w:pageBreakBefore\/>)(?:(?!<\/w:p>)[\s\S])*After/); expect((x.match(/pageBreakBefore|w:type="page"/g) ?? []).length).toBe(1);
      expect(x).toContain(p('Next'));
    }
  });
  it('an equation deleted with Track Changes on is written as deleted', () => {
    const x = part(htmlToDocx('<p>a<del data-rev="1" data-author="A" data-date="2026-01-01T00:00:00Z"><span data-eq="">x=1</span></del></p>', { w: 595, h: 842, margin: 72 }, 'x'), 'word/document.xml');
    expect(x).toMatch(/<w:del\b[^>]*><m:oMath>/);
  });
});
it('words taken out of a header are not left in the file', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const o = docx(p('Body') + SECT_A4.replace('<w:sectPr>', '<w:sectPr><w:headerReference w:type="default" r:id="rId40"/>'), { extraRels: rel('rId40', 'header', 'header1.xml'), extraParts: { 'word/header1.xml': `<w:hdr ${W}>${p('Secret name')}</w:hdr>` } });
  const d = docxToHtml(o); expect(d.page.hf?.header?.html).toContain('Secret name');
  d.page.hf!.header = { ...d.page.hf!.header!, html: '<p>Public</p>' };
  const all = Object.values(safeUnzip(mergeDocx(o, htmlToDocx(d.html, d.page, 'x', { keep: true, bases: d.bases })))).map(b => strFromU8(b)).join('');
  expect(all).toContain('Public'); expect(all).not.toContain('Secret name');
});
