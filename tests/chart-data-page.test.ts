// @vitest-environment happy-dom
/* Chart to table on real pages: a cropped page, a turned one and colours set with cs/scn give the numbers the plain
   page gives (the page's words are counted from the corner it shows, so its shapes must be too). */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
vi.mock('../src/engine/text-chars', async orig => {
  const m = await orig<typeof import('../src/engine/text-chars')>();
  const { readPage, useWasm } = await import('../src/engine/text-read');
  useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
  return { ...m, closeChars: () => {}, charRunsOf: async (key: string, bytes: Uint8Array, page: number, stand?: boolean) => { const r = await readPage({ id: 1, key, bytes, page } as never); return r.page ? m.runsFrom(r.page, r.fonts, key, bytes, page, stand) : null; } };
});
import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage } from 'pdf-lib';
import { run } from '../src/tools/optimize/chart-data';
import { readChart, shapesOfContent } from '../src/inspect/chart-data';

/* bars of 12, 18 and 25 on an axis 0 to 30 (10 points a unit), standing at y=200 */
const VALUES = [12, 18, 25], NAMES = ['North', 'South', 'West'];
async function chart(change: (p: PDFPage) => void, turned = false) {
  const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]);
  /* turned: drawn standing on its end, so that it is upright once the page is turned */
  const at = (x: number, y: number) => (turned ? { x: 612 - y, y: x, rotate: degrees(90) } : { x, y });
  for (const v of [0, 10, 20, 30]) p.drawText(String(v), { ...at(150, 200 + v * 10 - 3), size: 9, font: f });
  VALUES.forEach((v, i) => {
    const x = 200 + i * 80;
    if (turned) p.drawRectangle({ x: 612 - 200 - v * 10, y: x, width: v * 10, height: 40, color: rgb(0.2, 0.4, 0.8) });
    else p.drawRectangle({ x, y: 200, width: 40, height: v * 10, color: rgb(0.2, 0.4, 0.8) });
    p.drawText(NAMES[i], { ...at(x + 6, 184), size: 9, font: f });
  });
  change(p);
  return pdf.save();
}
async function table(bytes: Uint8Array, id: string) {
  const report = vi.fn(async (..._a: unknown[]) => {}), toast = vi.fn();
  await run({ docId: id, currentPage: 0, controller: { current: () => ({ bytes }) }, report, toast } as never);
  expect(toast.mock.calls).toEqual([]);
  return report.mock.calls[0][2];
}
const WANT = NAMES.map((n, i) => [n, String(VALUES[i])]);

describe('chart to table on the page as it shows', () => {
  it('a category drawn in pieces, a dash between two years, keeps their order', async () => {
    const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([612, 792]);
    for (const v of [0, 10, 20, 30]) p.drawText(String(v), { x: 150, y: 200 + v * 10 - 3, size: 9, font: f });
    VALUES.forEach((v, i) => { const x = 200 + i * 90; p.drawRectangle({ x, y: 200, width: 50, height: v * 10, color: rgb(0.2, 0.4, 0.8) }); p.drawText(String(2019 + i), { x, y: 184, size: 9, font: f }); p.drawText('\u2013', { x: x + 23, y: 184, size: 9, font: f }); p.drawText(String(2020 + i), { x: x + 31, y: 184, size: 9, font: f }); });
    expect((await table(await pdf.save(), 'range') as string[][]).map(r => r[0].replace(/\s/g, ''))).toEqual(['2019\u20132020', '2020\u20132021', '2021\u20132022']);
  });
  it('a plain page', async () => { expect(await table(await chart(() => {}), 'a')).toEqual(WANT); });
  it('a cropped page', async () => { expect(await table(await chart(p => p.setCropBox(100, 150, 400, 420)), 'b')).toEqual(WANT); });
  it('a crop box past the page itself', async () => { expect(await table(await chart(p => p.setCropBox(-50, -80, 700, 900)), 'c')).toEqual(WANT); });
  it('a page turned in a viewer', async () => { expect(await table(await chart(p => p.setRotation(degrees(180))), 'd')).toEqual(WANT); });
  it('a page whose words stand upright only as it shows', async () => {
    expect(await table(await chart(p => p.setRotation(degrees(90)), true), 'e')).toEqual(WANT);
  });
});

describe('colours set with cs and scn', () => {
  const two = (a: string, b: string) => `/Cs1 cs ${a} scn 100 100 30 100 re f ${b} scn 130 100 30 200 re f ${a} scn 200 100 30 150 re f ${b} scn 230 100 30 250 re f`;
  it.each([['RGB', '0.2 0.4 0.8', '0.9 0.5 0.1'], ['CMYK', '1 0.5 0 0', '0 0.5 1 0'], ['an ink', '1', '0.4'], ['patterns', '/P1', '/P2']])('two series stay two: %s', (_n, a, b) => {
    const r = readChart(shapesOfContent(two(a, b)).shapes, [], { w: 612, h: 792 });
    expect(r.ok && r.series.map(s => s.values)).toEqual([[40, 60], [80, 100]]);
  });
  it('a colour goes back with Q', () => {
    const { shapes } = shapesOfContent('/DeviceRGB cs 1 0 0 sc q /DeviceGray cs 0.5 sc 0 0 9 9 re f Q 0 0 9 9 re f');
    expect(shapes.map(s => s.color)).toEqual(['#808080', '#ff0000']);
  });
});
