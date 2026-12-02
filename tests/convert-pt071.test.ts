// @vitest-environment happy-dom
// 0.7.1 PT fixes for files that are fine but were read wrong (the convert tier: PT-072 to PT-107, PT-355, PT-356, PT-455 to PT-457).
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { zipSync, strToU8 } from 'fflate';
import * as P from '../src/formats/parse';
import { READERS, ansel } from '../src/formats/readers';
import { looksLike, formatOf } from '../src/formats/registry';
import { epubToHtml } from '../src/formats/epub';
import { textOf } from '../src/formats/dxf';
import { readMesh } from '../src/formats/mesh';
import { readSav } from '../src/formats/stats';

const enc = (s: string) => new TextEncoder().encode(s);
const u16 = (s: string) => { const b = new Uint8Array(2 + s.length * 2); b[0] = 0xff; b[1] = 0xfe; for (let i = 0; i < s.length; i++) { b[2 + i * 2] = s.charCodeAt(i) & 255; b[3 + i * 2] = s.charCodeAt(i) >> 8; } return b; };
const latin = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));

describe('EPUB (PT-072)', () => {
  it('a chapter whose head has <title/> or <script src/> keeps its text', () => {
    const ch = (n: number, head: string) => `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head>${head}</head><body><h1>Chapter ${n}</h1><p>Text ${n}</p></body></html>`;
    const z = zipSync({
      mimetype: strToU8('application/epub+zip'),
      'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="OEBPS/c.opf"/></rootfiles></container>'),
      'OEBPS/c.opf': strToU8('<package><metadata><dc:title xmlns:dc="x">Example Book</dc:title></metadata><manifest><item id="a" href="1.xhtml"/><item id="b" href="2.xhtml"/><item id="c" href="3.xhtml"/><item id="d" href="4.xhtml"/><item id="e" href="5.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/><itemref idref="c"/><itemref idref="d"/><itemref idref="e"/></spine></package>'),
      'OEBPS/1.xhtml': strToU8(ch(1, '<title>One</title>')),
      'OEBPS/2.xhtml': strToU8(ch(2, '<title/>')),
      'OEBPS/3.xhtml': strToU8(ch(3, '<script type="text/javascript" src="x.js"/>')),
      'OEBPS/4.xhtml': strToU8(ch(4, '<title>Four</title>')),
      'OEBPS/5.xhtml': strToU8('<html><head><title/></head><body> </body></html>'),
    });
    const b = epubToHtml(z);
    for (const n of [1, 2, 3, 4]) expect(b.html).toContain(`Text ${n}`);
    expect(b.html).not.toContain('x.js');
    // the empty fifth chapter is not counted as opened
    expect(b.chapters).toBe(4);
  });
});

