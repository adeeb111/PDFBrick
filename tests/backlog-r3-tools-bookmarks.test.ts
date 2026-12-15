import { describe, it, expect, vi } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFRef } from 'pdf-lib';

vi.mock('../src/tools/_bookmarks', async orig => ({
  ...(await orig<typeof import('../src/tools/_bookmarks')>()),
  readMarks: async () => [{ title: 'One', page: 0, level: 0 }, { title: 'Two', page: 1, level: 0 }],
  writeMarks: async (_r: unknown, bytes: Uint8Array) => bytes,
}));

import { flatten } from '../src/tools/_bookmarks';
import { run } from '../src/tools/organize/split-bookmarks';
import type { ToolContext } from '../src/tools/types';

describe('Bookmarks', () => {
  it('reads a very deep outline without overflowing the stack (T112-2)', () => {
    type B = { title: string; children: B[] };
    const root: B = { title: '0', children: [] };
    let at = root;
    for (let k = 1; k < 20000; k++) { const n: B = { title: String(k), children: [] }; at.children.push(n); at = n; }
    const flat = flatten([root] as never);
    expect(flat.length).toBe(50);
  });
  it('Split by bookmarks keeps the form, page labels and working links in each part (T13-1, T20-16)', async () => {
    const src = await PDFDocument.create();
    const p0 = src.addPage([612, 792]); src.addPage([612, 792]).drawRectangle({ x: 1, y: 1, width: 5, height: 5 });
    p0.drawRectangle({ x: 9, y: 9, width: 5, height: 5 });
    src.getForm().createTextField('name').addToPage(p0, { x: 50, y: 50, width: 200, height: 20 });
    src.catalog.set(PDFName.of('PageLabels'), src.context.obj({ Nums: [0, { S: 'r' }] }));
    const link = src.context.register(src.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 700, 100, 720], Dest: [p0.ref, 'Fit'] }));
    (p0.node.lookup(PDFName.of('Annots'), PDFArray)).push(link);
    const bytes = await src.save();
    const saved: { name: string; bytes: Uint8Array }[] = [];
    const ctx = {
      docId: 'a', controller: { current: () => ({ bytes, pageCount: 2 }) }, renderer: {},
      form: async () => ({ level: '0' }), toast: () => undefined, docName: () => 'a.pdf',
      saveFiles: async (f: { name: string; bytes: Uint8Array }[]) => { saved.push(...f); },
    } as unknown as ToolContext;
    await run(ctx);
    expect(saved.length).toBe(2);
    const one = await PDFDocument.load(saved[0].bytes);
    expect(one.getForm().getFields().map(f => f.getName())).toEqual(['name']);
    expect(one.catalog.get(PDFName.of('PageLabels'))).toBeDefined();
    const annots = one.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray);
    const l = annots.asArray().map(r => one.context.lookup(r)).find(a => a instanceof PDFDict && a.get(PDFName.of('Subtype'))?.toString() === '/Link') as PDFDict;
    const dest = l.lookup(PDFName.of('Dest'), PDFArray).get(0) as PDFRef;
    expect(dest.toString()).toBe(one.getPage(0).ref.toString());
  });
});
