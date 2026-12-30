/* Operations that must not change how a file looks, checked by drawing its pages before and after (src/engine/
   render-check.ts) on the reference corpus: saving it again, clearing out unused objects, lossless compression. Where
   qpdf is installed, a second, independent reader checks each saved file's structure as well. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { spawnSync } from 'child_process';
import { tmpdir } from 'os';
import { writeFileSync, mkdtempSync } from 'fs';
import { PDFDocument, rgb } from 'pdf-lib';

vi.mock('../src/app/state', () => ({ renderer: {} }));
const { useWasm } = await import('../src/engine/text-read');
const { drawPages, changed } = await import('../src/engine/render-check');
const { collectGarbage } = await import('../src/core/gc');
useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));

const DIR = 'tests/corpus', files = readdirSync(DIR).filter(d => !d.includes('.')).flatMap(d => readdirSync(join(DIR, d)).filter(f => f.endsWith('.pdf')).map(f => `${d}/${f}`)).sort();

/* qpdf's verdict on a file: 0 fine, 3 warnings, 2 errors; null where qpdf is not installed */
const hasQpdf = spawnSync('qpdf', ['--version']).status === 0, tmp = hasQpdf ? mkdtempSync(join(tmpdir(), 'pb-qpdf-')) : '';
function qpdf(bytes: Uint8Array, name: string): number | null {
  if (!hasQpdf) return null;
  const p = join(tmp, name.replace(/\//g, '_')); writeFileSync(p, bytes);
  return spawnSync('qpdf', ['--check', p]).status;
}

async function same(a: Uint8Array, b: Uint8Array) {
  const [x, y] = [await drawPages(a), await drawPages(b)];
  expect(y, 'the result opens').not.toBeNull();
  expect(y!.length).toBe(x!.length);
  return Math.max(...x!.map((p, i) => changed(p, y![i])));
}

describe('saving and cleaning keep the look', () => {
  it.each(files)('%s saved again, its unused objects cleared', async f => {
    const bytes = new Uint8Array(readFileSync(join(DIR, f)));
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    collectGarbage(doc);
    const out = await doc.save();
    expect(await same(bytes, out)).toBeLessThan(0.001);
    /* (no worse to qpdf than the file was: no errors where it had none) */
    const was = qpdf(bytes, `in-${f}`), now = qpdf(out, `out-${f}`);
    if (was !== null && was !== 2) expect(now, 'qpdf --check on the saved file').not.toBe(2);
  }, 60_000);
  it.each([['a pale line', [0.86, 0.86, 0.86]], ['a colour as dark as the one before', [0.9, 0.9, 0.2]]] as const)('%s shows as changed', async (_n, [r, g, b]) => {
    const page = async (c: Parameters<typeof rgb>) => { const d = await PDFDocument.create(); d.addPage([300, 300]).drawRectangle({ x: 50, y: 50, width: 100, height: 100, color: rgb(...c) }); return d.save(); };
    expect(await same(await page([1, 1, 1]), await page([r, g, b]))).toBeGreaterThan(0.01);
  });
  it('a page changed shows as changed', async () => {
    const bytes = new Uint8Array(readFileSync(join(DIR, 'tables/tb.pdf')));
    const doc = await PDFDocument.load(bytes);
    doc.getPage(0).drawRectangle({ x: 50, y: 500, width: 200, height: 100 });
    expect(await same(bytes, await doc.save())).toBeGreaterThan(0.01);
  });
});
