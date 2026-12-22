// @vitest-environment happy-dom
/* Research's first-page reading reads the PDF letter by letter (text-chars.ts) as Rebuild does: on
   a page turned with /Rotate whose words stand upright only as it shows, they are read where they show. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
vi.mock('../src/app/state', () => ({ renderer: {} }));
vi.mock('../src/engine/text-chars', async orig => {
  const m = await orig<typeof import('../src/engine/text-chars')>();
  const { readPage, useWasm } = await import('../src/engine/text-read');
  useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
  return { ...m, charRunsOf: async (key: string, bytes: Uint8Array, page: number, stand?: boolean) => { const r = await readPage({ id: 1, key, bytes, page } as never); return r.page ? m.runsFrom(r.page, r.fonts, key, bytes, page, stand) : null; } };
});
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';

/* a landscape first page made by turning a portrait one: a big title at the top as shown, an author under it, and a
   line of body text near the bottom */
async function turned() {
  const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold), p = pdf.addPage([612, 792]);
  p.drawText('Body text near the bottom of the page', { x: 540, y: 72, size: 10, font: f, rotate: degrees(90) });
  p.drawText('Jane Smith', { x: 140, y: 72, size: 12, font: f, rotate: degrees(90) });
  p.drawText('Rivers of the North', { x: 100, y: 72, size: 24, font: b, rotate: degrees(90) });
  p.setRotation(degrees(90));
  return pdf.save();
}

describe('turned pages read where they show', () => {
  it('Research reads a turned first page top to bottom as it shows', async () => {
    const { firstPageLines } = await import('../src/research/add');
    const lines = await firstPageLines(await turned(), 't');
    expect(lines.map(l => l.text)).toEqual(['Rivers of the North', 'Jane Smith', 'Body text near the bottom of the page']);
    expect(lines[0].y).toBeLessThan(0.3);
    expect(lines[2].y).toBeGreaterThan(0.7);
  });
});
