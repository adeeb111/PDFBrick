import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { textUnits } from '../src/search/extract';

const zip = (f: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)])));
const rel = (type: string, target: string) => `<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/></Relationships>`;

describe('round 3: folder search reads every part with words', () => {
  it('Word headers, footers, footnotes and comments (T1-2)', () => {
    const u = textUnits('a.docx', zip({
      'word/document.xml': '<w:p><w:r><w:t>Body</w:t></w:r></w:p>',
      'word/header1.xml': '<w:p><w:t>Confidential Acme</w:t></w:p>',
      'word/footer1.xml': '<w:p><w:t>Page footer</w:t></w:p>',
      'word/footnotes.xml': '<w:footnote><w:p><w:t>See clause 9</w:t></w:p></w:footnote>',
      'word/comments.xml': '<w:comment><w:p><w:t>Check this</w:t></w:p></w:comment>',
    }));
    expect(u).toEqual([{ where: 'Paragraph 1', text: 'Body' }, { where: 'Header', text: 'Confidential Acme' }, { where: 'Footer', text: 'Page footer' }, { where: 'Footnotes', text: 'See clause 9' }, { where: 'Comments', text: 'Check this' }]);
  });
  it('a slide with its speaker notes (T1-2)', () => {
    const u = textUnits('d.pptx', zip({
      'ppt/slides/slide1.xml': '<a:p><a:t>Title</a:t></a:p>',
      'ppt/slides/_rels/slide1.xml.rels': rel('notesSlide', '../notesSlides/notesSlide1.xml'),
      'ppt/notesSlides/notesSlide1.xml': '<a:p><a:t>Mention the rebate</a:t></a:p><a:p><a:fld id="x" type="slidenum"><a:t>1</a:t></a:fld></a:p>',
    }));
    expect(u).toEqual([{ where: 'Slide 1', page: 1, text: 'Title Mention the rebate' }]);
  });
  it('an Excel cell comment at its cell (T1-2)', () => {
    const u = textUnits('i.xlsx', zip({
      'xl/workbook.xml': '<sheets><sheet name="Costs" sheetId="1"/></sheets>',
      'xl/worksheets/sheet1.xml': '<sheetData><row><c r="A1"><v>5</v></c></row></sheetData>',
      'xl/worksheets/_rels/sheet1.xml.rels': rel('comments', '../comments1.xml'),
      'xl/comments1.xml': '<comments><commentList><comment ref="A1" authorId="0"><text><r><t>estimate only</t></r></text></comment></commentList></comments>',
    }));
    expect(u).toEqual([{ where: 'Costs · A1', text: '5' }, { where: 'Costs · A1', text: 'estimate only' }]);
  });
  it('the words in an XML file\'s CDATA (T93-1)', () => {
    const u = textUnits('feed.xml', new TextEncoder().encode('<rss><item><description><![CDATA[quarterly <b>report</b> Q3 & more]]></description></item></rss>'));
    expect(u.map(x => x.text).join(' ')).toContain('quarterly <b>report</b> Q3 & more');
  });
});
