// Faults found by the third round of independent testers on 2026-12-23: pages called the same that are not, page ranges,
// watermarks that run off the page, and limits that a password lifted.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { samePage } from '../src/core/pages-tools';
import { parsePages } from '../src/app/form';
import { applyWatermark } from '../src/tools/edit/watermark';

const R = nodeRenderer() as any;
beforeAll(async () => {
  const w = readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  (await import('../src/text/embed')).setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});
const look = (b: Uint8Array) => R.withDoc(b, (e: any, d: any) => samePage(k => R.pixels(e, d, 0, k), k => R.pixels(e, d, 1, k)));
const two = async (make: (i: number) => string, size = 10) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let i = 0; i < 2; i++) { const p = d.addPage([595, 842]); p.drawText('Invoice for the work done in March', { x: 60, y: 700, size: 11, font: f }); p.drawText(make(i), { x: 400, y: 640, size, font: f }); } return d.save(); };

describe('two pages', () => {
  it.each([['6,000.00', '8,000.00'], ['3,000', '8,000'], ['1,000.00', '7,000.00'], ['6,000.00', '6,000.09'], ['1,450', '1.450'], ['-250', '250']])('%s and %s are not the same page', async (a, b) => {
    expect((await look(await two(i => (i ? b : a)))).same).toBe(false);
  });
  it('that are the same are the same', async () => { expect(await look(await two(() => '6,000.00'))).toEqual({ same: true, part: 0 }); });
  it('whose form answers differ are not the same', async () => {
    const d = await PDFDocument.create(), f = d.getForm();
    ['6', '8'].forEach((v, i) => { const p = d.addPage([595, 842]), x = f.createTextField(`n${i}`); x.setText(v); x.addToPage(p, { x: 100, y: 600, width: 60, height: 16, borderWidth: 0 }); x.setFontSize(9); });
    f.updateFieldAppearances();
    expect((await look(await d.save())).same).toBe(false);
  });
});

describe('page ranges as people type them', () => {
  it.each([['1–3', [0, 1, 2]], ['1—3', [0, 1, 2]], ['٢-٤', [1, 2, 3]], ['২-৪', [1, 2, 3]], ['۲، ۵', [1, 4]], ['1-3, 5', [0, 1, 2, 4]]])('%s', (typed, want) => { expect(parsePages(typed as string, 9)).toEqual(want); });
});

describe('a long watermark', () => {
  it.each([[595, 842, 'diagonal', 0], [150, 100, 'diagonal', 0], [595, 842, 'center', 90], [150, 100, 'top', 0]] as const)('stays on a %s by %s page, %s, turned %s', async (w, h, layout, turn) => {
    const d = await PDFDocument.create(); d.addPage([w, h]).setRotation(degrees(turn));
    const out = await applyWatermark(await d.save(), { text: 'CONFIDENTIAL DRAFT DO NOT COPY', size: 60, color: '#000000', opacity: 100, layout }, null) as Uint8Array;
    const px = await R.withDoc(out, (e: any, x: any) => R.pixels(e, x, 0, 1)); let edge = 0, ink = 0;
    for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) if (px.data[(y * px.width + x) * 4] < 128) { ink++; if (!x || !y || x === px.width - 1 || y === px.height - 1) edge++; }
    expect(ink).toBeGreaterThan(50); expect(edge).toBe(0);
  });
});
