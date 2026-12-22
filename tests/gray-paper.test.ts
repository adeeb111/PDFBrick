/* A grayscale copy keeps the paper white: the grey that takes the colour away has white under it to blend with, also on
   a page whose content is one stream, and also where the page draws nothing. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { init } from '@embedpdf/pdfium';
import { PDFDocument, rgb } from 'pdf-lib';
import { grayPages } from '../src/core/gray';

async function pixels(bytes: Uint8Array) {
  const wasm = readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm');
  const p = await init({ wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer }), m = p.pdfium as unknown as { _malloc(n: number): number; HEAPU8: Uint8Array };
  p.PDFiumExt_Init();
  const at = m._malloc(bytes.length); m.HEAPU8.set(bytes, at);
  const doc = p.FPDF_LoadMemDocument(at, bytes.length, ''), page = p.FPDF_LoadPage(doc, 0), bmp = p.FPDFBitmap_Create(100, 100, 0);
  p.FPDFBitmap_FillRect(bmp, 0, 0, 100, 100, 0xffffffff);
  p.FPDF_RenderPageBitmap(bmp, page, 0, 0, 100, 100, 0, 0);
  const buf = p.FPDFBitmap_GetBuffer(bmp), wide = p.FPDFBitmap_GetStride(bmp);
  return (x: number, y: number) => [...m.HEAPU8.slice(buf + y * wide + x * 4, buf + y * wide + x * 4 + 3)];
}

describe('grayscale copy', () => {
  it('white paper stays white and a red box turns grey', async () => {
    const made = await PDFDocument.create(), pg = made.addPage([100, 100]);
    pg.drawRectangle({ x: 10, y: 10, width: 40, height: 40, color: rgb(1, 0, 0) });
    const doc = await PDFDocument.load(await made.save());
    /* one stream, not a list of streams, as most programs write it */
    grayPages(doc);
    const at = await pixels(await doc.save());
    expect(at(80, 20)).toEqual([255, 255, 255]);
    const [b, g, r] = at(30, 70);
    expect(r).toBe(g); expect(g).toBe(b); expect(r).toBeLessThan(120);
  });
});
