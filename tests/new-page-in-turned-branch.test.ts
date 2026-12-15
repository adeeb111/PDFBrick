// A page PDFBrick adds (a blank page, a cleaned scan's picture) is put into the page-tree branch of
// the page beside it. When that branch turns its pages (/Rotate set once for many pages, as many large PDFs store
// it), the new page was turned too: a blank beside a portrait page came out landscape, and
// a cleaned scan (already drawn as shown) turned a second time.
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument, StandardFonts, PDFName, PDFDict, PDFArray, PDFRef } from 'pdf-lib';
import { readFileSync } from 'node:fs';

vi.stubGlobal('fetch', async (u: string) => ({
  arrayBuffer: async () => {
    const s = String(u), b = readFileSync(s.includes('/@fs/') ? s.slice(s.indexOf('/@fs/') + 5) : `public/${s.replace(/^\.\//, '')}`);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  },
}));
/* the font subsetter's wasm is handed in, as the other font tests do: what address the app would fetch it from depends
   on where node_modules is (a linked folder outside the project is served under /@fs/) */
{ const { setSubsetWasm } = await import('../src/text/embed'); const w = readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm'); setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer); }
const { addBlank } = await import('../src/core/pages-more');
const { addToc } = await import('../src/core/pages-tools');
const { swapForPicture } = await import('../src/tools/optimize/clean-scans');

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));

/** Two pages, 500 x 200 turned 90 degrees by the branch above them (shown 200 wide, 500 tall). */
async function turnedBranch() {
  const d = await PDFDocument.create();
  const font = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < 2; i++) d.addPage([500, 200]).drawText(`P${i + 1}`, { x: 20, y: 100, font });
  const e = await PDFDocument.load(await d.save());
  const c = e.context, root = e.catalog.Pages(), rootRef = e.catalog.get(PDFName.of('Pages')) as PDFRef;
  const leaves = (root.lookup(PDFName.of('Kids')) as PDFArray).asArray() as PDFRef[];
  const branch = c.nextRef();
  c.assign(branch, c.obj({ Type: 'Pages', Parent: rootRef, Kids: leaves, Count: 2, Rotate: 90 }));
  for (const l of leaves) (c.lookup(l) as PDFDict).set(PDFName.of('Parent'), branch);
  root.set(PDFName.of('Kids'), c.obj([branch]));
  return e.save({ addDefaultPage: false });
}

/** Each page's size as shown (turn applied). */
const shown = (d: PDFDocument) => d.getPages().map(p => { const { width, height } = p.getCropBox(); return p.getRotation().angle % 180 ? `${height}x${width}` : `${width}x${height}`; });

describe('a new page in a turned page-tree branch', () => {
  it('a blank page has the shape of the page beside it', async () => {
    const b = await turnedBranch();
    for (const where of ['start', 'end', 'each'] as const) {
      const out = await PDFDocument.load(await addBlank(b, where));
      expect(new Set(shown(out))).toEqual(new Set(['200x500']));
    }
  });
  it('a contents page stands upright', async () => {
    const out = await PDFDocument.load(await addToc(await turnedBranch(), [{ title: 'One', level: 0, page: 0 }]));
    expect(out.getPage(0).getRotation().angle).toBe(0);
    expect(shown(out)).toEqual(['200x500', '200x500', '200x500']);
  }, 30000);
  it('a page swapped for its cleaned picture is not turned again', async () => {
    const d = await PDFDocument.load(await turnedBranch());
    await swapForPicture(d, 0, PNG);
    const out = await PDFDocument.load(await d.save());
    expect(out.getPage(0).getRotation().angle).toBe(0);
    expect(shown(out)).toEqual(['200x500', '200x500']);
  });
});