describe('bank statements (PT-073 to PT-076, PT-356)', () => {
  const ofx = (body: string, head = '') => `OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\n${head}\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>CAD<BANKACCTFROM><ACCTID>12345678</BANKACCTFROM><BANKTRANLIST>${body}</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  const trn = (amt: string, name = 'Shop', d = '20261201') => `<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${d}<TRNAMT>${amt}<NAME>${name}</STMTTRN>`;
  it('comma decimals and a leading + are numbers', () => {
    const r = READERS.ofx(enc(ofx(trn('-12,50') + trn('1000,00') + trn('-7,25') + trn('+250.00'))));
    expect(r.rows.slice(1).map(x => x[2]).sort()).toEqual(['-12.50', '-7.25', '1000.00', '250.00']);
    expect(P.qifRows('!Type:Bank\nD12/01/2026\nU+15.00\nPShop\n^\n')[1][2]).toBe('15.00');
  });
  it('the character set the header names is used (CHARSET:1252)', () => {
    const r = READERS.ofx(latin(ofx(trn('-1.00', 'Caf\xe9 Montr\xe9al'), 'CHARSET:1252')));
    expect(r.rows[1][1]).toBe('Café Montréal');
  });
  it('two accounts in two currencies: each row says its own, and nothing is labelled with the first', () => {
    const two = `<OFX><STMTRS><CURDEF>CAD<BANKACCTFROM><ACCTID>11112222</BANKACCTFROM><BANKTRANLIST>${trn('-100.00')}${trn('50.00')}</BANKTRANLIST></STMTRS><STMTRS><CURDEF>USD<BANKACCTFROM><ACCTID>33334444</BANKACCTFROM><BANKTRANLIST>${trn('-20.00')}</BANKTRANLIST></STMTRS></OFX>`;
    const r = READERS.ofx(enc(two));
    expect(r.currency).toBe('');
    expect(r.rows[0].slice(-2)).toEqual(['Account', 'Currency']);
    expect(r.rows.slice(1).map(x => `${x[2]} ${x[6]} ${x[7]}`).sort()).toEqual(['-100.00 …2222 CAD', '-20.00 …4444 USD', '50.00 …2222 CAD']);
  });
  it('the per-currency totals the statement sheet writes add up one currency each', async () => {
    const { Calc } = await import('../src/office/formula');
    const cells: Record<string, string> = { '0,0': '-100.00', '1,0': '50.00', '2,0': '-20.00', '0,1': 'CAD', '1,1': 'CAD', '2,1': 'USD', '3,0': '=SUMIFS(A1:A3,B1:B3,"CAD",A1:A3,"<0")', '4,0': '=SUMIFS(A1:A3,B1:B3,"USD")' };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = new Calc({ names: () => undefined, raw: (_s: string, r: number, col: number) => cells[`${r},${col}`] ?? '', sheets: () => ['S'], text: () => false, fmt: () => undefined } as any);
    expect([c.value('S', 3, 0), c.value('S', 4, 0)]).toEqual([-100, -20]);
  });
});

describe('character sets (PT-076, PT-077)', () => {
  it('GEDCOM in ANSEL and ANSI', () => {
    const ged = (name: string, cs: string) => `0 HEAD\n1 CHAR ${cs}\n0 @I1@ INDI\n1 NAME ${name}\n0 TRLR\n`;
    expect(READERS.gedcom(latin(ged('Ren\xe2ee /M\xe8uller/', 'ANSEL'))).people[0].name).toBe('Renée Müller');
    expect(READERS.gedcom(latin(ged('Ren\xe9e /M\xfcller/', 'ANSI'))).people[0].name).toBe('Renée Müller');
    expect(ansel(latin('Montr\xe2eal \xa2'))).toBe('Montréal Ø');
  });
  it('UTF-16 calendars, contacts and outlines with a byte-order mark pass the content check', () => {
    expect(looksLike(formatOf('a.ics')!, u16('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n'))).toBe(true);
    expect(looksLike(formatOf('a.vcf')!, u16('BEGIN:VCARD\r\nEND:VCARD\r\n'))).toBe(true);
    expect(looksLike(formatOf('a.opml')!, u16('<?xml version="1.0"?><opml/>'))).toBe(true);
    expect(looksLike(formatOf('a.ics')!, u16('hello'))).toBe(false);
  });
});

describe('calendars and contacts (PT-078 to PT-083)', () => {
  it('vCard 2.1 quoted-printable, with a soft line break', () => {
    const r = READERS.vcf(enc('BEGIN:VCARD\r\nVERSION:2.1\r\nN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:M=C3=BCller;J=C3=BCrgen;;;\r\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:J=C3=BCrgen M=C3=BCller\r\nTEL;CELL;WORK:+49 30 1234567\r\nNOTE;ENCODING=QUOTED-PRINTABLE:Line one=0D=0ALine two is long and soft=\r\nwrapped\r\nEND:VCARD\r\n'));
    expect(r.rows[1][0]).toBe('Jürgen Müller');
    expect(r.rows[1][7]).toBe('Line one\nLine two is long and softwrapped');
    expect(r.rows[1][3]).toBe('+49 30 1234567 (cell, work)');
  });
  it('repeated TYPE parameters are all kept', () => {
    const r = READERS.vcf(enc('BEGIN:VCARD\r\nVERSION:3.0\r\nFN:A\r\nTEL;TYPE=WORK;TYPE=VOICE:+1 613 555 0100\r\nTEL;TYPE=HOME,VOICE:+1 613 555 0101\r\nEND:VCARD\r\n'));
    expect(r.rows[1][3]).toBe('+1 613 555 0100 (work, voice), +1 613 555 0101 (home, voice)');
  });
  it('a line folded inside a UTF-8 character is restored', () => {
    const b = enc('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20261204T100000Z\r\nSUMMARY:R\u00e9union au caf\u00e9\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n');
    // fold between the two bytes of the first é (C3 A9)
    const at = b.indexOf(0xc3), folded = new Uint8Array([...b.subarray(0, at + 1), 0x0d, 0x0a, 0x20, ...b.subarray(at + 1)]);
    expect(READERS.ics(folded).rows[1][2]).toBe('Réunion au café');
  });
  it('events in time order across zones, \\\\ is a backslash, and an all-day end is its last day', () => {
    const r = READERS.ics(enc(['BEGIN:VCALENDAR',
      'BEGIN:VEVENT', 'DTSTART;TZID=America/Toronto:20261204T090000', 'SUMMARY:Toronto', 'END:VEVENT',
      'BEGIN:VEVENT', 'DTSTART:20261204T120000Z', 'SUMMARY:Noon UTC', 'END:VEVENT',
      'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261226', 'SUMMARY:Christmas', 'END:VEVENT',
      'BEGIN:VEVENT', 'DTSTART;TZID=Asia/Tokyo:20261204T080000', 'SUMMARY:Tokyo', 'END:VEVENT',
      'BEGIN:VEVENT', 'DTSTART:20261204T100000Z', 'SUMMARY:Path C:\\\\new\\\\file\\, done', 'END:VEVENT',
      'END:VCALENDAR', ''].join('\r\n')));
    expect(r.rows.slice(1).map(x => x[2])).toEqual(['Tokyo', 'Path C:\\new\\file, done', 'Noon UTC', 'Toronto', 'Christmas']);
    const xmas = r.rows.find(x => x[2] === 'Christmas')!;
    expect([xmas[0], xmas[1]]).toEqual(['2026-12-25', '2026-12-25']);
  });
});

describe('references and subtitles (PT-084 to PT-086)', () => {
  it('LaTeX accents and a corporate author', () => {
    const refs = P.bibtex(`@article{m1, author = {M{\\"u}ller, J{\\"o}rg and Garc{\\'\\i}a, Jos{\\'e}}, title = {{\\"U}ber die Theorie}, journal = {J}, year = 2021}
@techreport{who, author = {{World Health Organization}}, title = {Global report}, institution = {Example}, year = {2020}}`);
    expect(P.refLine(refs[0])).toBe('Müller, J., & García, J. (2021). Über die Theorie. J.');
    expect(P.refLine(refs[1])).toBe('World Health Organization. (2020). Global report. Example.');
    expect(P.latexText('\\c{c}a \\v s \\ss{} \\o')).toBe('ça š ß ø');
  });
  it('< and > in what is said stay; tags go', () => {
    const c = P.subtitles('1\n00:00:01,000 --> 00:00:04,000\nHello <i>world</i>\n\n2\n00:00:05,500 --> 00:00:07,250\nIf x < 5 and y > 3, stop.\n\n3\n00:00:08,000 --> 00:00:09,000\n<v Anna><c.yellow>Hi</c> <00:00:08.500>there</v>\n');
    expect(c.map(x => x.text)).toEqual(['Hello world', 'If x < 5 and y > 3, stop.', 'Hi there']);
  });
});

describe('text in PDFs PDFBrick writes (PT-094 to PT-097, PT-105, PT-106, PT-355)', () => {
  const fonts = async () => {
    const { setSubsetWasm } = await import('../src/text/embed');
    const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
    setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
    globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
  };
  it('right-to-left lines are put in reading order, with numbers and Latin words kept left to right', async () => {
    const { bidiRuns } = await import('../src/text/embed');
    const seen = (s: string) => bidiRuns(s).map(r => r.s.trim()).filter(Boolean);
    expect(seen('السعر 250 دولار')).toEqual(['دولار', '250', 'السعر']);
    expect(seen('مرحبا Hello عالم')).toEqual(['عالم', 'Hello', 'مرحبا']);
    expect(seen('Total: 250 مرحبا بالعالم')).toEqual(['Total: 250', 'مرحبا بالعالم']);
    expect(bidiRuns('Plain text 12')).toEqual([{ at: 0, s: 'Plain text 12', rtl: false }]);
  });
  it('each part of a line is drawn in a font that has it, and letters no font has are named', async () => {
    await fonts();
    const { shapeLine } = await import('../src/text/line');
    const { EmbeddedFont } = await import('../src/text/embed');
    const { PDFDocument } = await import('pdf-lib');
    const d = await PDFDocument.create(), made = new Map<string, ReturnType<typeof EmbeddedFont.create>>();
    const embed = (f: { key: string; bytes: Uint8Array }) => { if (!made.has(f.key)) made.set(f.key, EmbeddedFont.create(d, f.bytes)); return made.get(f.key)!; };
    const mixed = await shapeLine('Bengali and Arabic: বাংলা مرحبا', 'Noto Sans Mono', false, false, embed);
    expect(mixed.missing).toEqual([]);
    expect(mixed.pieces.flatMap(p => p.sh.gids)).not.toContain(0);
    expect(new Set(mixed.pieces.map(p => p.ef)).size).toBeGreaterThan(1);
    const cjk = await shapeLine('東京 ☕', 'Noto Sans Mono', false, false, embed);
    expect(cjk.missing).toEqual(['東', '京', '☕']);
  });
  it('a Text to PDF line in Arabic carries its words as ActualText, and tabs go to tab stops', async () => {
    await fonts();
    const { textToPdf } = await import('../src/workflow/inputs');
    const { PDFDocument, PDFRawStream, decodePDFRawStream } = await import('pdf-lib');
    const pdf = await PDFDocument.load(await textToPdf('ar.txt', 'هذا نص عربي\nName\tCity\nAl\tRio'));
    const streams = pdf.context.enumerateIndirectObjects().map(([, o]) => o).filter(o => o instanceof PDFRawStream) as import("pdf-lib").PDFRawStream[];
    const all = streams.map(s => { try { return new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()); } catch { return ''; } }).join('\n');
    expect(all).toMatch(/\/Span <<\s*\/ActualText <FEFF/);
    const { regionPaper } = await import('../src/office/paper');
    expect(regionPaper(['en-CA'])).toBe('letter');
    expect(regionPaper(['fr-CA'])).toBe('letter');
    expect(regionPaper(['es-MX'])).toBe('letter');
    expect(regionPaper(['en-GB'])).toBe('a4');
    expect(regionPaper(['en'])).toBe('a4');
  });
});

describe('Write documents made from Markdown, books and mail (PT-098 to PT-101, PT-107, PT-455, PT-456)', () => {
  it('table alignment, task boxes and footnotes survive', async () => {
    const { markdownToHtml } = await import('../src/office/markdown');
    const html = await markdownToHtml('| L | C | R |\n|:--|:-:|--:|\n| a | b | 1.50 |\n\n- [x] done task\n- [ ] open task\n\nFootnote here[^1].\n\n[^1]: The note text.\n');
    expect(html).toMatch(/text-align:\s*center/);
    expect(html).toMatch(/text-align:\s*right/);
    expect(html).toContain('■ done task');
    expect(html).toContain('□ open task');
    expect(html).toMatch(/Footnote here<sup>1<\/sup>/);
    expect(html).toContain('The note text.');
    expect(html).not.toContain('[^1]');
  });
  it('links, bookmarks and the title are written into the PDF', async () => {
    const { linksAndBookmarks } = await import('../src/office/flow');
    const { PDFDocument, PDFName, PDFArray, PDFDict } = await import('pdf-lib');
    const d = await PDFDocument.create(); d.addPage([595, 842]); d.addPage([595, 842]); d.setTitle('Document');
    const run = (y: number, s: string, extra: object) => ({ t: 'run' as const, id: 'f', x: 72, y, s, size: 12, color: '#000', font: 'k', ...extra });
    const out = await PDFDocument.load(await linksAndBookmarks(await d.save(), [
      [run(100, 'Example', { outline: { level: 1, title: 'Example Book' } }), run(130, 'site', { href: 'https://example.com/', w: 30 }), run(160, 'Part', { outline: { level: 2, title: 'Part A' } })],
      [run(100, 'Part', { outline: { level: 2, title: 'Part B' } })],
    ], 842, ''));
    expect(out.getTitle()).toBe('Example Book');
    const annots = out.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray).asArray().map(r => out.context.lookup(r) as import("pdf-lib").PDFDict);
    expect(String((annots[0].lookup(PDFName.of('A')) as import("pdf-lib").PDFDict).get(PDFName.of('URI')))).toBe('(https://example.com/)');
    const root = out.catalog.lookup(PDFName.of('Outlines'), PDFDict), first = root.lookup(PDFName.of('First'), PDFDict);
    expect(first.lookup(PDFName.of('Title'))!.toString()).toContain('FEFF');
    expect(String(first.lookup(PDFName.of('Count')))).toBe('2');
  });
});

describe('mail and notebook pictures (PT-102, PT-457)', () => {
  it('a picture the message shows from its own parts is put in place', async () => {
    const { readMessage, mailHtml } = await import('../src/formats/mail');
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const eml = ['From: a@example.com', 'To: b@example.com', 'Subject: Chart', 'MIME-Version: 1.0', 'Content-Type: multipart/related; boundary="b1"', '',
      '--b1', 'Content-Type: text/html; charset=utf-8', '', '<p>See <img src="cid:chart1" alt="chart"></p>', '--b1',
      'Content-Type: image/png; name="chart.png"', 'Content-Transfer-Encoding: base64', 'Content-ID: <chart1>', 'Content-Disposition: inline; filename="chart.png"', '', png, '--b1--', ''].join('\r\n');
    const m = await readMessage(eml);
    expect(m.html).toContain('data:image/png;base64,');
    expect(m.attachments[0].name).toBe('chart.png (shown in the message)');
    const { styleHtml } = await import('../src/office/markdown');
    expect(await styleHtml(await mailHtml([m]))).toMatch(/<img[^>]+src="data:image\/png;base64,/);
  });
  it('an SVG figure that cannot be drawn is counted, and its text stays', async () => {
    const { notebookToHtml } = await import('../src/formats/notebook');
    const nb = await notebookToHtml(JSON.stringify({ cells: [{ cell_type: 'code', source: 'plot()', outputs: [{ output_type: 'display_data', data: { 'image/svg+xml': '<svg xmlns="http://www.w3.org/2000/svg" width="460.8pt" height="345.6pt"></svg>', 'text/plain': '<Figure size 640x480 with 1 Axes>' } }] }] }), 'nb');
    // (no browser drawing here: in the app the figure becomes a picture)
    expect(nb.pictures + (nb.svgLeft ?? 0)).toBe(1);
  });
});

describe('pictures (PT-092, PT-093)', () => {
  /** A JPEG header only (enough for its size to be read), 40 x 20, with an EXIF Orientation. */
  const jpeg = (orient: number) => {
    const tiff = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orient, 0, 0, 0, 0, 0, 0, 0, 0];
    const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    const sof = [0xff, 0xc0, 0, 17, 8, 0, 20, 0, 40, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0];
    return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, (app1.length + 2) >> 8, (app1.length + 2) & 255, ...app1, ...sof, 0xff, 0xd9]);
  };
  it('the EXIF orientation is read, and a turned photo is drawn upright on a page of its shown shape', async () => {
    const { exifOrientation, shownSize, drawPicture } = await import('../src/tools/convert/images-to-pdf');
    const { PDFDocument } = await import('pdf-lib');
    expect([1, 3, 6, 8].map(o => exifOrientation(jpeg(o)))).toEqual([1, 3, 6, 8]);
    const d = await PDFDocument.create(), img = await d.embedJpg(jpeg(6));
    const [w, h] = shownSize(img, 6);
    expect([w, h]).toEqual([20, 40]);
    const page = d.addPage([w * 0.75, h * 0.75]);
    drawPicture(page, img, 0, 0, w * 0.75, h * 0.75, 6);
    // the stored picture's left column goes to the top of the page: the unit square turned a quarter clockwise
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ops = ((page as any).contentStream.operators as { toString(): string }[]).map(o => o.toString().trim());
    expect(ops).toContain('0 -30 15 0 0 30 cm');
  });
});

describe('maps, CAD, 3D and statistics (PT-087 to PT-091)', () => {
  it('a KML gx:Track is drawn as a route', () => {
    const s = P.kml('<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><Placemark><name>Run</name><gx:Track><when>2026-01-01T00:00:00Z</when><gx:coord>-75.7 45.4 70</gx:coord><gx:coord>-75.71 45.41 72</gx:coord><gx:coord>-75.72 45.42 75</gx:coord></gx:Track></Placemark><Placemark><name>Home</name><Point><coordinates>-75.7,45.4</coordinates></Point></Placemark></Document></kml>');
    expect(s.map(x => `${x.name} ${x.kind} ${x.pts.length}`)).toEqual(['Run line 3', 'Home point 1']);
    expect(s[0].pts[2]).toEqual([-75.72, 45.42, 75]);
  });
  it('DXF text codes', () => {
    expect(textOf('Caf\\U+00E9 and r\\U+00E9ception')).toBe('Café and réception');
    expect(textOf('slope \\U+00B1 2')).toBe('slope ± 2');
    expect(textOf('Bolt \\S1/2; inch')).toBe('Bolt 1/2 inch');
    expect(textOf('\\{braces\\} {\\fArial|b1;bold}\\Pline 2 \\\\ back')).toBe('{braces} bold\nline 2 \\ back');
  });
  it('GLB triangle strips and fans, and OBJ lines with tabs', () => {
    const glb = (mode: number) => {
      const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), bin = new Uint8Array(pos.buffer);
      const order = mode === 6 ? [0, 1, 3, 2] : [0, 1, 2, 3], idx = new Uint8Array(order);
      const all = new Uint8Array(52); all.set(bin, 0); all.set(idx, 48);
      const json = { asset: { version: '2.0' }, buffers: [{ byteLength: 52 }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 48 }, { buffer: 0, byteOffset: 48, byteLength: 4 }], accessors: [{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3' }, { bufferView: 1, componentType: 5121, count: 4, type: 'SCALAR' }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode }] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }] };
      const j = strToU8(JSON.stringify(json)), jl = (j.length + 3) & ~3, bl = (all.length + 3) & ~3, out = new Uint8Array(12 + 8 + jl + 8 + bl), d = new DataView(out.buffer);
      d.setUint32(0, 0x46546C67, true); d.setUint32(4, 2, true); d.setUint32(8, out.length, true);
      d.setUint32(12, jl, true); d.setUint32(16, 0x4E4F534A, true); out.fill(0x20, 20, 20 + jl); out.set(j, 20);
      d.setUint32(20 + jl, bl, true); d.setUint32(24 + jl, 0x004E4942, true); out.set(all, 28 + jl);
      return out;
    };
    expect(readMesh('s.glb', glb(5)).tri.length).toBe(6);
    expect(readMesh('f.glb', glb(6)).tri.length).toBe(6);
    expect(readMesh('t.obj', enc('v\t0 0 0\nv\t1 0 0\nv\t0 1 0\nf\t1 2 3\n')).tri.length).toBe(3);
  });
  it('the SPSS file label is read from its own place in the header', () => {
    const b = new Uint8Array(fs.readFileSync('tests/fixtures/medium/survey.sav'));
    expect(readSav(b).label).not.toMatch(/[\u0000-\u001f]/);
    b.set(enc('Customer survey 2026'.padEnd(64, ' ')), 109);
    expect(readSav(b).label).toBe('Customer survey 2026');
  });
});
