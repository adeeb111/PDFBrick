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
  it('Word: only words are words, a text box once, nothing deleted or a field\'s code', async () => {
    const box = '<w:txbxContent><w:p><w:r><w:t>In the box</w:t></w:r></w:p></w:txbxContent>';
    const r = await read('a.docx', zip({ 'word/document.xml': `<w:document><w:body><w:p><w:r><w:t>Before</w:t></w:r><w:r><mc:AlternateContent><mc:Choice><w:drawing><wp:posOffset>228600</wp:posOffset>${box}</w:drawing></mc:Choice><mc:Fallback><w:pict>${box}</w:pict></mc:Fallback></mc:AlternateContent></w:r><w:r><w:t xml:space="preserve"> after</w:t></w:r></w:p><w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:del><w:r><w:delText>old</w:delText></w:r></w:del><w:ins><w:r><w:t>new</w:t></w:r></w:ins><w:moveFrom><w:r><w:t>moved</w:t></w:r></w:moveFrom><w:r><w:instrText> PAGE \\* MERGEFORMAT </w:instrText></w:r><w:r><w:tab/><w:t>7 &lt; 8</w:t></w:r></w:p></w:body></w:document>`, 'word/charts/chart1.xml': '<c:chart><c:title><a:p><a:r><a:t>Sales</a:t></a:r></a:p></c:title><c:cat><c:strRef><c:strCache><c:ptCount val="2"/><c:pt idx="0"><c:v>North</c:v></c:pt><c:pt idx="1"><c:v>South</c:v></c:pt></c:strCache></c:strRef></c:cat><c:val><c:numCache><c:pt idx="0"><c:v>41</c:v></c:pt></c:numCache></c:val></c:chart>', 'word/diagrams/data1.xml': '<dgm:pt><a:p><a:r><a:t>Boss</a:t></a:r></a:p></dgm:pt>', 'word/embeddings/oleObject1.bin': 'x' }));
    expect(lines(r)).toEqual(['Paragraph 1: Before after', 'Paragraph 1: In the box', 'Paragraph 2: new 7 < 8', 'Charts: Sales North South', 'Diagrams: Boss']); expect(r.notes).toEqual(['Files and objects put into it are not read.']);
  });
  it('Excel: cells with no address, names with a prefix or backslashes, text boxes, charts and the header', async () => {
    const drawing = '<xdr:wsDr><xdr:twoCellAnchor><xdr:from><xdr:col>6</xdr:col><xdr:row>2</xdr:row></xdr:from><xdr:sp><xdr:txBody><a:p><a:r><a:t>In a box</a:t></a:r></a:p></xdr:txBody></xdr:sp></xdr:twoCellAnchor><xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:row>9</xdr:row></xdr:from><c:chart r:id="rId1"/></xdr:twoCellAnchor></xdr:wsDr>', rel = (id: string, type: string, to: string) => `<Relationships><Relationship Id="${id}" Type="http://x/${type}" Target="${to}"/></Relationships>`;
    const parts = { 'xl/workbook.xml': '<x:workbook><x:sheets><x:sheet name="S" sheetId="1" r:id="rId1"/></x:sheets></x:workbook>', 'xl/_rels/workbook.xml.rels': rel('rId1', 'worksheet', 'worksheets/first.xml'), 'xl/worksheets/first.xml': '<x:worksheet><x:sheetData><x:row><x:c><x:v>1</x:v></x:c><x:c/><x:c t="inlineStr"><x:is><x:t>third</x:t></x:is></x:c></x:row><x:row/><x:row><x:c r="D3"><x:v>4</x:v></x:c><x:c><x:v>5</x:v></x:c></x:row><x:row r="9"><x:c><x:v>9</x:v></x:c></x:row></x:sheetData><x:headerFooter><x:oddHeader>&amp;C&amp;"Arial,Bold"Budget &amp;P</x:oddHeader></x:headerFooter></x:worksheet>', 'xl/worksheets/_rels/first.xml.rels': rel('rId1', 'drawing', '../drawings/drawing1.xml'), 'xl/drawings/drawing1.xml': drawing, 'xl/drawings/_rels/drawing1.xml.rels': rel('rId1', 'chart', '../charts/chart1.xml'), 'xl/charts/chart1.xml': '<c:title><a:t>Growth</a:t></c:title>' };
    const want = ['S · A1: 1', 'S · C1: third', 'S · D3: 4', 'S · E3: 5', 'S · A9: 9', 'S · G3: In a box', 'S · A10: Growth', 'S · Header: Budget']; expect(lines(await read('a.xlsx', zip(parts)))).toEqual(want);
    const odd = zip(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k.replace(/\//g, '\\'), v]))); expect(lines(await read('a.xlsx', odd))).toEqual(want); expect(await kit.identify('a.xlsx', odd)).toMatchObject({ kind: 'xlsx', fits: true, warnings: [] });
    /* (the Sheets reader places such cells the same way) */
    const { readXlsx } = await import('../src/office/sheet-io'); expect([...readXlsx(zip({ 'xl/workbook.xml': '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>', 'xl/_rels/workbook.xml.rels': rel('rId1', 'worksheet', 'worksheets/sheet1.xml'), 'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row/><row><c><v>1</v></c><c><v>2</v></c></row></sheetData></worksheet>' }))[0].cells.keys()]).toHaveLength(2);
  });
  it('PowerPoint: charts, diagrams and comments on their slide, the master once, without its empty places', async () => {
    const rel = (...r: [string, string][]) => `<Relationships>${r.map(([type, to], i) => `<Relationship Id="rId${i + 1}" Type="http://x/${type}" Target="${to}"/>`).join('')}</Relationships>`;
    expect(lines(await read('a.pptx', zip({ 'ppt/presentation.xml': '', 'ppt/slides/slide1.xml': '<p:sp><a:p><a:t>Title</a:t></a:p></p:sp>', 'ppt/slides/_rels/slide1.xml.rels': rel(['chart', '../charts/chart1.xml'], ['diagramData', '../diagrams/data1.xml'], ['comments', '../comments/comment1.xml'], ['slideLayout', '../slideLayouts/slideLayout1.xml']), 'ppt/charts/chart1.xml': '<a:t>Sales</a:t>', 'ppt/diagrams/data1.xml': '<a:p><a:t>Boss</a:t></a:p>', 'ppt/comments/comment1.xml': '<p:cm><p:text>Check it</p:text></p:cm>', 'ppt/slideLayouts/slideLayout1.xml': '<p:sp><p:nvPr><p:ph type="title"/></p:nvPr><a:p><a:t>Click to add title</a:t></a:p></p:sp><p:sp><a:p><a:t>Internal use</a:t></a:p></p:sp>' })))).toEqual(['Slide 1: Title Sales Boss Check it', 'Slide master: Internal use']);
  });
  it('a file inside a file does not decide what the file is', async () => {
    /* (an .xls whose first folder holds a Word document: the names in the root say what it is) */
    const b = new Uint8Array(512 * 4), v = new DataView(b.buffer); b.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); v.setUint16(0x1a, 3, true); v.setUint16(0x1e, 9, true); v.setUint16(0x20, 6, true); v.setUint32(0x2c, 1, true); v.setUint32(0x30, 1, true); v.setUint32(0x38, 4096, true); v.setUint32(0x3c, 0xfffffffe, true); v.setUint32(0x44, 0xfffffffe, true); b.fill(0xff, 0x4c, 1024); v.setUint32(0x4c, 0, true); v.setUint32(512, 0xfffffffd, true); v.setUint32(516, 2, true); v.setUint32(520, 0xfffffffe, true);
    const F = 0xffffffff, entry = (i: number, name: string, type: number, left = F, right = F, child = F) => { const o = 1024 + i * 128; [...name].forEach((c, k) => v.setUint16(o + k * 2, c.charCodeAt(0), true)); b[o + 66] = type; [left, right, child].forEach((n, k) => v.setUint32(o + 68 + k * 4, n, true)); };
    entry(0, 'Root Entry', 5, F, F, 1); entry(1, 'MBD00000001', 1, F, 2, 3); entry(2, 'Workbook', 2); entry(3, 'WordDocument', 2); expect(await kit.identify('a.xls', b)).toMatchObject({ kind: 'xls', warnings: [] });
    entry(1, 'ENCRYPTEDPACKAGE\0', 2, F, F); for (const name of ['a.docx', 'a.xlsx', 'a']) { expect(await kit.identify(name, b)).toMatchObject({ kind: 'office', warnings: ['It is locked with a password.'] }); expect(await kit.readText(name, b)).toMatchObject({ error: { code: 'locked' } }); }
  });
  it('a .doc that says it goes on for billions of letters is not walked through', async () => {
    const b = fixture('old-office/a.doc').slice(), at = b.findIndex((x, i) => i % 512 === 0 && x === 0xec && b[i + 1] === 0xa5); new DataView(b.buffer).setUint32(at + 0x4c, 0x7fffffff, true); const t = Date.now(); await kit.readText('a.doc', b); expect(Date.now() - t).toBeLessThan(3000);
  });
  it('millions of empty-ish paragraphs: a part of them, and a note', async () => {
    const r = await read('a.docx', zipSync({ 'word/document.xml': T(`<w:body>${'<w:p><w:r><w:t>a</w:t></w:r></w:p>'.repeat(400_000)}</w:body>`) })); expect(r.parts).toHaveLength(300_000); expect(r.notes).toEqual(['It is very long: only its first part was read.']);
  });
  it('old encodings: the one a page names is used, else a note; Western letters need none', async () => {
    const ru = Uint8Array.from('Привет мир', c => (c === ' ' ? 32 : c.charCodeAt(0) - 0x350)), page = new Uint8Array([...T('<meta charset="windows-1251"><p>'), ...ru]); expect(await read('a.html', page)).toMatchObject({ parts: [{ text: 'Привет мир' }], notes: [] });
    expect((await read('a.txt', ru)).notes.join()).toContain('old encoding'); expect(await read('a.txt', Uint8Array.from('Le café de René à Orléans', c => c.charCodeAt(0)))).toMatchObject({ parts: [{ text: 'Le café de René à Orléans' }], notes: [] });
  });
  it('a mailbox and a message by what they say, whatever their names; a name that is no text is told', async () => {
    const m = 'From: a@example.com\nSubject: hi\nDate: x\n\nHello\n', box = `From a@example.com Mon Dec 28 01:02:03 2026\n${m}\nFrom b@example.com Mon Dec 28 01:02:03 2026\n${m}`;
    for (const n of ['a.eml', 'a.mbox', 'a.txt', 'a']) { expect((await read(n, m)).kind, n).toBe('eml'); expect((await read(n, box)).parts, n).toHaveLength(2); } expect((await read('a.eml', 'just words')).kind).toBe('txt'); expect(await kit.readText(5 as never, T('x'))).toMatchObject({ error: { code: 'bad-input' } });
  });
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
