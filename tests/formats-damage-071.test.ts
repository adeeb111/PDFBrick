// @vitest-environment happy-dom
// 0.7.1 PT fixes for damaged, cut-short and very large files (the formats package).
import { describe, it, expect } from 'vitest';
import { zlibSync, zipSync, strToU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { pngProblem, toEmbeddable } from '../src/tools/convert/images-to-pdf';
import { readTable, parseDelimited, csvSafe, MAX_ROWS, MAX_COLS } from '../src/office/delimited';
import { writeXlsx, readXlsx, newSheet } from '../src/office/sheet-io';
import { jsonRows, jsonNotes } from '../src/office/json-table';
import { readText } from '../src/formats/registry';
import * as P from '../src/formats/parse';
import { safeUnzip } from '../src/formats/zip';
import { readParquet } from '../src/formats/parquet';
import { readCbz } from '../src/formats/cbz';
import { friendly } from '../src/formats/open';
import { validatePdf } from '../src/core/controller';
import { readVsdx } from '../src/draw/visio';

const enc = (s: string) => new TextEncoder().encode(s);

/** A small RGB PNG with a gradient, built by hand so the test needs no file. */
function png(w = 40, h = 30): Uint8Array {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (d: Uint8Array) => { let c = 0xffffffff; for (const x of d) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
    v.setUint32(0, data.length); for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8); v.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length))); return out;
  };
  const ihdr = new Uint8Array(13), hv = new DataView(ihdr.buffer);
  hv.setUint32(0, w); hv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 2;
  const raw = new Uint8Array(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (1 + w * 3) + 1 + x * 3; raw[o] = x * 6; raw[o + 1] = y * 8; raw[o + 2] = (x * y) & 255; }
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlibSync(raw)), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

describe('pictures', () => {
  it('PT-067 a PNG cut short anywhere is refused at once, never handed to the PDF maker', async () => {
    const whole = png();
    expect(pngProblem(whole)).toBe('');
    const img = await (await PDFDocument.create()).embedPng((await toEmbeddable('a.png', whole)).bytes);
    expect([img.width, img.height]).toEqual([40, 30]);
    for (let n = 2; n < whole.length; n += 3) {
      expect(pngProblem(whole.subarray(0, n)), `cut at ${n}`).not.toBe('');
      await expect(toEmbeddable('a.png', whole.subarray(0, n))).rejects.toThrow(/a\.png could not be read/);
    }
  });
  it('PT-067 damaged picture data is refused', () => {
    const b = png().slice(), at = b.length - 30;
    for (let i = 0; i < 6; i++) b[at + i] ^= 0xff;
    expect(pngProblem(b)).not.toBe('');
  });
});

