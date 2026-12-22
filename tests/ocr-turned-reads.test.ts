// @vitest-environment happy-dom
/* A scan on its side or upside down, once read by OCR, reads as a page does: its words in their order for search, Redact
   and copying, and its lines as lines in the text given to Markdown and to an AI app (1.3). */
import { it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
vi.mock('../src/engine/text-chars', async orig => {
  const m = await orig<typeof import('../src/engine/text-chars')>();
  const { readPage, useWasm } = await import('../src/engine/text-read');
  useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
  return { ...m, charRunsOf: async (key: string, bytes: Uint8Array, page: number, stand?: boolean) => { const r = await readPage({ id: 1, key, bytes, page } as never); return r.page ? m.runsFrom(r.page, r.fonts, key, bytes, page, stand) : null; } };
});
import { PDFDocument, degrees } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { putBack, type OcrBox } from '../src/text/ocr-turn';

const LINES = ['Agreement between Ann Lee and the city', 'The rent is nine hundred dollars', 'Payment must arrive on Monday'];
/* the lines as read on the upright page (600 by 800), put back on the page lying as `turn` says */
function read(turn: number, lines = LINES): OcrBox[] {
  const odd = turn % 2, W = odd ? 800 : 600, H = odd ? 600 : 800;
  return lines.flatMap((l, k) => { let x = 60; return l.split(' ').map(s => { const w = [...s].length * 7, low = /[gpyq]/.test(s) ? 3 : 0, b = { s, x, y: 100 + k * 40, w, h: 11 + low }; x += w + 6; return turn ? putBack(b, turn, W, H) : b; }); });
}
async function layer(turn: number, rotate = 0, lines = LINES) {
  globalThis.fetch = (async (u: string) => new Response(readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
  const { setSubsetWasm } = await import('../src/text/embed'), w = readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  const { addTextLayer } = await import('../src/tools/optimize/ocr'), doc = await PDFDocument.create(), odd = (turn + rotate / 90) % 2;
  doc.addPage(odd ? [800, 600] : [600, 800]).setRotation(degrees(rotate));
  return addTextLayer(await doc.save(), new Map([[0, read(turn, lines)]]));
}
const R = nodeRenderer() as never as { withDoc: Function };
const engineText = (b: Uint8Array): Promise<string> => R.withDoc(b, (e: { extractText: Function }, d: unknown) => e.extractText(d, [0]).toPromise());

for (const [turn, rotate] of [[0, 0], [1, 0], [2, 0], [3, 0], [1, 180], [2, 90]]) it(`words lying ${turn * 90}° on a page shown turned ${rotate}°`, async () => {
  const b = await layer(turn, rotate);
  expect((await engineText(b)).split(/\r?\n/).map(l => l.trim()).filter(Boolean)).toEqual(LINES);
  const { extract } = await import('../src/rebuild/extract'), { toMarkdown } = await import('../src/rebuild/markdown');
  expect(toMarkdown(await extract(R as never, b, { pictures: false, pageImages: false })).replace(/\s+/g, ' ').trim()).toBe(LINES.join(' '));
}, 60_000);

it('each upside-down word stays over its own place, in a script the fonts leave out too', async () => {
  const lines = ['नमस्ते दुनिया', 'Ann Lee'], b = await layer(2, 0, lines), at = read(2, lines);
  const text = await engineText(b); expect(text).toContain('Ann Lee'); expect(text).toContain('नमस्ते दुनिया');
  const { readPage } = await import('../src/engine/text-read'), p = (await readPage({ id: 1, key: 'k', bytes: b, page: 0 } as never)).page!;
  const cs = p.chars.filter(c => !c.gen && c.u > 32); let k = 0;
  for (const w of at) { const own = cs.slice(k, k += w.s.length), l = Math.min(...own.map(c => c.ox)), r = Math.max(...own.map(c => c.ox)); expect(r).toBeLessThanOrEqual(w.x + w.w + 0.5); expect(r).toBeGreaterThan(w.x + w.w - 1); expect(l).toBeGreaterThan(w.x); }
}, 60_000);
