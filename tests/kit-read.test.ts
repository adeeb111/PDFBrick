// The words of a file as the kit reads them (kit/src/read.ts).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync, strToU8, zipSync } from 'fflate';
import { makeKit } from '../kit/src/client';

const kit = makeKit(), T = strToU8, fixture = (p: string) => { const b = new Uint8Array(readFileSync(`tests/fixtures/${p}`)); return p.endsWith('.gz') ? gunzipSync(b) : b; };
const zip = (parts: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, T(v)])));
const read = async (name: string, b: Uint8Array | string, maxPages?: number) => { const r = await kit.readText(name, typeof b === 'string' ? T(b) : b, { maxPages }); if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`); return r; };
const lines = (r: { parts: { where: string; text: string }[] }) => r.parts.map(p => `${p.where}: ${p.text}`);
const deck = (n: number) => zip({ 'ppt/presentation.xml': '', ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`ppt/slides/slide${i + 1}.xml`, `<a:p><a:t>Slide words ${i + 1}</a:t></a:p>`])) });
const DOCX = zip({ 'word/document.xml': '<w:body><w:p><w:r><w:t>First</w:t></w:r></w:p><w:p><w:r><w:t>Second</w:t></w:r></w:p></w:body>', 'word/media/image1.png': 'x' });
const odf = (type: string, content: string) => zipSync({ mimetype: [T(`application/vnd.oasis.opendocument.${type}`), { level: 0 }], 'content.xml': T(`<office:document-content><office:automatic-styles><number:text>/</number:text></office:automatic-styles><office:body>${content}</office:body></office:document-content>`) });
const epub = (chapters: string[], more: Record<string, string> = {}) => zip({ mimetype: 'application/epub+zip', 'META-INF/container.xml': '<container><rootfile full-path="OEBPS/c.opf"/></container>', 'OEBPS/c.opf': `<package><metadata><dc:title>A book</dc:title></metadata><manifest>${chapters.map((_, i) => `<item id="c${i}" href="c${i}.xhtml"/>`).join('')}</manifest><spine>${chapters.map((_, i) => `<itemref idref="c${i}"/>`).join('')}</spine></package>`, ...Object.fromEntries(chapters.flatMap((c, i) => (c ? [[`OEBPS/c${i}.xhtml`, `<html><head><title/></head><body>${c}</body></html>`]] : []))), ...more });

describe('the words of a file', () => {
  it('Office files, by what they are and not by their name', async () => {
    for (const name of ['a.docx', 'a.pdf', 'a']) expect(await read(name, DOCX)).toMatchObject({ kind: 'docx', parts: [{ where: 'Paragraph 1', text: 'First' }, { where: 'Paragraph 2', text: 'Second' }], notes: ['Text in pictures is not read.'] });
    expect(await read('d.pptx', deck(5), 2)).toMatchObject({ pages: 5, parts: [{ where: 'Slide 1', page: 1 }, { where: 'Slide 2', page: 2 }], notes: ['Only the first 2 of 5 slides were read.'] });
    expect(lines(await read('i.xlsx', zip({ 'xl/workbook.xml': '<sheets><sheet name="IP list" sheetId="1"/></sheets>', 'xl/worksheets/sheet1.xml': '<c r="B2"><v>42</v></c>' })))).toEqual(['IP list · B2: 42']);
  });
  it('Word, Excel and PowerPoint 97 to 2003', async () => {
    for (const [f, kind] of [['old-office/a.doc', 'doc'], ['old-office/a.xls', 'xls'], ['old-office/a.ppt.gz', 'ppt'], ['binary-office/libreoffice.doc', 'doc'], ['binary-office/libreoffice.xls', 'xls'], ['binary-office/libreoffice.ppt.gz', 'ppt']]) { const r = await read('x', fixture(f)); expect(r.kind).toBe(kind); expect(r.parts.length, f).toBeGreaterThan(0); expect(r.parts.map(p => p.text).join(' '), f).toMatch(/[a-z]/i); }
  });
  it('OpenDocument text, sheets and slides, without the words taken out, their notes apart', async () => {
    const t = await read('a.odt', odf('text', '<office:text><text:tracked-changes><text:p>Gone</text:p></text:tracked-changes><text:h>Title</text:h><text:p>One<text:s text:c="2"/>two<text:tab/>&amp; <text:span>three</text:span><text:note><text:note-citation>1</text:note-citation><text:note-body><text:p>A note</text:p></text:note-body></text:note> end</text:p><text:p/></office:text>'));
    expect(lines(t)).toEqual(['Paragraph 1: Title', 'Paragraph 2: One  two & three end', 'Footnotes: A note']);
    const s = await read('a.ods', odf('spreadsheet', '<office:spreadsheet><table:table table:name="Costs"><table:table-row table:number-rows-repeated="3"><table:table-cell/></table:table-row><table:table-row><table:table-cell table:number-columns-repeated="2"/><table:table-cell><text:p>12.50</text:p><office:annotation><dc:creator>x</dc:creator><text:p>check</text:p></office:annotation></table:table-cell></table:table-row></table:table></office:spreadsheet>'));
    expect(lines(s).sort()).toEqual(['Costs · C4: 12.50', 'Costs · C4: check']);
    expect(await read('a.odp', odf('presentation', '<office:presentation><draw:page draw:name="p1"><draw:frame><text:p>Hello</text:p></draw:frame></draw:page><draw:page><text:p>World</text:p></draw:page></office:presentation>'))).toMatchObject({ pages: 2, parts: [{ where: 'Slide 1', page: 1, text: 'Hello' }, { where: 'Slide 2', page: 2, text: 'World' }] });
  });
  it('web pages without a window: letters by name, quotes around a >, scripts left out', async () => {
    expect(lines(await read('a.html', '<html><head><title>Top</title><style>p{}</style><script>if (a<b) "</p>"</script></head><body><p title="a > b">caf&eacute; &amp; t&eacute &#150; 1 < 2 &lt;b&gt;</p><!-- <p>no</p> --><P>Next<br/>line &unknown;</P></body></html>'))).toEqual(['Paragraph 1: Top', 'Paragraph 2: café & té – 1 < 2 <b>', 'Paragraph 3: Next', 'Paragraph 4: line &unknown;']);
  });
  it('rich text, books and mail', async () => {
    expect(lines(await read('a.rtf', '{\\rtf1\\ansi Caf\\\'e9 {\\b bold}\\par Two\\par}'))).toEqual(['Paragraph 1: Café bold', 'Paragraph 2: Two']);
    expect(await read('b.epub', epub(['<h1>One</h1><p>First words</p>', '', '<p>Last <img src="a.png" alt="map"/></p>']))).toMatchObject({ kind: 'epub', parts: [{ where: 'Paragraph 1', text: 'One' }, { text: 'First words' }, { where: 'Paragraph 3', text: 'Last [picture: map]' }], notes: ['One chapter is missing from the file.'] });
    expect((await read('b.mobi', fixture('medium/book.mobi'))).parts.length).toBeGreaterThan(0);
    const m = await read('n.eml', fixture('medium/note.eml')); expect(m.parts).toHaveLength(1); expect(m.parts[0].text).toMatch(/From: .+\n/); expect((await read('n.mbox', fixture('medium/inbox.mbox'))).parts.length).toBeGreaterThan(1);
  });
  it('text line by line; a log with zeros in it is still read', async () => {
    expect(await read('r.cfg', 'a\n\nnext-hop 192.0.2.1')).toMatchObject({ parts: [{ where: 'Line 1', text: 'a' }, { where: 'Line 3', text: 'next-hop 192.0.2.1' }], notes: [] });
    expect(await read('r.log', 'started\n\0\0\0\0\nstopped')).toMatchObject({ parts: [{ text: 'started' }, {}, { text: 'stopped' }], notes: ['Parts of it are not text.'] });
    expect((await read('long.txt', 'word '.repeat(500_000))).notes).toEqual(['It is very long: only its first part was read.']);
  });
  it('a PDF, whatever it is called', async () => { expect(await read('scan.txt', fixture('damaged/01-multipage-bookmarks-links.pdf'), 1)).toMatchObject({ kind: 'pdf', parts: [{ where: 'Page 1', page: 1 }] }); });
  it('says what it cannot read, and why', async () => {
    expect(await read('p.jpg', fixture('photos/sydney.jpg'))).toMatchObject({ kind: 'jpeg', parts: [], notes: ['Text in pictures is not read.'] });
    const code = async (name: string, b: Uint8Array) => { const r = await kit.readText(name, b); return r.ok ? 'ok' : r.error.code; }, exe = new Uint8Array(600); exe.set(T('MZ'));
    expect(await code('a.txt', exe)).toBe('unsupported'); expect(await code('a.zip', zip({ 'a.txt': 'x' }))).toBe('unsupported'); expect(await code('a.docx', new Uint8Array())).toBe('empty'); expect(await code('a.pdf', fixture('locked/needs-password.pdf'))).toBe('locked');
    expect(await code('b.epub', epub(['<p>x</p>'], { 'META-INF/encryption.xml': '<EncryptedData><EncryptionMethod Algorithm="other"/></EncryptedData>' }))).toBe('locked'); expect(await code('a.docx', DOCX.subarray(0, DOCX.length - 60))).toBe('damaged');
    /* (a small file that unpacks to more than is safe is not unpacked) */
    expect(await code('bomb.docx', zipSync({ 'word/document.xml': new Uint8Array(80 * 1024 * 1024) }))).toBe('too-large');
  });
  it('never throws: files cut anywhere and random bytes in any clothes', async () => {
    let seed = 3; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const all: [string, Uint8Array][] = [['a.docx', DOCX], ['a.pptx', deck(2)], ['a.epub', epub(['<p>x</p>'])], ['a.odt', odf('text', '<office:text><text:p>a</text:p></office:text>')], ['a.doc', fixture('old-office/a.doc')], ['a.xls', fixture('old-office/a.xls')], ['a.ppt', fixture('old-office/a.ppt.gz')], ['a.mobi', fixture('medium/book.mobi')], ['a.eml', fixture('medium/note.eml')], ['a.rtf', T('{\\rtf1\\ansi a {\\b b}\\par}')], ['a.html', T('<p title="x">a &amp; b</p><script>')]];
    for (const [name, b] of all) for (let k = 0; k < 12; k++) { const cut = b.slice(0, Math.ceil(b.length * (k + 1) / 12)); if (k % 2) for (let i = 0; i < 6; i++) cut[Math.floor(rnd() * cut.length)] = Math.floor(rnd() * 256); expect(await kit.readText(name, cut), `${name} ${k}`).toHaveProperty('ok'); }
    for (const name of ['a', 'a.txt', 'a.docx', 'a.html', 'a.eml', 'a.pdf']) for (const n of [1, 50, 3000]) expect(await kit.readText(name, Uint8Array.from({ length: n }, () => Math.floor(rnd() * 256)))).toHaveProperty('ok');
  }, 60_000);
});
