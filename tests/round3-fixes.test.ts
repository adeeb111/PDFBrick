// @vitest-environment happy-dom
// Faults a tester found in the fixes of 2026-12-23 themselves: a nested list for Visual Notes, false alarms of the damaged
// page check, German extensions, and a page printed again a hair to the side.
import { describe, it, expect } from 'vitest';
import { zlibSync } from 'fflate';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { notesFromHtml } from '../src/vnotes/parse';
import { cutPages } from '../src/core/damage';
import { PATTERNS } from '../src/secure/mark-words';
import { samePage } from '../src/core/pages-tools';

it('a list within a list becomes notes, its second level too', () => {
  const s = notesFromHtml('<ul><li>One<ul><li>Two<ul><li>Three</li></ul></li></ul></li><li>Four</li></ul>');
  for (const w of ['One', 'Two', 'Three', 'Four']) expect(s.split(w).length, w).toBe(2);
});

describe('pages called damaged', () => {
  const drawing = new TextEncoder().encode(Array.from({ length: 4000 }, (_, i) => `${(i * 7919) % 600} ${(i * 104729) % 800} m ${i % 600} ${(i * 31) % 800} l S`).join('\n'));
  const pdf = async (z: Uint8Array) => {
    const d = await PDFDocument.create(), p = d.addPage([600, 800]); d.addPage([600, 800]);
    p.node.set(PDFName.of('Contents'), d.context.register(PDFRawStream.of(d.context.obj({ Filter: 'FlateDecode', Length: z.length }) as any, z)));
    return d.save({ useObjectStreams: false });
  };
  const z = zlibSync(drawing);
  it('a whole one, and one without its checksum, are not', async () => {
    expect(await cutPages(await pdf(z))).toEqual([]);
    expect(await cutPages(await pdf(z.slice(0, -4)))).toEqual([]);
    expect(await cutPages(await pdf(new Uint8Array(0)))).toEqual([]);
  });
  it('one cut in the middle is', async () => { expect(await cutPages(await pdf(z.slice(0, z.length >> 1)))).toEqual([1]); });
});

describe('phone numbers', () => {
  const pat = PATTERNS.find(p => p[0] === 'phone')![2], hits = (s: string) => [...s.matchAll(new RegExp(pat, 'g'))].map(m => m[0]);
  it('a German extension goes with the number', () => {
    for (const s of ['+49 30 12345678-123', '+49 89 1234567-1234']) expect(hits(`Call ${s} today`)).toEqual([s]);
  });
  it('the next column stays out', () => {
    expect(hits('+65 6123 4567 250.00')).toEqual(['+65 6123 4567']);
    expect(hits('+44 20 7946 0958 1250 300')).toEqual(['+44 20 7946 0958']);
  });
});

describe('the same page', () => {
  /* a page of upright strokes, each with soft edges as a drawn letter has, moved by a part of a dot */
  const page = (shift: number, extra = false) => async (scale: number) => {
    const W = 200 * scale, H = 100 * scale, data = new Uint8ClampedArray(W * H * 4).fill(255);
    const bar = (x0: number, x1: number, y0: number, y1: number) => { for (let y = y0 * scale; y < y1 * scale; y++) for (let x = Math.floor(x0); x < x1; x++) { const c = Math.min(x + 1, x1) - Math.max(x, x0), k = (y * W + x) * 4; for (let i = 0; i < 3; i++) data[k + i] = 255 * (1 - c); } };
    for (let n = 0; n < 12; n++) bar((10 + n * 15) * scale + shift * scale, (12 + n * 15) * scale + shift * scale, 20, 60);
    if (extra) bar(100 * scale, 104 * scale, 70, 72);
    return { width: W, height: H, data };
  };
  it('moved by a hair it is the same; with one small stroke more it is not', async () => {
    expect((await samePage(page(0), page(0.1))).same).toBe(true);
    expect((await samePage(page(0), page(0, true))).same).toBe(false);
  });
});