describe('tables', () => {
  it('PT-027 a CSV past the last row or column of a sheet keeps what fits and says what did not', () => {
    const tall = readTable(enc('n\n'.repeat(MAX_ROWS + 5)), 'tall.csv');
    expect(tall.rows.length).toBe(MAX_ROWS);
    expect(tall.notes.join(' ')).toMatch(/more than 1,048,576 rows/);
    const wide = readTable(enc(Array.from({ length: MAX_COLS + 3 }, (_, i) => i).join(',')), 'wide.csv');
    expect(wide.rows[0].length).toBe(MAX_COLS);
    expect(wide.notes.join(' ')).toMatch(/16,387 columns/);
  });
  it('PT-028 a whole number of more than 15 digits is saved to Excel as text, every digit kept', () => {
    const s = newSheet('IDs'); s.cells.set('0,0', '12345678901234567890'); s.cells.set('0,1', '123456789012345'); s.cells.set('0,2', '-12345678901234567890');
    const back = readXlsx(writeXlsx([s], 'IDs'))[0];
    expect(back.cells.get('0,0')).toBe('12345678901234567890');
    expect(back.cells.get('0,2')).toBe('-12345678901234567890');
    expect(back.styles.get('0,1')?.fmt).not.toBe('text');
  });
  it('PT-303 text that is not UTF-8 is read as Windows-1252, and said', () => {
    const b = new Uint8Array([0x52, 0x65, 0x6e, 0xe9, 0x2c, 0x4d, 0x6f, 0x6e, 0x74, 0x72, 0xe9, 0x61, 0x6c]);
    expect(readText(b)).toEqual({ text: 'René,Montréal', enc: 'windows-1252' });
    const t = readTable(b, 'a.csv');
    expect(t.rows[0]).toEqual(['René', 'Montréal']);
    expect(t.notes.join(' ')).toMatch(/Windows-1252/);
    // UTF-8 cut in the middle of its last letter is still UTF-8
    const u = enc('Montréal é'); expect(readText(u.subarray(0, u.length - 1)).enc).toBe('utf-8');
  });
  it('PT-314 the apostrophe PDFBrick puts before =, +, - and @ comes off when its CSV is opened again', () => {
    expect(csvSafe('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvSafe('@home')).toBe("'@home");
    expect(csvSafe('-5 apples')).toBe("'-5 apples");
    expect(csvSafe('+1 555 0100')).toBe('+1 555 0100');
    const t = readTable(enc("'=SUM(A1),'@home,'-5 apples,+1 555 0100"), 'a.csv');
    expect(t.rows[0]).toEqual(['=SUM(A1)', '@home', '-5 apples', '+1 555 0100']);
    expect(t.text).toEqual([[0, 0], [0, 1], [0, 2]]);
  });
  it('PT-343 a CSV is cut from the text a field at a time, with quotes, line breaks and damage as before', () => {
    const p: string[] = [];
    expect(parseDelimited('a,"b ""q""\r\nc",d\r\n1,2,3\n\n"x"y,z', ',', p)).toEqual([['a', 'b "q"\r\nc', 'd'], ['1', '2', '3'], [''], ['xy', 'z']]);
    expect(p).toEqual(['Line 5: text after a closing quote was joined to the field.']);
    expect(parseDelimited('a,', ',')).toEqual([['a', '']]);
    expect(parseDelimited('"open,\nrest', ',', p).at(-1)).toEqual(['open,\nrest']);
    expect(p.at(-1)).toMatch(/Line 1: a quoted field is never closed/);
    const big = 'id,name,amount\n' + Array.from({ length: 200_000 }, (_, i) => `${i},"name ${i}",${i * 3}`).join('\n');
    const t0 = performance.now(), rows = parseDelimited(big, ',');
    expect(rows.length).toBe(200_001); expect(rows[200_000]).toEqual(['199999', 'name 199999', '599997']);
    expect(performance.now() - t0).toBeLessThan(3000);
  });
  it('PT-311 a list of lists with 150,000 rows opens', () => {
    const rows = jsonRows(JSON.stringify(Array.from({ length: 150_000 }, (_, i) => [i, 'x'])));
    expect(rows.length).toBe(150_001); expect(rows[0]).toEqual(['Column 1', 'Column 2']);
  });
  it('PT-346 records with thousands of different fields become record / field / value rows', () => {
    const rows = jsonRows(JSON.stringify(Array.from({ length: 3000 }, (_, i) => ({ [`k${i}`]: i }))));
    expect(rows[0]).toEqual(['record', 'field', 'value']); expect(rows.length).toBe(3001); expect(rows[3000]).toEqual(['3000', 'k2999', '2999']);
    expect(jsonNotes.join(' ')).toMatch(/3,000 different fields/);
  });
  it('PT-415 JSON nested thousands of levels deep is said to be nested too deeply, not damaged', () => {
    expect(() => jsonRows('['.repeat(50_000) + ']'.repeat(50_000))).toThrow(/nested too deeply/);
    expect(friendly(new RangeError('Maximum call stack size exceeded'))).toBe('it is nested too deeply to open here');
  });
});

describe('cut short and damaged', () => {
  it('PT-489 a calendar or contacts file cut short says so, and keeps what came before', () => {
    const ev = (n: number) => `BEGIN:VEVENT\nDTSTART:2026010${n}\nSUMMARY:E${n}\nEND:VEVENT\n`;
    const rows = P.icsRows(`BEGIN:VCALENDAR\n${ev(1)}${ev(2)}BEGIN:VEVENT\nDTSTART:20260103\nSUMM`);
    expect(rows.length).toBe(3); expect(P.cutShort).toMatch(/event 3/);
    P.icsRows(`BEGIN:VCALENDAR\n${ev(1)}${ev(2)}`); expect(P.cutShort).toMatch(/no END:VCALENDAR/);
    P.icsRows(`BEGIN:VCALENDAR\n${ev(1)}END:VCALENDAR\n`); expect(P.cutShort).toBe('');
    P.vcfRows('BEGIN:VCARD\nFN:A\nEND:VCARD\nBEGIN:VCARD\nFN:B'); expect(P.cutShort).toMatch(/contact 2/);
  });
  it('PT-310 a BibTeX or RIS entry cut short is left out and counted', () => {
    const refs = P.bibtex('@article{a1, author = {Doe, J.}, title = {One}, year = 2020}\n@book{b2, author = "');
    expect(refs.map(r => r.key)).toEqual(['a1']); expect(P.cutRefs).toBe(1);
    expect(P.ris('TY  - JOUR\nTI  - One\nER  - \nTY  - BOOK\nTI  - Two').length).toBe(1); expect(P.cutRefs).toBe(1);
  });
  it('PT-409 damaged GeoJSON is described plainly', () => {
    expect(() => P.geojson('{"type":"FeatureCollection","features":[{"ty')).toThrow(/^it is not valid GeoJSON/);
    expect(() => P.geojson('Id,Name\n1,2')).toThrow(/^it is not valid GeoJSON/);
  });
  it('PT-407 the unzip library\'s words become a plain sentence', () => {
    const z = zipSync({ 'a.xml': strToU8('<a>' + 'hello world '.repeat(500) + '</a>') });
    const cut = z.slice(); cut.fill(0x41, 40, 120);
    expect(() => safeUnzip(cut)).toThrow(/^the file looks damaged or cut short/);
    const book = zipSync({ 'p1.png': png(), 'p2.png': png(60, 60) });
    expect(() => readCbz(book.subarray(0, book.length - 30))).toThrow(/^the file looks damaged or cut short$/);
    const e = Object.assign(new Error('invalid distance'), { code: 3 });
    expect(friendly(e)).toBe('the file looks damaged or cut short');
  });
  it('PT-417 a part whose size field is damaged is called damaged, not too big', () => {
    const z = zipSync({ 'a.xml': strToU8('<a/>') }), dv = new DataView(z.buffer);
    // the central directory's "unpacked size" of the one entry
    let cd = 0; for (let i = z.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { cd = dv.getUint32(i + 16, true); break; }
    dv.setUint32(cd + 24, 400 * 1024 * 1024, true);
    expect(() => safeUnzip(z)).toThrow(/damaged/);
  });
  it('PT-408 a Parquet file cut in half or damaged is described plainly', async () => {
    const half = new Uint8Array(200); half.set(enc('PAR1'));
    await expect(readParquet(half)).rejects.toThrow(/cut short/);
    const bad = new Uint8Array(200); bad.set(enc('PAR1')); bad.set(enc('PAR1'), 196); new DataView(bad.buffer).setUint32(192, 150, true); bad.fill(0xff, 40, 190);
    await expect(readParquet(bad)).rejects.toThrow(/^the file looks damaged or cut short$/);
  });
  it('PT-411 a damaged PDF that is opened is described as the person\'s file, without parser detail', async () => {
    await expect(validatePdf(new Uint8Array(0), true)).rejects.toThrow(/^the file is empty\.$/);
    await expect(validatePdf(enc('%PDF-1.7\n1 0 obj <<'), true)).rejects.toThrow(/^the PDF is damaged or cut short\.$/);
    await expect(validatePdf(new Uint8Array(0))).rejects.toThrow(/The result is empty/);
  });
  it('PT-416 a damaged .vsdx is called damaged; the .vsd advice is for an old .vsd only', () => {
    const z = zipSync({ 'visio/document.xml': strToU8('<VisioDocument>' + 'x'.repeat(4000) + '</VisioDocument>') });
    expect(() => readVsdx(z.subarray(0, z.length >> 1))).toThrow(/damaged or cut short/);
    const ole = new Uint8Array(64); ole.set([0xd0, 0xcf, 0x11, 0xe0]);
    expect(() => readVsdx(ole)).toThrow(/older \.vsd/);
  });
});
