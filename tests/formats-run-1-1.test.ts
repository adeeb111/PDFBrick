// @vitest-environment happy-dom
// Readers run on made-up files in the 1.1 test round: each test is a file that read wrong before.
import { describe, it, expect } from 'vitest';
import { splitMbox, readMessage } from '../src/formats/mail';
import { readDicom } from '../src/formats/dicom';
import { epubToHtml } from '../src/formats/epub';
import { zipSync, strToU8 } from 'fflate';
import { readSav } from '../src/formats/stats';

const enc = new TextEncoder();
const le16 = (v: number) => [v & 255, v >> 8], le32 = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24];
const ascii = (s: string) => [...enc.encode(s)];
/** A DICOM file: the preamble, the transfer syntax, then the given fields written implicit (tag, 4-byte length). */
function dicom(syntax: string, fields: [number, number, number[]][]): Uint8Array {
  const ts = ascii(syntax.length % 2 ? syntax + '\0' : syntax), out = [...new Uint8Array(128), ...ascii('DICM'), ...le16(2), ...le16(0x10), ...ascii('UI'), ...le16(ts.length), ...ts];
  for (const [g, e, v] of fields) out.push(...le16(g), ...le16(e), ...le32(v.length), ...v);
  return Uint8Array.from(out);
}

describe('mail', () => {
  it('a mailbox message in UTF-8 (8bit) keeps its letters', async () => {
    const body = 'আমি € 中文 مرحبا — “quotes”';
    const box = `From a@b Thu Jan  1 00:00:00 2026\nFrom: x@example.test\nSubject: hi\nContent-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: 8bit\n\n${body}\n`;
    const { messages } = splitMbox(enc.encode(box));
    expect((await readMessage(messages[0])).text.trim()).toBe(body);
  });
});

describe('DICOM', () => {
  it('implicit VR (the default syntax) shows text fields as text, not as a byte count', () => {
    const d = readDicom(dicom('1.2.840.10008.1.2', [[8, 0, le32(10)], [8, 0x60, ascii('CT')], [0x10, 0x10, ascii('Doe^Jane')], [0x28, 0x1050, ascii('40')]]));
    const v = (tag: string) => d.tags.find(t => t.tag === tag)?.value;
    expect(v('(0010,0010)')).toBe('Doe^Jane');
    expect(v('(0008,0060)')).toBe('CT');
    expect(v('(0028,1050)')).toBe('40');
    expect(v('(0008,0000)')).toBe('10');
  });
  it('a binary field in an implicit file is still a byte count', () => {
    const d = readDicom(dicom('1.2.840.10008.1.2', [[0x29, 0x1010, [0, 1, 2, 3, 255, 0, 7, 9]]]));
    expect(d.tags.find(t => t.tag === '(0029,1010)')).toBeUndefined();
    const d2 = readDicom(dicom('1.2.840.10008.1.2', [[0x18, 0x9999, [0, 1, 2, 3, 255, 0, 7, 9]]]));
    expect(d2.tags.find(t => t.tag === '(0018,9999)')?.value).toBe('8 bytes');
  });
  it('a file that names UTF-8 (ISO_IR 192) shows names in UTF-8', () => {
    const name = ascii('আমি^中文 ');
    const d = readDicom(dicom('1.2.840.10008.1.2', [[8, 5, ascii('ISO_IR 192')], [0x10, 0x10, name]]));
    expect(d.tags.find(t => t.tag === '(0010,0010)')?.value).toBe('আমি^中文');
  });
});

describe('SPSS', () => {
  /** A one-variable .sav in UTF-8 (subtype 20), its long name (subtype 13) and label not in ASCII, two cases. */
  function sav(): Uint8Array {
    const out: number[] = [];
    const i32 = (v: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v, true); out.push(...b); };
    const f64 = (v: number) => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v, true); out.push(...b); };
    const bytes = (b: Uint8Array | number[], pad = 0) => { out.push(...b); for (let k = b.length; k < pad; k++) out.push(32); };
    bytes(enc.encode('$FL2')); bytes(enc.encode('@(#) test'), 60); i32(2); i32(1); i32(0); i32(0); i32(2); f64(100);
    bytes(enc.encode('01 Jan 26'), 9); bytes(enc.encode('00:00:00'), 8); bytes(enc.encode('Fichier é'), 64); bytes([0, 0, 0]);
    const lab = enc.encode('Größe in € ’quoted’ আমি');
    i32(2); i32(0); i32(1); i32(0); i32(5 << 16 | 8 << 8 | 2); i32(5 << 16 | 8 << 8 | 2); bytes(enc.encode('GROSSE'), 8);
    i32(lab.length); bytes(lab, (lab.length + 3) & ~3);
    const ln = enc.encode('GROSSE=Größe€');
    i32(7); i32(13); i32(1); i32(ln.length); bytes(ln);
    const e = enc.encode('UTF-8');
    i32(7); i32(20); i32(1); i32(e.length); bytes(e);
    i32(999); i32(0); f64(1.5); f64(2);
    return Uint8Array.from(out);
  }
  it('a UTF-8 file keeps its long names, variable labels and file label', () => {
    const d = readSav(sav());
    expect(d.vars[0].name).toBe('Größe€');
    expect(d.vars[0].label).toBe('Größe in € ’quoted’ আমি');
    expect(d.label).toBe('Fichier é');
    expect(d.rows).toEqual([['Größe€'], ['1.5'], ['2']]);
  });
});

describe('EPUB', () => {
  const book = (extra: Record<string, Uint8Array>, href = 'a.xhtml') => zipSync({
    'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="OEBPS/b.opf"/></rootfiles></container>'),
    'OEBPS/b.opf': strToU8(`<package><metadata><title>B</title></metadata><manifest><item id="a" href="${href}"/></manifest><spine><itemref idref="a"/></spine></package>`),
    'OEBPS/a.xhtml': strToU8('<html><body><p>Chapter one</p></body></html>'), ...extra });
  const encryption = (alg: string) => strToU8(`<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="${alg}"/><enc:CipherData><enc:CipherReference URI="OEBPS/font.otf"/></enc:CipherData></enc:EncryptedData></encryption>`);
  it('a book whose fonts are obfuscated (not DRM) opens', () => {
    expect(epubToHtml(book({ 'META-INF/encryption.xml': encryption('http://www.idpf.org/2008/embedding') })).html).toContain('Chapter one');
    expect(epubToHtml(book({ 'META-INF/encryption.xml': encryption('http://ns.adobe.com/pdf/enc#RC') })).html).toContain('Chapter one');
  });
  it('a book with encrypted chapters is still refused as DRM', () => {
    expect(() => epubToHtml(book({ 'META-INF/encryption.xml': encryption('http://www.w3.org/2001/04/xmlenc#aes128-cbc') }))).toThrow(/DRM/);
  });
  it('a chapter named with ./ is found', () => {
    expect(epubToHtml(book({}, './a.xhtml')).chapters).toBe(1);
  });
});
