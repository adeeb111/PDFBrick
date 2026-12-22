// @vitest-environment happy-dom
// RTF opened in Write: a footnote is not put into its sentence, hidden and deleted words stay out, letters are read in
// their font's encoding, and a new page or section starts a paragraph.
import { describe, it, expect } from 'vitest';
import { rtfToHtml, type LeftOut } from '../src/formats/documents';

const read = (body: string, head = '\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fnil\\fcharset0 Calibri;}{\\f1\\froman\\fprq2\\fcharset204{\\*\\panose 02}Times;}{\\f2\\fnil\\fcharset128 MS;}{\\f3\\fnil\\fcharset238 A;}}') => { const left: LeftOut = {}; return { html: rtfToHtml(`{\\rtf1${head}${body}}`, left), left }; };
describe('RTF words', () => {
  it('a footnote stays out of the sentence and is said to be left out', () => {
    expect(read('Before{\\super 1}{\\footnote\\pard \\chftn note \\b text} end.\\par')).toEqual({ html: '<p>Before1 end.</p>', left: { notes: 1 } });
    expect(read('A{\\*\\annotation a remark} b\\par').left.comments).toBe(1);
    expect(read('{\\headerf first page head\\par}Body\\par').html).toBe('<p>Body</p>');
  });
  it('hidden and deleted words are not words of the document', () => {
    const r = read('H2O{\\v  hidden text} seen {\\deleted\\revauthdel1 gone }kept \\v off\\v0 on\\par');
    expect(r.html).toBe('<p>H2O seen kept on</p>'); expect(r.left.hidden).toBeGreaterThan(0);
  });
  it('letters are read in the encoding of their font', () => {
    expect(read("\\f1\\'cf\\'f0\\'e8\\f0  caf\\'e9 {\\f3 \\'b3\\'f3d\\'9f} {\\f2 \\'93\\'fa\\'96\\{\\'83A}\\par").html).toBe('<p>При café łódź 日本ア</p>');
    expect(read("\\f1\\'cf\\plain\\'e9\\par").html).toBe('<p>Пé</p>');
    expect(read("\\'93\\'fa\\'82\\'a0 ab\\par", '\\ansi\\ansicpg932').html).toBe('<p>日あ ab</p>');
  });
  it('a new page or section starts a new paragraph, and adds none where one had ended', () => {
    expect(read('one\\page two\\sect three\\par\\page four\\par').html).toBe('<p>one</p><p>two</p><p>three</p><p>four</p>');
  });
});
