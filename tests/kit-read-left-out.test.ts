// @vitest-environment happy-dom
// What the kit's readers say when a file is cut short, too large, locked or not as its name says, and words they passed by.
import { describe, expect, it } from 'vitest';
import { strToU8 as T, zipSync } from 'fflate';
import { makeKit } from '../kit/src/client';
import { pdfUnits, wordsOfBytes, wordsWithin } from '../src/search/folders';
import { whereLabel } from '../src/search/extract';
import { fingerprint } from '../src/search/store';
import { rtfToHtml } from '../src/formats/rtf';
import { PDFDocument, PDFString, StandardFonts } from 'pdf-lib';

const kit = makeKit(), bytes = (b: Uint8Array | string) => (typeof b === 'string' ? T(b) : b);
const read = async (name: string, b: Uint8Array | string) => { const r = await kit.readText(name, bytes(b)); if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`); return { kind: r.kind, text: r.parts.map(p => p.text), where: r.parts.map(p => p.where), notes: r.notes }; };
const what = async (name: string, b: Uint8Array | string) => { const r = await kit.identify(name, bytes(b)); if (!r.ok) throw new Error(r.error.message); return r; };
const zip = (p: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, T(v)])));
const doc = (words: string, end = '</w:body></w:document>') => `<w:document><w:body><w:p><w:r><w:t>${words}</w:t></w:r></w:p>${end}`;
const utf16 = (s: string, mark = true, big = false) => { const out = new Uint8Array((s.length + (mark ? 1 : 0)) * 2), v = new DataView(out.buffer); [...(mark ? '\ufeff' : '') + s].forEach((c, i) => v.setUint16(i * 2, c.charCodeAt(0), !big)); return out; };
const utf32 = (s: string, big = false) => { const out = new Uint8Array((s.length + 1) * 4), v = new DataView(out.buffer); [...`\ufeff${s}`].forEach((c, i) => v.setUint32(i * 4, c.codePointAt(0)!, !big)); return out; };
const book = (opf: string | Uint8Array, files: Record<string, string | Uint8Array>) => zipSync({ mimetype: T('application/epub+zip'), 'META-INF/container.xml': T('<container><rootfile full-path="c.opf"/></container>'), 'c.opf': bytes(opf), ...Object.fromEntries(Object.entries(files).map(([k, v]) => [k, bytes(v)])) });
const opf = (spine: string, items = '<item id="c0" href="c0.xhtml"/>') => `<package><metadata/><manifest>${items}</manifest>${spine}</package>`;

describe('cut short, too large or locked', () => {
  it('a document that ends too soon is read as far as it goes, and says so', async () => {
    expect(await read('a.rtf', '{\\rtf1\\ansi Hello words without end')).toMatchObject({ text: ['Hello words without end'], notes: ['It is cut short: its end is missing.'] });
    const odt = (end: string) => zipSync({ mimetype: [T('application/vnd.oasis.opendocument.text'), { level: 0 }], 'content.xml': T(`<office:document-content><office:body><office:text><text:p>FirstWords</text:p><text:p>SecondWor${end}`) });
    expect(await read('a.odt', odt(''))).toMatchObject({ text: ['FirstWords', 'SecondWor'], notes: ['It is cut short: its end is missing.'] });
    expect(await read('a.odt', odt('ds</text:p></office:text></office:body></office:document-content>'))).toMatchObject({ text: ['FirstWords', 'SecondWords'], notes: [] });
    expect(await read('a.html', '<html><body><p>FirstWords</p><script>var a = 1')).toMatchObject({ text: ['FirstWords'], notes: ['It is cut short: its end is missing.'] });
    expect((await read('a.html', '<p>Whole, with nothing closed')).notes).toEqual([]); expect((await read('a.docx', zip({ 'word/document.xml': doc('One', '') }))).notes).toEqual(['It is cut short: its end is missing.']);
    expect((await read('a.docx', zip({ 'word/document.xml': `<?xml version="1.0"?>\n<!-- <x> -->${doc('One')}\n<!-- end -->\n` }))).notes).toEqual([]);
  });
  it('a cut-short package is damaged, not of another kind; four letters are no ZIP', async () => {
    await expect(read('a.docx', zip({ 'word/document.xml': doc('One '.repeat(500)) }).slice(0, 20))).rejects.toThrow(/^damaged/);
    expect((await what('a.zip', new Uint8Array([0x50, 0x4b, 5, 6]))).warnings).toContain('It looks cut short: its end is missing.'); expect((await what('a.zip', zipSync({}))).warnings).toEqual([]);
  });
  it('a chart too large to unpack does not keep the text from being read', async () => {
    /* (a part of 80 KB that says it unpacks to 70 MB) */
    const claims = (name: string, more: Record<string, Uint8Array> = {}) => { let x = 7; const z = zipSync({ ...more, [name]: Uint8Array.from({ length: 80_000 }, () => (x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff) >> 16) }), v = new DataView(z.buffer); let at = 0; for (let i = 0; i < z.length - 46; i++) if (v.getUint32(i, true) === 0x02014b50) at = i; v.setUint32(at + 24, 70 << 20, true); return z; };
    const b = claims('word/charts/chart1.xml', { 'word/document.xml': T(doc('OK')) });
    expect(await read('a.docx', b)).toMatchObject({ text: ['OK'], notes: ['Its charts, comments and drawings are too large to be read.'] });
    await expect(read('a.docx', claims('word/document.xml'))).rejects.toThrow('too-large: It is not read: unpacked, it would take more memory than is safe.');
  }, 60_000);
  it('locked is said the same way whatever the kind', async () => {
    const b = zip({ 'word/document.xml': doc('One') }), v = new DataView(b.buffer); for (let i = 0; i < b.length - 4; i++) { const s = v.getUint32(i, true); if (s === 0x04034b50) b[i + 6] |= 1; if (s === 0x02014b50) b[i + 8] |= 1; }
    await expect(read('a.docx', b)).rejects.toThrow(/^locked/);
    for (const [ext, type] of [['odt', 'text'], ['odg', 'graphics']]) { const o = zipSync({ mimetype: [T(`application/vnd.oasis.opendocument.${type}`), { level: 0 }], 'content.xml': T('x'), 'META-INF/manifest.xml': T('<manifest:encryption-data/>') }); await expect(read(`a.${ext}`, o)).rejects.toThrow(/^locked/); expect((await what(`a.${ext}`, o)).warnings).toEqual(['It is locked with a password.']); }
  });
});

describe('what a file is', () => {
  it('an OpenDocument file packed again by another program is still one; the other kinds by their name', async () => {
    const xml = '<office:document-content><office:body><office:text><text:p>Packed</text:p></office:text></office:body></office:document-content>', type = 'application/vnd.oasis.opendocument.text', man = `<manifest:manifest><manifest:file-entry manifest:full-path="/" manifest:media-type="${type}"/></manifest:manifest>`;
    for (const p of [{ mimetype: type, 'content.xml': xml }, { 'content.xml': xml, mimetype: type }, { 'content.xml': xml, 'META-INF/manifest.xml': man }]) { expect(await read('a.odt', zip(p as never))).toMatchObject({ kind: 'odt', text: ['Packed'] }); expect((await what('a.odt', zip(p as never))).warnings).toEqual([]); }
    for (const [ext, t, label] of [['odb', 'base', 'database'], ['odc', 'chart', 'chart'], ['odf', 'formula', 'formula']]) expect(await what(`a.${ext}`, zipSync({ mimetype: [T(`application/vnd.oasis.opendocument.${t}`), { level: 0 }] }))).toMatchObject({ kind: ext, label: `OpenDocument ${label}` });
  });
  it('a web page named as a note or a table is a web page; XML without its first line is XML; a program\'s file stays one', async () => {
    const page = '<html><body><h1>TitleWords</h1><p>BodyWords</p><script>evil()</script></body></html>';
    for (const n of ['p.md', 'p.csv']) { expect(await read(n, page)).toMatchObject({ kind: 'html', text: ['TitleWords', 'BodyWords'] }); expect((await what(n, page)).warnings).toEqual([`Its name ends in .${n.slice(2)}, but it is: Web page.`]); }
    expect((await what('x.vue', page)).kind).toBe('vue'); expect((await what('x.md', '<h1 align="center">A readme</h1>')).kind).toBe('md'); expect((await what('x.xml', '<root><a>XmlWords</a></root>')).kind).toBe('xml');
  });
  it('two parts of one name are said', async () => {
    const b = zip({ 'word/document.xml': doc('FIRST'), 'word/documenu.xml': doc('SECOND') }), s = [...T('documenu')]; for (let i = 0; i < b.length - 8; i++) if (s.every((c, k) => b[i + k] === c)) b[i + 7] = 116;
    expect(await read('a.docx', b)).toMatchObject({ text: ['SECOND'], notes: ['Two parts inside it have the same name: only the last of them was read.'] });
  });
});

describe('words in their own letters', () => {
  it('UTF-32 with its mark, UTF-16 without one in any script, and lines ended by a carriage return', async () => {
    for (const big of [false, true]) expect(await read('a.txt', utf32('Hello wide\nSecond', big))).toMatchObject({ kind: 'txt', text: ['Hello wide', 'Second'], notes: [] });
    for (const s of ['আমার সোনার বাংলা আমি তোমায় ভালোবাসি', 'Привет, как дела сегодня', 'مرحبا بكم في هذا المكان']) for (const big of [false, true]) expect(await read('a.txt', utf16(s, false, big))).toMatchObject({ kind: 'txt', text: [s], notes: [] });
    expect(await read('a.txt', 'one\rtwo\rthree\r')).toMatchObject({ where: ['Line 1', 'Line 2', 'Line 3'], text: ['one', 'two', 'three'] }); expect((await read('a.txt', 'one\r\ntwo\r 5%\n')).text).toEqual(['one', 'two\r 5%']);
  });
  it('RTF with a byte-order mark, in UTF-8 or from a Mac; its header is said to be left out', async () => {
    const r = '{\\rtf1\\ansi Hello\\par}'; for (const b of [T(`\ufeff${r}`), utf16(r), utf16(r, true, true)]) expect(await read('a.rtf', b)).toMatchObject({ text: ['Hello'], notes: [] });
    expect((await read('a.rtf', "{\\rtf1\\ansi\\ansicpg65001 Caf\\'c3\\'a9 \\'e2\\'82\\'ac\\par}")).text).toEqual(['Café €']); expect((await read('a.rtf', "{\\rtf1\\mac Caf\\'8e\\par}")).text).toEqual(['Café']);
    expect(await read('a.rtf', '{\\rtf1{\\header HeaderWords}{\\footer {\\b FooterWords}}Body{\\footnote FootWords}\\par}')).toMatchObject({ text: ['Body'], notes: ['Not read: headers and footers, footnotes.'] });
    const left = {}; rtfToHtml('{\\rtf1{\\header {\\pict 00ff}{\\*\\x y}\\par}Body\\par}', left); expect(left).not.toHaveProperty('headers');
  });
  it('a book: chapters in their own encoding, one listed that is not there, none at all, words in a drawing', async () => {
    const spine = '<spine><itemref idref="c0"/></spine>', page = (s: string, enc = 'UTF-8') => `<?xml version="1.0" encoding="${enc}"?><html><body>${s}</body></html>`, latin = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));
    expect((await read('a.epub', book(opf(spine), { 'c0.xhtml': utf16(page('<p>Wide words</p>', 'UTF-16')) }))).text).toEqual(['Wide words']); expect((await read('a.epub', book(opf(spine), { 'c0.xhtml': latin(page('<p>Café words</p>', 'ISO-8859-1')) }))).text).toEqual(['Café words']);
    expect((await read('a.epub', book(utf16(opf(spine)), { 'c0.xhtml': page('<p>One</p>') }))).text).toEqual(['One']);
    expect(await read('a.epub', book(opf('<spine><itemref idref="c0"/><itemref idref="ghost"/></spine>'), { 'c0.xhtml': page('<p>One</p>') }))).toMatchObject({ text: ['One'], notes: ['One chapter is missing from the file.'] });
    for (const none of ['<spine/>', '']) expect((await read('a.epub', book(opf(none), { 'c0.xhtml': page('<p>One</p>') }))).notes).toEqual(['It lists no chapters, so nothing was read.']);
    expect((await read('a.epub', book(opf(spine), { 'c0.xhtml': page('<p>Before</p><svg><title>t</title><text x="1">Svg <tspan>Words</tspan></text><text>More</text></svg><p>After</p>') }))).text).toEqual(['Before', 'Svg Words', 'More', 'After']);
  });
  it('a DOCTYPE with a list of its own gives no words', async () => {
    const svg = '<!DOCTYPE svg [ <!ENTITY ns "http://ns.example/a>b"> <!-- ] --> ]><svg><text>HelloSVG</text></svg>'; for (const n of ['x.svg', 'x.xml', 'x.html']) expect((await read(n, svg)).text).toEqual(['HelloSVG']);
  });
  it('Excel: true and false by their names, a formula without its answer is said', async () => {
    const sheet = (cells: string) => zip({ 'xl/workbook.xml': '<sheets><sheet name="S" sheetId="1"/></sheets>', 'xl/worksheets/sheet1.xml': `<worksheet><row r="1">${cells}</row></worksheet>` });
    expect(await read('a.xlsx', sheet('<c r="A1" t="b"><v>1</v></c><c r="B1" t="b"><v>0</v></c><c r="C1"><f>SUM(A1)</f></c><c r="D1"><f>A1</f><v></v></c><c r="E1" t="str"><f>""</f><v></v></c><c r="F1"><f>1+1</f><v>2</v></c>'))).toMatchObject({ text: ['TRUE', 'FALSE', '2'], notes: ['2 formulas have no answer kept in the file, so they are not read.'] });
  });
});

describe('in the folder search', () => {
  it('a file read only in part has a note, one with a picture none; the note is no part of what two copies share', async () => {
    const long = await wordsOfBytes('a.txt', T('word '.repeat(500_000))); expect(long.at(-1)).toMatchObject({ where: 'Note', text: 'It is very long: only its first part was read.' });
    const pic = await wordsOfBytes('a.docx', zip({ 'word/document.xml': doc('One'), 'word/media/a.png': 'x' })); expect(pic.map(u => u.where)).toEqual(['Paragraph 1']);
    expect(fingerprint({ name: 'a', units: long })).toBe(fingerprint({ name: 'b', units: long.slice(0, -1) }));
  }, 60_000);
  it('a PDF: its comments, all of a long page, and the pages not read also when the time is up', async () => {
    const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), p = d.addPage([400, 400]);
    for (let i = 0; i < 60; i++) p.drawText(`${'abcd '.repeat(100)}end${i}`, { x: 1, y: 390 - i * 6, size: 1.2, font: f });
    p.node.addAnnot(d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [1, 1, 9, 9], Contents: PDFString.of('SECRETNOTE') })));
    const u = await pdfUnits('a.pdf', await d.save()); expect(u.map(x => x.where)).toEqual(['Page 1', 'Page 1, comments']); expect(u[0].text.length).toBeGreaterThan(20_000); expect(u[0].text).toContain('end59'); expect(u[1]).toMatchObject({ page: 1, text: 'SECRETNOTE' });
    expect(whereLabel('Page 3, comments')).toBe('Page 3 · Comments');
  });
  it('a large file is handed over a few times only', async () => {
    const seen: number[] = [], K = await import('../src/core/kit'), had = K.kit.pdfReader; (K.kit as { pdfReader: unknown }).pdfReader = () => ({ read: async (_b: Uint8Array, o: { from: number; maxPages: number }) => { seen.push(o.maxPages); return { pages: Array.from({ length: o.maxPages }, (_, i) => ({ page: o.from + i, lines: ['x'] })), total: 1000, ...(o.from === 1 ? { unread: [2] } : {}) }; } });
    try {
      await pdfUnits('a.pdf', new Uint8Array(1000)); expect(seen).toHaveLength(20); seen.length = 0; await pdfUnits('a.pdf', new Uint8Array(50 << 20)); expect(seen.length).toBeLessThanOrEqual(2);
      const early = await pdfUnits('a.pdf', new Uint8Array(1000), undefined, undefined, -1); expect(early.slice(-2).map(x => x.text)).toEqual(['Only the first 50 pages were read in the time there was.', '1 of its pages could not be read.']);
    } finally { (K.kit as { pdfReader: unknown }).pdfReader = had; }
  });
  it('a book not read whole says so', async () => { expect((await wordsWithin('a.epub', book(opf('<spine/>'), {}), 5000)).at(-1)).toMatchObject({ where: 'Note' }); });
});
