// @vitest-environment happy-dom
// A drawing's words (Latin ones too) are written with an embedded Noto font, never the standard Helvetica or Courier,
// which a PDF/A file may not use because they are not in the file. Bold and regular copies of the same words each get
// their own font.
import { it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { PDFDocument, PDFDict, PDFName } from 'pdf-lib';
import { emptyPage, type DPage } from '../src/draw/model';
import { saveDrawingsOp, textKey } from '../src/draw/pdf';
import { layoutPages } from '../src/text/layout';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

const fontNames = (b: Uint8Array) => PDFDocument.load(b).then(d => d.context.enumerateIndirectObjects().map(([, o]) => (o instanceof PDFDict ? String(o.get(PDFName.of('BaseFont')) ?? '') : '')).filter(Boolean));

it('Latin words in a drawing embed Noto Sans and add no standard font', async () => {
  const page: DPage = { ...emptyPage(), texts: [{ id: 'DT:1', text: 'Quarterly plan', x: 20, y: 40 }], boxes: [{ id: 'DB:1', text: 'Step one', shape: 'box', x: 50, y: 80, w: 80, h: 30 }] };
  const pages = new Map([[0, page]]);
  const layout = await layoutPages(pages);
  expect(layout.textFont.size).toBeGreaterThan(0);
  for (const mode of ['flatten', 'editable'] as const) {
    const d = await PDFDocument.create(); d.addPage([200, 200]);
    const names = await fontNames(await saveDrawingsOp(pages, mode, layout).run(await d.save()));
    expect(names.some(n => /NotoSans/.test(n)), mode).toBe(true);
    expect(names.filter(n => /Helvetica|Courier/.test(n)), mode).toEqual([]);
  }
}, 60_000);

it('the same words in bold and regular get different fonts', async () => {
  expect(textKey({ s: 'Hi', bold: true })).not.toBe(textKey({ s: 'Hi' }));
  expect(textKey({ s: 'Hi', mono: true })).not.toBe(textKey({ s: 'Hi' }));
});
