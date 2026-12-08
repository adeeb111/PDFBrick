/* Small files that unpack to far more than they should (PB-NEW-016), and pdf-lib's pauses (W01). */
import { describe, it, expect, vi } from 'vitest';
import { zlibSync, zipSync } from 'fflate';
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import '../src/core/pdf-lib-limits';
import { unzlibUpTo } from '../src/formats/unzlib';
import { safeUnzip, TooBig } from '../src/formats/zip';

describe('unpacking stops at a limit', () => {
  it('zlib data in a picture: cut at the size asked for, damaged data refused', () => {
    const packed = zlibSync(new Uint8Array(20 << 20));
    expect(packed.length).toBeLessThan(100_000);
    expect(unzlibUpTo(packed, 1000).length).toBe(1000);
    const own = new Uint8Array(70_000).map((_, i) => i * 7);
    expect(unzlibUpTo(zlibSync(own), 1 << 20)).toEqual(own);
    expect(() => unzlibUpTo(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), 100)).toThrow();
  });
  it('a stream pdf-lib unpacks itself stops at 512 MB, and ordinary ones are as before', async () => {
    const doc = await PDFDocument.create(), small = doc.context.flateStream('hello '.repeat(1000));
    expect(new TextDecoder().decode(decodePDFRawStream(small as unknown as PDFRawStream).decode())).toBe('hello '.repeat(1000));
    const s = decodePDFRawStream(PDFRawStream.of(doc.context.obj({ Filter: PDFName.of('FlateDecode') }), zlibSync(new Uint8Array(10)))) as unknown as { ensureBuffer(n: number): Uint8Array };
    expect(() => s.ensureBuffer(600 << 20)).toThrow(/512 MB/);
  });
  it('an archive over the limit is told apart from a damaged one', () => {
    expect(() => safeUnzip(new Uint8Array([1, 2, 3]))).toThrow();
    try { safeUnzip(new Uint8Array([1, 2, 3])); } catch (e) { expect(e).not.toBeInstanceOf(TooBig); }
    const two = zipSync({ 'a.bin': new Uint8Array(3 << 20), 'b.bin': new Uint8Array(3 << 20) });
    expect(() => safeUnzip(two, { maxEntry: 2 << 20 })).toThrow(TooBig);
    expect(() => safeUnzip(two, { maxTotal: 5 << 20 })).toThrow(TooBig);
    expect(Object.keys(safeUnzip(two))).toHaveLength(2);
  });
});

describe('pdf-lib pauses', () => {
  it('few of them while a file with many objects opens and saves', async () => {
    const d = await PDFDocument.create(); d.addPage();
    for (let i = 0; i < 6000; i++) d.context.register(d.context.obj({ N: i }));
    const spy = vi.spyOn(globalThis, 'setTimeout');
    try {
      const bytes = await d.save({ useObjectStreams: false });
      await PDFDocument.load(bytes);
      expect(spy.mock.calls.length).toBeLessThan(20);
    } finally { spy.mockRestore(); }
  });
});
