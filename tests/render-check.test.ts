/* Operations that must not change how a file looks, checked by drawing its pages before and after (src/engine/
   render-check.ts) on the reference corpus: saving it again, clearing out unused objects, lossless compression. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { PDFDocument } from 'pdf-lib';

vi.mock('../src/app/state', () => ({ renderer: {} }));
const { useWasm } = await import('../src/engine/text-read');
const { drawPages, difference } = await import('../src/engine/render-check');
const { collectGarbage } = await import('../src/core/gc');
useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));

const DIR = 'tests/corpus', files = readdirSync(DIR).filter(d => !d.includes('.')).flatMap(d => readdirSync(join(DIR, d)).filter(f => f.endsWith('.pdf')).map(f => `${d}/${f}`)).sort();

async function same(a: Uint8Array, b: Uint8Array) {
  const [x, y] = [await drawPages(a), await drawPages(b)];
  expect(y, 'the result opens').not.toBeNull();
  expect(y!.length).toBe(x!.length);
  return Math.max(...x!.map((p, i) => difference(p, y![i])));
}

describe('saving and cleaning keep the look', () => {
  it.each(files)('%s saved again, its unused objects cleared', async f => {
    const bytes = new Uint8Array(readFileSync(join(DIR, f)));
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    collectGarbage(doc);
    expect(await same(bytes, await doc.save())).toBeLessThan(0.001);
  }, 60_000);
  it('a page changed shows as changed', async () => {
    const bytes = new Uint8Array(readFileSync(join(DIR, 'tables/tb.pdf')));
    const doc = await PDFDocument.load(bytes);
    doc.getPage(0).drawRectangle({ x: 50, y: 500, width: 200, height: 100 });
    expect(await same(bytes, await doc.save())).toBeGreaterThan(0.01);
  });
});
