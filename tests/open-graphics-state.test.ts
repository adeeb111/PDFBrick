import { it, expect } from 'vitest';
import '../src/core/pdf-lib-limits';
import { PDFDocument, rgb } from 'pdf-lib';
import { cropTo } from '../src/core/pages-tools';
import { divide, flattenForms } from '../src/core/pages-more';
import { scanPage, streamText, tokens } from '../src/core/content';

/** How deep in q … Q the content is where something is drawn. */
function depthAt(src: string, op: string): number {
  let d = 0;
  for (const k of tokens(src)) if (k.t === 'op') { if (k.v === op) return d; if (k.v === 'q') d++; else if (k.v === 'Q') d--; }
  return -1;
}
async function page(content: string) {
  const d = await PDFDocument.create(), p = d.addPage([400, 600]);
  const f = d.getForm().createTextField('name'); f.setText('Ann'); f.addToPage(p, { x: 50, y: 300, width: 200, height: 24 });
  const bytes = await d.save(), again = await PDFDocument.load(bytes), q = again.getPage(0);
  q.node.set((await import('pdf-lib')).PDFName.of('Contents'), again.context.register(again.context.stream(content)));
  return again.save({ updateFieldAppearances: false });
}

it.each([['0.5 0 0 0.5 20 20 cm q', 0], ['q 0.5 0 0 0.5 20 20 cm q (q Q q) Tj', 2], ['q 1 0 0 1 0 0 cm Q', 0]])('what is drawn on a page is not moved by a q its content leaves open: %s', async (content) => {
  const src = await page(content);
  const d = await PDFDocument.load(src); d.getPage(0).drawLine({ start: { x: 0, y: 0 }, end: { x: 9, y: 9 }, color: rgb(1, 0, 0) });
  expect(depthAt(streamText(d, d.getPage(0).node.Contents()), 'RG')).toBe(1);
  const flat = await PDFDocument.load((await flattenForms(src)).bytes);
  const text = streamText(flat, flat.getPage(0).node.Contents());
  expect(depthAt(text, 'Do')).toBe(1);
  expect(scanPage(flat, flat.getPage(0)).forms).toBeGreaterThan(0);
});

it('a page whose box is written from its top right corner is cropped and divided as any other', async () => {
  const d = await PDFDocument.create(), p = d.addPage([400, 600]);
  p.drawLine({ start: { x: 0, y: 0 }, end: { x: 9, y: 9 } });
  p.node.set((await import('pdf-lib')).PDFName.of('MediaBox'), d.context.obj([400, 600, 0, 0]));
  const src = await d.save();
  const cut = await cropTo(src, [{ x: 40, y: 40, w: 200, h: 150 }], 0);
  expect(cut.cropped).toBe(1);
  expect((await PDFDocument.load(cut.bytes)).getPage(0).getCropBox()).toEqual({ x: 40, y: 410, width: 200, height: 150 });
  const parts = await PDFDocument.load(await divide(src, 2, 2));
  expect(parts.getPages().map(q => q.getSize())).toEqual(Array(4).fill({ width: 200, height: 300 }));
});
