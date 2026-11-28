import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { textUnits } from '../src/search/extract';

const zip = (f: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)])));

describe('folder search text', () => {
  it('reads Word paragraphs', () => {
    const u = textUnits('a.docx', zip({ 'word/document.xml': '<w:body><w:p><w:r><w:t>Default gateway</w:t></w:r></w:p><w:p><w:r><w:t>192.168.1.1 &amp; more</w:t></w:r></w:p></w:body>' }));
    expect(u).toEqual([{ where: 'Paragraph 1', text: 'Default gateway' }, { where: 'Paragraph 2', text: '192.168.1.1 & more' }]);
  });
  it('reads slides in order', () => {
    const u = textUnits('d.pptx', zip({ 'ppt/slides/slide10.xml': '<a:t>Ten</a:t>', 'ppt/slides/slide2.xml': '<a:t>Two</a:t>' }));
    expect(u.map(x => x.where)).toEqual(['Slide 2', 'Slide 10']);
  });
  it('reads Excel cells with their sheet and address', () => {
    const u = textUnits('i.xlsx', zip({ 'xl/workbook.xml': '<sheets><sheet name="IP list" sheetId="1"/></sheets>', 'xl/sharedStrings.xml': '<sst><si><t>gateway</t></si></sst>', 'xl/worksheets/sheet1.xml': '<sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B14"><v>192</v></c></row></sheetData>' }));
    expect(u).toEqual([{ where: 'IP list · A1', text: 'gateway' }, { where: 'IP list · B14', text: '192' }]);
  });
  it('reads text files by line', () => {
    expect(textUnits('r.cfg', strToU8('a\n\nnext-hop 192.168.1.1'))).toEqual([{ where: 'Line 1', text: 'a' }, { where: 'Line 3', text: 'next-hop 192.168.1.1' }]);
  });
});
