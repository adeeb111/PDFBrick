// Round-3 backlog, formats group: PSD PackBits and channels (T39-2, T40-4, T104-4), MOBI cut short (T43-3), and the
// EXIF taken date (T104-5, T106-4).
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { readPsd } from '../src/formats/psd';
import { readMobi } from '../src/formats/mobi';
import { readTiffExif } from '../src/formats/exif';

/** A greyscale (or other mode) 8-bit PSD of w × h, PackBits packed: one line's packed bytes per entry. */
function psd(w: number, h: number, lines: number[][], ch = 1, mode = 1) {
  const head = new Uint8Array(26), d = new DataView(head.buffer);
  head.set([0x38, 0x42, 0x50, 0x53]); d.setUint16(4, 1); d.setUint16(12, ch); d.setUint32(14, h); d.setUint32(18, w); d.setUint16(22, 8); d.setUint16(24, mode);
  const out: number[] = [...head, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
  for (const l of lines) out.push(l.length >> 8, l.length & 255);
  for (const l of lines) out.push(...l.map(x => x & 255));
  return new Uint8Array(out);
}

describe('PSD PackBits', () => {
  it('reads well-packed lines', () => {
    const p = readPsd(psd(2, 2, [[1, 10, 20], [-1, 77]]));
    expect([...p.rgba!].filter((_, i) => i % 4 === 0)).toEqual([10, 20, 77, 77]);
  });
  it('a line that unpacks short is damage, not black pixels (T39-2)', () => {
    expect(() => readPsd(psd(2, 2, [[1, 10, 20], [0, 204]]))).toThrow(/damaged/);
  });
  it('a run that reads past its own line takes no bytes from the next line (T40-4)', () => {
    /* line 0 says 3 packed bytes, but its literal run of 3 needs 4 */
    const b = psd(4, 2, [[2, 10, 20], [0, -1, 77]]);
    expect(() => readPsd(b)).toThrow(/damaged/);
  });
  it('fewer channels than the colour mode needs is refused in words (T104-4)', () => {
    expect(() => readPsd(psd(1, 1, [[0, 1]], 1, 3))).toThrow(/damaged/);
  });
});

describe('MOBI cut short (T43-3)', () => {
  it('says so when the text is shorter than the header declares', () => {
    const b = new Uint8Array(fs.readFileSync('tests/fixtures/medium/book.mobi'));
    expect(readMobi(b).short).toBeUndefined();
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength), r0 = d.getUint32(78);
    d.setUint32(r0 + 4, d.getUint32(r0 + 4) + 5000);
    expect(readMobi(b).short).toBe(true);
  });
});

/** A little-endian TIFF block with one text entry in IFD0. */
function tiffWith(tag: number, text: string) {
  const t = new Uint8Array(256), v = new DataView(t.buffer), s = new TextEncoder().encode(`${text}\0`);
  t.set([0x49, 0x49]); v.setUint16(2, 42, true); v.setUint32(4, 8, true);
  v.setUint16(8, 1, true); v.setUint16(10, tag, true); v.setUint16(12, 2, true); v.setUint32(14, s.length, true); v.setUint32(18, 64, true);
  t.set(s, 64);
  return t;
}

describe('EXIF taken date', () => {
  it('keeps a real date and time', () => {
    expect(readTiffExif(tiffWith(0x9003, '2024:02:29 23:59:59')).Taken).toBe('2024-02-29 23:59:59');
  });
  it('drops an impossible day (T104-5)', () => {
    expect(readTiffExif(tiffWith(0x9003, '2024:02:32 10:00:00')).Taken).toBeUndefined();
    expect(readTiffExif(tiffWith(0x9003, '2023:02:29 10:00:00')).Taken).toBeUndefined();
  });
  it('drops an impossible time (T106-4)', () => {
    expect(readTiffExif(tiffWith(0x9003, '2024:02:03 25:61:61')).Taken).toBeUndefined();
  });
});
