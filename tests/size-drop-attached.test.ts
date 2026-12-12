/* Size's "Remove the attached file" takes out every file it counted: one associated (/AF) with a comment, a picture
   or a structure element too, not only the catalog's and the pages' (T37-1). */
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray } from 'pdf-lib';
import { sizeOfFile, dropAttachedFiles } from '../src/inspect/size';
import { collectGarbage } from '../src/core/gc';

const MARK = 'SECRET-ATTACHED-PAYLOAD-';

async function withFiles() {
  const doc = await PDFDocument.create(), ctx = doc.context, page = doc.addPage([300, 300]);
  const spec = (n: string) => {
    const file = ctx.register(ctx.flateStream(new TextEncoder().encode(MARK.repeat(40) + n), { Type: 'EmbeddedFile' }));
    return ctx.register(ctx.obj({ Type: 'Filespec', F: `${n}.txt`, UF: `${n}.txt`, EF: { F: file } }));
  };
  /* a comment, a picture and a structure element, each with a file associated */
  const note = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [10, 10, 30, 30], Contents: 'see file', AF: [spec('note')] }));
  page.node.set(PDFName.of('Annots'), ctx.obj([note]));
  const img = ctx.stream(new Uint8Array([255]), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, ColorSpace: 'DeviceGray', BitsPerComponent: 8, AF: [spec('picture')] });
  const imgRef = ctx.register(img);
  page.node.set(PDFName.of('Resources'), ctx.obj({ XObject: { Im1: imgRef } }));
  const elem = ctx.register(ctx.obj({ Type: 'StructElem', S: 'Figure', P: null, Pg: page.ref, AF: [spec('figure')] }));
  doc.catalog.set(PDFName.of('StructTreeRoot'), ctx.register(ctx.obj({ Type: 'StructTreeRoot', K: [elem] })));
  doc.catalog.set(PDFName.of('MarkInfo'), ctx.obj({ Marked: true }));
  await doc.attach(new TextEncoder().encode(MARK + 'listed'), 'listed.txt', { mimeType: 'text/plain' });
  return doc.save({ useObjectStreams: false });
}

describe('removing the attached files', () => {
  it('leaves none of those it counted, wherever they were associated', async () => {
    const bytes = await withFiles();
    expect((await sizeOfFile(bytes)).parts.attachments).toBeGreaterThan(0);
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    dropAttachedFiles(doc);
    collectGarbage(doc);
    const out = await doc.save({ useObjectStreams: false });
    const r = await sizeOfFile(out);
    expect(r.parts.attachments).toBe(0);
    expect(r.attachments).toEqual([]);
    /* nothing of the files is left in the bytes, and nothing else went: the comment, the picture and the tags stay */
    const back = await PDFDocument.load(out), annots = back.getPage(0).node.Annots()!;
    expect(annots.size()).toBe(1);
    const a = annots.lookup(0) as PDFDict;
    expect(a.get(PDFName.of('AF'))).toBeUndefined();
    expect(String(a.get(PDFName.of('Subtype')))).toBe('/Text');
    expect(back.catalog.lookup(PDFName.of('StructTreeRoot'), PDFDict).lookup(PDFName.of('K'), PDFArray).size()).toBe(1);
    const all = [...back.context.enumerateIndirectObjects()].map(([, o]) => o.toString()).join('\n');
    expect(all).not.toMatch(/EmbeddedFile|Filespec/);
  });
});
