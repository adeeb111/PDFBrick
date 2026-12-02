// @vitest-environment happy-dom
// 0.7.1 PT fixes for damaged, cut-short and very large files (the formats package).
import { describe, it, expect } from 'vitest';
import { zlibSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { pngProblem, toEmbeddable } from '../src/tools/convert/images-to-pdf';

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
