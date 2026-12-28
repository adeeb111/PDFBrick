// @vitest-environment happy-dom
// Folder search reads HTML as its words, not its tags (PT-266); and every file but a PDF through the kit.
import { describe, it, expect } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { textUnits } from '../src/search/extract';
import { wordsOfBytes, wordsWithin } from '../src/search/folders';

describe('folder search, HTML', () => {
  it('indexes the text without tags, styles or scripts, with entities decoded', () => {
    const html = strToU8('<html><head><style>p { color: red }</style><script>var div = 1;</script></head><body><p>Our <b>quick</b> brown fox &amp; friends at the caf&eacute;.</p><p class="x">Next &#233;t&#xE9;</p></body></html>');
    const u = textUnits('e.html', html).map(x => `${x.where}: ${x.text}`);
    expect(u).toEqual(['Paragraph 1: Our quick brown fox & friends at the café.', 'Paragraph 2: Next été']);
  });
});

describe('folder search reads through the kit', () => {
  const zip = (parts: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)])));
  it('the same pieces as before; an empty text has no words, and a damaged file fails', async () => {
    const docx = zip({ 'word/document.xml': '<w:body><w:p><w:t>First</w:t></w:p><w:p><w:t>Second</w:t></w:p></w:body>' });
    expect(await wordsOfBytes('a.docx', docx)).toEqual([{ where: 'Paragraph 1', text: 'First' }, { where: 'Paragraph 2', text: 'Second' }]);
    expect(await wordsOfBytes('a.xml', strToU8('<svg><text>Label</text></svg>'))).toEqual([{ where: 'Paragraph 1', text: 'Label' }]);
    expect(await wordsOfBytes('a.txt', new Uint8Array())).toEqual([]); await expect(wordsOfBytes('a.docx', new Uint8Array())).rejects.toThrow(); await expect(wordsOfBytes('a.docx', docx.subarray(0, 60))).rejects.toThrow();
  });
  it('a book, and a note when not all of it was read', async () => {
    const book = zip({ 'META-INF/container.xml': '<rootfile full-path="c.opf"/>', 'c.opf': '<package><manifest><item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>', 'a.xhtml': '<body><p>One</p></body>' });
    expect(await wordsWithin('b.epub', book, 5000)).toEqual([{ where: 'Paragraph 1', text: 'One' }, { where: 'Note', text: 'Not all of the book was read.' }]);
  });
});
