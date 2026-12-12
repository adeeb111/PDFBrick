/* Rebuild (PDF to Word, PowerPoint, Excel, Markdown) on real PDFs made here, read by the real page engine and letter by
   letter as the app reads them (text-chars.ts; the app reads in a worker, here in the test itself). */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
vi.mock('../src/engine/text-chars', async orig => {
  const m = await orig<typeof import('../src/engine/text-chars')>();
  const { readPage, useWasm } = await import('../src/engine/text-read');
  useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
  return { ...m, charRunsOf: async (key: string, bytes: Uint8Array, page: number) => { const r = await readPage({ id: 1, key, bytes, page } as never); return r.page ? m.runsFrom(r.page, r.fonts, key, bytes, page) : null; } };
});
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { extract, type Table } from '../src/rebuild/extract';
import { toMarkdown } from '../src/rebuild/markdown';

const R = nodeRenderer();
const read = async (bytes: Uint8Array) => extract(R, bytes, { pictures: false, pageImages: false });
async function grid(rows: string[][], dx: number) {
  const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]);
  rows.forEach((r, ri) => r.forEach((c, ci) => p.drawText(c, { x: 72 + ci * dx, y: 700 - ri * 20, size: 10, font: f })));
  return pdf.save();
}

describe('Rebuild on real PDFs', () => {
  it('a table of four columns with longer cells is one table, not two columns of running text', async () => {
    const rows = [['Name', 'Department', 'City', 'Salary'], ...Array.from({ length: 8 }, (_, i) => [`Person Number ${i}`, `Engineering Dept ${i}`, 'Ottawa Ontario', `${50000 + i * 1000}`])];
    const d = await read(await grid(rows, 130));
    expect(d.pages[0].blocks.map(b => b.kind)).toEqual(['table']);
    expect((d.pages[0].blocks[0] as Table).rows).toEqual(rows);
  });
});
