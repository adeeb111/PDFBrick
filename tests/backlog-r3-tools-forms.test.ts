import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFRef } from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { readRows } from '../src/tools/automate/factory';
import { run as fillMany } from '../src/tools/forms/fill-many';
import { darkCopy } from '../src/core/pages-tools';
import { projectPdf } from '../src/project/manifest';
import type { ToolContext } from '../src/tools/types';

async function formPdf(link = false) {
  const d = await PDFDocument.create();
  const p = d.addPage([612, 792]);
  p.drawRectangle({ x: 9, y: 9, width: 5, height: 5 });
  d.getForm().createTextField('name').addToPage(p, { x: 50, y: 50, width: 200, height: 20 });
  if (link) p.node.lookup(PDFName.of('Annots'), PDFArray).push(d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 700, 100, 720], Dest: [p.ref, 'Fit'] })));
  return d.save();
}
/** annotation entries on a file's pages that point at nothing */
function dangling(d: PDFDocument) {
  let n = 0;
  for (const p of d.getPages()) { const a = p.node.lookup(PDFName.of('Annots')); if (a instanceof PDFArray) for (const r of a.asArray()) if (!(d.context.lookup(r) instanceof PDFDict)) n++; }
  return n;
}
function ctxFor(base: Uint8Array, answers: Record<string, unknown>, got: { bytes?: Uint8Array; files?: { name: string; bytes: Uint8Array }[] }) {
  return {
    docId: 'a', controller: { current: () => ({ bytes: base }), get: () => ({ name: 'form.pdf' }) },
    pickFiles: async () => [{ name: 'rows.csv', bytes: strToU8('name\nAda\nGrace\n') }],
    form: async () => answers, toast: () => undefined,
    openAsNew: async (_n: string, b: Uint8Array) => { got.bytes = b; },
    saveFiles: async (f: { name: string; bytes: Uint8Array }[]) => { got.files = f; },
  } as unknown as ToolContext;
}

describe('Forms from a spreadsheet', () => {
  it('a CSV cell that starts with = is text, not a formula (T42-2)', async () => {
    const r = await readRows({ name: 'a.csv', bytes: strToU8('name,total\nAda,=2+2\n') });
    expect(r.rows[0]).toEqual(['Ada', '=2+2']);
  });
  it('One PDF with every row keeps a live form and working links (T14-5, T20-19)', async () => {
    const got: { bytes?: Uint8Array } = {};
    await fillMany(ctxFor(await formPdf(true), { out: 'one', lock: false, name: '' }, got));
    const d = await PDFDocument.load(got.bytes!);
    expect(d.getPageCount()).toBe(2);
    expect(d.getForm().getFields().length).toBe(2);
    for (const [i, p] of d.getPages().entries()) {
      const l = p.node.lookup(PDFName.of('Annots'), PDFArray).asArray().map(r => d.context.lookup(r) as PDFDict).find(a => a.get(PDFName.of('Subtype'))?.toString() === '/Link')!;
      expect((l.lookup(PDFName.of('Dest'), PDFArray).get(0) as PDFRef).toString()).toBe(d.getPage(i).ref.toString());
    }
  });
  it('locked answers leave no page listing a field that is gone, and no empty form (T36-2)', async () => {
    const got: { files?: { name: string; bytes: Uint8Array }[] } = {};
    await fillMany(ctxFor(await formPdf(), { out: 'each', lock: true, name: '' }, got));
    for (const f of got.files!) { const d = await PDFDocument.load(f.bytes); expect(dangling(d)).toBe(0); expect(d.catalog.get(PDFName.of('AcroForm'))).toBeUndefined(); }
  });
  it('the reading copy and the project PDF leave no entries pointing at nothing (T36-2)', async () => {
    expect(dangling(await PDFDocument.load(await darkCopy(await formPdf())))).toBe(0);
    const brick = zipSync({ 'manifest.json': strToU8('{"kind":"project","v":1,"docs":[],"books":[]}') });
    expect(dangling(await PDFDocument.load(await projectPdf('Form', brick, [await formPdf()], '0 workbooks')))).toBe(0);
  });
});
