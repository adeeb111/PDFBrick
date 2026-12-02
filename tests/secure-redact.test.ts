import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString, PDFDict, PDFArray, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { redact, type Box } from '../src/secure/redact';
import type { Renderer } from '../src/engine/pdfium';

/** PDFium stands aside: text removal changes nothing and no text is found, so what is checked is PDFBrick's own part
 *  of Redact (comments, form fields, thumbnails, black boxes, shared pictures). */
const passThrough = {
  withDoc: async (bytes: Uint8Array, fn: (e: unknown, d: unknown) => Promise<unknown>) => fn({
    getPageTextRuns: () => ({ toPromise: async () => ({ runs: [] }) }),
    redactTextInRects: () => ({ toPromise: async () => true }),
    saveAsCopy: () => ({ toPromise: async () => bytes.slice().buffer }),
  }, { pages: [{}, {}, {}] }),
} as unknown as Renderer;

const allContent = (doc: PDFDocument, i: number) => {
  const c = doc.getPage(i).node.get(PDFName.of('Contents'));
  const refs = c instanceof PDFArray ? c.asArray() : [c];
  return refs.map(r => new TextDecoder('latin1').decode(decodePDFRawStream(doc.context.lookup(r as PDFRef) as PDFRawStream).decode())).join('\n');
};

async function onePage(rotate: number, crop?: number[]) {
  const doc = await PDFDocument.create();
  const p = doc.addPage([612, 792]);
  if (rotate) p.setRotation({ type: 'degrees', angle: rotate } as never);
  if (crop) p.node.set(PDFName.of('CropBox'), doc.context.obj(crop));
  /* a comment lying on the word drawn at x 150..225, y 600..612 */
  p.node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'FreeText', Rect: [150, 596, 230, 612], Contents: PDFString.of('GEOCOMMENT') }))]));
  return doc;
}

describe('Redact: what lies under the marks, wherever the page is turned or cropped', () => {
  // the word's box as PDFium shows each page (crop box, turned, y down)
  const cases: [string, number, number[] | undefined, Box][] = [
    ['plain', 0, undefined, { x: 148, y: 178, w: 79, h: 18 }],
    ['turned 90 degrees', 90, undefined, { x: 594, y: 148, w: 18, h: 79 }],
    ['crop box offset by 36 pt', 0, [36, 36, 576, 756], { x: 112, y: 142, w: 79, h: 18 }],
  ];
  for (const [name, rotate, crop, mark] of cases) {
    it(`${name}: the comment goes and the black box covers the word (PT-048, PT-281)`, async () => {
      const doc = await onePage(rotate, crop);
      const res = await redact(passThrough, await doc.save(), new Map([[0, [mark]]]), false);
      const back = await PDFDocument.load(res.out);
      const annots = back.getPage(0).node.lookup(PDFName.of('Annots'));
      expect(annots instanceof PDFArray ? annots.size() : 0).toBe(0);
      // the box drawn in PDF space covers x 150..225 around y 600..612
      const m = /1 0 0 1 ([\d.]+) ([\d.]+) cm[\s\S]*?0 0 m\s+0 ([\d.]+) l\s+([\d.]+)/.exec(allContent(back, 0));
      expect(m).not.toBeNull();
      const [x, y, h, w] = m!.slice(1).map(Number);
      expect(x).toBeLessThanOrEqual(150); expect(x + w).toBeGreaterThanOrEqual(225);
      expect(y).toBeLessThanOrEqual(600); expect(y + h).toBeGreaterThanOrEqual(610);
    });
  }

  it('a form field under a mark leaves the form with its answer; thumbnails go (PT-058, PT-045)', async () => {
    const doc = await PDFDocument.create();
    const p = doc.addPage([612, 792]);
    const form = doc.getForm();
    const f = form.createTextField('p0.text0'); f.setText('Alice Example'); f.addToPage(p, { x: 100, y: 600, width: 200, height: 20 });
    const g = form.createTextField('other'); g.setText('Keep me'); g.addToPage(p, { x: 100, y: 300, width: 200, height: 20 });
    p.node.set(PDFName.of('Thumb'), doc.context.register(doc.context.stream('THUMB', { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 8, ColorSpace: 'DeviceGray' })));
    /* the mark over the first field: PDF y 600..620 is shown y 172..192 */
    const res = await redact(passThrough, await doc.save(), new Map([[0, [{ x: 100, y: 172, w: 200, h: 20 }]]]), false);
    expect(res.passed).toBe(true);
    expect(res.checks.some(c => c[0] === 'Form fields under the marks')).toBe(true);
    const back = await PDFDocument.load(res.out);
    expect(back.getForm().getFields().map(x => x.getName())).toEqual(['other']);
    expect(new TextDecoder('latin1').decode(res.out)).not.toContain('Alice Example');
    expect(back.getPage(0).node.get(PDFName.of('Thumb'))).toBeUndefined();
  });

  it('a picture shared with an unmarked page is copied for the marked page (PT-024)', async () => {
    const doc = await PDFDocument.create();
    const pic = doc.context.register(doc.context.stream(new Uint8Array(3 * 4), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 2, BitsPerComponent: 8, ColorSpace: 'DeviceRGB' }));
    for (let i = 0; i < 2; i++) {
      const p = doc.addPage([612, 792]);
      p.node.set(PDFName.of('Resources'), doc.context.obj({ XObject: { Logo: pic } }));
      p.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream('q 50 0 0 50 10 10 cm /Logo Do Q')));
    }
    const res = await redact(passThrough, await doc.save(), new Map([[0, [{ x: 300, y: 300, w: 10, h: 10 }]]]), false);
    const back = await PDFDocument.load(res.out);
    const logo = (i: number) => ((back.getPage(i).node.Resources()!.lookup(PDFName.of('XObject')) as PDFDict).get(PDFName.of('Logo')) as PDFRef).toString();
    expect(logo(0)).not.toBe(logo(1));
  });
});

