// @vitest-environment happy-dom
// Secure Export with "Flatten form fields": only the fields are drawn into the pages. A comment to be removed was drawn
// in with them and stayed readable in the copy, and the links were lost without a word.
import { it, expect, vi } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { CLEAN_DEFAULTS } from '../src/secure/clean';

const form = async () => {
  const d = await PDFDocument.create(), p = d.addPage([400, 400]), c = d.context;
  const f = d.getForm().createTextField('name'); f.setText('Answer-42'); f.addToPage(p, { x: 20, y: 300, width: 200, height: 20 });
  const look = c.register(c.stream('BT /F 12 Tf 5 10 Td (INTERNAL NOTE) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 200, 30], Resources: { Font: { F: { Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica' } } } }));
  p.node.addAnnot(c.register(c.obj({ Type: 'Annot', Subtype: 'FreeText', Rect: [20, 100, 220, 130], F: 4, AP: { N: look } })));
  p.node.addAnnot(c.register(c.obj({ Type: 'Annot', Subtype: 'Link', Rect: [20, 200, 120, 220], Dest: [p.ref, 'Fit'] })));
  return d.save();
};
const exported = async (comments: boolean) => {
  vi.resetModules();
  const { run } = await import('../src/tools/protect/secure-export'), bytes = await form(), renderer = nodeRenderer() as { withDoc: Function };
  let out!: Uint8Array;
  await run({ docId: 'd', renderer, docName: () => 'a.pdf', controller: { current: () => ({ bytes }) }, form: async () => ({ ...CLEAN_DEFAULTS, forms: true, comments }), download: (_n: string, b: Uint8Array) => { out = b; }, report: async () => {} } as never);
  const text = await renderer.withDoc(out, async (e: { getPageTextRuns: Function }, doc: { pages: unknown[] }) => (await e.getPageTextRuns(doc, doc.pages[0]).toPromise()).runs.map((r: { text: string }) => r.text).join(' ')) as string;
  const annots = (await PDFDocument.load(out)).getPage(0).node.lookup(PDFName.of('Annots'), PDFArray).asArray().length;
  const kinds = await PDFDocument.load(out).then(d => { const a = d.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray); return Array.from({ length: annots }, (_, i) => a.lookup(i, PDFDict).get(PDFName.of('Subtype'))!.toString()); });
  return { text, kinds };
};
it('a comment asked to be removed is gone, the answer is on the page and links still work', async () => {
  const { text, kinds } = await exported(true);
  expect(text).toContain('Answer-42'); expect(text).not.toContain('INTERNAL');
  expect(kinds).toEqual(['/Link']);
});
it('a comment to be kept stays a comment', async () => {
  const { text, kinds } = await exported(false);
  expect(text).toContain('Answer-42'); expect(text).not.toContain('INTERNAL');
  expect(kinds).toEqual(['/FreeText', '/Link']);
});