describe('Redact: a tagged file keeps nothing of what was removed', () => {
  it('a field and a comment the structure (or calculation order) still points to are emptied', async () => {
    const doc = await PDFDocument.create();
    const p = doc.addPage([612, 792]);
    const f = doc.getForm().createTextField('ssn'); f.setText('SECRETFIELD'); f.addToPage(p, { x: 100, y: 600, width: 200, height: 20 });
    const wref = doc.context.getObjectRef(f.acroField.getWidgets()[0].dict)!;
    const note = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [100, 600, 120, 620], Contents: PDFString.of('SECRETNOTE') }));
    (p.node.lookup(PDFName.of('Annots')) as PDFArray).push(note);
    const objr = (o: PDFRef) => doc.context.register(doc.context.obj({ Type: 'StructElem', S: 'Form', K: doc.context.obj({ Type: 'OBJR', Obj: o }) }));
    doc.catalog.set(PDFName.of('StructTreeRoot'), doc.context.register(doc.context.obj({ Type: 'StructTreeRoot', K: [objr(wref), objr(note)] })));
    doc.getForm().acroForm.dict.set(PDFName.of('CO'), doc.context.obj([doc.context.getObjectRef(f.acroField.dict)!]));
    const res = await redact(passThrough, await doc.save(), new Map([[0, [{ x: 90, y: 160, w: 240, h: 40 }]]]), false);
    expect(res.passed).toBe(true);
    // everything the file holds, its streams decoded
    const back = await PDFDocument.load(res.out);
    let all = '';
    for (const [, o] of back.context.enumerateIndirectObjects()) all += o instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(o).decode()) : o.toString();
    for (const secret of ['SECRETFIELD', 'SECRETNOTE']) {
      expect(all).not.toContain(secret);
      expect(all.toUpperCase()).not.toContain(Buffer.from(secret).toString('hex').toUpperCase());
    }
  });
});
